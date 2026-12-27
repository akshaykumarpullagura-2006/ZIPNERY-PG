/** Edit a room's floor, room number, sharing (bed count), and rent. Capacity can't go below occupied beds. */
import { useEffect, useState } from 'react';
import { useMutation } from '../../../lib/hooks';
import { Button, Drawer, ErrorBanner, Field, Input } from '../../../components/ui';
import { updateRoomDetails } from '../api';
import type { LayoutFloor, LayoutRoom } from '../types';

export function EditRoomDrawer({ open, room, floors, currentFloorId, onClose, onSaved }: {
  open: boolean;
  room: LayoutRoom;
  floors: LayoutFloor[];
  currentFloorId: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [floorId, setFloorId] = useState(currentFloorId);
  const [roomNumber, setRoomNumber] = useState(room.room_number);
  const [cap, setCap] = useState(String(room.capacity));
  const [rent, setRent] = useState(String(room.rent));

  useEffect(() => {
    if (open) {
      setFloorId(currentFloorId);
      setRoomNumber(room.room_number);
      setCap(String(room.capacity));
      setRent(String(room.rent));
    }
  }, [room.room_id, room.room_number, room.capacity, room.rent, currentFloorId, open]);

  const m = useMutation(() =>
    updateRoomDetails({
      roomId: room.room_id,
      floorId,
      roomNumber,
      capacity: Number(cap),
      monthlyRent: Number(rent),
      currentFloorId,
      currentRoomNumber: room.room_number,
      currentCapacity: room.capacity,
      currentRent: room.rent,
    }),
  );
  const occ = room.beds.filter((b) => b.resident_id).length;

  const footer = (
    <>
      <Button variant="secondary" onClick={onClose}>Cancel</Button>
      <Button
        busy={m.busy}
        disabled={!roomNumber.trim()}
        onClick={async () => {
          if ((await m.run()) !== undefined) onSaved();
        }}
      >
        Save
      </Button>
    </>
  );

  return (
    <Drawer open={open} onClose={onClose} title={`Edit room ${room.room_number}`} footer={footer}>
      <ErrorBanner error={m.error} />
      <Field label="Floor" required>
        {(id) => (
          <select
            id={id}
            value={floorId}
            onChange={(e) => setFloorId(e.target.value)}
            className="h-10 rounded-lg border border-line px-3 bg-white"
          >
            {floors.map((f) => (
              <option key={f.floor_id} value={f.floor_id}>
                {f.floor_name || (f.floor_number === 0 ? 'Ground Floor' : `Floor ${f.floor_number}`)}
              </option>
            ))}
          </select>
        )}
      </Field>
      <Field label="Room number" required>
        {(id) => <Input id={id} value={roomNumber} onChange={(e) => setRoomNumber(e.target.value)} />}
      </Field>
      <Field
        label="Sharing (beds)"
        hint={`${occ} bed(s) occupied — capacity can’t go below that. Removed beds are deactivated, never deleted.`}
      >
        {(id) => (
          <Input id={id} type="number" min={Math.max(1, occ)} max={12} value={cap} onChange={(e) => setCap(e.target.value)} />
        )}
      </Field>
      <Field label="Monthly rent per bed (₹)" hint="Applies to new admissions; existing residents keep their agreed rent.">
        {(id) => <Input id={id} type="number" min={0} value={rent} onChange={(e) => setRent(e.target.value)} />}
      </Field>
    </Drawer>
  );
}
