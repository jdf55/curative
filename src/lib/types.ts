export type MedForm = 'tablet' | 'capsule' | 'syrup' | 'injection' | 'drops' | 'inhaler' | 'cream' | 'patch' | 'other';
export type WithFood = 'any' | 'before' | 'after' | 'with' | 'empty';
export type MedColor = 'green' | 'blue' | 'orange' | 'purple' | 'pink' | 'teal' | 'yellow' | 'gray';

export interface Medication {
  id: string;
  user_id: string;
  name: string;
  generic_name: string | null;
  strength: string | null;
  form: MedForm;
  dose_amount: string | null;
  with_food: WithFood;
  times: string[];
  time_anchors: string[];
  schedule_type: 'fixed' | 'interval';
  interval_hours: number | null;
  total_doses: number | null;
  first_dose_at: string | null;
  days_of_week: number[] | null;
  start_date: string;
  end_date: string | null;
  photo_path: string | null;
  color: MedColor;
  notes: string | null;
  active: boolean;
  created_at: string;
  updated_at: string;
  skip_before?: string | null;
}

export type MedInput = Omit<Medication, 'id' | 'user_id' | 'created_at' | 'updated_at' | 'skip_before'>;

export interface DoseLog {
  id: string;
  medication_id: string;
  scheduled_date: string;
  scheduled_time: string;
  status: 'taken' | 'skipped';
  logged_at: string;
}

export interface Profile {
  id: string;
  display_name: string | null;
  text_scale: number;
  high_contrast: boolean;
  theme: 'system' | 'light' | 'dark';
  timezone: string;
  followup_minutes: number;
  onboarded: boolean;
  ai_consent_at: string | null;
  private_notifications: boolean;
  wake_time: string;
  breakfast_time: string;
  lunch_time: string;
  dinner_time: string;
  bed_time: string;
}

export interface Separation { id: string; med_a: string; med_b: string; min_minutes: number; note: string | null }

/** A medication suggestion coming from the AI (photo scan or assistant). */
export interface MedDraft {
  name: string;
  generic_name?: string;
  strength?: string;
  form?: MedForm;
  dose_amount?: string;
  times?: string[];
  time_anchors?: string[];
  interval_hours?: number;
  total_doses?: number;
  duration_days?: number;
  with_food?: WithFood;
  notes?: string;
  confidence?: 'high' | 'medium' | 'low';
}
