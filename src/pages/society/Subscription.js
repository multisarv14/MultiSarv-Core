import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BadgeIndianRupee, Check, History, Inbox, Pencil, Plus } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { assignSubscription, cancelSubscription, closeSubscriptionRequest, daysLeft, expiryFor, getSubscription, isoDay, listPlans, listSubscriptionHistory, listSubscriptionRequests, savePlan, subscriptionStatus, } from "@/api/society";
import { DataTable, ErrorState, PageHeader } from "@/components/ui/data";
import { ConfirmDialog, Modal } from "@/components/ui/overlay";
import { Badge, Button, Card, CardHeader, EmptyState, Input, Label, Select, Skeleton, Textarea, Toggle } from "@/components/ui/primitives";
import { allows, useProject } from "@/context/project";
import { useAdmin } from "@/context/session";
import { t } from "@/i18n";
import { errorMessage } from "@/lib/firebase";
import { date, dateTime, money } from "@/lib/format";
import { useSociety, useSocietyQuery } from "./state";
const STATUS_TONE = { ACTIVE: "green", EXPIRING_SOON: "amber", EXPIRED: "red", NONE: "neutral" };
export const SubscriptionBadge = ({ status }) => (_jsx(Badge, { tone: STATUS_TONE[status], dot: true, children: t(`soc.sub.status.${status}`) }));
const REQUEST_TONE = { PENDING: "amber", DONE: "green", REJECTED: "red" };
/** `yyyy-MM-dd` → panel cha date format. */
const day = (iso) => {
    const [y, m, d] = iso.split("-").map(Number);
    return y && m && d ? date(new Date(y, m - 1, d)) : iso || "—";
};
const usePlans = () => {
    const { project } = useProject();
    return useQuery({ queryKey: [project.id, "plans"], queryFn: () => listPlans(project), staleTime: 30_000 });
};
// ── Plan catalogue (sagle societies) ─────────────────────────────────
const blankPlan = (order) => ({
    id: "",
    name: "",
    description: "",
    price: 0,
    durationMonths: 12,
    features: [],
    isActive: true,
    sortOrder: order,
});
function PlanEditor({ plan, onClose }) {
    const { project } = useProject();
    const qc = useQueryClient();
    const [form, setForm] = useState(blankPlan(0));
    const [features, setFeatures] = useState("");
    const [busy, setBusy] = useState(false);
    useEffect(() => {
        if (!plan)
            return;
        setForm(plan);
        setFeatures(plan.features.join("\n"));
    }, [plan]);
    const valid = form.name.trim() !== "" && form.price >= 0 && form.durationMonths >= 1;
    const save = async () => {
        if (!valid) {
            toast.error(t("soc.plans.invalid"));
            return;
        }
        setBusy(true);
        try {
            await savePlan(project, { ...form, features: features.split("\n") });
            toast.success(t("soc.plans.saved"));
            qc.invalidateQueries({ queryKey: [project.id, "plans"] });
            onClose();
        }
        catch (err) {
            toast.error(errorMessage(err));
        }
        finally {
            setBusy(false);
        }
    };
    return (_jsx(Modal, { open: !!plan, onClose: busy ? () => { } : onClose, title: form.id ? t("soc.plans.edit") : t("soc.plans.add"), footer: _jsxs(_Fragment, { children: [_jsx(Button, { onClick: onClose, disabled: busy, children: t("act.cancel") }), _jsx(Button, { variant: "primary", loading: busy, disabled: !valid, onClick: save, children: t("act.save") })] }), children: _jsxs("div", { className: "space-y-4", children: [_jsxs("div", { children: [_jsx(Label, { children: t("soc.plans.name") }), _jsx(Input, { autoFocus: true, maxLength: 60, value: form.name, onChange: (e) => setForm({ ...form, name: e.target.value }) })] }), _jsxs("div", { children: [_jsx(Label, { children: t("soc.roles.description") }), _jsx(Input, { maxLength: 200, value: form.description, onChange: (e) => setForm({ ...form, description: e.target.value }) })] }), _jsxs("div", { className: "grid grid-cols-3 gap-3", children: [_jsxs("div", { children: [_jsx(Label, { children: t("soc.plans.price") }), _jsx(Input, { type: "number", min: 0, value: form.price, onChange: (e) => setForm({ ...form, price: Number(e.target.value) }) })] }), _jsxs("div", { children: [_jsx(Label, { children: t("soc.plans.duration") }), _jsx(Input, { type: "number", min: 1, step: 1, value: form.durationMonths, onChange: (e) => setForm({ ...form, durationMonths: Math.round(Number(e.target.value)) }) })] }), _jsxs("div", { children: [_jsx(Label, { children: t("soc.plans.order") }), _jsx(Input, { type: "number", step: 1, value: form.sortOrder, onChange: (e) => setForm({ ...form, sortOrder: Math.round(Number(e.target.value)) }) })] })] }), _jsxs("div", { children: [_jsx(Label, { hint: t("soc.plans.featuresHint"), children: t("soc.plans.features") }), _jsx(Textarea, { className: "min-h-28", value: features, onChange: (e) => setFeatures(e.target.value) })] }), _jsxs("div", { className: "flex items-center justify-between gap-3", children: [_jsx("span", { className: "text-sm", children: t("soc.plans.active") }), _jsx(Toggle, { checked: form.isActive, onChange: (v) => setForm({ ...form, isActive: v }) })] })] }) }));
}
function PlanCatalogue({ canEdit }) {
    const plans = usePlans();
    const [editing, setEditing] = useState(null);
    const list = plans.data ?? [];
    return (_jsxs(Card, { className: "mt-6", children: [_jsx(CardHeader, { title: t("soc.plans.title"), subtitle: t("soc.plans.desc"), action: canEdit && (_jsx(Button, { size: "sm", icon: _jsx(Plus, { className: "size-3.5" }), onClick: () => setEditing(blankPlan(list.length + 1)), children: t("soc.plans.add") })) }), _jsx("div", { className: "px-5 pb-5", children: plans.error ? (_jsx(ErrorState, { error: plans.error, onRetry: plans.refetch })) : plans.isLoading ? (_jsx(Skeleton, { className: "h-32 rounded-xl" })) : list.length === 0 ? (_jsx(EmptyState, { icon: _jsx(BadgeIndianRupee, { className: "size-5" }), title: t("soc.plans.empty") })) : (_jsx("div", { className: "grid gap-3 sm:grid-cols-2 lg:grid-cols-3", children: list.map((p) => (_jsxs("div", { className: "rounded-xl border border-border p-4", children: [_jsxs("div", { className: "flex items-start justify-between gap-2", children: [_jsxs("div", { className: "min-w-0", children: [_jsx("p", { className: "truncate font-semibold", children: p.name }), p.description && _jsx("p", { className: "text-xs text-muted", children: p.description })] }), _jsxs("div", { className: "flex shrink-0 items-center gap-1", children: [!p.isActive && _jsx(Badge, { tone: "red", children: t("soc.plans.retired") }), canEdit && _jsx(Button, { size: "sm", variant: "ghost", icon: _jsx(Pencil, { className: "size-3.5" }), onClick: () => setEditing(p), "aria-label": t("soc.plans.edit") })] })] }), _jsxs("p", { className: "mt-2 text-lg font-semibold tabular", children: [money(p.price), " ", _jsx("span", { className: "text-xs font-normal text-muted", children: t("soc.plans.perMonths", { n: p.durationMonths }) })] }), _jsx("ul", { className: "mt-2 space-y-1", children: p.features.map((f) => (_jsxs("li", { className: "flex items-start gap-1.5 text-xs", children: [_jsx(Check, { className: "mt-0.5 size-3.5 shrink-0 text-emerald-600" }), f] }, f))) })] }, p.id))) })) }), _jsx(PlanEditor, { plan: editing, onClose: () => setEditing(null) })] }));
}
// ── Society subscription ─────────────────────────────────────────────
/** Renewal chalu plan sampalyachya dusrya divsapasun; nahitar aajpasun. */
const defaultStart = (current) => {
    const status = subscriptionStatus(current);
    if (current && (status === "ACTIVE" || status === "EXPIRING_SOON")) {
        const [y, m, d] = current.expiryDate.split("-").map(Number);
        return isoDay(new Date(y, m - 1, d + 1));
    }
    return isoDay(new Date());
};
function AssignDialog({ open, request, current, onClose, }) {
    const { project } = useProject();
    const { current: society } = useSociety();
    const me = useAdmin();
    const qc = useQueryClient();
    const plans = usePlans();
    const [planId, setPlanId] = useState("");
    const [start, setStart] = useState(isoDay(new Date()));
    const [busy, setBusy] = useState(false);
    const offered = (plans.data ?? []).filter((p) => p.isActive || p.id === planId);
    const plan = (plans.data ?? []).find((p) => p.id === planId) ?? null;
    useEffect(() => {
        if (!open)
            return;
        setPlanId(request?.planId ?? current?.planId ?? plans.data?.find((p) => p.isActive)?.id ?? "");
        setStart(defaultStart(current));
    }, [open, request, current, plans.data]);
    const save = async () => {
        if (!society || !plan || !start)
            return;
        setBusy(true);
        try {
            await assignSubscription(project, society.code, plan, start, me.email, current, request?.id);
            toast.success(t("soc.sub.assigned"));
            qc.invalidateQueries({ queryKey: [project.id, "soc", society.code] });
            onClose();
        }
        catch (err) {
            toast.error(errorMessage(err));
        }
        finally {
            setBusy(false);
        }
    };
    return (_jsx(Modal, { open: open, onClose: busy ? () => { } : onClose, title: current ? t("soc.sub.renewOrChange") : t("soc.sub.assign"), description: society ? `${society.name} · ${society.code}` : undefined, footer: _jsxs(_Fragment, { children: [_jsx(Button, { onClick: onClose, disabled: busy, children: t("act.cancel") }), _jsx(Button, { variant: "primary", loading: busy, disabled: !plan || !start, onClick: save, children: t("act.save") })] }), children: _jsxs("div", { className: "space-y-4", children: [_jsxs("div", { children: [_jsx(Label, { children: t("soc.sub.plan") }), _jsx(Select, { value: planId, onChange: (e) => setPlanId(e.target.value), children: offered.map((p) => (_jsxs("option", { value: p.id, children: [p.name, " \u00B7 ", money(p.price), " ", t("soc.plans.perMonths", { n: p.durationMonths })] }, p.id))) })] }), _jsxs("div", { className: "grid grid-cols-2 gap-3", children: [_jsxs("div", { children: [_jsx(Label, { children: t("soc.sub.start") }), _jsx(Input, { type: "date", value: start, onChange: (e) => setStart(e.target.value) })] }), _jsxs("div", { children: [_jsx(Label, { children: t("soc.sub.expiry") }), _jsx(Input, { readOnly: true, value: plan && start ? day(expiryFor(start, plan.durationMonths)) : "—" })] })] }), _jsx("p", { className: "text-xs text-muted", children: t("soc.sub.startHint") })] }) }));
}
function DeclineDialog({ request, onClose }) {
    const { project } = useProject();
    const { current } = useSociety();
    const me = useAdmin();
    const qc = useQueryClient();
    const [busy, setBusy] = useState(false);
    const decline = async (reason) => {
        if (!request || !current)
            return;
        setBusy(true);
        try {
            await closeSubscriptionRequest(project, current.code, request.id, "REJECTED", reason, me.email);
            toast.success(t("soc.sub.declined"));
            qc.invalidateQueries({ queryKey: [project.id, "soc", current.code] });
            onClose();
        }
        catch (err) {
            toast.error(errorMessage(err));
        }
        finally {
            setBusy(false);
        }
    };
    return (_jsx(ConfirmDialog, { open: !!request, onClose: onClose, onConfirm: decline, loading: busy, tone: "danger", withReason: true, reasonPlaceholder: t("soc.sub.declineReason"), title: t("soc.sub.decline"), description: request ? `${request.planName} · ${t("soc.sub.requestedBy", { name: request.requestedBy, flat: request.requestedFlat })}` : undefined, confirmLabel: t("soc.sub.decline") }));
}
export function Subscription() {
    const { project, menus } = useProject();
    const { current: society } = useSociety();
    const me = useAdmin();
    const qc = useQueryClient();
    const sub = useSocietyQuery("subscription", getSubscription);
    const requests = useSocietyQuery("subscription_requests", listSubscriptionRequests);
    const history = useSocietyQuery("subscription_history", listSubscriptionHistory);
    const [assigning, setAssigning] = useState(null);
    const [declining, setDeclining] = useState(null);
    const [cancelling, setCancelling] = useState(false);
    const [busy, setBusy] = useState(false);
    const canEdit = allows(menus, "subscriptions");
    const current = sub.data ?? null;
    const status = subscriptionStatus(current);
    const cancel = async () => {
        if (!society || !current)
            return;
        setBusy(true);
        try {
            await cancelSubscription(project, society.code, current, me.email);
            toast.success(t("soc.sub.cancelled"));
            qc.invalidateQueries({ queryKey: [project.id, "soc", society.code] });
            setCancelling(false);
        }
        catch (err) {
            toast.error(errorMessage(err));
        }
        finally {
            setBusy(false);
        }
    };
    const requestColumns = [
        { key: "when", header: t("soc.roles.col.when"), cell: (r) => _jsx("span", { className: "text-xs whitespace-nowrap", children: dateTime(r.createdAt) }) },
        {
            key: "plan",
            header: t("soc.sub.plan"),
            cell: (r) => (_jsxs("div", { children: [_jsx("p", { className: "font-medium", children: r.planName }), r.note && _jsx("p", { className: "text-[11px] text-muted", children: r.note })] })),
        },
        {
            key: "by",
            header: t("soc.roles.col.by"),
            hideSm: true,
            cell: (r) => (_jsxs("div", { className: "text-xs", children: [_jsx("p", { children: t("soc.sub.requestedBy", { name: r.requestedBy, flat: r.requestedFlat }) }), _jsx("p", { className: "font-mono text-muted", children: r.contactNumber })] })),
        },
        {
            key: "status",
            header: t("soc.col.status"),
            cell: (r) => (_jsxs("div", { children: [_jsx(Badge, { tone: REQUEST_TONE[r.status], children: t(`soc.sub.request.${r.status}`) }), r.adminNote && _jsx("p", { className: "mt-1 text-[11px] text-muted", children: r.adminNote })] })),
        },
        ...(canEdit
            ? [
                {
                    key: "act",
                    header: "",
                    className: "text-right",
                    cell: (r) => r.status === "PENDING" ? (_jsxs("div", { className: "flex justify-end gap-1", children: [_jsx(Button, { size: "sm", variant: "primary", onClick: () => setAssigning({ request: r }), children: t("soc.sub.activate") }), _jsx(Button, { size: "sm", variant: "ghost", onClick: () => setDeclining(r), children: t("soc.sub.decline") })] })) : null,
                },
            ]
            : []),
    ];
    const historyColumns = [
        { key: "when", header: t("soc.roles.col.when"), cell: (h) => _jsx("span", { className: "text-xs whitespace-nowrap", children: dateTime(h.at) }) },
        { key: "action", header: t("soc.roles.col.change"), cell: (h) => _jsx(Badge, { tone: h.action === "CANCELLED" ? "red" : "blue", children: t(`soc.sub.action.${h.action}`) }) },
        {
            key: "plan",
            header: t("soc.sub.plan"),
            cell: (h) => (_jsxs("div", { children: [_jsx("p", { className: "font-medium", children: h.planName }), _jsx("p", { className: "text-[11px] text-muted", children: t("soc.sub.period", { start: day(h.startDate), end: day(h.expiryDate) }) })] })),
        },
        { key: "price", header: t("soc.plans.price"), hideSm: true, cell: (h) => _jsx("span", { className: "tabular", children: money(h.price) }) },
        { key: "by", header: t("soc.roles.col.by"), hideSm: true, cell: (h) => _jsx("span", { className: "text-xs", children: h.updatedBy || "—" }) },
    ];
    return (_jsxs(_Fragment, { children: [_jsx(PageHeader, { title: t("soc.nav.subscription"), description: t("soc.sub.desc") }), _jsxs(Card, { children: [_jsx(CardHeader, { title: t("soc.sub.current"), action: canEdit && (_jsxs("div", { className: "flex flex-wrap gap-2", children: [current && status !== "NONE" && (_jsx(Button, { size: "sm", variant: "ghost", onClick: () => setCancelling(true), children: t("soc.sub.cancel") })), _jsx(Button, { size: "sm", variant: "primary", onClick: () => setAssigning({ request: null }), children: current && status !== "NONE" ? t("soc.sub.renewOrChange") : t("soc.sub.assign") })] })) }), _jsx("div", { className: "px-5 pb-5", children: sub.error ? (_jsx(ErrorState, { error: sub.error, onRetry: sub.refetch })) : sub.isLoading ? (_jsx(Skeleton, { className: "h-20 rounded-xl" })) : !current || status === "NONE" ? (_jsxs("div", { className: "flex items-center gap-3", children: [_jsx(SubscriptionBadge, { status: "NONE" }), _jsx("span", { className: "text-sm text-muted", children: t("soc.sub.none") })] })) : (_jsxs("div", { className: "flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between", children: [_jsxs("div", { children: [_jsxs("div", { className: "flex flex-wrap items-center gap-2", children: [_jsx("p", { className: "text-lg font-semibold", children: current.planName }), _jsx(SubscriptionBadge, { status: status })] }), _jsx("p", { className: "mt-1 text-sm text-muted", children: status === "EXPIRED"
                                                ? t("soc.sub.expiredOn", { date: day(current.expiryDate) })
                                                : t("soc.sub.validTill", { date: day(current.expiryDate), days: daysLeft(current) }) }), _jsx("p", { className: "text-xs text-muted", children: t("soc.sub.period", { start: day(current.startDate), end: day(current.expiryDate) }) }), _jsx("ul", { className: "mt-2 flex flex-wrap gap-1", children: current.features.map((f) => (_jsx("li", { children: _jsx(Badge, { children: f }) }, f))) })] }), _jsxs("p", { className: "text-xl font-semibold tabular", children: [money(current.price), " ", _jsx("span", { className: "text-xs font-normal text-muted", children: t("soc.plans.perMonths", { n: current.durationMonths }) })] })] })) })] }), _jsxs(Card, { className: "mt-6", children: [_jsx(CardHeader, { title: t("soc.sub.requests"), action: _jsx(Inbox, { className: "size-4 text-muted" }) }), _jsx("div", { className: "px-2 pb-2", children: requests.error ? (_jsx(ErrorState, { error: requests.error, onRetry: requests.refetch })) : (_jsx(DataTable, { columns: requestColumns, rows: requests.data ?? [], rowKey: (r) => r.id, loading: requests.isLoading, empty: _jsx(EmptyState, { icon: _jsx(Inbox, { className: "size-5" }), title: t("soc.sub.requestsEmpty") }) })) })] }), _jsxs(Card, { className: "mt-6", children: [_jsx(CardHeader, { title: t("soc.sub.history"), action: _jsx(History, { className: "size-4 text-muted" }) }), _jsx("div", { className: "px-2 pb-2", children: history.error ? (_jsx(ErrorState, { error: history.error, onRetry: history.refetch })) : (_jsx(DataTable, { columns: historyColumns, rows: history.data ?? [], rowKey: (h) => h.id, loading: history.isLoading, empty: _jsx(EmptyState, { icon: _jsx(History, { className: "size-5" }), title: t("soc.sub.historyEmpty") }) })) })] }), _jsx(PlanCatalogue, { canEdit: canEdit }), _jsx(AssignDialog, { open: !!assigning, request: assigning?.request ?? null, current: current, onClose: () => setAssigning(null) }), _jsx(DeclineDialog, { request: declining, onClose: () => setDeclining(null) }), _jsx(ConfirmDialog, { open: cancelling, onClose: () => setCancelling(false), onConfirm: cancel, loading: busy, tone: "danger", title: t("soc.sub.cancel"), description: t("soc.sub.cancelConfirm"), confirmLabel: t("soc.sub.cancel") })] }));
}
