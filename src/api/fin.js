import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCompany } from "@/context/company";
import { t } from "@/i18n";
import { callCore, errorMessage } from "@/lib/firebase";
/**
 * Billing / Invoicing / Receipts / Accounts — core `fin*` callables (fakt super admin).
 * Sagle reads ekach `["fin"]` key khali: kuthehi badal zala ki sagle finance pages tazya.
 */
const KEY = "fin";
const READ = { timeout: 20_000 };
const read = (name, data = {}) => callCore(name, data, READ);
const q = (key, name, data = {}) => ({
    queryKey: [KEY, ...key],
    queryFn: () => read(name, data),
    retry: 1,
});
// ── Reads ────────────────────────────────────────────────────────────
export const useClients = () => useQuery(q(["clients"], "finClients"));
export const useInvoices = () => useQuery(q(["invoices"], "finInvoices"));
export const useInvoice = (id) => useQuery({ ...q(["invoice", id], "finInvoice", { id }), enabled: !!id });
export const useReceipts = () => useQuery(q(["receipts"], "finReceipts"));
export const usePlans = () => useQuery(q(["plans"], "finPlans"));
export const useAccounts = () => useQuery(q(["accounts"], "finAccounts"));
export const useEntries = () => useQuery(q(["entries"], "finEntries"));
export const useSummary = (from, to) => useQuery(q(["summary", from, to], "finSummary", { from, to }));
/** Kuthlahi badal → sagle finance reads tazya (invoice ↔ receipt ↔ accounts jodlele). */
export function useFinRefresh() {
    const qc = useQueryClient();
    return () => qc.invalidateQueries({ queryKey: [KEY] });
}
// ── Writes ───────────────────────────────────────────────────────────
const write = (name, data) => callCore(name, data);
export const saveClient = (id, data) => write("finSaveClient", { id, data });
export const saveInvoice = (id, data) => write("finSaveInvoice", { id, data });
export const invoiceAction = (id, action, extra = {}) => write("finInvoiceAction", { id, action, ...extra });
export const saveReceipt = (data) => write("finSaveReceipt", { data });
export const cancelReceipt = (id, reason) => write("finCancelReceipt", { id, reason });
export const savePlan = (id, data) => write("finSavePlan", { id, data });
export const generateInvoice = (planId) => write("finGenerateInvoice", { planId });
export const saveAccount = (id, data) => write("finSaveAccount", { id, data });
export const saveEntry = (id, data) => write("finSaveEntry", { id, data });
export const deleteEntry = (id) => write("finDeleteEntry", { id });
/** Server cha `finBadField` → field cha vachnyajoga naav. */
export function finError(err) {
    const field = err?.details?.field;
    if (field)
        return t("core.err.finBadField", { field: FIELD[field.replace(/^lines\.\d+\./, "line.")] ?? field.replace(/^lines\.(\d+)\./, (_, i) => `line ${Number(i) + 1} `) });
    return errorMessage(err);
}
const FIELD = {
    name: "Name",
    gstin: "GSTIN",
    email: "Email",
    stateCode: "State code",
    clientId: "Client",
    date: "Date",
    dueDate: "Due date",
    lines: "Line items",
    "line.description": "Item description",
    "line.qty": "Quantity",
    "line.rate": "Rate",
    "line.gstRate": "GST rate",
    amount: "Amount",
    mode: "Payment mode",
    invoiceId: "Invoice",
    accountId: "Account",
    cycle: "Billing cycle",
    startDate: "Start date",
    nextBillDate: "Next bill date",
    category: "Category",
    reason: "Reason",
    opening: "Opening balance",
};
// ── Labels / helpers ─────────────────────────────────────────────────
export const MODE_LABEL = { upi: "UPI", bank: "Bank transfer", cash: "Cash", cheque: "Cheque", card: "Card", other: "Other" };
export const CYCLE_LABEL = { monthly: "Monthly", quarterly: "Quarterly", halfYearly: "Half-yearly", yearly: "Yearly" };
export const GST_RATES = [0, 5, 12, 18, 28];
/** GST state codes (GSTIN che pahile 2 ankda) — place of supply. */
export const STATES = [
    ["01", "Jammu & Kashmir"], ["02", "Himachal Pradesh"], ["03", "Punjab"], ["04", "Chandigarh"], ["05", "Uttarakhand"],
    ["06", "Haryana"], ["07", "Delhi"], ["08", "Rajasthan"], ["09", "Uttar Pradesh"], ["10", "Bihar"], ["11", "Sikkim"],
    ["12", "Arunachal Pradesh"], ["13", "Nagaland"], ["14", "Manipur"], ["15", "Mizoram"], ["16", "Tripura"], ["17", "Meghalaya"],
    ["18", "Assam"], ["19", "West Bengal"], ["20", "Jharkhand"], ["21", "Odisha"], ["22", "Chhattisgarh"], ["23", "Madhya Pradesh"],
    ["24", "Gujarat"], ["26", "Dadra & Nagar Haveli and Daman & Diu"], ["27", "Maharashtra"], ["29", "Karnataka"], ["30", "Goa"],
    ["31", "Lakshadweep"], ["32", "Kerala"], ["33", "Tamil Nadu"], ["34", "Puducherry"], ["35", "Andaman & Nicobar"],
    ["36", "Telangana"], ["37", "Andhra Pradesh"], ["38", "Ladakh"], ["97", "Other territory"],
];
export const stateName = (code) => STATES.find(([c]) => c === code)?.[1] ?? "";
/** Aajchi tarikh IST madhe `YYYY-MM-DD`. */
export const todayIso = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
export const addDaysIso = (d, n) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
export const fmtDate = (d) => d ? new Date(`${d.slice(0, 10)}T00:00:00`).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "—";
export const inr = (n) => `₹${(n ?? 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const inr0 = (n) => `₹${Math.round(n ?? 0).toLocaleString("en-IN")}`;
/** Server sarkhach hishob — form madhe live total dakhavnyasathi (save la server parat kadhto). */
export function previewTotals(lines, interState) {
    const r2 = (n) => Math.round((n + Number.EPSILON) * 100) / 100;
    const subtotal = r2(lines.reduce((s, l) => s + r2((Number(l.qty) || 0) * (Number(l.rate) || 0)), 0));
    const tax = r2(lines.reduce((s, l) => s + r2((r2((Number(l.qty) || 0) * (Number(l.rate) || 0)) * (Number(l.gstRate) || 0)) / 100), 0));
    const cgst = interState ? 0 : r2(tax / 2);
    const exact = r2(subtotal + tax);
    const total = Math.round(exact);
    return { subtotal, tax, cgst, sgst: interState ? 0 : r2(tax - cgst), igst: interState ? tax : 0, roundOff: r2(total - exact), total };
}
/** Invoice cha dakhavnyacha status (overdue derived). */
export function invoiceState(i) {
    if (i.status === "draft")
        return { label: "Draft", tone: "neutral" };
    if (i.status === "cancelled")
        return { label: "Cancelled", tone: "neutral" };
    if (i.status === "paid")
        return { label: "Paid", tone: "green" };
    if (i.overdue)
        return { label: "Overdue", tone: "red" };
    return i.status === "partial" ? { label: "Partly paid", tone: "amber" } : { label: "Unpaid", tone: "blue" };
}
/** Aaplya company cha GST state code (Settings → Company Profile GSTIN) — IGST ki CGST+SGST. */
export function useCompanyState() {
    const g = (useCompany()?.gstin ?? "").toUpperCase();
    return /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(g) ? g.slice(0, 2) : "";
}
