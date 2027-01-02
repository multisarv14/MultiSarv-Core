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
const read = <T>(name: string, data: Record<string, unknown> = {}) => callCore<T>(name, data, READ);
const q = <T>(key: unknown[], name: string, data: Record<string, unknown> = {}) => ({
  queryKey: [KEY, ...key],
  queryFn: () => read<T>(name, data),
  retry: 1,
});

/** accepted / declined: quotations only. */
export type InvoiceStatus = "draft" | "issued" | "partial" | "paid" | "cancelled" | "accepted" | "declined";
/** DEV-000267: one list, three kinds. Old invoices have no kind on the server and come back as "invoice". */
export type DocKind = "invoice" | "proforma" | "quotation";
export type PayMode = "upi" | "bank" | "cash" | "cheque" | "card" | "other";
export type Cycle = "monthly" | "quarterly" | "halfYearly" | "yearly";

export interface Client {
  id: string;
  name: string;
  projectId: string;
  gstin: string;
  stateCode: string;
  state: string;
  address: string;
  email: string;
  phone: string;
  contact: string;
  active: boolean;
}

export interface InvoiceLine {
  description: string;
  sac: string;
  qty: number;
  rate: number;
  gstRate: number;
  taxable?: number;
  tax?: number;
}

export interface Invoice {
  id: string;
  kind: DocKind;
  number: string | null;
  status: InvoiceStatus;
  overdue: boolean;
  clientId: string;
  client: { name: string; gstin: string; address: string; state: string; stateCode: string; email: string };
  projectId: string;
  date: string;
  dueDate: string;
  lines: InvoiceLine[];
  interState: boolean;
  subtotal: number;
  cgst: number;
  sgst: number;
  igst: number;
  tax: number;
  roundOff: number;
  total: number;
  paid: number;
  balance: number;
  notes: string;
  terms: string;
  planId: string | null;
  period?: string;
  sentAt: string | null;
  sentTo?: string;
  issuedAt: string | null;
  cancelReason?: string;
  createdAt: string | null;
  /** Proforma: taxable value of each line already invoiced. */
  billed?: number[];
  /** Quotation → its proforma; proforma → its quotation; invoice → the proforma it was paid against. */
  convertedTo?: string;
  quoteId?: string;
  quoteNumber?: string;
  proformaId?: string;
  proformaNumber?: string;
  receiptId?: string;
}

export interface Receipt {
  id: string;
  number: string;
  date: string;
  amount: number;
  mode: PayMode;
  reference: string;
  notes: string;
  invoiceId: string | null;
  invoiceNumber: string | null;
  /** DEV-000267: receipt taken on a proforma; invoiceNumber is then the invoice it made. */
  proformaId?: string | null;
  proformaNumber?: string | null;
  clientId: string;
  client: { name: string; gstin: string };
  projectId: string;
  accountId: string | null;
  status: "active" | "cancelled";
  cancelReason?: string;
  createdAt: string | null;
}

export interface Plan {
  id: string;
  name: string;
  clientId: string;
  clientName: string;
  projectId: string;
  description: string;
  sac: string;
  amount: number;
  gstRate: number;
  cycle: Cycle;
  startDate: string;
  nextBillDate: string;
  dueDays: number;
  status: "active" | "paused" | "cancelled";
  lastInvoiceId: string | null;
}

/** DEV-000269: own services list (Finance → Services), picked into invoice lines. */
export type ServiceUnit = "one-time" | "month" | "year" | "hour" | "item";
export const SERVICE_UNIT: Record<ServiceUnit, string> = { "one-time": "One-time", month: "Per month", year: "Per year", hour: "Per hour", item: "Per item" };
export interface Service {
  id: string;
  name: string;
  group: string;
  description: string;
  sac: string;
  rate: number;
  unit: ServiceUnit;
  active: boolean;
}

export interface Account {
  id: string;
  name: string;
  type: "bank" | "cash" | "upi" | "other";
  number: string;
  opening: number;
  openingDate: string | null;
  active: boolean;
  balance: number;
}

export interface Entry {
  id: string;
  type: "income" | "expense";
  date: string;
  amount: number;
  accountId: string;
  projectId: string;
  category: string;
  description: string;
  reference: string;
  source: "manual" | "receipt";
  receiptId?: string;
  createdAt: string | null;
}

export interface ProjectFin {
  invoiced: number;
  received: number;
  outstanding: number;
  overdue: number;
  income: number;
  expense: number;
  plans: number;
  due: number;
}

export interface Summary {
  from: string;
  to: string;
  today: string;
  projects: Record<string, ProjectFin>;
  months: { month: string; income: number; expense: number; net: number }[];
  categories: { category: string; type: string; amount: number }[];
}

