import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { Printer } from "lucide-react";
import { useEffect } from "react";
import { useParams } from "react-router-dom";
import { fmtDate, inr, MODE_LABEL, stateName, useInvoice, useReceipts } from "@/api/fin";
import { ErrorState } from "@/components/ui/data";
import { Button, Spinner } from "@/components/ui/primitives";
import { useCompany } from "@/context/company";
/** 1,23,456 → "One Lakh Twenty Three Thousand Four Hundred Fifty Six" (Indian system). */
function words(n) {
    const a = ["", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
    const b = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
    const two = (x) => (x < 20 ? a[x] : `${b[Math.floor(x / 10)]} ${a[x % 10]}`.trim());
    const three = (x) => (x >= 100 ? `${a[Math.floor(x / 100)]} Hundred ${two(x % 100)}`.trim() : two(x));
    if (n === 0)
        return "Zero";
    const parts = [];
    const crore = Math.floor(n / 1e7);
    const lakh = Math.floor((n % 1e7) / 1e5);
    const thousand = Math.floor((n % 1e5) / 1e3);
    const rest = n % 1e3;
    if (crore)
        parts.push(`${words(crore)} Crore`);
    if (lakh)
        parts.push(`${two(lakh)} Lakh`);
    if (thousand)
        parts.push(`${two(thousand)} Thousand`);
    if (rest)
        parts.push(three(rest));
    return parts.join(" ");
}
const rupeesInWords = (n) => {
    const r = Math.floor(n);
    const p = Math.round((n - r) * 100);
    return `Rupees ${words(r)}${p ? ` and ${words(p)} Paise` : ""} Only`;
};
function Sheet({ title, children, ready }) {
    useEffect(() => {
        document.title = title;
        if (!ready)
            return;
        const id = setTimeout(() => window.print(), 400);
        return () => clearTimeout(id);
    }, [title, ready]);
    return (_jsxs("div", { className: "min-h-dvh bg-white text-[13px] text-neutral-900 print:min-h-0", children: [_jsx("style", { children: "@page { size: A4; margin: 14mm; } @media print { .no-print { display: none !important; } }" }), _jsxs("div", { className: "no-print sticky top-0 flex items-center justify-between border-b border-neutral-200 bg-white/90 px-6 py-3 backdrop-blur", children: [_jsx("p", { className: "text-sm text-neutral-600", children: "Use \u201CSave as PDF\u201D in the print dialog to download." }), _jsx(Button, { size: "sm", variant: "primary", icon: _jsx(Printer, { className: "size-4" }), onClick: () => window.print(), children: "Print / Save PDF" })] }), _jsx("div", { className: "mx-auto max-w-[800px] p-8 print:p-0", children: children })] }));
}
function SellerHead({ doc, number, date }) {
    const c = useCompany();
    return (_jsxs("div", { className: "flex items-start justify-between gap-6 border-b-2 border-neutral-800 pb-4", children: [_jsxs("div", { className: "flex items-start gap-3", children: [c?.logo && _jsx("img", { src: c.logo, alt: "", className: "size-14 object-contain" }), _jsxs("div", { children: [_jsx("p", { className: "text-xl font-bold", children: c?.name || "Company" }), _jsx("p", { className: "max-w-sm text-neutral-600", children: [c?.address, c?.city, c?.state, c?.pincode].filter(Boolean).join(", ") }), _jsx("p", { className: "text-neutral-600", children: [c?.gstin && `GSTIN ${c.gstin}`, c?.pan && `PAN ${c.pan}`].filter(Boolean).join(" · ") }), _jsx("p", { className: "text-neutral-600", children: [c?.email, c?.phone].filter(Boolean).join(" · ") })] })] }), _jsxs("div", { className: "text-right", children: [_jsx("p", { className: "text-lg font-bold tracking-wide uppercase", children: doc }), _jsx("p", { className: "font-mono", children: number }), _jsx("p", { className: "text-neutral-600", children: fmtDate(date) })] })] }));
}
export function InvoicePrint() {
    const { id } = useParams();
    const q = useInvoice(id ?? null);
    const inv = q.data?.invoice;
    if (q.error)
        return _jsx(ErrorState, { error: q.error, onRetry: () => q.refetch() });
    if (!inv)
        return (_jsx("div", { className: "flex h-dvh items-center justify-center", children: _jsx(Spinner, {}) }));
    const title = inv.status === "draft" ? "DRAFT INVOICE" : inv.status === "cancelled" ? "CANCELLED INVOICE" : "Tax Invoice";
    return (_jsxs(Sheet, { title: `Invoice ${inv.number ?? "draft"}`, ready: true, children: [_jsx(SellerHead, { doc: title, number: inv.number ?? "—", date: inv.date }), _jsxs("div", { className: "mt-5 grid grid-cols-2 gap-6", children: [_jsxs("div", { children: [_jsx("p", { className: "text-[11px] font-semibold text-neutral-500 uppercase", children: "Bill to" }), _jsx("p", { className: "font-semibold", children: inv.client.name }), _jsx("p", { className: "whitespace-pre-line text-neutral-700", children: inv.client.address }), inv.client.gstin && _jsxs("p", { children: ["GSTIN ", inv.client.gstin] })] }), _jsxs("div", { className: "text-right", children: [_jsxs("p", { children: [_jsx("span", { className: "text-neutral-500", children: "Due date " }), fmtDate(inv.dueDate)] }), _jsxs("p", { children: [_jsx("span", { className: "text-neutral-500", children: "Place of supply " }), stateName(inv.client.stateCode) || inv.client.state || "—"] }), inv.period && (_jsxs("p", { children: [_jsx("span", { className: "text-neutral-500", children: "Period " }), inv.period] }))] })] }), _jsxs("table", { className: "mt-6 w-full border-collapse", children: [_jsx("thead", { children: _jsxs("tr", { className: "border-y border-neutral-800 text-left text-[11px] uppercase", children: [_jsx("th", { className: "py-2 pr-2", children: "#" }), _jsx("th", { className: "py-2 pr-2", children: "Description" }), _jsx("th", { className: "py-2 pr-2", children: "SAC" }), _jsx("th", { className: "py-2 pr-2 text-right", children: "Qty" }), _jsx("th", { className: "py-2 pr-2 text-right", children: "Rate" }), _jsx("th", { className: "py-2 pr-2 text-right", children: "GST" }), _jsx("th", { className: "py-2 text-right", children: "Taxable" })] }) }), _jsx("tbody", { children: inv.lines.map((l, i) => (_jsxs("tr", { className: "border-b border-neutral-200 align-top", children: [_jsx("td", { className: "py-2 pr-2", children: i + 1 }), _jsx("td", { className: "py-2 pr-2", children: l.description }), _jsx("td", { className: "py-2 pr-2", children: l.sac }), _jsx("td", { className: "py-2 pr-2 text-right", children: l.qty }), _jsx("td", { className: "py-2 pr-2 text-right", children: inr(l.rate) }), _jsxs("td", { className: "py-2 pr-2 text-right", children: [l.gstRate, "%"] }), _jsx("td", { className: "py-2 text-right", children: inr(l.taxable) })] }, i))) })] }), _jsxs("div", { className: "mt-4 flex justify-between gap-6", children: [_jsx("p", { className: "max-w-sm self-end text-neutral-700 italic", children: rupeesInWords(inv.total) }), _jsx("table", { className: "min-w-64", children: _jsxs("tbody", { children: [_jsxs("tr", { children: [_jsx("td", { className: "py-0.5 text-neutral-600", children: "Taxable value" }), _jsx("td", { className: "text-right", children: inr(inv.subtotal) })] }), inv.interState ? (_jsxs("tr", { children: [_jsx("td", { className: "py-0.5 text-neutral-600", children: "IGST" }), _jsx("td", { className: "text-right", children: inr(inv.igst) })] })) : (_jsxs(_Fragment, { children: [_jsxs("tr", { children: [_jsx("td", { className: "py-0.5 text-neutral-600", children: "CGST" }), _jsx("td", { className: "text-right", children: inr(inv.cgst) })] }), _jsxs("tr", { children: [_jsx("td", { className: "py-0.5 text-neutral-600", children: "SGST" }), _jsx("td", { className: "text-right", children: inr(inv.sgst) })] })] })), _jsxs("tr", { children: [_jsx("td", { className: "py-0.5 text-neutral-600", children: "Round off" }), _jsx("td", { className: "text-right", children: inr(inv.roundOff) })] }), _jsxs("tr", { className: "border-t border-neutral-800 text-base font-bold", children: [_jsx("td", { className: "py-1", children: "Total" }), _jsx("td", { className: "text-right", children: inr(inv.total) })] }), inv.paid > 0 && (_jsxs("tr", { children: [_jsx("td", { className: "py-0.5 text-neutral-600", children: "Paid / Balance" }), _jsxs("td", { className: "text-right", children: [inr(inv.paid), " / ", inr(inv.balance)] })] }))] }) })] }), inv.notes && _jsx("p", { className: "mt-6 whitespace-pre-line", children: inv.notes }), inv.terms && _jsx("p", { className: "mt-3 whitespace-pre-line text-[11px] text-neutral-500", children: inv.terms }), _jsx("p", { className: "mt-12 text-right text-neutral-600", children: "Authorised signatory" })] }));
}
export function ReceiptPrint() {
    const { id } = useParams();
    const q = useReceipts();
    const r = q.data?.find((x) => x.id === id);
    if (q.error)
        return _jsx(ErrorState, { error: q.error, onRetry: () => q.refetch() });
    if (!q.data)
        return (_jsx("div", { className: "flex h-dvh items-center justify-center", children: _jsx(Spinner, {}) }));
    if (!r)
        return _jsx("p", { className: "p-8", children: "Receipt not found." });
    return (_jsxs(Sheet, { title: `Receipt ${r.number}`, ready: true, children: [_jsx(SellerHead, { doc: r.status === "cancelled" ? "CANCELLED RECEIPT" : "Payment Receipt", number: r.number, date: r.date }), _jsxs("div", { className: "mt-8 space-y-3 text-[14px] leading-relaxed", children: [_jsxs("p", { children: ["Received with thanks from ", _jsx("b", { children: r.client.name }), r.client.gstin && ` (GSTIN ${r.client.gstin})`, " the sum of ", _jsx("b", { children: inr(r.amount) })] }), _jsx("p", { className: "italic", children: rupeesInWords(r.amount) }), _jsxs("p", { children: ["by ", _jsx("b", { children: MODE_LABEL[r.mode] }), r.reference && ` (ref. ${r.reference})`, " on ", fmtDate(r.date), r.invoiceNumber ? (_jsxs(_Fragment, { children: [" ", "against invoice ", _jsx("b", { children: r.invoiceNumber }), "."] })) : (" as an advance.")] }), r.notes && _jsx("p", { className: "text-neutral-700", children: r.notes }), r.status === "cancelled" && _jsxs("p", { className: "font-semibold text-rose-700", children: ["Cancelled: ", r.cancelReason] })] }), _jsx("p", { className: "mt-16 text-right text-neutral-600", children: "Authorised signatory" })] }));
}
