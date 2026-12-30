/**
 * DEV-000265: what Sarvi's workspace (sarviEyes.ts) and its replies never carry: secret fields and credential-like text.
 * Pure (no Firestore), so it is unit-tested (`npm test`).
 */
/** A field with such a name is dropped, whatever it holds. */
export const SECRET_FIELD = /password|passwd|token|secret|apikey|api_key|key$|privatekey|otp|credential|cookie|session/i;
/** Text that looks like a credential, wherever it is. */
const SECRET_TEXT = [
  /sk-ant-[A-Za-z0-9_-]+/g,
  /\bgh[pousr]_[A-Za-z0-9]{16,}/g,
  /\bgithub_pat_[A-Za-z0-9_]{20,}/g,
  /\bAIza[0-9A-Za-z_-]{20,}/g,
  /\bya29\.[0-9A-Za-z_.-]{20,}/g,
  /\bAKIA[0-9A-Z]{16}\b/g,
  /\bxox[abprs]-[0-9A-Za-z-]{10,}/g,
  /\beyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g,
];
export const MASKED = "[masked]";
const MAX_TEXT = 1500;
const MAX_ITEMS = 50;

/** Masked first, then cut: a credential cut in half would no longer look like one. */
export const cut = (text: string, max: number) => (text.length > max ? `${text.slice(0, max)}…` : text);

/** Credentials in a text are replaced; a PEM block (private key, certificate) hides the whole text. */
export function maskText(text: string): string {
  if (/-----BEGIN [A-Z ]+-----/.test(text)) return MASKED;
  return SECRET_TEXT.reduce((t, re) => t.replace(re, MASKED), text);
}

export const IST = (d: Date) => `${d.toLocaleString("en-IN", { timeZone: "Asia/Kolkata", year: "numeric", month: "short", day: "2-digit", hour: "2-digit", minute: "2-digit", hour12: false })} IST`;

/** A Firestore value as plain JSON for Sarvi: secret fields dropped, credential-like text masked, times in IST. */
export function maskValue(v: unknown, depth = 0): unknown {
  if (v === null || v === undefined) return null;
  if (typeof v === "string") return cut(maskText(v), MAX_TEXT);
  if (typeof v === "number" || typeof v === "boolean") return v;
  if (v instanceof Date) return IST(v);
  if (typeof (v as { toDate?: unknown }).toDate === "function") return IST((v as { toDate: () => Date }).toDate());
  if (Buffer.isBuffer(v) || v instanceof Uint8Array) return "[bytes]";
  if (typeof (v as { path?: unknown }).path === "string" && typeof (v as { firestore?: unknown }).firestore === "object") return `ref:${(v as { path: string }).path}`;
  if (depth > 6) return "[…]";
  if (Array.isArray(v)) {
    const items = v.slice(0, MAX_ITEMS).map((x) => maskValue(x, depth + 1));
    return v.length > MAX_ITEMS ? [...items, `… ${v.length - MAX_ITEMS} more`] : items;
  }
  if (typeof v === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, x] of Object.entries(v as Record<string, unknown>)) {
      if (SECRET_FIELD.test(k)) continue;
      out[k] = maskValue(x, depth + 1);
    }
    return out;
  }
  return String(v);
}

