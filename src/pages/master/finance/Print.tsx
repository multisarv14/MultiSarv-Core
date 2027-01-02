import { Printer } from "lucide-react";
import { useEffect } from "react";
import { useParams } from "react-router-dom";

import { docTitle, fmtDate, inr, KIND, MODE_LABEL, stateName, useInvoice, useReceipts, useSeller, type Seller } from "@/api/fin";
import { ErrorState } from "@/components/ui/data";
import { Button, Spinner } from "@/components/ui/primitives";
import { useCompany } from "@/context/company";
import { useProjects, useProjectsLoaded } from "@/context/projects";

/** DEV-000268: the project's name for the bill; nothing for "General (no project)". */
function useProjectTitle(id: string | null | undefined) {
  const projects = useProjects();
  return id ? (projects.find((p) => p.id === id)?.name ?? "") : "";
}

/** 1,23,456 → "One Lakh Twenty Three Thousand Four Hundred Fifty Six" (Indian system). */
function words(n: number): string {
  const a = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
  const b = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
  const two = (x: number) => (x < 20 ? a[x] : `${b[Math.floor(x / 10)]} ${a[x % 10]}`.trim());
  const three = (x: number) => (x >= 100 ? `${a[Math.floor(x / 100)]} Hundred ${two(x % 100)}`.trim() : two(x));
  if (n === 0) return "Zero";
  const parts: string[] = [];
  const crore = Math.floor(n / 1e7);
  const lakh = Math.floor((n % 1e7) / 1e5);
  const thousand = Math.floor((n % 1e5) / 1e3);
  const rest = n % 1e3;
  if (crore) parts.push(`${words(crore)} Crore`);
  if (lakh) parts.push(`${two(lakh)} Lakh`);
  if (thousand) parts.push(`${two(thousand)} Thousand`);
  if (rest) parts.push(three(rest));
  return parts.join(" ");
}
const rupeesInWords = (n: number) => {
  const r = Math.floor(n);
  const p = Math.round((n - r) * 100);
  return `Rupees ${words(r)}${p ? ` and ${words(p)} Paise` : ""} Only`;
};

function Sheet({ title, children, ready }: { title: string; children: React.ReactNode; ready: boolean }) {
  useEffect(() => {
    document.title = title;
    if (!ready) return;
    const id = setTimeout(() => window.print(), 400);
    return () => clearTimeout(id);
  }, [title, ready]);
  return (
    <div className="min-h-dvh bg-white text-[13px] text-neutral-900 print:min-h-0">
      <style>{"@page { size: A4; margin: 14mm; } @media print { .no-print { display: none !important; } }"}</style>
      <div className="no-print sticky top-0 flex items-center justify-between border-b border-neutral-200 bg-white/90 px-6 py-3 backdrop-blur">
        <p className="text-sm text-neutral-600">Use “Save as PDF” in the print dialog to download.</p>
        <Button size="sm" variant="primary" icon={<Printer className="size-4" />} onClick={() => window.print()}>
          Print / Save PDF
        </Button>
      </div>
      <div className="mx-auto max-w-[800px] p-8 print:p-0">{children}</div>
    </div>
  );
}

/**
 * DEV-000268: the legal company name, registered office and CIN from the server's `seller` (Founder Hub → Company
 * Profile); logo, contact and office address from Brand & contact. Before it loads, the brand details are shown.
 */
function SellerHead({ doc, number, date, projectId, seller }: { doc: string; number: string; date: string; projectId?: string | null; seller?: Seller }) {
  const c = useCompany();
  const projects = useProjects();
  const office = [c?.address, c?.city, c?.state, c?.pincode].filter(Boolean).join(", ");
  const registered = seller?.registeredAddress?.trim() ?? "";
  // The document's own project logo (set in Projects); company logo when the project has none / no project.
  const logo = (projectId ? projects.find((p) => p.id === projectId)?.logo : null) || c?.logo;
  return (
    <div className="flex items-start justify-between gap-6 border-b-2 border-neutral-800 pb-4">
      <div className="flex items-start gap-3">
        {logo && <img src={logo} alt="" className="size-14 object-contain" />}
        <div>
          <p className="text-xl font-bold">{seller?.legalName || c?.name || "Company"}</p>
          {registered && <p className="max-w-sm text-neutral-600">Registered office: {registered}</p>}
          {office && office !== registered && <p className="max-w-sm text-neutral-600">{registered ? `Office: ${office}` : office}</p>}
          <p className="text-neutral-600">
            {[seller?.cin && `CIN ${seller.cin}`, c?.gstin && `GSTIN ${c.gstin}`, c?.pan && `PAN ${c.pan}`].filter(Boolean).join(" · ")}
          </p>
          <p className="text-neutral-600">{[c?.email, c?.phone].filter(Boolean).join(" · ")}</p>
        </div>
      </div>
      <div className="text-right">
        <p className="text-lg font-bold tracking-wide uppercase">{doc}</p>
        <p className="font-mono">{number}</p>
        <p className="text-neutral-600">{fmtDate(date)}</p>
      </div>
    </div>
  );
}

