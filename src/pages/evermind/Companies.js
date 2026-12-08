import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useQueryClient } from "@tanstack/react-query";
import { Building2, Download, Gift, Repeat } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { grantCredits, listCompanies, PLANS, setCompanyPlan } from "@/api/evermind";
import { DataTable, ErrorState, PageHeader } from "@/components/ui/data";
import { Modal } from "@/components/ui/overlay";
import { Avatar, Badge, Button, EmptyState, Input, Label, Segmented, Select } from "@/components/ui/primitives";
import { useProject } from "@/context/project";
import { t } from "@/i18n";
import { errorMessage } from "@/lib/firebase";
import { date, num } from "@/lib/format";
import { cn, downloadCsv } from "@/lib/utils";
import { BillingBadge, matches, PlanBadge, planLabel, useEmQuery } from "./parts";
/** EverMind `MAX_GRANT` sobat same. */
const MAX_GRANT = 100_000_000;
function PlanDialog({ company, onClose }) {
    const { project } = useProject();
    const qc = useQueryClient();
    const [plan, setPlan] = useState("pro");
    const [busy, setBusy] = useState(false);
    const [shownFor, setShownFor] = useState(null);
    // Navin company ughadli ki tyacha sadhya plan (kinva magitlela) default.
    if (company && shownFor !== company.id) {
        setShownFor(company.id);
        setPlan((company.requestedPlan ?? company.plan) || "free");
    }
    const save = async () => {
        if (!company)
            return;
        setBusy(true);
        try {
            const res = await setCompanyPlan(project, company.id, plan);
            toast.success(t("em.plan.done", { name: company.name, plan: planLabel(plan) }));
            if (res.warning)
                toast.warning(res.warning, { duration: 10_000 });
            qc.invalidateQueries({ queryKey: [project.id, "em"] });
            onClose();
        }
        catch (err) {
            toast.error(errorMessage(err));
        }
        finally {
            setBusy(false);
        }
    };
    return (_jsxs(Modal, { open: !!company, onClose: busy ? () => { } : onClose, size: "sm", title: t("em.plan.title"), description: company?.name, footer: _jsxs(_Fragment, { children: [_jsx(Button, { onClick: onClose, disabled: busy, children: t("act.cancel") }), _jsx(Button, { variant: "primary", loading: busy, disabled: !company || plan === company.plan, onClick: save, children: t("act.save") })] }), children: [_jsx(Label, { children: t("em.col.plan") }), _jsx(Select, { value: plan, onChange: (e) => setPlan(e.target.value), children: PLANS.map((p) => (_jsx("option", { value: p, children: planLabel(p) }, p))) }), _jsx("p", { className: "mt-3 text-xs leading-relaxed text-muted", children: t("em.plan.note") })] }));
}
function CreditsDialog({ company, onClose }) {
    const { project } = useProject();
    const qc = useQueryClient();
    const [credits, setCredits] = useState("");
    const [note, setNote] = useState("");
    const [busy, setBusy] = useState(false);
    const n = Number(credits);
    const valid = Number.isInteger(n) && n > 0 && n <= MAX_GRANT;
    const close = () => {
        if (busy)
            return;
        setCredits("");
        setNote("");
        onClose();
    };
    const save = async () => {
        if (!company || !valid)
            return;
        setBusy(true);
        try {
            await grantCredits(project, company.id, n, note.trim());
            toast.success(t("em.credits.done", { n: num(n), name: company.name }));
            qc.invalidateQueries({ queryKey: [project.id, "em"] });
            setCredits("");
            setNote("");
            onClose();
        }
        catch (err) {
            toast.error(errorMessage(err));
        }
        finally {
            setBusy(false);
        }
    };
    return (_jsxs(Modal, { open: !!company, onClose: close, size: "sm", title: t("em.credits.title"), description: company?.name, footer: _jsxs(_Fragment, { children: [_jsx(Button, { onClick: close, disabled: busy, children: t("act.cancel") }), _jsx(Button, { variant: "primary", loading: busy, disabled: !valid, onClick: save, children: t("em.credits.give") })] }), children: [_jsx(Label, { hint: t("em.credits.hint", { max: num(MAX_GRANT) }), children: t("em.col.credits") }), _jsx(Input, { autoFocus: true, inputMode: "numeric", className: "font-mono", value: credits, placeholder: "100000", onChange: (e) => setCredits(e.target.value.replace(/\D/g, "").slice(0, 9)), onKeyDown: (e) => e.key === "Enter" && save() }), _jsxs("div", { className: "mt-3", children: [_jsx(Label, { hint: t("word.optional"), children: t("em.credits.note") }), _jsx(Input, { value: note, maxLength: 200, placeholder: t("em.credits.notePlaceholder"), onChange: (e) => setNote(e.target.value) })] }), _jsx("p", { className: "mt-3 text-xs leading-relaxed text-muted", children: t("em.credits.validity") })] }));
}
export function Companies() {
    const list = useEmQuery(["companies"], listCompanies);
    const [q, setQ] = useState("");
    const [plan, setPlan] = useState("all");
    const [action, setAction] = useState(null);
    const all = list.data?.rows ?? [];
    const rows = all.filter((c) => (plan === "all" || c.effectivePlan === plan) && matches(q, c.name, c.owner, c.industry, c.id));
    const countOf = (p) => all.filter((c) => c.effectivePlan === p).length;
    const columns = [
        {
            key: "name",
            header: t("em.col.company"),
            cell: (c) => (_jsxs("div", { className: "flex min-w-0 items-center gap-2.5", children: [_jsx(Avatar, { name: c.name, seed: c.id, size: "sm" }), _jsxs("div", { className: "min-w-0", children: [_jsx("p", { className: "truncate font-medium", children: c.name }), _jsx("p", { className: "truncate text-[11px] text-muted", children: c.owner ?? "—" })] })] })),
        },
        {
            key: "plan",
            header: t("em.col.plan"),
            cell: (c) => (_jsxs("div", { className: "flex flex-wrap items-center gap-1", children: [_jsx(PlanBadge, { plan: c.effectivePlan }), c.effectivePlan !== c.plan && _jsxs("span", { className: "text-[11px] text-muted", children: ["(", planLabel(c.plan), ")"] }), c.requestedPlan && (_jsx(Badge, { tone: "amber", dot: true, children: t("em.requested", { plan: planLabel(c.requestedPlan) }) }))] })),
        },
        {
            key: "members",
            header: t("em.col.members"),
            hideSm: true,
            cell: (c) => (_jsxs("span", { className: cn("tabular", c.members >= c.seats && "font-semibold text-amber-600 dark:text-amber-400"), children: [num(c.members), " / ", num(c.seats)] })),
        },
        {
            key: "usage",
            header: t("em.col.usage"),
            cell: (c) => {
                const pct = c.allowance ? Math.min(100, Math.round((c.creditsUsed / c.allowance) * 100)) : 0;
                return (_jsxs("div", { className: "w-32", children: [_jsxs("p", { className: "text-xs tabular", children: [num(c.creditsUsed), " / ", num(c.allowance)] }), _jsx("div", { className: "mt-1 h-1.5 overflow-hidden rounded-full bg-surface-2", children: _jsx("div", { className: cn("h-full rounded-full", pct >= 100 ? "bg-rose-500" : pct >= 80 ? "bg-amber-500" : "bg-accent"), style: { width: `${pct}%` } }) }), c.packBalance > 0 && _jsx("p", { className: "mt-0.5 text-[11px] text-muted", children: t("em.extraCredits", { n: num(c.packBalance) }) })] }));
            },
        },
        { key: "billing", header: t("em.col.billing"), hideSm: true, cell: (c) => _jsx(BillingBadge, { status: c.billingStatus }) },
        { key: "created", header: t("em.col.created"), hideSm: true, cell: (c) => _jsx("span", { className: "text-xs text-muted", children: date(c.createdAt) }) },
        {
            key: "act",
            header: "",
            className: "text-right",
            cell: (c) => (_jsxs("div", { className: "flex justify-end gap-1", children: [_jsx(Button, { size: "sm", variant: "ghost", icon: _jsx(Repeat, { className: "size-3.5" }), onClick: () => setAction({ kind: "plan", company: c }), children: t("em.plan.change") }), _jsx(Button, { size: "sm", variant: "ghost", icon: _jsx(Gift, { className: "size-3.5" }), onClick: () => setAction({ kind: "credits", company: c }), children: t("em.credits.short") })] })),
        },
    ];
    return (_jsxs(_Fragment, { children: [_jsx(PageHeader, { title: t("em.nav.companies"), description: t("em.companies.desc"), actions: _jsxs(_Fragment, { children: [_jsx(Input, { className: "min-w-0 flex-1 sm:w-64 sm:flex-none", value: q, placeholder: t("em.companies.search"), onChange: (e) => setQ(e.target.value) }), _jsx(Button, { icon: _jsx(Download, { className: "size-4" }), disabled: rows.length === 0, onClick: () => downloadCsv("evermind-companies.csv", rows.map((c) => ({
                                id: c.id,
                                name: c.name,
                                owner: c.owner,
                                industry: c.industry,
                                teamSize: c.teamSize,
                                plan: c.plan,
                                effectivePlan: c.effectivePlan,
                                members: c.members,
                                seats: c.seats,
                                creditsUsed: c.creditsUsed,
                                allowance: c.allowance,
                                extraCredits: c.packBalance,
                                billing: c.billingStatus,
                                requestedPlan: c.requestedPlan,
                                created: c.createdAt?.toISOString() ?? "",
                            }))), children: "CSV" })] }) }), _jsx(Segmented, { className: "mb-3", value: plan, onChange: setPlan, options: [
                    { value: "all", label: t("word.all"), count: all.length },
                    ...PLANS.map((p) => ({ value: p, label: planLabel(p), count: countOf(p) })),
                ] }), list.data?.truncated && _jsx("p", { className: "mb-2 text-xs text-amber-600 dark:text-amber-400", children: t("em.truncated", { n: num(all.length) }) }), list.error ? (_jsx(ErrorState, { error: list.error, onRetry: list.refetch })) : (_jsx(DataTable, { columns: columns, rows: rows, rowKey: (c) => c.id, loading: list.isLoading, empty: _jsx(EmptyState, { icon: _jsx(Building2, { className: "size-5" }), title: t("em.companies.empty") }) })), _jsx(PlanDialog, { company: action?.kind === "plan" ? action.company : null, onClose: () => setAction(null) }), _jsx(CreditsDialog, { company: action?.kind === "credits" ? action.company : null, onClose: () => setAction(null) })] }));
}
