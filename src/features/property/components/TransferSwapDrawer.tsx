/**
 * Drawer allowing PG staff to move a resident to a vacant bed
 * OR swap beds between two active residents — across floors, rooms, and buildings
 * (Building → Floor → Room → Bed).
 */
import { useEffect, useMemo, useState } from 'react';
import { ArrowLeftRight, BedDouble } from 'lucide-react';
import { Button, Drawer, ErrorBanner, Field, Input, Select } from '../../../components/ui';
import { inr, isoDate } from '../../../lib/format';
import { useBuilding } from '../../access/useBuilding';
import { getBuildingLayout } from '../api';
import { listActiveResidents, swapResidentBeds, transferResidentBed } from '../../residents/api';
import { WhatsAppShareModal } from '../../../components/WhatsAppShareModal';
import { buildRoomTransferWhatsAppMessage } from '../../../lib/whatsapp';
import type { LayoutBed, LayoutFloor, LayoutRoom } from '../types';
import type { ResidentRow } from '../../residents/types';

export function TransferSwapDrawer({
  resident,
  buildingId,
  buildingName,
  onClose,
  onDone,
}: {
  resident: {
    id: string;
    full_name: string;
    phone?: string;
    resident_code?: string | null;
    room_number?: string | null;
    bed_label?: string | null;
    monthly_rent?: number | null;
  };
  buildingId: string;
  buildingName?: string;
  onClose: () => void;
  onDone: (msg: string) => void;
}) {
  const { buildings } = useBuilding();
  const [mode, setMode] = useState<'vacant' | 'swap'>('vacant');
  const [targetBuildingId, setTargetBuildingId] = useState(buildingId);
  const [layout, setLayout] = useState<LayoutFloor[]>([]);
  const [residents, setResidents] = useState<ResidentRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Cascading selection state: Building -> Floor -> Room -> Bed/Resident
  const [selectedFloorId, setSelectedFloorId] = useState('');
  const [selectedRoomId, setSelectedRoomId] = useState('');
  const [selectedBedId, setSelectedBedId] = useState('');
  const [swapTargetId, setSwapTargetId] = useState('');

  // Rent, date & notes
  const [updateRent, setUpdateRent] = useState(true);
  const [swapUpdateRent, setSwapUpdateRent] = useState(true);
  const [customRent, setCustomRent] = useState('');
  const [swapDate, setSwapDate] = useState(isoDate());
  const [notes, setNotes] = useState('');

  // WhatsApp transfer confirmation modal state
  const [whatsappShare, setWhatsappShare] = useState<{
    open: boolean;
    message: string;
    name: string;
    phone?: string;
    code?: string | null;
    room?: string | null;
    doneText: string;
  } | null>(null);

  useEffect(() => {
    setTargetBuildingId(buildingId);
  }, [buildingId]);

  useEffect(() => {
    let active = true;
    async function loadData() {
      if (!targetBuildingId) return;
      try {
        setLoading(true);
        setError(null);
        const [l, r] = await Promise.all([
          getBuildingLayout(targetBuildingId),
          listActiveResidents(targetBuildingId),
        ]);
        if (!active) return;
        setLayout(l || []);
        setResidents(r || []);
      } catch (err: any) {
        if (active) setError(err.message || 'Failed to load building data');
      } finally {
        if (active) setLoading(false);
      }
    }
    loadData();
    return () => {
      active = false;
    };
  }, [targetBuildingId]);

  const targetBuildingName =
    buildings.find((b) => b.id === targetBuildingId)?.name || buildingName || 'Building';

  // Vacant beds grouped by floor & room
  const vacantFloors = useMemo(
    () =>
      layout.filter((f) =>
        f.rooms.some((rm) => rm.beds.some((b) => !b.resident_id && !b.pending_admission && b.status === 'active')),
      ),
    [layout],
  );
  const vacantTotal = useMemo(
    () =>
      layout.reduce(
        (sum, f) =>
          sum +
          f.rooms.reduce(
            (rs, rm) =>
              rs + rm.beds.filter((b) => !b.resident_id && !b.pending_admission && b.status === 'active').length,
            0,
          ),
        0,
      ),
    [layout],
  );

  // Occupied beds (swap candidates, excluding current resident) grouped by floor & room
  const swapCandidates = useMemo(
    () => residents.filter((r) => r.id !== resident.id && r.bed_label),
    [residents, resident.id],
  );
  const swapFloors = useMemo(
    () =>
      layout.filter((f) =>
        f.rooms.some((rm) =>
          rm.beds.some((b) => b.resident_id && b.resident_id !== resident.id),
        ),
      ),
    [layout, resident.id],
  );

  const visibleFloors = mode === 'vacant' ? vacantFloors : swapFloors;
  const activeFloor = visibleFloors.find((f) => f.floor_id === selectedFloorId);

  const visibleRooms: LayoutRoom[] = useMemo(() => {
    if (!activeFloor) return [];
    if (mode === 'vacant') {
      return activeFloor.rooms.filter((rm) =>
        rm.beds.some((b) => !b.resident_id && !b.pending_admission && b.status === 'active'),
      );
    }
    return activeFloor.rooms.filter((rm) =>
      rm.beds.some((b) => b.resident_id && b.resident_id !== resident.id),
    );
  }, [activeFloor, mode, resident.id]);

  const activeRoom = visibleRooms.find((rm) => rm.room_id === selectedRoomId);

  const visibleBeds: LayoutBed[] = useMemo(() => {
    if (!activeRoom) return [];
    if (mode === 'vacant') {
      return activeRoom.beds.filter((b) => !b.resident_id && !b.pending_admission && b.status === 'active');
    }
    return activeRoom.beds.filter((b) => b.resident_id && b.resident_id !== resident.id);
  }, [activeRoom, mode, resident.id]);

  const activeBed = visibleBeds.find((b) => b.bed_id === selectedBedId);
  const swapTarget = swapCandidates.find((r) => r.id === swapTargetId);

  useEffect(() => {
    if (mode === 'vacant' && activeRoom && activeBed) {
      setCustomRent(String(activeRoom.rent || resident.monthly_rent || 0));
    }
  }, [mode, activeRoom, activeBed, resident.monthly_rent]);

  const resetSelection = () => {
    setSelectedFloorId('');
    setSelectedRoomId('');
    setSelectedBedId('');
    setSwapTargetId('');
  };

  const handleBuildingChange = (id: string) => {
    setTargetBuildingId(id);
    resetSelection();
  };

  const handleModeChange = (next: 'vacant' | 'swap') => {
    setMode(next);
    setError(null);
    resetSelection();
  };

  const handleTransfer = async () => {
    if (!selectedBedId || !activeRoom || !activeBed) {
      setError('Please select a building, floor, room, and vacant bed');
      return;
    }
    try {
      setBusy(true);
      setError(null);
      await transferResidentBed({
        residentId: resident.id,
        newBedId: selectedBedId,
        newRent: updateRent ? Number(customRent) : undefined,
        notes: notes.trim() || undefined,
        swapDate,
      });
      const doneText = `${resident.full_name} moved to ${targetBuildingName} · Room ${activeRoom.room_number} (Bed ${activeBed.label})`;
      const waMsg = buildRoomTransferWhatsAppMessage({
        businessName: targetBuildingName,
        residentName: resident.full_name,
        residentCode: resident.resident_code,
        oldRoom: resident.room_number,
        oldBed: resident.bed_label,
        newRoom: String(activeRoom.room_number || ''),
        newBed: String(activeBed.label || ''),
        effectiveDate: swapDate,
        monthlyRent: updateRent ? Number(customRent) : resident.monthly_rent,
      });

      setWhatsappShare({
        open: true,
        message: waMsg,
        name: resident.full_name,
        phone: resident.phone,
        code: resident.resident_code,
        room: `${targetBuildingName} · Room ${activeRoom.room_number} · Bed ${activeBed.label}`,
        doneText,
      });
    } catch (e: any) {
      setError(e.message || 'Failed to transfer resident');
    } finally {
      setBusy(false);
    }
  };

  const handleSwap = async () => {
    if (!swapTargetId || !swapTarget) {
      setError('Please select a building, floor, room, and bed to swap with');
      return;
    }
    try {
      setBusy(true);
      setError(null);
      await swapResidentBeds({
        residentIdA: resident.id,
        residentIdB: swapTargetId,
        notes: notes.trim() || undefined,
        newRentA: swapUpdateRent ? Number(activeRoom?.rent || resident.monthly_rent || 0) : Number(resident.monthly_rent || 0),
        newRentB: swapUpdateRent ? undefined : Number(swapTarget.monthly_rent || 0),
        swapDate,
      });
      const doneText = `Beds swapped between ${resident.full_name} and ${swapTarget.full_name}`;
      const waMsg = buildRoomTransferWhatsAppMessage({
        businessName: targetBuildingName,
        residentName: resident.full_name,
        residentCode: resident.resident_code,
        oldRoom: resident.room_number,
        oldBed: resident.bed_label,
        newRoom: String(swapTarget.room_number || ''),
        newBed: String(swapTarget.bed_label || ''),
        effectiveDate: swapDate,
      });

      setWhatsappShare({
        open: true,
        message: waMsg,
        name: resident.full_name,
        phone: resident.phone,
        code: resident.resident_code,
        room: `${targetBuildingName} · Room ${swapTarget.room_number} · Bed ${swapTarget.bed_label}`,
        doneText,
      });
    } catch (e: any) {
      setError(e.message || 'Failed to swap beds');
    } finally {
      setBusy(false);
    }
  };

  const footer = (
    <div className="flex justify-end gap-2">
      <Button variant="secondary" onClick={onClose} disabled={busy}>
        Cancel
      </Button>
      <Button
        busy={busy}
        disabled={loading || (mode === 'vacant' ? !selectedBedId : !swapTargetId)}
        onClick={mode === 'vacant' ? handleTransfer : handleSwap}
      >
        {mode === 'vacant' ? 'Confirm Room Move' : 'Confirm Bed Swap'}
      </Button>
    </div>
  );

  return (
    <>
      <Drawer open={!whatsappShare?.open} onClose={onClose} title="Room Transfer & Bed Swap" footer={footer} wide>
        <ErrorBanner error={error} />

        {/* Current Assignment Card */}
        <div className="rounded-xl border border-line bg-subtle/50 p-4 space-y-2">
          <p className="text-xs font-semibold text-muted uppercase tracking-wider">Current Room & Bed</p>
          <div className="flex items-center justify-between">
            <div>
              <h4 className="font-bold text-base text-ink">{resident.full_name}</h4>
              <p className="text-xs text-muted mt-0.5">
                {buildingName ? `${buildingName} · ` : ''}Room {resident.room_number || '—'} · Bed {resident.bed_label || '—'}
              </p>
            </div>
            {resident.monthly_rent ? (
              <span className="text-xs font-semibold text-[#343B2B] bg-[#EBF0E6] px-2.5 py-1 rounded-full border border-[#CAD7BF]">
                {inr(resident.monthly_rent)} / mo
              </span>
            ) : null}
          </div>
        </div>

        {/* Mode Selection Tabs */}
        <div className="flex rounded-xl bg-subtle p-1 gap-1">
          <button
            type="button"
            onClick={() => handleModeChange('vacant')}
            className={`flex-1 flex items-center justify-center gap-2 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
              mode === 'vacant' ? 'bg-white shadow-xs text-ink' : 'text-muted hover:text-ink'
            }`}
          >
            <BedDouble className="size-4 text-brand-600" />
            <span>Move to Vacant Bed ({vacantTotal})</span>
          </button>
          <button
            type="button"
            onClick={() => handleModeChange('swap')}
            className={`flex-1 flex items-center justify-center gap-2 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
              mode === 'swap' ? 'bg-white shadow-xs text-ink' : 'text-muted hover:text-ink'
            }`}
          >
            <ArrowLeftRight className="size-4 text-amber-600" />
            <span>Swap With Resident ({swapCandidates.length})</span>
          </button>
        </div>

        {/* Step 1: Building Selector (always visible so cross-building transfer/swap is clear) */}
        <Field label="1. Building" required>
          {(id) => (
            <Select id={id} value={targetBuildingId} onChange={(e) => handleBuildingChange(e.target.value)}>
              {buildings.length > 0 ? (
                buildings.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.name}
                  </option>
                ))
              ) : (
                <option value={buildingId}>{buildingName || 'Current Building'}</option>
              )}
            </Select>
          )}
        </Field>

        {loading ? (
          <div className="py-8 text-center text-sm text-muted animate-pulse">Loading floors, rooms and beds...</div>
        ) : visibleFloors.length === 0 ? (
          <div className="rounded-xl border border-dashed border-line p-6 text-center text-muted text-xs">
            {mode === 'vacant'
              ? `No vacant beds available in ${targetBuildingName}. Try another building or use "Swap With Resident".`
              : `No other active residents found in ${targetBuildingName} to swap with.`}
          </div>
        ) : (
          <div className="space-y-4 pt-1">
            {/* Step 2, 3, 4: Floor -> Room -> Bed */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <Field label="2. Floor" required>
                {(id) => (
                  <Select
                    id={id}
                    value={selectedFloorId}
                    onChange={(e) => {
                      setSelectedFloorId(e.target.value);
                      setSelectedRoomId('');
                      setSelectedBedId('');
                      setSwapTargetId('');
                    }}
                  >
                    <option value="">Select floor</option>
                    {visibleFloors.map((f) => (
                      <option key={f.floor_id} value={f.floor_id}>
                        {f.floor_name || `Floor ${f.floor_number}`}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>

              <Field label="3. Room" required>
                {(id) => (
                  <Select
                    id={id}
                    disabled={!selectedFloorId}
                    value={selectedRoomId}
                    onChange={(e) => {
                      setSelectedRoomId(e.target.value);
                      setSelectedBedId('');
                      setSwapTargetId('');
                    }}
                  >
                    <option value="">Select room</option>
                    {visibleRooms.map((rm) => (
                      <option key={rm.room_id} value={rm.room_id}>
                        Room {rm.room_number} ({rm.capacity} sh · {inr(rm.rent)})
                      </option>
                    ))}
                  </Select>
                )}
              </Field>

              <Field label={mode === 'vacant' ? '4. Bed' : '4. Bed / Resident'} required>
                {(id) => (
                  <Select
                    id={id}
                    disabled={!selectedRoomId}
                    value={selectedBedId}
                    onChange={(e) => {
                      const bedId = e.target.value;
                      setSelectedBedId(bedId);
                      if (mode === 'swap') {
                        const chosen = visibleBeds.find((b) => b.bed_id === bedId);
                        setSwapTargetId(chosen?.resident_id ?? '');
                      }
                    }}
                  >
                    <option value="">Select bed</option>
                    {visibleBeds.map((b) => (
                      <option key={b.bed_id} value={b.bed_id}>
                        {mode === 'vacant'
                          ? `Bed ${b.label}`
                          : `Bed ${b.label} — ${b.resident_name || 'Occupied'}`}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
            </div>

            {mode === 'vacant' && activeRoom && activeBed && (
              <div className="rounded-xl border border-line bg-surface-subtle p-3.5 space-y-3 text-xs">
                <div className="flex justify-between items-center">
                  <span className="font-semibold text-ink">New Room Rate:</span>
                  <span className="font-bold tabular text-brand-700">{inr(activeRoom.rent)} / month</span>
                </div>

                <label className="flex items-center gap-2 cursor-pointer pt-1 border-t border-line">
                  <input
                    type="checkbox"
                    checked={updateRent}
                    onChange={(e) => setUpdateRent(e.target.checked)}
                    className="size-4 rounded accent-brand-600"
                  />
                  <span className="text-ink">Update resident's recurring rent to match new room rate</span>
                </label>

                {updateRent && (
                  <div className="pt-1">
                    <Field label="New Monthly Rent (₹)">
                      {(id) => (
                        <Input
                          id={id}
                          type="number"
                          min="0"
                          value={customRent}
                          onChange={(e) => setCustomRent(e.target.value)}
                        />
                      )}
                    </Field>
                  </div>
                )}
              </div>
            )}

            {mode === 'swap' && swapTarget && (
              <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-4 space-y-3 text-xs text-amber-950">
                <p className="font-semibold text-amber-900">Exchange Preview:</p>
                <div className="grid sm:grid-cols-2 gap-3 pt-1">
                  <div className="bg-white rounded-lg p-3 border border-amber-200 shadow-2xs">
                    <p className="font-bold text-ink">{resident.full_name}</p>
                    <p className="text-muted text-[11px] mt-0.5">
                      Moves to: <b>{targetBuildingName} · Room {swapTarget.room_number} · Bed {swapTarget.bed_label}</b>
                    </p>
                    <p className="text-[11px] text-ink mt-1 tabular">
                      Rent: {inr(resident.monthly_rent ?? 0)} → <b>{inr(swapUpdateRent ? (activeRoom?.rent ?? resident.monthly_rent ?? 0) : (resident.monthly_rent ?? 0))}/mo</b>
                    </p>
                  </div>
                  <div className="bg-white rounded-lg p-3 border border-amber-200 shadow-2xs">
                    <p className="font-bold text-ink">{swapTarget.full_name}</p>
                    <p className="text-muted text-[11px] mt-0.5">
                      Moves to: <b>{buildingName || 'Current Building'} · Room {resident.room_number} · Bed {resident.bed_label}</b>
                    </p>
                    <p className="text-[11px] text-ink mt-1 tabular">
                      Current rent: <b>{inr(swapTarget.monthly_rent ?? 0)}/mo</b>
                    </p>
                  </div>
                </div>
                <label className="flex items-center gap-2 cursor-pointer pt-2 border-t border-amber-200/80">
                  <input
                    type="checkbox"
                    checked={swapUpdateRent}
                    onChange={(e) => setSwapUpdateRent(e.target.checked)}
                    className="size-4 rounded accent-amber-600"
                  />
                  <span className="text-amber-950">Update both residents&apos; monthly rent to match their new room rates</span>
                </label>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <Field label={mode === 'vacant' ? 'Transfer Date' : 'Swap Date'} required hint="Remaining months are calculated from this date">
                {(id) => (
                  <Input
                    id={id}
                    type="date"
                    value={swapDate}
                    onChange={(e) => setSwapDate(e.target.value)}
                  />
                )}
              </Field>
              <Field label={mode === 'vacant' ? 'Reason / Transfer Notes' : 'Reason / Notes for Swap'}>
                {(id) => (
                  <Input
                    id={id}
                    placeholder={
                      mode === 'vacant'
                        ? 'e.g. Resident requested quiet single-sharing room'
                        : 'e.g. Mutual room exchange agreed between both residents'
                    }
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                  />
                )}
              </Field>
            </div>
          </div>
        )}
      </Drawer>

      {whatsappShare && (
        <WhatsAppShareModal
          open={whatsappShare.open}
          title="Room Transfer Completed!"
          subtitle="Notify resident of their new room & bed allocation via WhatsApp"
          recipientName={whatsappShare.name}
          recipientPhone={whatsappShare.phone}
          residentCode={whatsappShare.code}
          roomInfo={whatsappShare.room}
          defaultMessage={whatsappShare.message}
          onClose={() => {
            const text = whatsappShare.doneText;
            setWhatsappShare(null);
            onDone(text);
            onClose();
          }}
          onSent={(msg) => {
            const text = whatsappShare.doneText;
            setWhatsappShare(null);
            onDone(`${text} · ${msg}`);
            onClose();
          }}
        />
      )}
    </>
  );
}
