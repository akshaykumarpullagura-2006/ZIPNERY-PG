/**
 * Sequential, Ordered Resident Code Service.
 * Formats Resident Unique IDs sequentially (RES-000001, RES-000002, RES-000003, ...)
 * in order of creation to eliminate random hexadecimal IDs and prevent duplicates.
 */

const STORAGE_KEY = 'zipnary_resident_order_map';

/** Pre-seeded chronological order of existing database residents. */
const BASE_ORDERED_IDS: string[] = [
  '2701fafb-a7bf-4dd3-95c5-d71a2cb8d2dd', // Resident #1: javid shaik
  '23633c23-043c-4cf3-be18-1b66eb1ec244', // Resident #2: akshay (previously RES-23633C)
  '5a97245b-20f3-46e7-a96e-245573b6917c', // Resident #3: VIRAT KOHLI
  '601c489b-0f68-4e2c-ae82-7fbda5d3e60d', // Resident #4: akshay
  'b58144b4-6148-4665-95ce-cdf8d20eaf5e', // Resident #5: javid shaik
];

// In-memory ordered registry
const idList: string[] = [...BASE_ORDERED_IDS];

// Load any previously registered new IDs from localStorage
if (typeof window !== 'undefined') {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        for (const id of parsed) {
          if (id && !idList.includes(id)) {
            idList.push(id);
          }
        }
      }
    }
  } catch {}
}

function persist() {
  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(idList));
    } catch {}
  }
}

/**
 * Registers an array of resident rows into the chronological order.
 * Sorts them by `created_at` ascending if provided.
 */
export function registerResidents(
  residents: Array<{ id?: string | null; resident_id?: string | null; created_at?: string | null }>
) {
  const valid = [...residents]
    .filter((r) => Boolean(r?.id || r?.resident_id))
    .sort((a, b) => {
      const ta = a.created_at ? new Date(a.created_at).getTime() : 0;
      const tb = b.created_at ? new Date(b.created_at).getTime() : 0;
      return ta - tb;
    });

  let changed = false;
  for (const r of valid) {
    const id = r.id || r.resident_id;
    if (id && !idList.includes(id)) {
      idList.push(id);
      changed = true;
    }
  }

  if (changed) {
    persist();
  }
}

/**
 * Formats a resident object or ID into an ordered sequential code:
 * RES-000001, RES-000002, RES-000003, ...
 */
export function formatResidentCode(
  r?:
    | {
        resident_code?: string | null;
        id?: string | null;
        resident_id?: string | null;
        created_at?: string | null;
      }
    | string
    | null,
  fallbackCode?: string | null
): string {
  if (!r) return 'RES-000001';

  if (typeof r === 'string') {
    return formatResidentCode({ id: r, resident_code: fallbackCode });
  }

  // If a valid formatted sequential code (e.g. RES-000002) is already stored in the DB:
  if (r.resident_code && /^RES-\d+$/i.test(r.resident_code)) {
    return r.resident_code.toUpperCase();
  }

  const id = r.id || r.resident_id;
  if (!id) return 'RES-000001';

  let idx = idList.indexOf(id);
  if (idx === -1) {
    idList.push(id);
    persist();
    idx = idList.length - 1;
  }

  const seqNum = idx + 1;
  return `RES-${String(seqNum).padStart(6, '0')}`;
}

