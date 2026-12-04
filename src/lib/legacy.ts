import type { MedInput } from './types';
import { addDays } from '../../shared/schedule';

/** Reads data saved by the old single-page version of Dawai (localStorage key dawai_v5). */
export function readLegacy(today: string): Partial<MedInput>[] {
  try {
    const raw = JSON.parse(localStorage.getItem('dawai_v5') || 'null') as { meds?: { name?: string; total?: number; dosage?: string; note?: string; time?: string; days?: Record<string, boolean> }[] } | null;
    if (!raw?.meds?.length) return [];
    return raw.meds.flatMap((m) => {
      const name = String(m.name || '').trim().slice(0, 80);
      if (!name) return [];
      const taken = Object.values(m.days || {}).filter(Boolean).length;
      const remaining = Math.max(0, Number(m.total || 0) - taken);
      if (!remaining) return [];
      return [{
        name,
        dose_amount: String(m.dosage || '').slice(0, 60) || null,
        notes: String(m.note || '').slice(0, 300) || null,
        times: m.time && /^([01]\d|2[0-3]):[0-5]\d$/.test(m.time) ? [m.time] : ['09:00'],
        start_date: today,
        end_date: addDays(today, remaining - 1),
      }];
    });
  } catch { return []; }
}

export function clearLegacy() {
  try { localStorage.removeItem('dawai_v5'); } catch { /* ignore */ }
}