export function InvoicePrint() {
  const { id } = useParams();
  const q = useInvoice(id ?? null);
  const company = useCompany();
  const projectsLoaded = useProjectsLoaded();
  const inv = q.data?.invoice;
  const project = useProjectTitle(inv?.projectId);
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if (!inv)
    return (
      <div className="flex h-dvh items-center justify-center">
        <Spinner />
      </div>
    );
  // DEV-000267: Quotation / Proforma Invoice / Invoice (Tax Invoice only with a company GSTIN).
  const kind = inv.kind ?? "invoice";
  const K = KIND[kind];
  const name = docTitle(kind, !!company?.gstin);
  const title = inv.status === "draft" ? `DRAFT ${name}` : inv.status === "cancelled" ? `CANCELLED ${name}` : name;
  const noTax = inv.tax === 0;
  const noGstColumn = inv.lines.every((l) => !l.gstRate);
  return (
    // DEV-000268: wait for Brand & contact (office, GSTIN, phone) so the print dialog never opens without them.
    <Sheet title={`${K.one} ${inv.number ?? "draft"}`} ready={company !== null && projectsLoaded}>
      <SellerHead doc={title} number={inv.number ?? "—"} date={inv.date} projectId={inv.projectId} seller={q.data?.seller} />
      <div className="mt-5 grid grid-cols-2 gap-6">
        <div>
          <p className="text-[11px] font-semibold text-neutral-500 uppercase">Bill to</p>
          <p className="font-semibold">{inv.client.name}</p>
          <p className="whitespace-pre-line text-neutral-700">{inv.client.address}</p>
          {inv.client.gstin && <p>GSTIN {inv.client.gstin}</p>}
        </div>
        <div className="text-right">
          <p>
            <span className="text-neutral-500">{K.due} </span>
            {fmtDate(inv.dueDate)}
          </p>
          {project && (
            <p>
              <span className="text-neutral-500">Project </span>
              {project}
            </p>
          )}
          {inv.quoteNumber && (
            <p>
              <span className="text-neutral-500">Quotation </span>
              {inv.quoteNumber}
            </p>
          )}
          {inv.proformaNumber && (
            <p>
              <span className="text-neutral-500">Against proforma </span>
              {inv.proformaNumber}
            </p>
          )}
          <p>
            <span className="text-neutral-500">Place of supply </span>
            {stateName(inv.client.stateCode) || inv.client.state || "—"}
          </p>
          {inv.period && (
            <p>
              <span className="text-neutral-500">Period </span>
              {inv.period}
            </p>
          )}
        </div>
      </div>
      <table className="mt-6 w-full border-collapse">
        <thead>
          <tr className="border-y border-neutral-800 text-left text-[11px] uppercase">
            <th className="py-2 pr-2">#</th>
            <th className="py-2 pr-2">Description</th>
            <th className="py-2 pr-2">SAC</th>
            <th className="py-2 pr-2 text-right">Qty</th>
            <th className="py-2 pr-2 text-right">Rate</th>
            {!noGstColumn && <th className="py-2 pr-2 text-right">GST</th>}
            <th className="py-2 text-right">{noTax ? "Amount" : "Taxable"}</th>
          </tr>
        </thead>
        <tbody>
          {inv.lines.map((l, i) => (
            <tr key={i} className="border-b border-neutral-200 align-top">
              <td className="py-2 pr-2">{i + 1}</td>
              <td className="py-2 pr-2">{l.description}</td>
              <td className="py-2 pr-2">{l.sac}</td>
              <td className="py-2 pr-2 text-right">{l.qty}</td>
              <td className="py-2 pr-2 text-right">{inr(l.rate)}</td>
              {!noGstColumn && <td className="py-2 pr-2 text-right">{l.gstRate}%</td>}
              <td className="py-2 text-right">{inr(l.taxable)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-4 flex justify-between gap-6">
        <p className="max-w-sm self-end text-neutral-700 italic">{rupeesInWords(inv.total)}</p>
        <table className="min-w-64">
          <tbody>
            <tr>
              <td className="py-0.5 text-neutral-600">{noTax ? "Amount" : "Taxable value"}</td>
              <td className="text-right">{inr(inv.subtotal)}</td>
            </tr>
            {noTax ? null : inv.interState ? (
              <tr>
                <td className="py-0.5 text-neutral-600">IGST</td>
                <td className="text-right">{inr(inv.igst)}</td>
              </tr>
            ) : (
              <>
                <tr>
                  <td className="py-0.5 text-neutral-600">CGST</td>
                  <td className="text-right">{inr(inv.cgst)}</td>
                </tr>
                <tr>
                  <td className="py-0.5 text-neutral-600">SGST</td>
                  <td className="text-right">{inr(inv.sgst)}</td>
                </tr>
              </>
            )}
            {inv.roundOff !== 0 && (
              <tr>
                <td className="py-0.5 text-neutral-600">Round off</td>
                <td className="text-right">{inr(inv.roundOff)}</td>
              </tr>
            )}
            <tr className="border-t border-neutral-800 text-base font-bold">
              <td className="py-1">Total</td>
              <td className="text-right">{inr(inv.total)}</td>
            </tr>
            {inv.paid > 0 && kind !== "quotation" && (
              <tr>
                <td className="py-0.5 text-neutral-600">{kind === "proforma" ? "Received / Balance" : "Paid / Balance"}</td>
                <td className="text-right">
                  {inr(inv.paid)} / {inr(inv.balance)}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
      {kind === "proforma" && <p className="mt-6 text-neutral-600">This is a proforma invoice, not a tax invoice. An invoice is issued for each payment received.</p>}
      {kind === "quotation" && <p className="mt-6 text-neutral-600">This quotation is valid until {fmtDate(inv.dueDate)}.</p>}
      {inv.notes && <p className="mt-6 whitespace-pre-line">{inv.notes}</p>}
      {inv.terms && <p className="mt-3 whitespace-pre-line text-[11px] text-neutral-500">{inv.terms}</p>}
      <p className="mt-12 text-right text-neutral-600">Authorised signatory</p>
    </Sheet>
  );
}

export function ReceiptPrint() {
  const { id } = useParams();
  const q = useReceipts();
  const seller = useSeller();
  const company = useCompany();
  const projectsLoaded = useProjectsLoaded();
  const r = q.data?.find((x) => x.id === id);
  const project = useProjectTitle(r?.projectId);
  if (q.error) return <ErrorState error={q.error} onRetry={() => q.refetch()} />;
  if (!q.data)
    return (
      <div className="flex h-dvh items-center justify-center">
        <Spinner />
      </div>
    );
  if (!r) return <p className="p-8">Receipt not found.</p>;
  return (
    <Sheet title={`Receipt ${r.number}`} ready={!seller.isLoading && company !== null && projectsLoaded}>
      <SellerHead doc={r.status === "cancelled" ? "CANCELLED RECEIPT" : "Payment Receipt"} number={r.number} date={r.date} projectId={r.projectId} seller={seller.data} />
      <div className="mt-8 space-y-3 text-[14px] leading-relaxed">
        <p>
          Received with thanks from <b>{r.client.name}</b>
          {r.client.gstin && ` (GSTIN ${r.client.gstin})`} the sum of <b>{inr(r.amount)}</b>
        </p>
        <p className="italic">{rupeesInWords(r.amount)}</p>
        <p>
          by <b>{MODE_LABEL[r.mode]}</b>
          {r.reference && ` (ref. ${r.reference})`} on {fmtDate(r.date)}
          {r.invoiceNumber ? (
            <>
              {" "}
              against invoice <b>{r.invoiceNumber}</b>
              {r.proformaNumber && (
                <>
                  {" "}
                  (proforma <b>{r.proformaNumber}</b>)
                </>
              )}
              .
            </>
          ) : (
            " as an advance."
          )}
        </p>
        {project && (
          <p>
            Project: <b>{project}</b>
          </p>
        )}
        {r.notes && <p className="text-neutral-700">{r.notes}</p>}
        {r.status === "cancelled" && <p className="font-semibold text-rose-700">Cancelled: {r.cancelReason}</p>}
      </div>
      <p className="mt-16 text-right text-neutral-600">Authorised signatory</p>
    </Sheet>
  );
}
