import { useState, useEffect } from 'react';
import { Users, UtensilsCrossed } from 'lucide-react';
import { useAsync } from '../../lib/hooks';
import { useAuth } from '../access/useAuth';
import { useBuilding } from '../access/useBuilding';
import { Tabs } from '../../components/ui';
import { BuildingPicker } from '../../components/BuildingPicker';
import { SectionPromoBanner } from '../../components/SectionPromoBanner';
import { getMealTimings } from './api';
import type { MealTimings } from './types';
import { MealReviews } from './components/MealReviews';
import { MealTimingsBar } from './components/MealTimingsBar';
import { WeekPlanner } from './components/WeekPlanner';
import { TodayHeadcountModal } from './components/TodayHeadcountModal';

export default function Food() {
  const { staff, access } = useAuth();
  const { buildingId, building } = useBuilding();
  const tenantId = staff?.tenant_id || access?.owned_tenant?.tenant_id || building?.tenant_id || '';
  const canEditTimings = staff?.role === 'owner' || Boolean(access?.owned_tenant);
  const timings = useAsync(() => (tenantId ? getMealTimings(tenantId) : Promise.resolve(null)), [tenantId]);
  const [previewTimings, setPreviewTimings] = useState<MealTimings | null>(null);
  const effectiveTimings = previewTimings ?? timings.data ?? null;
  const [tab, setTab] = useState<'week' | 'reviews'>('week');
  const [headcountOpen, setHeadcountOpen] = useState(false);

  useEffect(() => {
    if (window.location.hash === '#headcount' || window.location.hash === '#today') {
      setHeadcountOpen(true);
    }
  }, []);

  return (
    <>
      <SectionPromoBanner
        fromTop
        eyebrow="NUTRITION & DINING"
        title="Wholesome Daily Meals, Delighted Residents."
        subtitle="Plan breakfast, lunch, and dinner menus with live resident headcounts and rating feedback."
        imageSrc="/owner-assets/food-hero.jpg"
        controls={<BuildingPicker />}
        primaryAction={{
          label: tab === 'week' ? 'Weekly Menu Planner' : 'Plan Weekly Menu',
          onClick: () => setTab('week'),
          icon: UtensilsCrossed,
        }}
        secondaryAction={{
          label: 'Headcount Summary',
          onClick: () => setHeadcountOpen(true),
          icon: Users,
        }}
      />

      <Tabs
        value={tab}
        onChange={setTab}
        tabs={[
          { id: 'week', label: 'Weekly menu planner' },
          { id: 'reviews', label: 'Reviews & ratings' },
        ]}
      />
      {tenantId && tab === 'week' && (
        <MealTimingsBar
          tenantId={tenantId}
          timings={timings.data ?? null}
          canEdit={canEditTimings}
          onPreviewChange={setPreviewTimings}
          onSaved={() => {
            setPreviewTimings(null);
            timings.reload();
          }}
        />
      )}

      {buildingId &&
        (tab === 'week' ? (
          <WeekPlanner buildingId={buildingId} timings={effectiveTimings} />
        ) : (
          <MealReviews buildingId={buildingId} />
        ))}

      {buildingId && (
        <TodayHeadcountModal
          open={headcountOpen}
          onClose={() => setHeadcountOpen(false)}
          buildingId={buildingId}
        />
      )}
    </>
  );
}
