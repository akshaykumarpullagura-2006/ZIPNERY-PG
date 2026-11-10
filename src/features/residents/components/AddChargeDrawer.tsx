/**
 * Drawer to add a new charge or impose a fine on a resident (utility, fine/penalty, meal, extra amenity).
 */
import { useState } from 'react';
import { Sparkles } from 'lucide-react';
import { Button, Drawer, ErrorBanner, Field, Input, Select } from '../../../components/ui';
import { isoDate } from '../../../lib/format';
import { addCharge } from '../api';

export function AddChargeDrawer({
  residentId,
  residentName,
  onClose,
  onSaved,
}: {
  residentId: string;
  residentName: string;
  onClose: () => void;
  onSaved: (msg: string) => void;
}) {
  const [type, setType] = useState('utility');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [dueDate, setDueDate] = useState(isoDate());
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const applyPreset = (presetType: string, presetDesc: string, presetAmt?: number) => {
    setType(presetType);
    setDescription(presetDesc);
    if (presetAmt !== undefined) setAmount(String(presetAmt));
  };

  const handleSave = async () => {
    try {
      setBusy(true);
      setError(null);
      const amt = Number(amount);
      if (isNaN(amt) || amt <= 0) {
        setError('Amount must be greater than zero');
        return;
      }
      if (!description.trim()) {
        setError('Description is required');
        return;
      }
      await addCharge(residentId, type, description.trim(), amt, dueDate);
      onSaved(type === 'late_fee' ? `Fine of ₹${amt} imposed on ${residentName}` : `Charge added for ${residentName}`);
      onClose();
    } catch (e: any) {
      setError(e.message || 'Failed to add charge');
    } finally {
      setBusy(false);
    }
  };

  const footer = (
    <div className="flex justify-end gap-2 w-full">
      <Button variant="secondary" onClick={onClose} disabled={busy}>
        Cancel
      </Button>
      <Button
        busy={busy}
        onClick={handleSave}
        className={type === 'late_fee' ? 'bg-amber-800 hover:bg-amber-900' : undefined}
      >
        {type === 'late_fee' ? 'Impose Fine' : 'Add Charge'}
      </Button>
    </div>
  );

  return (
    <Drawer open onClose={onClose} title={`Impose Fine / Add Charge — ${residentName}`} footer={footer}>
      <ErrorBanner error={error} />
      <div className="space-y-4">
        <Field label="Charge Category" required>
          {(id) => (
            <Select id={id} value={type} onChange={(e) => setType(e.target.value)}>
              <option value="late_fee">⚠️ Fine / Penalty (Late Fee / Rule Violation / Damage)</option>
              <option value="utility">⚡ Utility (Electricity / AC / Water / WiFi)</option>
              <option value="meal">🍽️ Meal / Extra Food / Guest Mess</option>
              <option value="other">🏷️ Other / Maintenance / Amenity</option>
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

        {/* Quick presets for common fines & charges */}
        <div>
          <span className="text-[11.5px] font-semibold text-[#77736B] flex items-center gap-1 mb-1.5">
            <Sparkles className="size-3 text-amber-600" />
            Quick Presets
          </span>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={() => applyPreset('late_fee', 'Late rent payment penalty', 500)}
              className="text-[11.5px] px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 font-medium transition-colors cursor-pointer"
            >
              ⚠️ Late Rent (₹500)
            </button>
            <button
              type="button"
              onClick={() => applyPreset('late_fee', 'House rules / smoking violation fine', 1000)}
              className="text-[11.5px] px-2.5 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-900 font-medium transition-colors cursor-pointer"
            >
              🚭 Rule Violation (₹1,000)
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
              onClick={() => applyPreset('utility', 'AC Sub-meter reading')}
              className="text-[11.5px] px-2.5 py-1 rounded-lg bg-[#FAF8F5] hover:bg-white border border-[#DED6CB] text-[#30271F] font-medium transition-colors cursor-pointer"
            >
              ⚡ AC Meter Units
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

        <Field label="Description" required hint="Visible to resident on portal under pending dues">
          {(id) => (
            <Input
              id={id}
              placeholder="e.g. October AC electricity bill or Smoking fine"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
          )}
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Amount (₹)" required>
            {(id) => (
              <Input
                id={id}
                type="number"
                min="1"
                step="1"
                placeholder="e.g. 500"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
              />
            )}
          </Field>
          <Field label="Due Date" required>
            {(id) => <Input id={id} type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />}
          </Field>
        </div>
      </div>
    </Drawer>
  );
}
