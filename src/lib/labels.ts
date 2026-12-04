import type { MedColor, MedForm, WithFood } from './types';

export const FORM_LABEL: Record<MedForm, string> = {
  tablet: 'حبوب', capsule: 'كبسولات', syrup: 'شراب', injection: 'إبرة', drops: 'قطرة',
  inhaler: 'بخاخ', cream: 'كريم/مرهم', patch: 'لصقة', other: 'أخرى',
};

export const FOOD_LABEL: Record<WithFood, string> = {
  any: 'في أي وقت', before: 'قبل الأكل', after: 'بعد الأكل', with: 'مع الأكل', empty: 'على معدة فارغة',
};

export const COLORS: MedColor[] = ['green', 'blue', 'orange', 'purple', 'pink', 'teal', 'yellow', 'gray'];
export const COLOR_LABEL: Record<MedColor, string> = {
  green: 'أخضر', blue: 'أزرق', orange: 'برتقالي', purple: 'بنفسجي', pink: 'وردي', teal: 'فيروزي', yellow: 'أصفر', gray: 'رمادي',
};

export const ANCHOR_LABEL: Record<string, string> = {
  wake: 'عند الاستيقاظ', before_breakfast: 'قبل الفطور', after_breakfast: 'بعد الفطور', before_lunch: 'قبل الغداء',
  after_lunch: 'بعد الغداء', before_dinner: 'قبل العشاء', after_dinner: 'بعد العشاء', bedtime: 'قبل النوم',
};

export const GAP_OPTIONS = [30, 60, 120, 240];
export const INTERVAL_OPTIONS = [6, 8, 12, 24, 48, 72, 168];
export function intervalLabel(h: number) {
  if (h === 168) return 'كل أسبوع';
  if (h % 24 === 0 && h > 24) return `كل ${h / 24} أيام`;
  if (h === 24) return 'كل 24 ساعة';
  return `كل ${h} ساعات`;
}
/** "اليوم 9:40 م" / "غدًا 9:40 م" / "الأحد 9:40 م" */
export function relativeDue(date: string, time: string, today: string) {
  const [y, m, d] = date.split('-').map(Number);
  const [ty, tm, td] = today.split('-').map(Number);
  const diff = Math.round((Date.UTC(y, m - 1, d) - Date.UTC(ty, tm - 1, td)) / 86400000);
  const day = diff === 0 ? 'اليوم' : diff === 1 ? 'غدًا' : diff === -1 ? 'أمس' : DAY_LONG[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
  return `${day} ${formatTime(time)}`;
}
export function gapLabel(min: number) {
  if (min < 60) return `${min} دقيقة`;
  const h = min / 60;
  return h === 1 ? 'ساعة' : h === 2 ? 'ساعتين' : `${h} ساعات`;
}

export const DAY_SHORT = ['أحد', 'إثنين', 'ثلاثاء', 'أربعاء', 'خميس', 'جمعة', 'سبت'];
export const DAY_LONG = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

export const PERIOD_LABEL = { morning: 'الصباح', noon: 'الظهر', evening: 'العصر والمغرب', night: 'الليل' } as const;

/** 21:30 → "9:30 م" */
export function formatTime(t: string): string {
  const [h, m] = t.split(':').map(Number);
  if (Number.isNaN(h)) return t;
  const suffix = h < 12 ? 'ص' : 'م';
  const hh = h % 12 === 0 ? 12 : h % 12;
  return `${hh}:${String(m).padStart(2, '0')} ${suffix}`;
}

export function formatDateLong(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d, 12));
  const greg = new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(dt);
  let hijri = '';
  try {
    hijri = new Intl.DateTimeFormat('ar-SA-u-ca-islamic-umalqura-nu-latn', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(dt);
  } catch { /* older engines */ }
  return hijri ? `${greg} · ${hijri}` : greg;
}

/** Arabic number agreement: countAr(1,'دواء','دواءين','أدوية','دواءً') → «دواء واحد». */
export function countAr(n: number, one: string, two: string, few: string, many: string) {
  if (n === 1) return `${one} واحد${one.endsWith('ة') ? 'ة' : ''}`;
  if (n === 2) return two;
  if (n >= 3 && n <= 10) return `${n} ${few}`;
  return `${n} ${many}`;
}

/** 2026-12-10 → «10 ديسمبر» */
export function formatDateShort(date: string): string {
  const [y, m, d] = date.split('-').map(Number);
  if (!y) return date;
  return new Intl.DateTimeFormat('ar-SA-u-ca-gregory-nu-latn', { day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(y, m - 1, d, 12)));
}

export function greeting(hour: number) {
  if (hour < 5) return 'مساء الخير';
  if (hour < 12) return 'صباح الخير';
  return 'مساء الخير';
}

export function timesSummary(times: string[]): string {
  if (!times.length) return 'بدون تذكير';
  const n = times.length;
  const count = n === 1 ? 'مرة واحدة' : n === 2 ? 'مرتين' : `${n} مرات`;
  return `${count} يوميًا · ${times.map(formatTime).join('، ')}`;
}

export function daysSummary(days: number[] | null): string {
  if (!days || days.length === 0 || days.length === 7) return 'كل يوم';
  return days.slice().sort().map((d) => DAY_SHORT[d]).join('، ');
}

/** Preset times for N doses a day. */
export function presetTimes(n: number): string[] {
  return ({ 1: ['09:00'], 2: ['09:00', '21:00'], 3: ['08:00', '14:00', '20:00'], 4: ['08:00', '12:00', '16:00', '20:00'] } as Record<number, string[]>)[n] || ['09:00'];
}

export const API_ERRORS: Record<string, string> = {
  daily_limit: 'وصلت إلى الحد اليومي للمزايا الذكية. جرّب غدًا، والتذكيرات تعمل كالمعتاد.',
  ai_busy: 'المساعد الذكي مشغول الآن. حاول بعد دقيقة.',
  ai_timeout: 'تأخر الرد. تأكد من الاتصال وحاول مرة أخرى.',
  ai_failed: 'تعذر الحصول على رد من المساعد. حاول مرة أخرى.',
  ai_not_configured: 'المساعد الذكي غير متاح حاليًا.',
  bad_image: 'تعذّر استخدام هذه الصورة. جرّب صورة أخرى.',
  unauthorized: 'انتهت جلستك. سجّل الدخول مرة أخرى.',
  network: 'لا يوجد اتصال بالإنترنت. تأكد من الشبكة وحاول مرة أخرى.',
  no_subscription: 'فعّل التذكيرات أولًا من هذه الصفحة.',
  ai_consent_required: 'فعّل المزايا الذكية أولًا من الإعدادات.',
};
export function errorText(code: string) {
  return API_ERRORS[code] || 'حدث خطأ غير متوقع. حاول مرة أخرى.';
}
