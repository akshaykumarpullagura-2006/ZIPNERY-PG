/**
 * Self-service "New to PG" admission request flow on the Resident Portal.
 * Looks up a PG by its 4-digit unique code, shows vacant floors/rooms/beds (no resident PII),
 * collects resident details + KYC documents, and submits a pending_review request to the PG owner.
 */
import { useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight, BedDouble, Building2, CheckCircle2, FileUp, Search, Trash2 } from 'lucide-react';
import { Button, ErrorBanner, Field, Input, Select } from '../../components/ui';
import { cx } from '../../lib/cx';
import { inr, isoDate } from '../../lib/format';
import { EMAIL_RE, ID_LAST4_RE, PHONE_RE } from '../../lib/validation';
import { DOC_TYPES, fileError, fmtBytes } from '../files/rules';

interface PublicBed {
  bed_id: string;
  label: string;
  available: boolean;
}

interface PublicRoom {
  room_id: string;
  room_number: string;
  capacity: number;
  rent: number;
  beds: PublicBed[];
}

interface PublicFloor {
  floor_id: string;
  floor_number: number;
  floor_name: string;
  rooms: PublicRoom[];
}

interface PublicBuilding {
  id: string;
  name: string;
  address: string | null;
  city: string | null;
  floors: PublicFloor[];
}

interface PublicPg {
  tenantId: string;
  businessName: string;
  tenantCode: string;
  buildings: PublicBuilding[];
}

interface LocalDoc {
  file: File;
  documentType: string;
  dataUrl: string;
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error(`Failed to read ${file.name}`));
    reader.readAsDataURL(file);
  });
}

