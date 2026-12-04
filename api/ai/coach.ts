import { allowMethod, asUser, checkOrigin, handler, rateLimit, requireUser } from '../_lib/core.js';
import { generateJSON, SAFETY } from '../_lib/gemini.js';
import { loadUserContext, stats } from '../_lib/context.js';

const schema = {
  type: 'object',
  properties: {
    headline_ar: { type: 'string', description: 'One encouraging sentence summarising the last 4 weeks' },
    tips: {
      type: 'array',
      items: { type: 'object', properties: { title_ar: { type: 'string' }, body_ar: { type: 'string' } }, required: ['title_ar', 'body_ar'] },
      description: '2-3 practical, specific habit tips based on the patterns',
    },
    time_changes: {
      type: 'array',
      description: 'Optional reminder-time adjustments (only when a dose time is clearly missed often). Max 2.',
      items: {
        type: 'object',
        properties: {
          med_id: { type: 'string' }, from: { type: 'string' }, to: { type: 'string' }, reason_ar: { type: 'string' },
        },
        required: ['med_id', 'from', 'to', 'reason_ar'],
      },
    },
  },
  required: ['headline_ar', 'tips', 'time_changes'],
};

export default handler(async (req) => {
  allowMethod(req, 'POST');
  checkOrigin(req);
  const { user, token } = await requireUser(req);
  await rateLimit(user.id);
  const ctx = await loadUserContext(asUser(token), 28);
  const st = stats(ctx);
  if (st.overall.expected < 3) {
    return { headline_ar: 'سجّل جرعاتك لعدة أيام، وبعدها أقدر أحلل التزامك وأعطيك نصائح تناسبك.', tips: [], time_changes: [], stats: st };
  }
  const meds = ctx.meds.filter((m) => m.active).map((m) => ({ id: m.id, name: m.name, times: m.times, with_food: m.with_food }));
  const out = await generateJSON<{ headline_ar: string; tips: { title_ar: string; body_ar: string }[]; time_changes: { med_id: string; from: string; to: string; reason_ar: string }[] }>({
    system: `أنت "مدرب الالتزام" في تطبيق دوائي. تحلل بيانات تسجيل الجرعات وتكتب ملاحظات قصيرة ومشجعة وعملية بالعربية المبسطة.
- اربط النصائح بالأنماط الفعلية (أوقات اليوم، أيام الأسبوع، دواء معين). لا تلم المستخدم.
- اقتراحات تغيير وقت التذكير مسموحة فقط لتغيير وقت التذكير بنفس اليوم بفارق لا يتجاوز ساعتين، ولا تغير عدد الجرعات، وفقط إذا لم يذكر الطبيب وقتًا محددًا (مثل قبل الأكل).
- byPeriod: morning/noon/evening/night ونسبتها. byDow: 0=الأحد.
${SAFETY}`,
    parts: [{ type: 'text', text: `الأدوية: ${JSON.stringify(meds)}\nالإحصاءات (آخر 28 يومًا): ${JSON.stringify({ overall: st.overall, last7: st.last7, streak: st.streak, byMed: st.byMed, byPeriod: st.byPeriod, byDow: st.byDow, missedRecent: st.missedRecent })}` }],
    schema,
    thinking: 'minimal',
  });
  const ids = new Map(ctx.meds.map((m) => [m.id, m]));
  const re = /^([01]\d|2[0-3]):[0-5]\d$/;
  return {
    headline_ar: String(out.headline_ar || '').slice(0, 300),
    tips: (out.tips || []).slice(0, 3).map((t) => ({ title_ar: String(t.title_ar).slice(0, 80), body_ar: String(t.body_ar).slice(0, 400) })),
    time_changes: (out.time_changes || []).filter((c) => ids.get(c.med_id)?.times.includes(c.from) && re.test(c.to) && c.from !== c.to).slice(0, 2),
    stats: st,
  };
});
