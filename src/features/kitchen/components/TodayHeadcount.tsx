/** Per-meal expected headcount for a date and the list of residents not eating the selected meal. */
import { useMemo, useState } from 'react';
import { ChevronLeft, ChevronRight, Star, Utensils } from 'lucide-react';
import { useAsync } from '../../../lib/hooks';
import { addDays, isoDate } from '../../../lib/format';
import { cx } from '../../../lib/cx';
import { Async, Button, Card, Empty, Input, Table, Td } from '../../../components/ui';
import { getMealCounts, listMealReviews } from '../api';
import { ALL_MEALS } from '../meals';
import type { MealType } from '../types';

function getInitialMeal(): MealType {
  const h = new Date().getHours();
  if (h < 11) return 'breakfast';
  if (h < 16) return 'lunch';
  return 'dinner';
}

export function TodayHeadcount({
  buildingId,
  hideBreakdown = false,
}: {
  buildingId: string;
  hideBreakdown?: boolean;
}) {
  const [date, setDate] = useState(isoDate());
  const st = useAsync(() => getMealCounts(buildingId, date), [buildingId, date]);
  const [meal, setMeal] = useState<MealType>(getInitialMeal);

  // Fetch reviews to calculate average rating per meal
  const reviewsSt = useAsync(
    () => (buildingId ? listMealReviews(buildingId, addDays(isoDate(), -90)) : Promise.resolve([])),
    [buildingId],
  );

  const ratingsByMeal = useMemo(() => {
    const reviews = reviewsSt.data ?? [];
    const map: Record<MealType, { avg: number; count: number }> = {
      breakfast: { avg: 0, count: 0 },
      lunch: { avg: 0, count: 0 },
      snacks: { avg: 0, count: 0 },
      dinner: { avg: 0, count: 0 },
    };
    for (const m of ['breakfast', 'lunch', 'dinner'] as MealType[]) {
      const list = reviews.filter((r) => r.meal_menus?.meal_type === m);
      if (list.length > 0) {
        const sum = list.reduce((acc, r) => acc + (r.rating || 0), 0);
        map[m] = {
          avg: Math.round((sum / list.length) * 10) / 10,
          count: list.length,
        };
      }
    }
    return map;
  }, [reviewsSt.data]);

  const isToday = date === isoDate();

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1.5">
          <Button variant="secondary" size="sm" onClick={() => setDate(addDays(date, -1))} aria-label="Previous day">
            <ChevronLeft className="size-4" />
          </Button>
          <Input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="w-40 sm:w-44 text-xs font-medium"
            aria-label="Date"
          />
          <Button variant="secondary" size="sm" onClick={() => setDate(addDays(date, 1))} aria-label="Next day">
            <ChevronRight className="size-4" />
          </Button>
          {!isToday && (
            <Button variant="ghost" size="sm" onClick={() => setDate(isoDate())} className="text-xs font-semibold">
              Today
            </Button>
          )}
        </div>
      </div>
      <Async state={st}>
        {(s) => {
          const sel = s.meals.find((m) => m.meal_type === meal) || s.meals[0];
          return (
            <>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                {s.meals.map((m) => {
                  const meta = ALL_MEALS.find((x) => x.id === m.meal_type)!;
                  const expected = s.total_residents - m.not_eating;
                  const isSelected = meal === m.meal_type;
                  const rating = ratingsByMeal[m.meal_type] || { avg: 0, count: 0 };

                  return (
                    <button
                      key={m.meal_type}
                      onClick={() => setMeal(m.meal_type)}
                      aria-pressed={isSelected}
                      className={cx(
                        'text-left rounded-xl border bg-white p-4 cursor-pointer transition-all duration-150 flex flex-col justify-between',
                        isSelected
                          ? 'border-[#343B2B] ring-2 ring-[#343B2B]/15 bg-[#FAF8F5] shadow-xs'
                          : 'border-[#ECE5DA] hover:border-[#DED6CB] hover:bg-[#FAF8F5]/50',
                      )}
                    >
                      <div>
                        {/* Header: Meal name + Average Rating */}
                        <div className="flex items-center justify-between text-[13px] pb-2 border-b border-[#ECE5DA]/70">
                          <div className="flex items-center gap-2 font-medium">
                            <meta.icon
                              className={cx('size-4', isSelected ? 'text-[#343B2B]' : 'text-[#77736B]')}
                              aria-hidden
                            />
                            <span className={isSelected ? 'text-[#30271F] font-bold' : 'font-semibold text-[#4A453E]'}>
                              {meta.label}
                            </span>
                          </div>
                          <div>
                            {rating.count > 0 ? (
                              <span
                                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FDF5E8] border border-[#F0DFBE] text-[#8C5D1E] text-xs font-bold shadow-2xs"
                                title={`Average rating: ${rating.avg.toFixed(1)} based on ${rating.count} reviews`}
                              >
                                <Star className="size-3 fill-[#F59E0B] text-[#D97706]" aria-hidden />
                                <span>{rating.avg.toFixed(1)}</span>
                                <span className="text-[10px] text-[#8C5D1E]/70 font-medium">({rating.count})</span>
                              </span>
                            ) : (
                              <span className="inline-flex items-center gap-1 text-[11px] text-[#A8A29E] font-medium">
                                <Star className="size-3 text-[#DED6CB]" aria-hidden />
                                <span>No ratings</span>
                              </span>
                            )}
                          </div>
                        </div>

                        {/* Headcount Stat & Serving Hours */}
                        <div className="mt-3 flex items-baseline justify-between">
                          <div>
                            <p className="text-3xl font-extrabold tabular text-[#30271F] leading-none">{expected}</p>
                            <p className="text-[12px] text-[#77736B] mt-1">
                              expected of {s.total_residents} ·{' '}
                              {m.not_eating > 0 ? (
                                <span className="text-[#B9674B] font-semibold">{m.not_eating} not eating</span>
                              ) : (
                                <span className="text-[#2F6B27] font-medium">all eating</span>
                              )}
                            </p>
                          </div>
                          <span className="text-[11px] text-[#77736B] tabular font-medium bg-[#F5F0E8] px-2 py-0.5 rounded-md border border-[#ECE5DA]">
                            {meta.start} – {meta.end}
                          </span>
                        </div>

                        {/* Today's Menu Section */}
                        <div className="mt-3.5 pt-3 border-t border-[#ECE5DA]/80">
                          <div className="flex items-center justify-between mb-1">
                            <span className="text-[10.5px] font-bold uppercase tracking-wider text-[#77736B] flex items-center gap-1">
                              <Utensils className="size-3 text-[#343B2B]" aria-hidden />
                              Today's Menu
                            </span>
                            {m.menu?.id && (
                              <span className="text-[10px] font-semibold text-[#2F6B27] bg-[#EAF3E4] px-1.5 py-0.5 rounded">
                                Scheduled
                              </span>
                            )}
                          </div>
                          <p className="text-[13px] font-medium text-[#30271F] line-clamp-2 leading-snug">
                            {m.menu?.items ? (
                              m.menu.items
                            ) : (
                              <span className="text-[#A8A29E] italic font-normal">No menu set for today</span>
                            )}
                          </p>
                        </div>
                      </div>

                      {m.report && (
                        <p className="text-[11.5px] text-[#2F6B27] font-medium mt-2 pt-2 border-t border-[#ECE5DA]/60">
                          Kitchen recorded {m.report.actual ?? '—'} served
                        </p>
                      )}
                    </button>
                  );
                })}
              </div>
              {!hideBreakdown && (
                <Card
                  title={`Not eating — ${ALL_MEALS.find((x) => x.id === (sel?.meal_type || meal))?.label || 'Meal'} (${sel?.unavailable?.length ?? 0})`}
                >
                  {!sel || sel.unavailable.length === 0 ? (
                    <Empty title="Everyone is eating">Residents only respond when they will skip a meal.</Empty>
                  ) : (
                    <Table head={['#', 'Name', 'Room / Bed', 'Marked at']}>
                      {sel.unavailable.map((u, i) => (
                        <tr key={u.name + i}>
                          <Td>{i + 1}</Td>
                          <Td className="font-medium text-[#30271F]">{u.name}</Td>
                          <Td>{u.room} / {u.bed}</Td>
                          <Td className="text-muted">
                            {new Date(u.marked_at).toLocaleString('en-IN', {
                              day: '2-digit',
                              month: 'short',
                              hour: 'numeric',
                              minute: '2-digit',
                            })}
                          </Td>
                        </tr>
                      ))}
                    </Table>
                  )}
                </Card>
              )}
            </>
          );
        }}
      </Async>
    </div>
  );
}
