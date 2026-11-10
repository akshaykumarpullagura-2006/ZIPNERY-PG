import { useState, useEffect } from 'react';
import { Users, UtensilsCrossed } from 'lucide-react';
import { useBuilding } from '../access/useBuilding';
import { Tabs } from '../../components/ui';
import { BuildingPicker } from '../../components/BuildingPicker';
import { SectionPromoBanner } from '../../components/SectionPromoBanner';
import { MealReviews } from './components/MealReviews';
import { WeekPlanner } from './components/WeekPlanner';
import { TodayHeadcountModal } from './components/TodayHeadcountModal';

export default function Food() {
  const { buildingId } = useBuilding();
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
      {buildingId &&
        (tab === 'week' ? (
          <WeekPlanner buildingId={buildingId} />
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
