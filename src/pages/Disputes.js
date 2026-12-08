import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { ArrowRight, Gavel, Scale } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { ErrorState, PageHeader } from "@/components/ui/data";
import { Modal } from "@/components/ui/overlay";
import { Button, Card, EmptyState, Label, Segmented, Skeleton, Textarea } from "@/components/ui/primitives";
import { DisputeBadge, roleLabel } from "@/components/ui/status";
import { useDisputes, useResolveDispute } from "@/hooks/queries";
import { useDrawerParam } from "@/hooks/useDrawer";
import { t } from "@/i18n";
import { ago, money } from "@/lib/format";
import { cn } from "@/lib/utils";
/** Function — labels render veli current bhashet. */
const options = () => [
    {
        value: "resolvedCustomer",
        title: t("tasks.dispute.opt.customer"),
        detail: t("tasks.dispute.opt.customerDetail"),
        tone: "border-sky-500/40 bg-sky-500/5",
    },
    {
        value: "resolvedWorker",
        title: t("tasks.dispute.opt.worker"),
        detail: t("tasks.dispute.opt.workerDetail"),
        tone: "border-emerald-500/40 bg-emerald-500/5",
    },
    {
        value: "closed",
        title: t("tasks.dispute.opt.close"),
        detail: t("tasks.dispute.opt.closeDetail"),
        tone: "border-border",
    },
    {
        value: "underReview",
        title: t("tasks.dispute.opt.review"),
        detail: t("tasks.dispute.opt.reviewDetail"),
        tone: "border-amber-500/40 bg-amber-500/5",
    },
];
function ResolveModal({ dispute, onClose }) {
    const [resolution, setResolution] = useState("resolvedCustomer");
    const [note, setNote] = useState("");
    const resolve = useResolveDispute();
    useEffect(() => {
        if (dispute) {
            setResolution("resolvedCustomer");
            setNote("");
        }
    }, [dispute]);
    if (!dispute)
        return null;
    const needsNote = resolution !== "underReview";
    return (_jsxs(Modal, { open: true, onClose: onClose, size: "lg", title: t("tasks.dispute.resolveTitle"), description: `${dispute.taskTitle} · ${t("tasks.dispute.amountInEscrow", { amount: money(dispute.amountInEscrow) })}`, footer: _jsxs(_Fragment, { children: [_jsx(Button, { onClick: onClose, children: t("act.cancel") }), _jsx(Button, { variant: "primary", icon: _jsx(Gavel, { className: "size-4" }), loading: resolve.isPending, disabled: needsNote && note.trim().length < 5, onClick: () => resolve.mutate({ disputeId: dispute.id, resolution, note: note.trim() }, { onSuccess: onClose }), children: t("tasks.dispute.apply") })] }), children: [_jsxs("div", { className: "mb-4 rounded-xl bg-surface-2/60 p-3 text-sm", children: [_jsx("p", { className: "text-xs text-muted", children: t("tasks.dispute.vs", { a: dispute.raisedByName, role: roleLabel(dispute.raisedByRole), b: dispute.againstName }) }), _jsx("p", { className: "mt-1 leading-relaxed", children: dispute.reason })] }), _jsx("div", { className: "grid gap-2 sm:grid-cols-2", children: options().filter((o) => !(o.value === "underReview" && dispute.status === "underReview")).map((o) => (_jsxs("button", { onClick: () => setResolution(o.value), className: cn("rounded-xl border p-3 text-left transition", resolution === o.value ? cn(o.tone, "ring-2 ring-accent") : "border-border hover:bg-surface-2/60"), children: [_jsx("p", { className: "text-sm font-semibold", children: o.title }), _jsx("p", { className: "mt-0.5 text-xs text-muted", children: o.detail })] }, o.value))) }), _jsxs("div", { className: "mt-4", children: [_jsx(Label, { hint: needsNote ? t("tasks.dispute.required") : t("word.optional"), children: t("tasks.dispute.note") }), _jsx(Textarea, { value: note, maxLength: 1000, placeholder: t("tasks.dispute.notePh"), onChange: (e) => setNote(e.target.value) })] })] }));
}
export function Disputes() {
    const [params] = useSearchParams();
    const [, openTask] = useDrawerParam("task");
    const { data, isLoading, error, refetch } = useDisputes();
    const [tab, setTab] = useState("open");
    const [active, setActive] = useState(null);
    const isOpen = (d) => d.status === "open" || d.status === "underReview";
    const list = useMemo(() => (data ?? []).filter((d) => (tab === "all" ? true : tab === "open" ? isOpen(d) : !isOpen(d))), [data, tab]);
    const openCount = data?.filter(isOpen).length ?? 0;
    const highlight = params.get("id");
    return (_jsxs(_Fragment, { children: [_jsx(PageHeader, { title: t("tasks.dispute.title"), description: t("tasks.dispute.desc"), actions: _jsx(Segmented, { value: tab, onChange: setTab, options: [
                        { value: "open", label: t("tasks.dispute.tab.open"), count: openCount },
                        { value: "resolved", label: t("tasks.dispute.tab.resolved") },
                        { value: "all", label: t("word.all") },
                    ] }) }), error ? (_jsx(ErrorState, { error: error, onRetry: refetch })) : isLoading ? (_jsx("div", { className: "space-y-3", children: Array.from({ length: 4 }).map((_, i) => (_jsx(Skeleton, { className: "h-32 rounded-2xl" }, i))) })) : list.length === 0 ? (_jsx(Card, { children: _jsx(EmptyState, { icon: _jsx(Scale, { className: "size-5" }), title: tab === "open" ? t("tasks.dispute.emptyOpen") : t("table.empty") }) })) : (_jsx("div", { className: "space-y-3", children: list.map((d) => (_jsx(Card, { className: cn("p-4 sm:p-5", highlight === d.id && "ring-2 ring-accent"), children: _jsxs("div", { className: "flex flex-col gap-4 sm:flex-row sm:items-start", children: [_jsxs("div", { className: "min-w-0 flex-1", children: [_jsxs("div", { className: "flex flex-wrap items-center gap-2", children: [_jsx(DisputeBadge, { status: d.status }), _jsx("span", { className: "text-xs text-muted", children: ago(d.createdAt) })] }), _jsxs("button", { onClick: () => openTask(d.taskId), className: "mt-2 inline-flex items-center gap-1 text-left font-semibold hover:text-accent", children: [d.taskTitle, " ", _jsx(ArrowRight, { className: "size-3.5" })] }), _jsx("p", { className: "mt-0.5 text-xs text-muted", children: t("tasks.dispute.raisedBy", {
                                            by: d.raisedByName,
                                            role: roleLabel(d.raisedByRole),
                                            against: d.againstName,
                                        }) }), _jsx("p", { className: "mt-3 rounded-lg bg-surface-2/60 p-3 text-sm leading-relaxed", children: d.reason }), d.resolutionNote && (_jsxs("p", { className: "mt-2 text-xs text-muted", children: [_jsx("span", { className: "font-medium", children: t("tasks.dispute.resolution") }), " ", d.resolutionNote] }))] }), _jsxs("div", { className: "flex shrink-0 items-center justify-between gap-4 sm:flex-col sm:items-end", children: [_jsxs("div", { className: "sm:text-right", children: [_jsx("p", { className: "text-[11px] text-muted", children: t("tasks.dispute.inEscrow") }), _jsx("p", { className: "text-lg font-semibold tabular", children: money(d.amountInEscrow) })] }), isOpen(d) && (_jsx(Button, { variant: "primary", size: "sm", icon: _jsx(Gavel, { className: "size-3.5" }), onClick: () => setActive(d), children: t("tasks.dispute.resolve") }))] })] }) }, d.id))) })), _jsx(ResolveModal, { dispute: active, onClose: () => setActive(null) })] }));
}