export interface Seller {
  /** Marketing (brand) name. */
  name: string;
  /** DEV-000268: legal company name (Founder Hub legal part), falls back to `name` when not filled. */
  legalName?: string;
  cin?: string;
  registeredAddress?: string;
  gstin: string;
  pan: string;
  address: string;
  state: string;
  stateCode: string;
  email: string;
  phone: string;
}

// ── Reads ────────────────────────────────────────────────────────────

export const useClients = () => useQuery(q<Client[]>(["clients"], "finClients"));
export const useInvoices = () => useQuery(q<Invoice[]>(["invoices"], "finInvoices"));
export const useInvoice = (id: string | null) =>
  useQuery({ ...q<{ invoice: Invoice; receipts: Receipt[]; made?: Invoice[]; seller: Seller }>(["invoice", id], "finInvoice", { id }), enabled: !!id });
export const useReceipts = () => useQuery(q<Receipt[]>(["receipts"], "finReceipts"));
/** DEV-000268: issuer block (legal name, CIN, registered office) for prints. */
export const useSeller = () => useQuery(q<Seller>(["seller"], "finSeller"));
export const usePlans = () => useQuery(q<Plan[]>(["plans"], "finPlans"));
/** DEV-000270: Tech Associates' share of monthly profit (Founder Hub). */
export interface TechShareMonth {
  month: string;
  revenue: number;
  expenses: number;
  profit: number;
  receipts: { id: string; number: string; date: string; invoiceNumber: string; basic: number }[];
}
export interface TechShares {
  months: TechShareMonth[];
  associates: { id: string; name: string; sharePercent: number; total: number; months: { month: string; profit: number; share: number }[] }[];
}
export const useTechShares = () => useQuery(q<TechShares>(["techShares"], "finTechShares"));
export const useServices = () => useQuery(q<Service[]>(["services"], "finServices"));
export const useAccounts = () => useQuery(q<Account[]>(["accounts"], "finAccounts"));
export const useEntries = () => useQuery(q<Entry[]>(["entries"], "finEntries"));
export const useSummary = (from?: string, to?: string, enabled = true) =>
  useQuery({ ...q<Summary>(["summary", from, to], "finSummary", { from, to }), enabled });

/** Kuthlahi badal → sagle finance reads tazya (invoice ↔ receipt ↔ accounts jodlele). */
export function useFinRefresh() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: [KEY] });
}

// ── Writes ───────────────────────────────────────────────────────────

const write = <T = { id: string }>(name: string, data: Record<string, unknown>) => callCore<T>(name, data);

export const saveClient = (id: string | null, data: Partial<Client>) => write("finSaveClient", { id, data });
export const saveInvoice = (id: string | null, data: Record<string, unknown>) => write("finSaveInvoice", { id, data });
export type InvoiceActionName = "issue" | "send" | "cancel" | "delete" | "convert" | "decline";
export const invoiceAction = (id: string, action: InvoiceActionName, extra: { to?: string; reason?: string } = {}) =>
  write<{ ok: boolean; number?: string; to?: string; proformaId?: string }>("finInvoiceAction", { id, action, ...extra });
export const saveReceipt = (data: Record<string, unknown>) => write<{ id: string; number: string; invoiceNumber?: string | null }>("finSaveReceipt", { data });
export const cancelReceipt = (id: string, reason: string) => write("finCancelReceipt", { id, reason });
export const savePlan = (id: string | null, data: Record<string, unknown>) => write("finSavePlan", { id, data });
export const generateInvoice = (planId: string) => write<{ invoiceId: string }>("finGenerateInvoice", { planId });
export const saveService = (id: string | null, data: Partial<Service>) => write("finSaveService", { id, data });
export const saveAccount = (id: string | null, data: Record<string, unknown>) => write("finSaveAccount", { id, data });
export const saveEntry = (id: string | null, data: Record<string, unknown>) => write("finSaveEntry", { id, data });
export const deleteEntry = (id: string) => write("finDeleteEntry", { id });

/** Server cha `finBadField` → field cha vachnyajoga naav. */
export function finError(err: unknown): string {
  const field = (err as { details?: { field?: string } })?.details?.field;
  if (field) return t("core.err.finBadField", { field: FIELD[field.replace(/^lines\.\d+\./, "line.")] ?? field.replace(/^lines\.(\d+)\./, (_, i) => `line ${Number(i) + 1} `) });
  return errorMessage(err);
}

