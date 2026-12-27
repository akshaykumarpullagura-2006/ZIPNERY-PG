/**
 * Top bar on the Food Menu page where the owner configures serving timings for
 * Breakfast, Lunch, Dinner, and optionally enables Snacks with its own timing.
 */
import { useEffect, useState } from 'react';
import { Clock, Coffee, Moon, Sun, Sunrise } from 'lucide-react';
import { useMutation } from '../../../lib/hooks';
import { Button, Card, ErrorBanner, Input, Toast } from '../../../components/ui';
import { saveMealTimings } from '../api';
import { DEFAULT_MEAL_TIMINGS } from '../meals';
import type { MealTimings } from '../types';

const hhmm = (v?: string | null, fallback = '00:00') => (v ? v.slice(0, 5) : fallback);

export function MealTimingsBar({
  tenantId,
  timings,
  canEdit,
  onSaved,
  onPreviewChange,
}: {
  tenantId: string;
  timings: MealTimings | null;
  canEdit: boolean;
  onSaved: () => void;
  onPreviewChange?: (t: MealTimings) => void;
}) {
  const [form, setForm] = useState<MealTimings>(DEFAULT_MEAL_TIMINGS);
  const [toast, setToast] = useState<string | null>(null);

  useEffect(() => {
    if (!timings) return;
    setForm({
      breakfast_start: hhmm(timings.breakfast_start, '07:00'),
      breakfast_end: hhmm(timings.breakfast_end, '09:00'),
      lunch_start: hhmm(timings.lunch_start, '12:00'),
      lunch_end: hhmm(timings.lunch_end, '14:00'),
      snacks_enabled: Boolean(timings.snacks_enabled),
      snacks_start: hhmm(timings.snacks_start, '16:30'),
      snacks_end: hhmm(timings.snacks_end, '18:00'),
      dinner_start: hhmm(timings.dinner_start, '19:00'),
      dinner_end: hhmm(timings.dinner_end, '21:00'),
    });
  }, [timings]);

  const m = useMutation((next: MealTimings) => saveMealTimings(tenantId, next));

  const save = async () => {
    if (await m.run(form)) {
      setToast('Meal timings saved');
      onSaved();
    }
  };

  const toggleSnacks = async (checked: boolean) => {
    const next = { ...form, snacks_enabled: checked };
    setForm(next);
    onPreviewChange?.(next);
    if (canEdit && (await m.run(next))) {
      setToast(checked ? 'Snacks enabled — you can now add Snacks menus below' : 'Snacks disabled');
      onSaved();
    }
  };

  const slots: {
    key: 'breakfast' | 'lunch' | 'dinner';
    label: string;
    icon: typeof Sunrise;
    startKey: keyof MealTimings;
    endKey: keyof MealTimings;
  }[] = [
    { key: 'breakfast', label: 'Breakfast', icon: Sunrise, startKey: 'breakfast_start', endKey: 'breakfast_end' },
    { key: 'lunch', label: 'Lunch', icon: Sun, startKey: 'lunch_start', endKey: 'lunch_end' },
    { key: 'dinner', label: 'Dinner', icon: Moon, startKey: 'dinner_start', endKey: 'dinner_end' },
  ];

  return (
    <Card
      title="Meal serving timings"
      action={
        <div className="flex items-center gap-3 flex-wrap">
          <label className="inline-flex items-center gap-2 text-[13px] font-medium text-ink cursor-pointer select-none">
            <input
              type="checkbox"
              disabled={!canEdit || m.busy}
              checked={form.snacks_enabled}
              onChange={(e) => toggleSnacks(e.target.checked)}
              className="size-4 accent-[#343B2B] rounded cursor-pointer"
            />
            <Coffee className="size-4 text-muted" aria-hidden />
            <span>Include Snacks (optional)</span>
          </label>
          {canEdit && (
            <Button size="sm" busy={m.busy} onClick={save}>
              <Clock className="size-3.5" aria-hidden />
              Save timings
            </Button>
          )}
        </div>
      }
      className="mb-4"
    >
      <p className="text-[12.5px] text-muted -mt-2 mb-3">
        Resident portal automatically advances the Today's Menu carousel based on these timings.
      </p>
      <ErrorBanner error={m.error} />
      <div className={`grid grid-cols-1 sm:grid-cols-2 ${form.snacks_enabled ? 'lg:grid-cols-4' : 'lg:grid-cols-3'} gap-3`}>
        {slots.map(({ key, label, icon: Icon, startKey, endKey }) => (
          <div key={key} className="rounded-xl border border-line bg-subtle/40 p-3 space-y-2">
            <div className="flex items-center gap-2 text-[13px] font-semibold text-ink">
              <Icon className="size-4 text-brand-600" aria-hidden />
              <span>{label}</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className="text-[11px] text-muted">
                From
                <Input
                  type="time"
                  disabled={!canEdit}
                  value={String(form[startKey])}
                  onChange={(e) => setForm({ ...form, [startKey]: e.target.value })}
                  className="mt-0.5 h-8 text-[12.5px]"
                />
              </label>
              <label className="text-[11px] text-muted">
                Until
                <Input
                  type="time"
                  disabled={!canEdit}
                  value={String(form[endKey])}
                  onChange={(e) => setForm({ ...form, [endKey]: e.target.value })}
                  className="mt-0.5 h-8 text-[12.5px]"
                />
              </label>
            </div>
          </div>
        ))}

        {form.snacks_enabled && (
          <div className="rounded-xl border border-brand-200 bg-brand-50/40 p-3 space-y-2">
            <div className="flex items-center gap-2 text-[13px] font-semibold text-ink">
              <Coffee className="size-4 text-brand-600" aria-hidden />
              <span>Snacks</span>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <label className="text-[11px] text-muted">
                From
                <Input
                  type="time"
                  disabled={!canEdit}
                  value={form.snacks_start}
                  onChange={(e) => setForm({ ...form, snacks_start: e.target.value })}
                  className="mt-0.5 h-8 text-[12.5px]"
                />
              </label>
              <label className="text-[11px] text-muted">
                Until
                <Input
                  type="time"
                  disabled={!canEdit}
                  value={form.snacks_end}
                  onChange={(e) => setForm({ ...form, snacks_end: e.target.value })}
                  className="mt-0.5 h-8 text-[12.5px]"
                />
              </label>
            </div>
          </div>
        )}
      </div>
      <Toast message={toast} onDone={() => setToast(null)} />
    </Card>
  );
}
