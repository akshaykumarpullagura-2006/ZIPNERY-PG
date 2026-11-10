/** Add a one-off charge (utility, late fee, meal, other) to a resident. */
import { useEffect, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { useMutation } from '../../../lib/hooks';
import { isoDate, label } from '../../../lib/format';
import { formatResidentCode } from '../../../lib/residentCode';
import { Button, Drawer, ErrorBanner, Field, Input, Select } from '../../../components/ui';
import { addCharge } from '../api';
import { ResidentSelect } from './ResidentSelect';

interface ResidentTarget {
  id: string;
  full_name: string;
  resident_code?: string;
  room_number?: string | null;
  bed_label?: string | null;
}

export function AddChargeDrawer({
  open,
  buildingId,
  initialResident,
  onClose,
  onDone,
}: {
  open: boolean;
  buildingId?: string | null;
  initialResident?: ResidentTarget | null;
  onClose: () => void;
  onDone: (m: string) => void;
}) {
  const [rid, setRid] = useState(initialResident?.id ?? '');
  const [type, setType] = useState('utility');
  const [desc, setDesc] = useState('');
  const [amount, setAmount] = useState('');
  const [due, setDue] = useState(isoDate());

  useEffect(() => {
    if (open) {
      setRid(initialResident?.id ?? '');
      setType('utility');
      setDesc('');
      setAmount('');
      setDue(isoDate());
    }
  }, [open, initialResident]);

  const m = useMutation(() =>
    addCharge({
      residentId: rid,
      type,
      description: desc.trim() || label(type),
      amount: Number(amount),
      due,
    }),
  );

  const applyPreset = (presetType: string, presetDesc: string, presetAmt?: number) => {
    setType(presetType);
    setDesc(presetDesc);
    if (presetAmt !== undefined) setAmount(String(presetAmt));
  };

  const footer = (
    <div className="flex items-center justify-end gap-2 w-full">
      <Button variant="secondary" onClick={onClose} disabled={m.busy}>
        Cancel
      </Button>
      <Button
        busy={m.busy}
        disabled={!rid || !(Number(amount) > 0)}
        onClick={async () => {
          if ((await m.run()) !== undefined) {
            setAmount('');
            setDesc('');
            setRid('');
            onDone(type === 'late_fee' ? 'Fine imposed successfully' : 'Charge added successfully');
          }
        }}
        className={type === 'late_fee' ? 'bg-amber-800 hover:bg-amber-900' : undefined}
      >
        {type === 'late_fee' ? 'Impose Fine' : 'Add Charge'}
      </Button>
    </div>
  );

  return (
    <Drawer open={open} onClose={onClose} title="Add Charge / Impose Fine" footer={footer}>
      <ErrorBanner error={m.error} />
      <div className="space-y-4">
        {initialResident ? (
          <div className="p-3 rounded-xl bg-[#FAF8F5] border border-[#ECE5DA]">
            <span className="text-[11px] font-semibold uppercase tracking-wider text-[#77736B]">Resident</span>
            <div className="text-sm font-semibold text-[#1F1A16] mt-0.5">
              {formatResidentCode(initialResident.id, initialResident.resident_code)} · {initialResident.full_name}
            </div>
            <div className="text-xs text-[#77736B] mt-0.5">
              {initialResident.room_number ? `Room ${initialResident.room_number}` : ''}
              {initialResident.bed_label ? ` · Bed ${initialResident.bed_label}` : ''}
            </div>
          </div>
        ) : (
          <ResidentSelect buildingId={buildingId} value={rid} onChange={(id) => setRid(id)} />
        )}

        <Field label="Charge Category" required>
          {(id) => (
            <Select id={id} value={type} onChange={(e) => setType(e.target.value)}>
              <option value="utility">⚡ Utility (Electricity / AC / Water / Wi-Fi)</option>
              <option value="late_fee">⚠️ Fine / Late Fee (Penalty / Rule Violation / Damage)</option>
              <option value="meal">🍽️ Meal / Mess (Guest Food / Extra Meals)</option>
              <option value="other">🏷️ Other (Maintenance / Extra Services / Amenity)</option>
            </Select>
          )}
        </Field>

        {type === 'late_fee' && (
          <div className="rounded-xl bg-amber-50 border border-amber-200/80 p-3 text-xs text-amber-950 flex items-start gap-2.5">
            <span className="text-base leading-none">🔔</span>
            <div>
              <p className="font-semibold text-amber-900">Resident Notification</p>
              <p className="text-[11.5px] text-amber-800 mt-0.5">
                Imposing this fine will immediately alert the resident on their Resident Portal home screen and send an in-app notice.
              </p>
            </div>
          </div>
        )}

        {/* Quick presets for fast imposition */}
        <div>
          <span className="text-[11.5px] font-semibold text-[#77736B] flex items-center gap-1 mb-1.5">
            <Sparkles className="size-3 text-amber-600" />
            Quick Presets
          </span>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => applyPreset('utility', 'AC Sub-meter reading')}
              className="text-[11.5px] px-2.5 py-1 rounded-lg bg-[#FAF8F5] hover:bg-white border border-[#DED6CB] text-[#30271F] font-medium transition-colors cursor-pointer"
            >
              ⚡ AC Meter
            </button>
            <button
              type="button"
              onClick={() => applyPreset('late_fee', 'Late rent payment penalty', 500)}
              className="text-[11.5px] px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 font-medium transition-colors cursor-pointer"
            >
              ⚠️ Late Fee (₹500)
            </button>
            <button
              type="button"
              onClick={() => applyPreset('late_fee', 'House rules / smoking violation fine', 1000)}
              className="text-[11.5px] px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-900 font-medium transition-colors cursor-pointer"
            >
              🚭 Rule Fine (₹1,000)
            </button>
            <button
              type="button"
              onClick={() => applyPreset('other', 'Property / room damage penalty', 1500)}
              className="text-[11.5px] px-2.5 py-1 rounded-lg bg-[#FAF8F5] hover:bg-white border border-[#DED6CB] text-[#30271F] font-medium transition-colors cursor-pointer"
            >
              🔨 Damage (₹1,500)
            </button>
            <button
              type="button"
              onClick={() => applyPreset('meal', 'Guest meal charges', 250)}
              className="text-[11.5px] px-2.5 py-1 rounded-lg bg-[#FAF8F5] hover:bg-white border border-[#DED6CB] text-[#30271F] font-medium transition-colors cursor-pointer"
            >
              🍽️ Guest Meal (₹250)
            </button>
          </div>
        </div>

        <Field label="Description" required hint="Itemized note visible to resident on portal and invoice">
          {(id) => (
            <Input
              id={id}
              value={desc}
              onChange={(e) => setDesc(e.target.value)}
              placeholder="e.g. AC Electricity reading (48 units) or Late rent fine"
            />
          )}
        </Field>

        <div className="grid grid-cols-2 gap-3">
          <Field label="Amount (₹)" required>
            {(id) => (
              <Input
                id={id}
                type="number"
                min={1}
                step="1"
                placeholder="e.g. 500"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            )}
          </Field>
          <Field label="Due Date" required>
            {(id) => <Input id={id} type="date" value={due} onChange={(e) => setDue(e.target.value)} />}
          </Field>
        </div>
      </div>
    </Drawer>
  );
}
