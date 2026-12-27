/**
 * Chef home: greeting, date, residents on the mess plan, today's three meals (tap to record usage),
 * and what is currently issued to the kitchen.
 * Redesigned with the ZIPNARY Enterprise design system (Warm Ivory, Porcelain White, Deep Olive).
 */
import { useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { CalendarDays, ChevronDown, ChevronRight, Star, Users, UtensilsCrossed } from 'lucide-react';
import { useAsync } from '../../../lib/hooks';
import { cx } from '../../../lib/cx';
import { addDays, fmtTime, isoDate, num } from '../../../lib/format';
import { useBuilding } from '../../access/useBuilding';
import { Async, Badge, Empty } from '../../../components/ui';
import { BuildingPicker } from '../../../components/BuildingPicker';
import { SectionPromoBanner } from '../../../components/SectionPromoBanner';
import { getMealCounts, listMealReviews, listMenus } from '../api';
import { ALL_MEALS } from '../meals';
import type { MealCount, MealType, Menu } from '../types';
import { useStock } from '../useStock';
import { ItemAvatar } from './ui/ItemAvatar';
import { KitchenBrandHeader } from './ui/KitchenHeaders';
import { KitchenSideMenu } from './ui/KitchenSideMenu';
import { useKitchenBase } from './useKitchenBase';

const MEAL_TONE: Record<string, string> = {
  breakfast: 'bg-[#FEF6E9] text-[#B45309] border border-[#FDE68A]',
  lunch: 'bg-[#FDF1EC] text-[#B9674B] border border-[#F3D7CC]',
  dinner: 'bg-[#EBF0E6] text-[#343B2B] border border-[#CAD7BF]',
};

/** "Mon, 06 May 2026" */
const longDate = (d: string) => {
  const x = new Date(d + 'T00:00:00');
  return `${x.toLocaleDateString('en-IN', { weekday: 'short' })}, ${x.toLocaleDateString('en-IN', { day: '2-digit', month: 'short', year: 'numeric' })}`;
};

export function KitchenHome({ name }: { name: string }) {
  const { buildingId, building } = useBuilding();
  const nav = useNavigate();
  const base = useKitchenBase();
  const [menuOpen, setMenuOpen] = useState(false);
  const [date, setDate] = useState(isoDate());
  const sum = useAsync(
    () => (buildingId ? getMealCounts(buildingId, date) : Promise.resolve(null as MealCount | null)),
    [buildingId, date],
  );
  const menus = useAsync(() => (buildingId ? listMenus(buildingId, date, date) : Promise.resolve([] as Menu[])), [buildingId, date]);
  const stock = useStock(buildingId);

  // Fetch reviews to calculate average rating per meal and overall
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
        const total = list.reduce((acc, r) => acc + (r.rating || 0), 0);
        map[m] = {
          avg: Math.round((total / list.length) * 10) / 10,
          count: list.length,
        };
      }
    }
    return map;
  }, [reviewsSt.data]);

  const overallAvg = useMemo(() => {
    const reviews = reviewsSt.data ?? [];
    if (!reviews.length) return 0;
    const total = reviews.reduce((acc, r) => acc + (r.rating || 0), 0);
    return Math.round((total / reviews.length) * 10) / 10;
  }, [reviewsSt.data]);

  const hour = new Date().getHours();
  const greet = hour < 12 ? 'Good Morning' : hour < 17 ? 'Good Afternoon' : 'Good Evening';
  const kitchenStock = (stock.data ?? []).filter((s) => Number(s.kitchen_qty) > 0);

  return (
    <>
      <KitchenBrandHeader name={name} onMenu={() => setMenuOpen(true)} />
      <KitchenSideMenu name={name} open={menuOpen} onClose={() => setMenuOpen(false)} />

      {/* Hero Photographic Banner with signature pill button */}
      <SectionPromoBanner
        fromTop
        className="!-mt-4 sm:!-mt-4 lg:!-mt-4"
        eyebrow="CULINARY & MESS OPERATIONS"
        title="Wholesome Meals, Delighted Residents."
        subtitle={
          building
            ? `${greet}! Live meal headcounts, daily cooking plans, and inventory tracking for ${building.name}.`
            : `${greet}! Live meal headcounts, daily cooking plans, and kitchen inventory tracking.`
        }
        imageSrc="/owner-assets/food-hero.jpg"
        statsBadge={sum.data?.total_residents ? `${sum.data.total_residents} Residents on Mess` : undefined}
        primaryAction={{
          label: "Today's Cooking",
          onClick: () => nav(`${base}/cooking`),
          icon: UtensilsCrossed,
        }}
        secondaryAction={{
          label: 'Weekly Menu',
          onClick: () => nav(`${base}/menu`),
          icon: CalendarDays,
        }}
      />

      <div className="flex flex-col sm:flex-row gap-2.5">
        <label className="relative flex-1 flex items-center gap-3 bg-[#FFFEFC] border border-[#DED6CB] rounded-2xl h-12 px-4 cursor-pointer shadow-2xs hover:border-[#343B2B]/40 transition-colors">
          <CalendarDays className="size-4.5 text-[#77736B]" aria-hidden />
          <span className="flex-1 text-[14.5px] font-semibold text-[#30271F]">{longDate(date)}</span>
          <ChevronDown className="size-4 text-[#77736B]" aria-hidden />
          <input
            type="date"
            aria-label="Date"
            value={date}
            onChange={(e) => e.target.value && setDate(e.target.value)}
            className="absolute inset-0 opacity-0 cursor-pointer"
          />
        </label>
        <BuildingPicker />
      </div>

      <Async state={sum} rows={4}>
        {(s) =>
          !s ? (
            <Empty title="No building assigned" />
          ) : (
            <>
              {/* Overview Stat Cards: Headcount & Food Rating */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <section className="rounded-2xl bg-[#FFFEFC] border border-[#DED6CB] p-4 flex items-center gap-3.5 shadow-2xs">
                  <div className="size-11 rounded-xl bg-[#EBF0E6] text-[#343B2B] flex items-center justify-center shrink-0">
                    <Users className="size-5 text-[#343B2B]" aria-hidden />
                  </div>
                  <div className="flex-1 min-w-0">
                    <p className="text-[11px] font-bold uppercase tracking-wider text-[#77736B]">Mess Headcount</p>
                    <p className="text-2xl font-bold text-[#30271F] tabular leading-tight">{s.total_residents}</p>
                    <p className="text-[11.5px] text-[#77736B] truncate">Enrolled residents on mess plan</p>
                  </div>
                </section>

                <button
                  type="button"
                  onClick={() => nav(`${base}/reviews`)}
                  className="rounded-2xl bg-[#FFFEFC] border border-[#DED6CB] hover:border-[#343B2B]/40 p-4 flex items-center gap-3.5 shadow-2xs transition-all text-left cursor-pointer group"
                >
                  <div className="size-11 rounded-xl bg-[#FDF5E8] text-[#8C5D1E] flex items-center justify-center shrink-0">
                    <Star className="size-5 fill-[#F59E0B] text-[#D97706]" aria-hidden />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center justify-between">
                      <p className="text-[11px] font-bold uppercase tracking-wider text-[#77736B]">Food Rating</p>
                      <ChevronRight className="size-4 text-[#77736B] group-hover:text-[#343B2B] group-hover:translate-x-0.5 transition-all" />
                    </div>
                    <p className="text-2xl font-bold text-[#30271F] tabular leading-tight">
                      {overallAvg > 0 ? `${overallAvg} ★` : '—'}
                    </p>
                    <p className="text-[11.5px] text-[#77736B] truncate">
                      {reviewsSt.data?.length ? `${reviewsSt.data.length} resident reviews · View all` : 'No reviews yet'}
                    </p>
                  </div>
                </button>
              </div>

              {/* Today's Menu list */}
              <section>
                <div className="flex items-center justify-between mb-3">
                  <div>
                    <h2 className="text-[17px] font-bold text-[#30271F]">Today’s Menu & Headcount</h2>
                    <p className="text-[12px] text-[#77736B]">Live expected eating counts, menus, and ratings</p>
                  </div>
                  <button
                    onClick={() => nav(`${base}/menu`)}
                    className="text-[13px] font-semibold text-[#343B2B] hover:underline cursor-pointer"
                  >
                    View Week →
                  </button>
                </div>
                <ul className="space-y-3">
                  {s.meals.map((m) => {
                    const meta = ALL_MEALS.find((x) => x.id === m.meal_type)!;
                    const menu = (menus.data ?? []).find((x) => x.meal_type === m.meal_type);
                    const recorded = !!m.report;
                    const canRecord = !recorded && date <= isoDate();
                    const expected = s.total_residents - m.not_eating;
                    const rating = ratingsByMeal[m.meal_type] || { avg: 0, count: 0 };

                    return (
                      <li key={m.meal_type}>
                        <button
                          onClick={() => nav(recorded ? `${base}/history` : canRecord ? `${base}/record/${date}/${m.meal_type}` : `${base}/menu`)}
                          className="w-full text-left bg-[#FFFEFC] border border-[#DED6CB] hover:border-[#343B2B]/40 rounded-2xl p-4 flex items-start gap-3.5 cursor-pointer shadow-2xs transition-all hover:translate-y-[-1px] group"
                        >
                          <span className={cx('size-[56px] rounded-xl grid place-items-center shrink-0 shadow-2xs mt-0.5', MEAL_TONE[m.meal_type])}>
                            <meta.icon className="size-6" aria-hidden />
                          </span>
                          <span className="flex-1 min-w-0">
                            {/* Meal name + Rating badge + Status badge */}
                            <span className="flex items-center justify-between gap-2">
                              <span className="flex items-center gap-2">
                                <span className="font-bold text-[15.5px] text-[#30271F]">{meta.label}</span>
                                {rating.count > 0 ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#FDF5E8] border border-[#F0DFBE] text-[#8C5D1E] text-xs font-bold">
                                    <Star className="size-3 fill-[#F59E0B] text-[#D97706]" aria-hidden />
                                    <span>{rating.avg.toFixed(1)}</span>
                                    <span className="text-[10px] text-[#8C5D1E]/70 font-normal">({rating.count})</span>
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 text-[11px] text-[#A8A29E] font-medium">
                                    <Star className="size-3 text-[#DED6CB]" aria-hidden />
                                    <span>No ratings</span>
                                  </span>
                                )}
                              </span>
                              {recorded ? <Badge status="completed">Recorded</Badge> : <Badge status="pending" />}
                            </span>

                            {/* Headcount breakdown */}
                            <span className="flex flex-wrap items-center gap-1.5 text-[12px] text-[#77736B] mt-1">
                              <strong className="text-[#30271F] font-semibold">{expected} eating</strong>
                              <span>·</span>
                              {m.not_eating > 0 ? (
                                <span className="text-[#B9674B] font-semibold">{m.not_eating} skipping</span>
                              ) : (
                                <span className="text-[#2F6B27] font-medium">all eating</span>
                              )}
                              <span>·</span>
                              <span className="tabular">{fmtTime(menu?.serving_start ?? meta.start)} – {fmtTime(menu?.serving_end ?? meta.end)}</span>
                            </span>

                            {/* Menu items */}
                            <span className="block text-[13px] text-[#30271F] font-medium mt-1.5 line-clamp-2 leading-snug">
                              {m.menu?.items ? (
                                <span>
                                  <strong className="text-[#77736B] text-[11px] uppercase tracking-wide mr-1 font-semibold">Menu:</strong>
                                  {m.menu.items}
                                </span>
                              ) : (
                                <span className="text-[#A8A29E] italic font-normal">No menu planned for today</span>
                              )}
                            </span>
                          </span>
                          <ChevronRight className="size-5 text-[#77736B] group-hover:text-[#343B2B] group-hover:translate-x-0.5 transition-all shrink-0 mt-3" aria-hidden />
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </section>
            </>
          )
        }
      </Async>

      {/* Kitchen Stock */}
      <section>
        <div className="flex items-center justify-between mb-3">
          <div>
            <h2 className="text-[17px] font-bold text-[#30271F]">Kitchen Stock</h2>
            <p className="text-[12px] text-[#77736B]">Available pantry ingredients</p>
          </div>
          <button
            onClick={() => nav(`${base}/stock`)}
            className="text-[13px] font-semibold text-[#343B2B] hover:underline cursor-pointer"
          >
            View All →
          </button>
        </div>
        <Async state={stock}>
          {() =>
            kitchenStock.length === 0 ? (
              <div className="bg-[#FFFEFC] border border-[#DED6CB] rounded-2xl p-6 text-center shadow-2xs">
                <p className="text-[13px] text-[#77736B]">No ingredients currently issued to the kitchen pantry.</p>
              </div>
            ) : (
              <div className="flex gap-3 overflow-x-auto -mx-4 px-4 pb-1">
                {kitchenStock.map((s) => (
                  <div key={s.item_id} className="w-[104px] shrink-0 bg-[#FFFEFC] border border-[#DED6CB] rounded-2xl p-3 shadow-2xs flex flex-col items-center text-center">
                    <ItemAvatar name={s.name} category={s.category} size={44} />
                    <p className="text-[12px] font-semibold text-[#30271F] mt-2 truncate w-full">{s.name}</p>
                    <p className="text-[11.5px] font-bold text-[#343B2B] tabular mt-0.5">
                      {num(s.kitchen_qty, 3)} {s.base_unit}
                    </p>
                  </div>
                ))}
              </div>
            )
          }
        </Async>
      </section>
    </>
  );
}