export function ResidentJoinFlow({ onBackToLogin }: { onBackToLogin: () => void }) {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [pgCode, setPgCode] = useState('');
  const [lookupBusy, setLookupBusy] = useState(false);
  const [pg, setPg] = useState<PublicPg | null>(null);
  const [buildingId, setBuildingId] = useState('');
  const [floorIdx, setFloorIdx] = useState(0);
  const [selectedBedId, setSelectedBedId] = useState('');

  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [gender, setGender] = useState('');
  const [dob, setDob] = useState('');
  const [occupation, setOccupation] = useState('');
  const [emgName, setEmgName] = useState('');
  const [emgPhone, setEmgPhone] = useState('');

  const [admissionDate, setAdmissionDate] = useState(isoDate());
  const [idType, setIdType] = useState('aadhaar');
  const [idLast4, setIdLast4] = useState('');
  const [docType, setDocType] = useState('id_proof');
  const [docs, setDocs] = useState<LocalDoc[]>([]);

  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState<{
    businessName: string;
    buildingName: string;
    roomNumber: string;
    bedLabel: string;
    monthlyRent: number;
  } | null>(null);

  const lookupPg = async (e?: FormEvent) => {
    e?.preventDefault();
    const code = pgCode.trim().toUpperCase();
    if (!code) {
      setError('Enter the PG unique code (e.g. 0001)');
      return;
    }
    setLookupBusy(true);
    setError(null);
    try {
      const res = await fetch(`/api/public/pg-by-code?code=${encodeURIComponent(code)}`);
      const data = await res.json();
      if (!res.ok) {
        setPg(null);
        setError(data.error || 'PG not found');
        return;
      }
      setPg(data);
      setBuildingId(data.buildings?.[0]?.id || '');
      setFloorIdx(0);
      setSelectedBedId('');
    } catch {
      setError('Unable to reach server. Please try again.');
    } finally {
      setLookupBusy(false);
    }
  };

  const building = pg?.buildings.find((b) => b.id === buildingId) ?? pg?.buildings[0] ?? null;
  const floors = building?.floors ?? [];
  const floor = floors[Math.min(floorIdx, Math.max(0, floors.length - 1))] ?? null;

  let selectedRoom: PublicRoom | null = null;
  let selectedBed: PublicBed | null = null;
  let selectedFloor: PublicFloor | null = null;
  if (building && selectedBedId) {
    for (const f of building.floors) {
      for (const r of f.rooms) {
        const b = r.beds.find((x) => x.bed_id === selectedBedId);
        if (b) {
          selectedFloor = f;
          selectedRoom = r;
          selectedBed = b;
        }
      }
    }
  }

  const handleAddFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setError(null);
    const next: LocalDoc[] = [...docs];
    for (const file of Array.from(files)) {
      if (next.length >= 5) break;
      const err = fileError(file);
      if (err) {
        setError(err);
        continue;
      }
      const dataUrl = await readFileAsDataUrl(file);
      next.push({ file, documentType: docType, dataUrl });
    }
    setDocs(next);
  };

  const goNext = () => {
    setError(null);
    if (step === 1) {
      if (!pg || !selectedBedId) {
        setError('Please enter your PG code and select a vacant bed');
        return;
      }
      setStep(2);
      return;
    }
    if (step === 2) {
      if (fullName.trim().length < 2) {
        setError('Full name is required');
        return;
      }
      if (!PHONE_RE.test(phone.trim())) {
        setError('Enter a valid 10-digit mobile number');
        return;
      }
      if (email.trim() && !EMAIL_RE.test(email.trim())) {
        setError('Enter a valid email address');
        return;
      }
      if (emgPhone.trim() && !PHONE_RE.test(emgPhone.trim())) {
        setError('Enter a valid emergency contact number');
        return;
      }
      setStep(3);
    }
  };

  const submitJoinRequest = async (e: FormEvent) => {
    e.preventDefault();
    if (submitting || !pg || !selectedBedId) return;
    setError(null);

    if (!admissionDate) {
      setError('Select your move-in / admission date');
      return;
    }
    if (idLast4.trim() && !ID_LAST4_RE.test(idLast4.trim())) {
      setError('Enter exactly the last 4 characters of your ID');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/public/join-admission', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tenantCode: pg.tenantCode,
          bedId: selectedBedId,
          admissionDate,
          resident: {
            full_name: fullName.trim(),
            phone: phone.trim(),
            email: email.trim() || null,
            gender: gender || null,
            date_of_birth: dob || null,
            occupation: occupation.trim() || null,
            emergency_contact_name: emgName.trim() || null,
            emergency_contact_phone: emgPhone.trim() || null,
            id_type: idType,
            id_number_last4: idLast4.trim() || null,
          },
          documents: docs.map((d) => ({
            fileName: d.file.name,
            mimeType: d.file.type,
            dataUrl: d.dataUrl,
            documentType: d.documentType,
          })),
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error || 'Failed to submit join request');
        return;
      }
      setSubmitted({
        businessName: data.businessName,
        buildingName: data.buildingName,
        roomNumber: data.roomNumber,
        bedLabel: data.bedLabel,
        monthlyRent: data.monthlyRent,
      });
    } catch {
      setError('Failed to submit request. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  if (submitted) {
    return (
      <div className="bg-[#FFFEFC] rounded-3xl border border-[#DED6CB] p-6 sm:p-8 shadow-xl space-y-5 text-center">
        <div className="size-14 rounded-2xl bg-[#EBF0E6] text-[#2F6B27] flex items-center justify-center mx-auto">
          <CheckCircle2 className="size-8" />
        </div>
        <div className="space-y-1.5">
          <h2 className="text-xl font-bold text-[#30271F]">Request Sent to PG Owner!</h2>
          <p className="text-xs text-[#77736B] leading-relaxed">
            Your admission request and KYC details have been sent to <strong>{submitted.businessName}</strong> for review.
          </p>
        </div>
        <div className="rounded-2xl bg-[#F5F0E8] border border-[#DED6CB] p-4 text-left text-xs space-y-1.5">
          <div className="flex justify-between">
            <span className="text-[#77736B]">Building</span>
            <span className="font-semibold text-[#30271F]">{submitted.buildingName}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#77736B]">Requested Bed</span>
            <span className="font-semibold text-[#30271F]">
              Room {submitted.roomNumber} · {submitted.bedLabel}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-[#77736B]">Monthly Rent</span>
            <span className="font-semibold text-[#30271F] tabular">{inr(submitted.monthlyRent)}</span>
          </div>
        </div>
        <p className="text-[11.5px] text-[#77736B]">
          Once the PG owner approves your request, your bed will be allocated and your portal login will be activated.
        </p>
        <Button type="button" onClick={onBackToLogin} className="w-full justify-center">
          <ArrowLeft className="size-4" />
          Back to Resident Sign In
        </Button>
      </div>
    );
  }

  return (
    <div className="bg-[#FFFEFC] rounded-3xl border border-[#DED6CB] p-6 sm:p-8 shadow-xl relative overflow-hidden space-y-5">
      <div className="absolute top-0 inset-x-0 h-1.5 bg-[#343B2B]" />

      <div className="flex items-center justify-between gap-2 pb-4 border-b border-[#DED6CB]">
        <div>
          <h1 className="text-xl font-bold text-[#30271F]">Join a PG</h1>
          <p className="text-xs text-[#77736B] mt-0.5">
            Step {step} of 3 · {step === 1 ? 'Find PG & select vacant bed' : step === 2 ? 'Your details' : 'KYC & submit request'}
          </p>
        </div>
        <button
          type="button"
          onClick={onBackToLogin}
          className="inline-flex items-center gap-1 text-xs font-semibold text-[#343B2B] hover:underline cursor-pointer"
        >
          <ArrowLeft className="size-3.5" />
          Sign in
        </button>
      </div>

      {error && <ErrorBanner error={error} />}

      {step === 1 && (
        <div className="space-y-4">
          <form onSubmit={lookupPg} className="flex gap-2 items-end">
            <div className="flex-1">
              <Field label="PG Unique Code" required hint="Ask your PG owner for the 4-digit code (e.g. 0001)">
                {(id) => (
                  <Input
                    id={id}
                    value={pgCode}
                    onChange={(e) => setPgCode(e.target.value)}
                    placeholder="e.g. 0001"
                    className="h-10 uppercase"
                  />
                )}
              </Field>
            </div>
            <Button type="submit" busy={lookupBusy} className="h-10 shrink-0">
              <Search className="size-4" />
              Find PG
            </Button>
          </form>

          {pg && (
            <div className="space-y-4 pt-2 border-t border-[#ECE5DA]">
              <div className="flex items-center justify-between gap-2 bg-[#EBF0E6]/60 border border-[#CAD7BF] rounded-xl px-3.5 py-2.5">
                <div className="flex items-center gap-2 min-w-0">
                  <Building2 className="size-4 text-[#343B2B] shrink-0" />
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[#30271F] truncate">{pg.businessName}</p>
                    <p className="text-[11px] text-[#56634C]">Code: {pg.tenantCode}</p>
                  </div>
                </div>
                {pg.buildings.length > 1 && (
                  <select
                    value={building?.id || ''}
                    onChange={(e) => {
                      setBuildingId(e.target.value);
                      setFloorIdx(0);
                      setSelectedBedId('');
                    }}
                    className="h-8 rounded-lg border border-[#CAD7BF] bg-white px-2 text-xs font-medium text-[#30271F]"
                  >
                    {pg.buildings.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {floors.length === 0 ? (
                <p className="text-xs text-[#77736B] text-center py-4">No floors or rooms available yet in this PG.</p>
              ) : (
                <>
                  <div className="flex gap-1.5 overflow-x-auto pb-1">
                    {floors.map((f, idx) => (
                      <button
                        key={f.floor_id}
                        type="button"
                        onClick={() => setFloorIdx(idx)}
                        className={cx(
                          'px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap cursor-pointer border transition-colors',
                          idx === floorIdx
                            ? 'bg-[#343B2B] text-white border-[#343B2B]'
                            : 'bg-[#F5F0E8] text-[#30271F] border-[#DED6CB] hover:bg-[#ECE5DA]',
                        )}
                      >
                        {f.floor_name}
                      </button>
                    ))}
                  </div>

                  <div className="space-y-3 max-h-72 overflow-y-auto pr-1">
                    {floor?.rooms.map((r) => {
                      const vacantCount = r.beds.filter((b) => b.available).length;
                      return (
                        <div key={r.room_id} className="rounded-xl border border-[#DED6CB] bg-[#FFFEFC] p-3 space-y-2.5">
                          <div className="flex items-center justify-between gap-2">
                            <div>
                              <p className="text-sm font-bold text-[#30271F]">Room {r.room_number}</p>
                              <p className="text-[11px] text-[#77736B]">
                                {r.capacity === 1 ? 'Single' : `${r.capacity} Sharing`} · {inr(r.rent)}/month
                              </p>
                            </div>
                            <span
                              className={cx(
                                'text-[11px] font-semibold px-2 py-0.5 rounded-full border',
                                vacantCount > 0
                                  ? 'bg-[#EBF0E6] text-[#2F6B27] border-[#CAD7BF]'
                                  : 'bg-[#F5F0E8] text-[#77736B] border-[#DED6CB]',
                              )}
                            >
                              {vacantCount} vacant
                            </span>
                          </div>
                          <div className="flex flex-wrap gap-2">
                            {r.beds.map((b) => {
                              const picked = b.bed_id === selectedBedId;
                              return (
                                <button
                                  key={b.bed_id}
                                  type="button"
                                  disabled={!b.available}
                                  onClick={() => setSelectedBedId(b.bed_id)}
                                  className={cx(
                                    'inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-all',
                                    !b.available
                                      ? 'bg-[#F5F0E8] text-[#A59D90] border-[#ECE5DA] cursor-not-allowed line-through'
                                      : picked
                                        ? 'bg-[#343B2B] text-white border-[#343B2B] cursor-pointer shadow-xs'
                                        : 'bg-white text-[#30271F] border-[#DED6CB] hover:border-[#343B2B] cursor-pointer',
                                  )}
                                >
                                  <BedDouble className="size-3.5" />
                                  <span>{b.label}</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </>
              )}
            </div>
          )}

          <div className="pt-2 flex justify-end">
            <Button type="button" onClick={goNext} disabled={!pg || !selectedBedId}>
              Next
              <ArrowRight className="size-4" />
            </Button>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="space-y-3">
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label="Full name" required>
              {(id) => <Input id={id} value={fullName} onChange={(e) => setFullName(e.target.value)} placeholder="Your full name" />}
            </Field>
            <Field label="Mobile number" required>
              {(id) => <Input id={id} value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="e.g. 9876543210" />}
            </Field>
            <Field label="Email">
              {(id) => <Input id={id} type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" />}
            </Field>
            <Field label="Gender">
              {(id) => (
                <Select id={id} value={gender} onChange={(e) => setGender(e.target.value)}>
                  <option value="">Select</option>
                  <option value="male">Male</option>
                  <option value="female">Female</option>
                  <option value="other">Other</option>
                </Select>
              )}
            </Field>
            <Field label="Date of birth">
              {(id) => <Input id={id} type="date" value={dob} onChange={(e) => setDob(e.target.value)} />}
            </Field>
            <Field label="Occupation">
              {(id) => <Input id={id} value={occupation} onChange={(e) => setOccupation(e.target.value)} placeholder="Student / Working" />}
            </Field>
            <Field label="Emergency contact name">
              {(id) => <Input id={id} value={emgName} onChange={(e) => setEmgName(e.target.value)} />}
            </Field>
            <Field label="Emergency contact mobile">
              {(id) => <Input id={id} value={emgPhone} onChange={(e) => setEmgPhone(e.target.value)} />}
            </Field>
          </div>
          <div className="pt-2 flex justify-between">
            <Button type="button" variant="secondary" onClick={() => setStep(1)}>
              <ArrowLeft className="size-4" />
              Back
            </Button>
            <Button type="button" onClick={goNext}>
              Next
              <ArrowRight className="size-4" />
            </Button>
          </div>
        </div>
      )}

      {step === 3 && (
        <form onSubmit={submitJoinRequest} className="space-y-4">
          <div className="grid sm:grid-cols-2 gap-3">
            <Field label="Move-in date" required>
              {(id) => <Input id={id} type="date" value={admissionDate} onChange={(e) => setAdmissionDate(e.target.value)} />}
            </Field>
            <Field label="ID type">
              {(id) => (
                <Select id={id} value={idType} onChange={(e) => setIdType(e.target.value)}>
                  <option value="aadhaar">Aadhaar</option>
                  <option value="pan">PAN</option>
                  <option value="passport">Passport</option>
                  <option value="driving_licence">Driving Licence</option>
                </Select>
              )}
            </Field>
            <Field label="ID last 4 digits" hint="Last 4 characters only">
              {(id) => <Input id={id} maxLength={4} value={idLast4} onChange={(e) => setIdLast4(e.target.value)} placeholder="e.g. 1234" />}
            </Field>
            <Field label="Document type">
              {(id) => (
                <Select id={id} value={docType} onChange={(e) => setDocType(e.target.value)}>
                  {DOC_TYPES.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.label}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          </div>

          <div className="rounded-xl border border-dashed border-[#CAD7BF] bg-[#F5F0E8]/60 p-3.5 space-y-2.5">
            <label className="flex items-center justify-center gap-2 text-xs font-semibold text-[#343B2B] cursor-pointer">
              <FileUp className="size-4" />
              <span>Upload KYC document (JPEG, PNG, PDF · max 5 MB)</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,application/pdf"
                multiple
                onChange={(e) => {
                  void handleAddFiles(e.target.files);
                  e.target.value = '';
                }}
                className="hidden"
              />
            </label>
            {docs.length > 0 && (
              <ul className="space-y-1.5 text-xs">
                {docs.map((d, idx) => (
                  <li key={`${d.file.name}-${idx}`} className="flex items-center justify-between bg-white rounded-lg px-2.5 py-1.5 border border-[#DED6CB]">
                    <span className="truncate pr-2 text-[#30271F]">
                      {d.file.name} <span className="text-[#77736B]">({fmtBytes(d.file.size)})</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setDocs((prev) => prev.filter((_, i) => i !== idx))}
                      className="text-bad hover:opacity-80 cursor-pointer"
                      aria-label="Remove file"
                    >
                      <Trash2 className="size-3.5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {selectedRoom && selectedBed && selectedFloor && building && (
            <div className="rounded-xl bg-[#EBF0E6]/60 border border-[#CAD7BF] p-3 text-xs space-y-1">
              <p className="font-semibold text-[#30271F]">
                {pg?.businessName} · {building.name}
              </p>
              <p className="text-[#56634C]">
                {selectedFloor.floor_name} · Room {selectedRoom.room_number} · Bed {selectedBed.label} ({inr(selectedRoom.rent)}/mo)
              </p>
            </div>
          )}

          <div className="pt-2 flex justify-between">
            <Button type="button" variant="secondary" onClick={() => setStep(2)}>
              <ArrowLeft className="size-4" />
              Back
            </Button>
            <Button type="submit" busy={submitting}>
              Send Join Request
              <ArrowRight className="size-4" />
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
