import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { AlertTriangle, Banknote, Check, Copy, Download, X } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { DataTable, ErrorState, PageHeader } from "@/components/ui/data";
import { ConfirmDialog, Modal } from "@/components/ui/overlay";
import { Avatar, Button, Card, EmptyState, Input, Label, Segmented } from "@/components/ui/primitives";
import { KycBadge, PayoutBadge, payoutLabel } from "@/components/ui/status";
import { useProject } from "@/context/project";
import { usePayouts, useQueueCounts, useSettlePayout } from "@/hooks/queries";
import { useDrawerParam } from "@/hooks/useDrawer";
import { t } from "@/i18n";
import { ago, dateTime, money } from "@/lib/format";
import { copyText, downloadCsv } from "@/lib/utils";
/** UPI var paise pathavlyavar UTR sobat "paid" mark. */
function PaidModal({ payout, onClose }) {
    const [utr, setUtr] = useState("");
    const settle = useSettlePayout();
    useEffect(() => setUtr(""), [payout]);
    if (!payout)
        return null;
    return (_jsxs(Modal, { open: true, onClose: onClose, size: "sm", title: t("finance.paid.title"), description: `${money(payout.amount)} → ${payout.upiId}`, footer: _jsxs(_Fragment, { children: [_jsx(Button, { onClick: onClose, children: t("act.cancel") }), _jsx(Button, { variant: "success", icon: _jsx(Check, { className: "size-4" }), loading: settle.isPending, disabled: utr.trim().length < 6, onClick: () => settle.mutate({ payoutId: payout.id, success: true, utr: utr.trim() }, { onSuccess: onClose }), children: t("finance.paid.confirm") })] }), children: [_jsxs("div", { className: "mb-4 flex items-start gap-2 rounded-lg bg-amber-500/10 p-3 text-xs text-amber-700 dark:text-amber-400", children: [_jsx(AlertTriangle, { className: "mt-px size-4 shrink-0" }), t("finance.paid.warning")] }), _jsx(Label, { children: t("finance.paid.utrLabel") }), _jsx(Input, { autoFocus: true, value: utr, maxLength: 64, placeholder: t("finance.paid.utrPlaceholder", { example: "427812345678" }), onChange: (e) => setUtr(e.target.value) })] }));
}
export function Payouts() {
    const { project } = useProject();
    const [status, setStatus] = useState("requested");
    const { data, isLoading, error, refetch } = usePayouts(status);
    const { data: queues } = useQueueCounts();
    const [, openUser] = useDrawerParam("user");
    const [paying, setPaying] = useState(null);
    const [failing, setFailing] = useState(null);
    const settle = useSettlePayout();
    const rows = data ?? [];
    const totalAmount = rows.reduce((s, p) => s + p.amount, 0);
    const columns = [
        {
            key: "user",
            header: t("finance.payouts.col.user"),
            cell: (p) => (_jsxs("button", { onClick: () => openUser(p.uid), className: "flex items-center gap-3 text-left", children: [_jsx(Avatar, { name: p.user?.businessName || p.user?.name || "?", seed: p.uid }), _jsxs("div", { className: "min-w-0", children: [_jsx("p", { className: "truncate font-medium hover:text-accent", children: p.user?.businessName || p.user?.name || p.uid.slice(0, 10) }), _jsx("p", { className: "text-xs text-muted tabular", children: p.user?.phone ? `${project.phonePrefix} ${p.user.phone}` : "—" })] })] })),
        },
        {
            key: "amount",
            header: t("finance.payouts.col.amount"),
            cell: (p) => _jsx("span", { className: "font-semibold tabular", children: money(p.amount) }),
        },
        {
            key: "upi",
            header: "UPI",
            cell: (p) => (_jsxs("button", { className: "inline-flex items-center gap-1.5 font-mono text-xs hover:text-accent", onClick: async () => (await copyText(p.upiId)) && toast.success(t("finance.payouts.upiCopied")), children: [p.upiId, " ", _jsx(Copy, { className: "size-3" })] })),
        },
        { key: "kyc", header: "KYC", hideSm: true, cell: (p) => (p.user ? _jsx(KycBadge, { status: p.user.kycStatus }) : "—") },
        {
            key: "when",
            header: status === "requested" ? t("finance.payouts.col.requested") : t("finance.payouts.col.settled"),
            hideSm: true,
            cell: (p) => (_jsx("span", { className: "text-muted", title: dateTime(status === "requested" ? p.requestedAt : p.settledAt), children: ago(status === "requested" ? p.requestedAt : p.settledAt) })),
        },
        status === "requested"
            ? {
                key: "actions",
                header: "",
                className: "text-right",
                cell: (p) => (_jsxs("div", { className: "flex justify-end gap-1.5", children: [_jsx(Button, { size: "sm", variant: "ghost", title: t("finance.payouts.markFailed"), onClick: () => setFailing(p), children: _jsx(X, { className: "size-3.5" }) }), _jsx(Button, { size: "sm", variant: "success", icon: _jsx(Check, { className: "size-3.5" }), onClick: () => setPaying(p), children: t("finance.payouts.paid") })] })),
            }
            : {
                key: "result",
                header: t("finance.payouts.col.result"),
                cell: (p) => (_jsxs("div", { children: [_jsx(PayoutBadge, { status: p.status }), p.utr && _jsxs("p", { className: "mt-1 font-mono text-[11px] text-muted", children: ["UTR ", p.utr] })] })),
            },
    ];
    return (_jsxs(_Fragment, { children: [_jsx(PageHeader, { title: t("nav.payouts"), description: t("finance.payouts.desc"), actions: _jsxs(_Fragment, { children: [_jsx(Segmented, { value: status, onChange: setStatus, options: [
                                { value: "requested", label: t("finance.payouts.tab.pending"), count: queues?.payouts },
                                { value: "paid", label: payoutLabel("paid") },
                                { value: "failed", label: payoutLabel("failed") },
                            ] }), _jsx(Button, { icon: _jsx(Download, { className: "size-4" }), disabled: rows.length === 0, onClick: () => downloadCsv(`payouts-${status}.csv`, rows.map((p) => ({
                                payoutId: p.id,
                                name: p.user?.businessName || p.user?.name || "",
                                phone: p.user?.phone ?? "",
                                upi: p.upiId,
                                amount: p.amount,
                                status: p.status,
                                utr: p.utr ?? "",
                                requestedAt: p.requestedAt,
                                settledAt: p.settledAt ?? "",
                            }))), children: "CSV" })] }) }), status === "requested" && rows.length > 0 && (_jsxs(Card, { className: "mb-4 flex items-center gap-4 p-4", children: [_jsx("span", { className: "flex size-10 items-center justify-center rounded-xl bg-cyan-500/10 text-cyan-600 dark:text-cyan-400", children: _jsx(Banknote, { className: "size-5" }) }), _jsxs("div", { children: [_jsx("p", { className: "text-xs text-muted", children: t("finance.payouts.totalToTransfer") }), _jsx("p", { className: "text-xl font-semibold tabular", children: money(totalAmount) })] }), _jsx("p", { className: "ml-auto text-xs text-muted", children: t("finance.payouts.requestsOldest", { n: rows.length }) })] })), error ? (_jsx(ErrorState, { error: error, onRetry: refetch })) : (_jsx(DataTable, { columns: columns, rows: rows, rowKey: (p) => p.id, loading: isLoading, empty: _jsx(EmptyState, { icon: _jsx(Banknote, { className: "size-5" }), title: status === "requested" ? t("finance.payouts.emptyPending") : t("table.empty") }) })), _jsx(PaidModal, { payout: paying, onClose: () => setPaying(null) }), _jsx(ConfirmDialog, { open: !!failing, onClose: () => setFailing(null), tone: "danger", title: t("finance.payouts.failTitle"), description: failing ? t("finance.payouts.failDesc", { amount: money(failing.amount) }) : "", confirmLabel: t("finance.payouts.markFailed"), loading: settle.isPending, onConfirm: () => failing && settle.mutate({ payoutId: failing.id, success: false, utr: "" }, { onSuccess: () => setFailing(null) }) })] }));
}
