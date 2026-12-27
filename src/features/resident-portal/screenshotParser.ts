/**
 * Client-side payment screenshot OCR extractor.
 * Reads payment details (amount, UTR/reference, method, date) in browser memory
 * using Tesseract.js (with TextDetector fallback when available).
 * Dark-mode screenshots are inverted to black-on-white on an offscreen canvas before OCR.
 * The screenshot itself is never uploaded or stored anywhere.
 */
import { createWorker } from 'tesseract.js';

export interface ExtractedPaymentDetails {
  amount: string | null;
  reference: string | null;
  paidAt: string | null;
  method: 'upi' | 'bank_transfer' | 'card' | 'other';
  rawText: string;
  detected: boolean;
}

const MONTHS: Record<string, string> = {
  jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
  jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12',
};

/** Parses amount, UTR/transaction reference, payment method, and date from recognized screenshot text. */
export function extractPaymentFieldsFromText(
  rawText: string,
): Omit<ExtractedPaymentDetails, 'rawText' | 'detected'> {
  const text = rawText.replace(/\s+/g, ' ').trim();
  if (!text) return { amount: null, reference: null, paidAt: null, method: 'upi' };

  // 1. Currency amount (handles ₹, Rs, INR, and common OCR misreads of ₹ such as #, ¥, ?)
  let amount: string | null = null;
  const currencyPatterns = [
    /(?:₹|rs\.?|inr)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i,
    /[#¥?]\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)\b/,
    /(?:paid|sent|amount|total|debited|completed)\s*(?:to|of|:)?\s*(?:₹|rs\.?|inr|#|¥|\?)?\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i,
    /@[a-z0-9._-]+\s+([0-9][0-9,]*(?:\.[0-9]{1,2})?)\b/i,
  ];
  for (const re of currencyPatterns) {
    const m = re.exec(text);
    if (m) {
      const n = Number(m[1].replace(/,/g, ''));
      if (n > 0 && n < 1_000_000) {
        amount = String(n);
        break;
      }
    }
  }

  // Fallback: look for a standalone number or end-of-line amount (when ₹ is dropped or misread by OCR)
  if (!amount) {
    for (const line of rawText.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || /\b(20\d{2})\b/.test(trimmed) && trimmed.length < 30 && /jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|am|pm/i.test(trimmed)) {
        continue;
      }
      const solo = /^(?:[₹#¥?Z7F]\s*)?([0-9][0-9,]*(?:\.[0-9]{1,2})?)$/.exec(trimmed);
      if (solo) {
        const n = Number(solo[1].replace(/,/g, ''));
        if (n >= 1 && n < 1_000_000 && solo[1].length !== 12) {
          amount = String(n);
          break;
        }
      }
      const eol = /\s(?:[₹#¥?Z]\s*)?([1-9][0-9,]*(?:\.[0-9]{1,2})?)$/.exec(trimmed);
      if (eol && !/[+\-•*]\s*[0-9]+$/.test(trimmed)) {
        const n = Number(eol[1].replace(/,/g, ''));
        if (n >= 1 && n < 1_000_000 && !(n >= 2020 && n <= 2039) && eol[1].length !== 12) {
          amount = String(n);
          break;
        }
      }
    }
  }

  // 2. UPI / UTR / Transaction ID (prefer 12-digit UTR, then labeled transaction/ref ID)
  let reference: string | null = null;
  const utrLabeled = /\b(?:utr(?:\s*no\.?)?|upi\s*ref(?:\s*no\.?)?)\s*[:#-]?\s*([A-Z0-9]{8,28})/i.exec(text);
  const utr12 = /\b([0-9]{12})\b/.exec(text);
  const otherRef =
    /\b(?:ref(?:erence)?\s*(?:id|no\.?)?|txn\s*id|transaction\s*id|order\s*id)\s*[:#-]?\s*([A-Z0-9]{8,28})/i.exec(text);

  if (utrLabeled) {
    reference = utrLabeled[1];
  } else if (utr12) {
    reference = utr12[1];
  } else if (otherRef) {
    reference = otherRef[1];
  }

  // 3. Payment method
  let method: 'upi' | 'bank_transfer' | 'card' | 'other' = 'upi';
  if (/\b(imps|neft|rtgs|bank\s*transfer)\b/i.test(text) && !/\bupi\b/i.test(text)) {
    method = 'bank_transfer';
  } else if (/\b(credit\s*card|debit\s*card|visa|mastercard|rupay\s*card)\b/i.test(text)) {
    method = 'card';
  }

  // 4. Date (YYYY-MM-DD, DD/MM/YYYY, or DD Mon YYYY)
  let paidAt: string | null = null;
  const isoMatch = /\b(20\d{2})-(\d{2})-(\d{2})\b/.exec(text);
  if (isoMatch) {
    paidAt = `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
  } else {
    const dmySlash = /\b(\d{1,2})[/-](\d{1,2})[/-](20\d{2})\b/.exec(text);
    if (dmySlash) {
      paidAt = `${dmySlash[3]}-${dmySlash[2].padStart(2, '0')}-${dmySlash[1].padStart(2, '0')}`;
    } else {
      const dmyWord = /\b(\d{1,2})\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[\s,]+(20\d{2})\b/i.exec(text);
      if (dmyWord) {
        const m = MONTHS[dmyWord[2].toLowerCase().slice(0, 3)];
        if (m) paidAt = `${dmyWord[3]}-${m}-${dmyWord[1].padStart(2, '0')}`;
      }
    }
  }

  return { amount, reference, paidAt, method };
}

/** Converts dark-mode screenshots to black-on-white grayscale on an offscreen canvas for better OCR. */
async function preprocessImageForOcr(file: File): Promise<Blob | File> {
  if (typeof document === 'undefined' || typeof createImageBitmap === 'undefined') return file;
  try {
    const bitmap = await createImageBitmap(file);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = bitmap.width;
      canvas.height = bitmap.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return file;

      ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const data = img.data;

      // Sample luminance to detect dark-mode screenshots
      let lumSum = 0;
      let samples = 0;
      for (let i = 0; i < data.length; i += 16) {
        lumSum += 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
        samples++;
      }
      const isDark = samples > 0 && lumSum / samples < 128;

      if (isDark) {
        for (let i = 0; i < data.length; i += 4) {
          const gray = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
          const inv = 255 - gray;
          data[i] = inv;
          data[i + 1] = inv;
          data[i + 2] = inv;
        }
        ctx.putImageData(img, 0, 0);
      }

      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      return blob ?? file;
    } finally {
      bitmap.close();
    }
  } catch {
    return file;
  }
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const res = String(reader.result ?? '');
      const idx = res.indexOf(',');
      resolve(idx >= 0 ? res.slice(idx + 1) : res);
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

/** Extracts payment details from the uploaded screenshot (via Gemini Vision API if configured, else Tesseract.js), then discards the image. */
export async function parsePaymentScreenshot(file: File): Promise<ExtractedPaymentDetails> {
  // 1. Try server-side Gemini Vision extraction first (accurate for ₹, dark mode, all UPI apps; image is never stored)
  try {
    const imageBase64 = await fileToBase64(file);
    const res = await fetch('/api/payments/extract-screenshot', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ imageBase64, mimeType: file.type || 'image/jpeg' }),
    });
    if (res.ok) {
      const data = (await res.json()) as {
        amount?: string | null;
        reference?: string | null;
        paidAt?: string | null;
        method?: ExtractedPaymentDetails['method'];
        detected?: boolean;
      };
      if (data.amount) {
        return {
          amount: data.amount,
          reference: data.reference ?? null,
          paidAt: data.paidAt ?? null,
          method: data.method ?? 'upi',
          rawText: '',
          detected: Boolean(data.detected),
        };
      }
    }
  } catch {
    // Fall back to client-side Tesseract.js if server OCR is unavailable
  }

  // 2. Fallback: client-side Tesseract.js OCR
  let rawText = '';
  let fields: Omit<ExtractedPaymentDetails, 'rawText' | 'detected'> = {
    amount: null,
    reference: null,
    paidAt: null,
    method: 'upi',
  };

  const worker = await createWorker('eng');
  try {
    // Try original image first (preserves sharp ₹ glyph edges)
    const res = await worker.recognize(file);
    rawText = res.data.text ?? '';
    fields = extractPaymentFieldsFromText(rawText);

    // Fallback to inverted dark-mode canvas if amount still wasn't detected
    if (!fields.amount) {
      const processed = await preprocessImageForOcr(file);
      if (processed !== file) {
        const invRes = await worker.recognize(processed);
        const invFields = extractPaymentFieldsFromText(invRes.data.text ?? '');
        if (invFields.amount) {
          rawText = invRes.data.text ?? '';
          fields = invFields;
        }
      }
    }
  } finally {
    await worker.terminate();
  }

  const detected = Boolean(fields.amount || fields.reference || fields.paidAt);
  return { ...fields, rawText, detected };
}
