/**
 * DEV-000267: Quotation → Proforma → Invoice (one per payment). Pure rules only (no database), so they are tested
 * in finDocs.test.ts. finance.ts stores all three kinds in `fin_invoices` with a `kind` field; an old invoice has
 * no `kind` and counts as a normal invoice.
 */

export const DOC_KINDS = ["invoice", "proforma", "quotation"] as const;
export type DocKind = (typeof DOC_KINDS)[number];

/** Missing or unknown kind = a normal (tax) invoice, so invoices made before DEV-000267 keep working. */
export const kindOf = (v: unknown): DocKind => (v === "proforma" || v === "quotation" ? v : "invoice");

/** Each kind has its own number series: INV/2026-27/0001, PI/2026-27/0001, QUO/2026-27/0001. */
export const SERIES: Record<DocKind, "INV" | "PI" | "QUO"> = { invoice: "INV", proforma: "PI", quotation: "QUO" };

/** Only real invoices are revenue / outstanding. A proforma is a request for money, a quotation a price offer. */
export const isRevenue = (d: { kind?: unknown }) => kindOf(d.kind) === "invoice";

/** Which kinds take a payment receipt: an issued, not fully paid invoice or proforma. */
export function canTakePayment(d: { kind?: unknown; status?: unknown }): boolean {
  return kindOf(d.kind) !== "quotation" && (d.status === "issued" || d.status === "partial");
}

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

export interface DocLine {
  description: string;
  sac: string;
  qty: number;
  rate: number;
  gstRate: number;
  taxable: number;
  tax: number;
}

export interface ProformaForPart {
  number: string;
  lines: DocLine[];
  interState: boolean;
  total: number;
  paid: number;
}

/**
 * The invoice for one payment against a proforma, for exactly `amount` (tax included).
 *
 * - Whole proforma paid at once: the proforma's own lines.
 * - Part payment: each line's share of the amount (amount ÷ proforma total), so GST stays in proportion.
 * - Last payment (amount = balance): what is left of each line, so all the invoices together add up to the proforma.
 *
 * `billed[i]` is the taxable value of line i already invoiced. The total is always exactly `amount`; paise left by
 * rounding go into round off. Returns the new `billed` too.
 */
export function partInvoice(pf: ProformaForPart, billed: number[], amount: number) {
  const balance = r2(pf.total - pf.paid);
  const amt = r2(amount);
  if (!(amt > 0) || amt > balance) throw new Error("overpay");
  const last = amt === balance;
  const whole = last && pf.paid === 0;
  const done = pf.lines.map((_, i) => r2(Number(billed[i] ?? 0)));
  const ratio = amt / pf.total;

  const picked = pf.lines.map((l, i) => {
    const taxable = whole ? l.taxable : last ? Math.max(0, r2(l.taxable - done[i])) : r2(l.taxable * ratio);
    return { i, taxable };
  });
  let lines: DocLine[] = picked
    .filter((p) => whole || p.taxable > 0)
    .map(({ i, taxable }) => {
      const l = pf.lines[i];
      if (whole) return { ...l };
      return { description: `${l.description} (part payment against ${pf.number})`, sac: l.sac, qty: 1, rate: taxable, gstRate: l.gstRate, taxable, tax: r2((taxable * l.gstRate) / 100) };
    });
  // A tiny payment can round every share to 0: keep one line so the invoice still says what it is for.
  if (lines.length === 0) {
    const l = pf.lines[0];
    lines = [{ description: `${l.description} (part payment against ${pf.number})`, sac: l.sac, qty: 1, rate: 0, gstRate: l.gstRate, taxable: 0, tax: 0 }];
  }

  const subtotal = r2(lines.reduce((s, l) => s + l.taxable, 0));
  const tax = r2(lines.reduce((s, l) => s + l.tax, 0));
  const igst = pf.interState ? tax : 0;
  const cgst = pf.interState ? 0 : r2(tax / 2);
  const sgst = pf.interState ? 0 : r2(tax - cgst);
  const exact = r2(subtotal + tax);
  const newBilled = pf.lines.map((_, i) => r2(done[i] + (picked[i].taxable || 0)));
  return {
    lines,
    interState: pf.interState,
    subtotal,
    cgst,
    sgst,
    igst,
    tax,
    roundOff: r2(amt - exact),
    total: amt,
    /** Taxable value of each proforma line in this invoice (to undo if the receipt is cancelled). */
    partTaxable: picked.map((p) => p.taxable),
    billed: newBilled,
  };
}

/** Cancelling a receipt: take its invoice's share back off the proforma's billed lines. */
export function unbill(billed: number[], partTaxable: number[]): number[] {
  const n = Math.max(billed.length, partTaxable.length);
  return Array.from({ length: n }, (_, i) => Math.max(0, r2(Number(billed[i] ?? 0) - Number(partTaxable[i] ?? 0))));
}

/** Status of a proforma or invoice after its paid amount changes. */
export const statusAfterPay = (paid: number, total: number) => (paid <= 0 ? "issued" : paid >= total ? "paid" : "partial");

/** Title on the print and the email. A seller without a GSTIN must not call it a Tax Invoice. */
export function docTitle(kind: DocKind, sellerHasGstin: boolean): string {
  if (kind === "quotation") return "Quotation";
  if (kind === "proforma") return "Proforma Invoice";
  return sellerHasGstin ? "Tax Invoice" : "Invoice";
}