const FIELD: Record<string, string> = {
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

export const MODE_LABEL: Record<PayMode, string> = { upi: "UPI", bank: "Bank transfer", cash: "Cash", cheque: "Cheque", card: "Card", other: "Other" };
export const CYCLE_LABEL: Record<Cycle, string> = { monthly: "Monthly", quarterly: "Quarterly", halfYearly: "Half-yearly", yearly: "Yearly" };
export const GST_RATES = [0, 5, 12, 18, 28] as const;

/** GST state codes (GSTIN che pahile 2 ankda) — place of supply. */
export const STATES: [string, string][] = [
  ["01", "Jammu & Kashmir"], ["02", "Himachal Pradesh"], ["03", "Punjab"], ["04", "Chandigarh"], ["05", "Uttarakhand"],
  ["06", "Haryana"], ["07", "Delhi"], ["08", "Rajasthan"], ["09", "Uttar Pradesh"], ["10", "Bihar"], ["11", "Sikkim"],
  ["12", "Arunachal Pradesh"], ["13", "Nagaland"], ["14", "Manipur"], ["15", "Mizoram"], ["16", "Tripura"], ["17", "Meghalaya"],
  ["18", "Assam"], ["19", "West Bengal"], ["20", "Jharkhand"], ["21", "Odisha"], ["22", "Chhattisgarh"], ["23", "Madhya Pradesh"],
  ["24", "Gujarat"], ["26", "Dadra & Nagar Haveli and Daman & Diu"], ["27", "Maharashtra"], ["29", "Karnataka"], ["30", "Goa"],
  ["31", "Lakshadweep"], ["32", "Kerala"], ["33", "Tamil Nadu"], ["34", "Puducherry"], ["35", "Andaman & Nicobar"],
  ["36", "Telangana"], ["37", "Andhra Pradesh"], ["38", "Ladakh"], ["97", "Other territory"],
];
export const stateName = (code: string) => STATES.find(([c]) => c === code)?.[1] ?? "";

/** Aajchi tarikh IST madhe `YYYY-MM-DD`. */
export const todayIso = () => new Date(Date.now() + 5.5 * 3600_000).toISOString().slice(0, 10);
export const addDaysIso = (d: string, n: number) => new Date(Date.parse(`${d}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
export const fmtDate = (d: string | null | undefined) =>
  d ? new Date(`${d.slice(0, 10)}T00:00:00`).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "—";
export const inr = (n: number | null | undefined) => `₹${(n ?? 0).toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const inr0 = (n: number | null | undefined) => `₹${Math.round(n ?? 0).toLocaleString("en-IN")}`;

/** Server sarkhach hishob — form madhe live total dakhavnyasathi (save la server parat kadhto). */
export function previewTotals(lines: InvoiceLine[], interState: boolean) {
  const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
  const subtotal = r2(lines.reduce((s, l) => s + r2((Number(l.qty) || 0) * (Number(l.rate) || 0)), 0));
  const tax = r2(lines.reduce((s, l) => s + r2((r2((Number(l.qty) || 0) * (Number(l.rate) || 0)) * (Number(l.gstRate) || 0)) / 100), 0));
  const cgst = interState ? 0 : r2(tax / 2);
  const exact = r2(subtotal + tax);
  const total = Math.round(exact);
  return { subtotal, tax, cgst, sgst: interState ? 0 : r2(tax - cgst), igst: interState ? tax : 0, roundOff: r2(total - exact), total };
}

/** Invoice cha dakhavnyacha status (overdue derived). Quotation: Sent / Expired / Accepted / Declined. */
export function invoiceState(i: Pick<Invoice, "status" | "overdue"> & { kind?: DocKind }): { label: string; tone: "neutral" | "blue" | "amber" | "green" | "red" } {
  if (i.status === "draft") return { label: "Draft", tone: "neutral" };
  if (i.status === "cancelled") return { label: "Cancelled", tone: "neutral" };
  if (i.kind === "quotation") {
    if (i.status === "accepted") return { label: "Accepted", tone: "green" };
    if (i.status === "declined") return { label: "Declined", tone: "neutral" };
    return i.overdue ? { label: "Expired", tone: "red" } : { label: "Sent", tone: "blue" };
  }
  if (i.status === "paid") return { label: i.kind === "proforma" ? "Fully paid" : "Paid", tone: "green" };
  if (i.overdue) return { label: "Overdue", tone: "red" };
  return i.status === "partial" ? { label: "Partly paid", tone: "amber" } : { label: "Unpaid", tone: "blue" };
}

/** Names of each kind on screen. */
export const KIND: Record<DocKind, { one: string; many: string; series: string; due: string }> = {
  invoice: { one: "Invoice", many: "Invoices", series: "INV", due: "Due date" },
  proforma: { one: "Proforma", many: "Proforma", series: "PI", due: "Pay by" },
  quotation: { one: "Quotation", many: "Quotations", series: "QUO", due: "Valid until" },
};

/** Title on the print. A company without a GSTIN must not call it a Tax Invoice. */
export const docTitle = (kind: DocKind, sellerHasGstin: boolean) =>
  kind === "quotation" ? "Quotation" : kind === "proforma" ? "Proforma Invoice" : sellerHasGstin ? "Tax Invoice" : "Invoice";

/** Aaplya company cha GST state code (Settings → Company Profile GSTIN) — IGST ki CGST+SGST. */
export function useCompanyState() {
  const g = (useCompany()?.gstin ?? "").toUpperCase();
  return /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/.test(g) ? g.slice(0, 2) : "";
}
