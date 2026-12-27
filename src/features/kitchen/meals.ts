import { Coffee, Moon, Sun, Sunrise, type LucideIcon } from 'lucide-react';
import { addDays } from '../../lib/format';
import type { MealTimings, MealType } from './types';

export interface MealMeta {
  id: MealType;
  label: string;
  icon: LucideIcon;
  start: string;
  end: string;
}

/** The three default daily meals with their default serving window (HH:MM). */
export const MEALS: MealMeta[] = [
  { id: 'breakfast', label: 'Breakfast', icon: Sunrise, start: '07:00', end: '09:00' },
  { id: 'lunch', label: 'Lunch', icon: Sun, start: '12:00', end: '14:00' },
  { id: 'dinner', label: 'Dinner', icon: Moon, start: '19:00', end: '21:00' },
];

export const ALL_MEALS: MealMeta[] = [
  { id: 'breakfast', label: 'Breakfast', icon: Sunrise, start: '07:00', end: '09:00' },
  { id: 'lunch', label: 'Lunch', icon: Sun, start: '12:00', end: '14:00' },
  { id: 'snacks', label: 'Snacks', icon: Coffee, start: '16:30', end: '18:00' },
  { id: 'dinner', label: 'Dinner', icon: Moon, start: '19:00', end: '21:00' },
];

export const DEFAULT_MEAL_TIMINGS: MealTimings = {
  breakfast_start: '07:00',
  breakfast_end: '09:00',
  lunch_start: '12:00',
  lunch_end: '14:00',
  snacks_enabled: false,
  snacks_start: '16:30',
  snacks_end: '18:00',
  dinner_start: '19:00',
  dinner_end: '21:00',
};

const hhmm = (t?: string | null, fallback = '00:00') => (t ? t.slice(0, 5) : fallback);

/** Returns active meals in chronological order, applying owner-configured timings and optional snacks. */
export function getActiveMeals(timings?: MealTimings | null): MealMeta[] {
  const t = timings ?? DEFAULT_MEAL_TIMINGS;
  const list: MealMeta[] = [
    { id: 'breakfast', label: 'Breakfast', icon: Sunrise, start: hhmm(t.breakfast_start, '07:00'), end: hhmm(t.breakfast_end, '09:00') },
    { id: 'lunch', label: 'Lunch', icon: Sun, start: hhmm(t.lunch_start, '12:00'), end: hhmm(t.lunch_end, '14:00') },
    ...(t.snacks_enabled
      ? [{ id: 'snacks' as const, label: 'Snacks', icon: Coffee, start: hhmm(t.snacks_start, '16:30'), end: hhmm(t.snacks_end, '18:00') }]
      : []),
    { id: 'dinner', label: 'Dinner', icon: Moon, start: hhmm(t.dinner_start, '19:00'), end: hhmm(t.dinner_end, '21:00') },
  ];
  return list.sort((a, b) => a.start.localeCompare(b.start));
}

/**
 * Picks the meal currently being served or next up today based on each meal's end time.
 * E.g., if breakfast is 07:00–10:00, returns breakfast until 10:00, then automatically moves to lunch.
 */
export function currentMealIndex(
  meals: MealMeta[],
  menus: { meal_type: string; serving_end: string | null }[] = [],
  nowHHMM = new Date().toTimeString().slice(0, 5),
): number {
  const idx = meals.findIndex((m) => {
    const item = menus.find((x) => x.meal_type === m.id);
    const end = hhmm(item?.serving_end, m.end);
    return end > nowHHMM;
  });
  return idx === -1 ? 0 : idx;
}

/** Monday of the week containing `d` (YYYY-MM-DD). */
export const monday = (d: string) => {
  const x = new Date(d + 'T00:00:00');
  const off = (x.getDay() + 6) % 7;
  return addDays(d, -off);
};
