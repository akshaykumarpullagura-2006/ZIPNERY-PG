import { useBuilding } from '../../access/useBuilding';
import { KitchenTopBar } from './ui/KitchenHeaders';
import { MealReviews } from '../components/MealReviews';
import { Empty } from '../../../components/ui';

export function KitchenReviews() {
  const { buildingId } = useBuilding();

  return (
    <>
      <KitchenTopBar title="Resident Food Reviews" />
      {buildingId ? (
        <div className="pt-1">
          <MealReviews buildingId={buildingId} />
        </div>
      ) : (
        <Empty title="No building assigned" />
      )}
    </>
  );
}

