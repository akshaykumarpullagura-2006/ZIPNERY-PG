/**
 * Today & Headcount Card for the ZIPNARY Dashboard.
 * Displays live meal headcounts (Breakfast, Lunch, Dinner) with interactive meal selection,
 * date switcher, resident not-eating list, and direct navigation to the kitchen planner.
 */
import { useState, useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { UtensilsCrossed, ChevronRight, Building2 } from 'lucide-react';
import { TodayHeadcount } from '../../kitchen/components/TodayHeadcount';
import { Card, Empty } from '../../../components/ui';
import type { Building } from '../../access/types';

interface TodayHeadcountCardProps {
  buildingId: string | null;
  buildings?: Building[];
}

export function TodayHeadcountCard({ buildingId, buildings = [] }: TodayHeadcountCardProps) {
  const nav = useNavigate();
  const [selectedBid, setSelectedBid] = useState<string | null>(buildingId || buildings[0]?.id || null);

  useEffect(() => {
    if (buildingId) {
      setSelectedBid(buildingId);
    } else if (buildings.length > 0 && !selectedBid) {
      setSelectedBid(buildings[0].id);
    }
  }, [buildingId, buildings, selectedBid]);

  return (
    <Card
      className="border-[#DED6CB] shadow-xs"
      title={
        <div className="flex items-center gap-2.5">
          <div className="p-1.5 rounded-lg bg-[#EBF0E6] text-[#343B2B]">
            <UtensilsCrossed className="size-4" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="text-[15px] font-bold text-[#30271F]">Today & Headcount</span>
              {buildings.length > 1 && !buildingId && (
                <div className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#F5F0E8] border border-[#ECE5DA] text-[11px] font-medium text-[#5C554B]">
                  <Building2 className="size-3 text-[#77736B]" />
                  <select
                    value={selectedBid || ''}
                    onChange={(e) => setSelectedBid(e.target.value)}
                    className="bg-transparent border-none text-[11px] font-semibold text-[#30271F] focus:outline-none cursor-pointer"
                    aria-label="Select building for headcount"
                  >
                    {buildings.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>
            <p className="text-[11.5px] font-normal text-[#77736B]">
              Live headcount, today's planned menu, and meal review ratings
            </p>
          </div>
        </div>
      }
      action={
        <button
          onClick={() => nav('food#headcount')}
          className="inline-flex items-center gap-1 text-xs font-semibold text-[#343B2B] hover:text-[#252A1F] hover:underline cursor-pointer"
        >
          <span>Open Mess Planner</span>
          <ChevronRight className="size-3.5" />
        </button>
      }
    >
      {selectedBid ? (
        <div className="pt-1">
          <TodayHeadcount buildingId={selectedBid} hideBreakdown />
        </div>
      ) : (
        <Empty title="No building selected">Select a building above to view meal headcounts.</Empty>
      )}
    </Card>
  );
}

