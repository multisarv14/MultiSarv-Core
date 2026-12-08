import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { Download, ListChecks, MapPin, Zap } from "lucide-react";
import { useSearchParams } from "react-router-dom";
import { TASK_STATUSES } from "@/api/types";
import { DataTable, ErrorState, LoadMore, PageHeader } from "@/components/ui/data";
import { Badge, Button, EmptyState, Select } from "@/components/ui/primitives";
import { TaskBadge, taskLabel } from "@/components/ui/status";
import { useTasks } from "@/hooks/queries";
import { useDrawerParam } from "@/hooks/useDrawer";
import { t } from "@/i18n";
import { ago, money } from "@/lib/format";
import { downloadCsv } from "@/lib/utils";
export function Tasks() {
    const [params, setParams] = useSearchParams();
    const [, openTask] = useDrawerParam("task");
    const status = (params.get("status") ?? "");
    const list = useTasks(status || undefined);
    const rows = list.data?.pages.flatMap((p) => p.items) ?? [];
    const setStatus = (v) => setParams((p) => {
        const n = new URLSearchParams(p);
        if (v)
            n.set("status", v);
        else
            n.delete("status");
        return n;
    });
    const columns = [
        {
            key: "task",
            header: t("tasks.col.task"),
            cell: (task) => (_jsxs("div", { className: "min-w-0 max-w-xs", children: [_jsxs("p", { className: "flex items-center gap-1.5 truncate font-medium", children: [task.isUrgent && _jsx(Zap, { className: "size-3.5 shrink-0 fill-amber-400 text-amber-400" }), task.title] }), _jsxs("p", { className: "truncate text-xs text-muted", children: [task.categoryName, task.location.city && (_jsxs(_Fragment, { children: [" · ", _jsx(MapPin, { className: "-mt-0.5 inline size-3" }), " ", task.location.city] }))] })] })),
        },
        { key: "status", header: t("tasks.col.status"), cell: (task) => _jsx(TaskBadge, { status: task.status }) },
        {
            key: "budget",
            header: t("tasks.col.budget"),
            cell: (task) => _jsx("span", { className: "font-medium tabular", children: money(task.budget) }),
        },
        {
            key: "customer",
            header: t("tasks.col.customer"),
            hideSm: true,
            cell: (task) => _jsx("span", { className: "text-sm", children: task.customerName }),
        },
        {
            key: "partner",
            header: t("tasks.col.partner"),
            hideSm: true,
            cell: (task) => task.workerName ? (_jsxs("span", { className: "flex items-center gap-1.5 text-sm", children: [task.workerName, task.workerIsEmployee && _jsx(Badge, { tone: "cyan", children: t("tasks.employee") })] })) : (_jsx("span", { className: "text-muted", children: "\u2014" })),
        },
        {
            key: "created",
            header: t("tasks.col.posted"),
            hideSm: true,
            cell: (task) => _jsx("span", { className: "text-muted", children: ago(task.createdAt) }),
        },
    ];
    const exportCsv = () => downloadCsv("tasks.csv", rows.map((task) => ({
        id: task.id,
        title: task.title,
        category: task.categoryName,
        status: task.status,
        budget: task.budget,
        customer: task.customerName,
        partner: task.workerName ?? "",
        city: task.location.city ?? "",
        createdAt: task.createdAt,
    })));
    return (_jsxs(_Fragment, { children: [_jsx(PageHeader, { title: t("nav.tasks"), description: t("tasks.desc"), actions: _jsxs(_Fragment, { children: [_jsxs(Select, { className: "min-w-0 flex-1 sm:w-44 sm:flex-none", value: status, onChange: (e) => setStatus(e.target.value), children: [_jsx("option", { value: "", children: t("tasks.filter.all") }), _jsx("option", { value: "live", children: t("tasks.filter.live") }), TASK_STATUSES.map((s) => (_jsx("option", { value: s, children: taskLabel(s) }, s)))] }), _jsx(Button, { icon: _jsx(Download, { className: "size-4" }), onClick: exportCsv, disabled: rows.length === 0, children: t("tasks.export") })] }) }), list.error ? (_jsx(ErrorState, { error: list.error, onRetry: list.refetch })) : (_jsx(DataTable, { columns: columns, rows: rows, rowKey: (task) => task.id, onRowClick: (task) => openTask(task.id), loading: list.isLoading, empty: _jsx(EmptyState, { icon: _jsx(ListChecks, { className: "size-5" }), title: t("tasks.empty.title"), description: t("tasks.empty.desc") }), footer: _jsx(LoadMore, { shown: rows.length, hasMore: !!list.hasNextPage, loading: list.isFetchingNextPage, onClick: () => list.fetchNextPage() }) }))] }));
}
