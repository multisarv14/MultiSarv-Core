import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { useQueryClient } from "@tanstack/react-query";
import { Check, CircleArrowUp, X } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { approveUpgrade, dismissUpgrade, listUpgradeRequests } from "@/api/evermind";
import { DataTable, ErrorState, PageHeader } from "@/components/ui/data";
import { ConfirmDialog } from "@/components/ui/overlay";
import { Button, EmptyState } from "@/components/ui/primitives";
import { useProject } from "@/context/project";
import { t } from "@/i18n";
import { errorMessage } from "@/lib/firebase";
import { ago } from "@/lib/format";
import { PlanBadge, planLabel, useEmQuery } from "./parts";
export function Upgrades() {
    const { project } = useProject();
    const qc = useQueryClient();
    const list = useEmQuery(["upgrades"], listUpgradeRequests);
    const [pending, setPending] = useState(null);
    const [busy, setBusy] = useState(false);
    const run = async () => {
        if (!pending)
            return;
        const { kind, request: r } = pending;
        setBusy(true);
        try {
            if (kind === "approve") {
                const res = await approveUpgrade(project, r);
                toast.success(t("em.plan.done", { name: r.company, plan: planLabel(r.plan) }));
                if (res.warning)
                    toast.warning(res.warning, { duration: 10_000 });
            }
            else {
                await dismissUpgrade(project, r.id);
                toast.success(t("em.upgrades.dismissed", { name: r.company }));
            }
            qc.invalidateQueries({ queryKey: [project.id, "em"] });
            setPending(null);
        }
        catch (err) {
            toast.error(errorMessage(err));
        }
        finally {
            setBusy(false);
        }
    };
    const columns = [
        {
            key: "company",
            header: t("em.col.company"),
            cell: (r) => (_jsxs("div", { className: "min-w-0", children: [_jsx("p", { className: "truncate font-medium", children: r.company }), r.requestedBy && (_jsxs("p", { className: "truncate text-[11px] text-muted", children: [r.requestedBy.name, " \u00B7 ", r.requestedBy.email] }))] })),
        },
        {
            key: "plan",
            header: t("em.col.change"),
            cell: (r) => (_jsxs("div", { className: "flex items-center gap-1.5", children: [r.currentPlan && _jsx(PlanBadge, { plan: r.currentPlan }), _jsx("span", { className: "text-muted", children: "\u2192" }), _jsx(PlanBadge, { plan: r.plan })] })),
        },
        { key: "note", header: t("em.col.note"), hideSm: true, cell: (r) => _jsx("span", { className: "line-clamp-2 text-xs text-muted", children: r.note || "—" }) },
        { key: "when", header: t("em.col.requested"), hideSm: true, cell: (r) => _jsx("span", { className: "text-xs text-muted", children: ago(r.createdAt) }) },
        {
            key: "act",
            header: "",
            className: "text-right",
            cell: (r) => (_jsxs("div", { className: "flex justify-end gap-1", children: [_jsx(Button, { size: "sm", variant: "ghost", icon: _jsx(X, { className: "size-3.5" }), onClick: () => setPending({ kind: "dismiss", request: r }), children: t("em.upgrades.dismiss") }), _jsx(Button, { size: "sm", variant: "primary", icon: _jsx(Check, { className: "size-3.5" }), onClick: () => setPending({ kind: "approve", request: r }), children: t("em.upgrades.approve") })] })),
        },
    ];
    const r = pending?.request;
    return (_jsxs(_Fragment, { children: [_jsx(PageHeader, { title: t("em.nav.upgrades"), description: t("em.upgrades.desc") }), list.error ? (_jsx(ErrorState, { error: list.error, onRetry: list.refetch })) : (_jsx(DataTable, { columns: columns, rows: list.data ?? [], rowKey: (x) => x.id, loading: list.isLoading, empty: _jsx(EmptyState, { icon: _jsx(CircleArrowUp, { className: "size-5" }), title: t("em.upgrades.empty"), description: t("em.upgrades.emptyDesc") }) })), _jsx(ConfirmDialog, { open: !!pending, onClose: () => setPending(null), onConfirm: run, loading: busy, tone: pending?.kind === "approve" ? "success" : "danger", title: pending?.kind === "approve" ? t("em.upgrades.approveTitle") : t("em.upgrades.dismissTitle"), description: r
                    ? pending?.kind === "approve"
                        ? t("em.upgrades.approveDesc", { name: r.company, plan: planLabel(r.plan) })
                        : t("em.upgrades.dismissDesc", { name: r.company })
                    : undefined, confirmLabel: pending?.kind === "approve" ? t("em.upgrades.approve") : t("em.upgrades.dismiss") })] }));
}
