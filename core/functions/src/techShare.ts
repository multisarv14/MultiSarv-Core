/**
 * DEV-000270: Tech Associate share of profit — pure maths, no Firestore (tested in techShare.test.ts).
 *
 * Per month (IST date "YYYY-MM"):
 *   revenue  = basic amount (before GST) of money received against invoices: receipt × subtotal / total
 *   expenses = Finance → Accounts expense entries
 *   profit   = revenue − expenses; a month with a loss gives 0 (never a negative share)
 *   share    = profit × % for each associate active in that month (start date … end date)
 * Advances (receipt with no invoice) are not revenue yet.
 */
export interface ShareReceipt {
  id: string;
  number: string;
  date: string;
  amount: number;
  invoiceNumber?: string;
  /** Invoice subtotal (before GST) and total; missing = not against an invoice. */
  subtotal?: number;
  total?: number;
}
export interface ShareExpense {
  date: string;
  amount: number;
}
export interface ShareAssociate {
  id: string;
  name: string;
  sharePercent: number;
  startDate: string;
  endDate?: string | null;
}

const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const monthOf = (d: string) => d.slice(0, 7);

/** Months from `from` to `to` (both "YYYY-MM"), oldest first. */
export function monthsBetween(from: string, to: string): string[] {
  const out: string[] = [];
  let [y, m] = from.split("-").map(Number);
  const [ty, tm] = to.split("-").map(Number);
  while (y < ty || (y === ty && m <= tm)) {
    out.push(`${y}-${String(m).padStart(2, "0")}`);
    m++;
    if (m > 12) {
      m = 1;
      y++;
    }
    if (out.length > 600) break;
  }
  return out;
}

export function basicOf(r: ShareReceipt): number {
  if (!r.total || r.subtotal == null) return 0;
  return r2((r.amount * r.subtotal) / r.total);
}

export function computeShares(receipts: ShareReceipt[], expenses: ShareExpense[], associates: ShareAssociate[], thisMonth: string) {
  const starts = associates.map((a) => monthOf(a.startDate)).sort();
  const first = [starts[0], ...receipts.map((r) => monthOf(r.date)), ...expenses.map((e) => monthOf(e.date))].filter(Boolean).sort()[0] ?? thisMonth;
  const months = monthsBetween(first < thisMonth ? first : thisMonth, thisMonth).map((month) => {
    const rs = receipts.filter((r) => monthOf(r.date) === month && basicOf(r) > 0);
    const revenue = r2(rs.reduce((s, r) => s + basicOf(r), 0));
    const exp = r2(expenses.filter((e) => monthOf(e.date) === month).reduce((s, e) => s + e.amount, 0));
    const profit = r2(revenue - exp);
    return { month, revenue, expenses: exp, profit, receipts: rs.map((r) => ({ id: r.id, number: r.number, date: r.date, invoiceNumber: r.invoiceNumber ?? "", basic: basicOf(r) })) };
  });
  const people = associates.map((a) => {
    const from = monthOf(a.startDate);
    const to = a.endDate ? monthOf(a.endDate) : "9999-12";
    const rows = months
      .filter((m) => m.month >= from && m.month <= to)
      .map((m) => ({ month: m.month, profit: m.profit, share: m.profit > 0 ? r2((m.profit * a.sharePercent) / 100) : 0 }));
    return { id: a.id, name: a.name, sharePercent: a.sharePercent, months: rows, total: r2(rows.reduce((s, x) => s + x.share, 0)) };
  });
  return { months: months.reverse(), associates: people };
}
