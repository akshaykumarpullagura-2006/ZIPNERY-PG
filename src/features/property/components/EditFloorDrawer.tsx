/** Edit an existing floor's number and display name. */
import { useEffect, useState } from 'react';
import { useMutation } from '../../../lib/hooks';
import { Button, Drawer, ErrorBanner, Field, Input } from '../../../components/ui';
import { updateFloor } from '../api';
import type { LayoutFloor } from '../types';

export function EditFloorDrawer({
  open,
  floor,
  onClose,
  onSaved,
}: {
  open: boolean;
  floor: LayoutFloor;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [n, setN] = useState(String(floor.floor_number));
  const [name, setName] = useState(floor.floor_name ?? '');

  useEffect(() => {
    if (open) {
      setN(String(floor.floor_number));
      setName(floor.floor_name ?? '');
    }
  }, [open, floor.floor_id, floor.floor_number, floor.floor_name]);

  const m = useMutation(() => updateFloor(floor.floor_id, Number(n), name));

  const footer = (
    <>
      <Button variant="secondary" onClick={onClose}>
        Cancel
      </Button>
      <Button
        busy={m.busy}
        disabled={n.trim() === ''}
        onClick={async () => {
          if ((await m.run()) !== undefined) onSaved();
        }}
      >
        Save floor
      </Button>
    </>
  );

  return (
    <Drawer open={open} onClose={onClose} title={`Edit ${floor.floor_name || `Floor ${floor.floor_number}`}`} footer={footer}>
      <ErrorBanner error={m.error} />
      <Field label="Floor number" required hint="0 for ground floor">
        {(id) => <Input id={id} type="number" min={0} max={100} value={n} onChange={(e) => setN(e.target.value)} />}
      </Field>
      <Field label="Display name" hint="Shown on floor tabs and room listings">
        {(id) => (
          <Input
            id={id}
            placeholder={Number(n) === 0 ? 'Ground Floor' : `Floor ${n}`}
            value={name}
            onChange={(e) => setName(e.target.value)}
          />
        )}
      </Field>
    </Drawer>
  );
}
