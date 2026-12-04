import { allowMethod, body, checkOrigin, handler, HttpError, rateLimit, requireUser } from '../_lib/core.js';
import { generateJSON, SAFETY } from '../_lib/gemini.js';

const FORMS = ['tablet', 'capsule', 'syrup', 'injection', 'drops', 'inhaler', 'cream', 'patch', 'other'];
const FOOD = ['any', 'before', 'after', 'with', 'empty'];
const ANCHORS = ['', 'wake', 'before_breakfast', 'after_breakfast', 'before_lunch', 'after_lunch', 'before_dinner', 'after_dinner', 'bedtime'];

const schema = {
  type: 'object',
  properties: {
    is_medication: { type: 'boolean', description: 'true if the image shows a medicine box, label, blister, bottle or prescription' },
    image_quality: { type: 'string', enum: ['good', 'blurry', 'dark', 'partial'] },
    meds: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          name: { type: 'string', description: 'Trade name as printed (keep original language)' },
          generic_name: { type: 'string', description: 'Active ingredient(s) in English, e.g. paracetamol' },
          strength: { type: 'string', description: 'e.g. 500 mg, 5 mg/5 ml' },
          form: { type: 'string', enum: FORMS },
          dose_amount: { type: 'string', description: 'Arabic, e.g. حبة واحدة, 5 مل. Empty if not written.' },
          times_per_day: { type: 'integer', description: '0 if not written' },
          suggested_times: { type: 'array', items: { type: 'string' }, description: 'HH:MM 24h; only if frequency is written' },
          time_anchors: { type: 'array', items: { type: 'string', enum: ['', 'wake', 'before_breakfast', 'after_breakfast', 'before_lunch', 'after_lunch', 'before_dinner', 'after_dinner', 'bedtime'] }, description: 'Same length as suggested_times. Routine moment when the label/prescription says so (e.g. at bedtime → bedtime, before breakfast → before_breakfast), else empty string' },
          duration_days: { type: 'integer', description: '0 if not written or ongoing' },
          every_hours: { type: 'integer', description: 'If written as «every N hours» (e.g. every 8/12/24/48 hours, or once weekly = 168), N; else 0' },
          total_doses: { type: 'integer', description: 'Total number of doses if stated or computable (e.g. 1 tablet every 24h for 3 days = 3); else 0' },
          with_food: { type: 'string', enum: FOOD },
          instructions_ar: { type: 'string', description: 'Doctor/label usage instructions translated to simple Arabic, empty if none' },
          confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
        },
        required: ['name', 'generic_name', 'strength', 'form', 'dose_amount', 'times_per_day', 'suggested_times', 'time_anchors', 'duration_days', 'every_hours', 'total_doses', 'with_food', 'instructions_ar', 'confidence'],
      },
    },
    note_ar: { type: 'string', description: 'Short Arabic note for the user, e.g. ask for a clearer photo. Empty if none.' },
  },
  required: ['is_medication', 'image_quality', 'meds', 'note_ar'],
};

const SYSTEM = `أنت تقرأ صور علب الأدوية والوصفات الطبية لتطبيق "دوائي".
استخرج فقط ما هو مكتوب أو مطبوع بوضوح في الصورة. لا تخمّن الجرعة أو عدد المرات إذا لم تكن مكتوبة: اترك الحقل فارغًا أو صفرًا.
- الاسم التجاري كما هو مطبوع، والمادة الفعالة بالإنجليزية.
- إذا كانت وصفة فيها أكثر من دواء فأعد كل دواء على حدة (حتى 8 أدوية).
- suggested_times: إذا ذُكر عدد المرات فقط، اقترح أوقاتًا معتادة: مرة=09:00، مرتين=09:00 و21:00، ثلاث=08:00 و14:00 و20:00، أربع=08:00 و12:00 و16:00 و20:00.
- إذا ذُكر وقت مرتبط بالروتين (قبل النوم، عند الاستيقاظ، قبل/بعد الفطور أو الغداء أو العشاء) فضعه في time_anchors بنفس ترتيب الأوقات.
- الأدوية المركبة (حبة واحدة فيها مادتان) دواء واحد، واكتب المادتين في generic_name مفصولتين بفاصلة.
- إذا لم تكن الصورة لدواء فاجعل is_medication=false و meds فارغة.
- إذا كانت الصورة غير واضحة فاذكر ذلك في note_ar بلطف واقترح إعادة التصوير في إضاءة أفضل.
${SAFETY}`;

export default handler(async (req) => {
  allowMethod(req, 'POST');
  checkOrigin(req);
  const { user } = await requireUser(req);
  const b = body<{ image?: string; mime?: string }>(req);
  const mime = ['image/jpeg', 'image/webp', 'image/png'].includes(b.mime || '') ? b.mime! : '';
  const image = typeof b.image === 'string' ? b.image : '';
  if (!mime || !image || image.length > 3_500_000 || !/^[A-Za-z0-9+/=]+$/.test(image.slice(0, 2000))) {
    throw new HttpError(400, 'bad_image');
  }
  await rateLimit(user.id);
  const out = await generateJSON<{ is_medication: boolean; image_quality: string; meds: Record<string, unknown>[]; note_ar: string }>({
    system: SYSTEM,
    parts: [
      { type: 'image', data: image, mime_type: mime },
      { type: 'text', text: 'استخرج معلومات الدواء من هذه الصورة.' },
    ],
    schema,
    thinking: 'minimal',
    budgetMs: 45000,
  });
  // normalise
  const meds = (Array.isArray(out.meds) ? out.meds : []).slice(0, 8).map((m) => ({
    name: String(m.name || '').slice(0, 80),
    generic_name: String(m.generic_name || '').slice(0, 120),
    strength: String(m.strength || '').slice(0, 40),
    form: FORMS.includes(String(m.form)) ? String(m.form) : 'other',
    dose_amount: String(m.dose_amount || '').slice(0, 60),
    times: (Array.isArray(m.suggested_times) ? m.suggested_times : []).map(String).filter((t) => /^([01]\d|2[0-3]):[0-5]\d$/.test(t)).slice(0, 8),
    time_anchors: (Array.isArray(m.time_anchors) ? m.time_anchors : []).map(String).map((a) => (ANCHORS.includes(a) ? a : '')).slice(0, 8),
    duration_days: Math.max(0, Math.min(365, Number(m.duration_days) || 0)),
    interval_hours: [6, 8, 12, 24, 48, 72, 168].includes(Number(m.every_hours)) || (Number(m.every_hours) >= 1 && Number(m.every_hours) <= 720) ? Number(m.every_hours) || 0 : 0,
    total_doses: Math.max(0, Math.min(365, Number(m.total_doses) || 0)),
    with_food: FOOD.includes(String(m.with_food)) ? String(m.with_food) : 'any',
    notes: String(m.instructions_ar || '').slice(0, 300),
    confidence: ['high', 'medium', 'low'].includes(String(m.confidence)) ? String(m.confidence) : 'low',
  })).filter((m) => m.name);
  return { is_medication: !!out.is_medication && meds.length > 0, image_quality: out.image_quality, meds, note_ar: String(out.note_ar || '').slice(0, 300) };
});
