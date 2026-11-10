/** Picker of active residents in the selected building, showing bed and amount due. */
import { useAsync } from '../../../lib/hooks';
import { inr } from '../../../lib/format';
import { formatResidentCode } from '../../../lib/residentCode';
import { useBuilding } from '../../access/useBuilding';
import { Field, Select } from '../../../components/ui';
import { listBillingResidents } from '../api';

import type { BillingResident } from '../types';

export function ResidentSelect({
  value,
  buildingId: propBuildingId,
  onChange,
}: {
  value: string;
  buildingId?: string | null;
  onChange: (id: string, name: string, resident?: BillingResident) => void;
}) {
  const { buildingId: ctxBuildingId } = useBuilding();
  const effectiveBuildingId = propBuildingId !== undefined ? propBuildingId : ctxBuildingId;
  const st = useAsync(() => listBillingResidents(effectiveBuildingId), [effectiveBuildingId]);
  const rows = st.data ?? [];

  return (
    <Field label="Resident" required>
      {(id) => (
        <Select
          id={id}
          value={value}
          onChange={(e) => {
            const found = rows.find((r) => r.id === e.target.value);
            onChange(e.target.value, found?.full_name ?? '', found);
          }}
        >
          <option value="">{st.loading ? 'Loading residents…' : 'Select resident'}</option>
          {!st.loading && st.error && (
            <option value="" disabled>Error loading residents</option>
          )}
          {!st.loading && !st.error && rows.length === 0 && (
            <option value="" disabled>No active residents found</option>
          )}
          {rows.map((r) => (
            <option key={r.id} value={r.id}>
              {formatResidentCode(r.id, r.resident_code)} · {r.full_name} ({r.room_number ? `Room ${r.room_number}` : ''}{r.bed_label ? ` · Bed ${r.bed_label}` : ''}) — Outstanding: {inr(r.outstanding)}
            </option>
          ))}
        </Select>
      )}
    </Field>
  );
}
