import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { DoorOpen, Download } from "lucide-react";
import { useState } from "react";
import { listVisitors, VISITOR_STATUSES } from "@/api/society";
import { DataTable, ErrorState, PageHeader } from "@/components/ui/data";
import { Button, EmptyState, Segmented } from "@/components/ui/primitives";
import { t } from "@/i18n";
import { downloadCsv } from "@/lib/utils";
import { matches, SearchBox, VisitorBadge, visitorLabel } from "./parts";
import { enumLabel, useSocietyQuery } from "./state";
export function Visitors() {
    const list = useSocietyQuery("visitors", listVisitors);
    const [status, setStatus] = useState("all");
    const [q, setQ] = useState("");
    const all = list.data ?? [];
    const rows = all.filter((v) => (status === "all" || v.status === status) && matches(q, v.visitorName, v.phone, v.flatNumber, v.vehicleNumber));
    const columns = [
        {
            key: "name",
            header: t("soc.col.visitor"),
            cell: (v) => (_jsxs("div", { className: "min-w-0", children: [_jsx("p", { className: "truncate font-medium", children: v.visitorName || "—" }), _jsx("p", { className: "truncate font-mono text-[11px] text-muted", children: v.phone })] })),
        },
        { key: "flat", header: t("soc.col.flat"), cell: (v) => _jsx("span", { className: "font-mono font-semibold", children: v.flatNumber || "—" }) },
        { key: "purpose", header: t("soc.col.purpose"), hideSm: true, cell: (v) => _jsx("span", { className: "text-muted", children: enumLabel(v.purpose) }) },
        { key: "vehicle", header: t("soc.col.vehicle"), hideSm: true, cell: (v) => _jsx("span", { className: "font-mono text-xs", children: v.vehicleNumber || "—" }) },
        {
            key: "time",
            header: t("soc.col.inOut"),
            cell: (v) => (_jsxs("div", { className: "text-xs whitespace-nowrap", children: [_jsx("p", { children: v.entryTime || "—" }), _jsx("p", { className: "text-muted", children: v.exitTime || "—" })] })),
        },
        { key: "status", header: t("soc.col.status"), cell: (v) => _jsx(VisitorBadge, { status: v.status }) },
        { key: "guard", header: t("soc.col.guard"), hideSm: true, cell: (v) => _jsx("span", { className: "text-muted", children: v.guardName || "—" }) },
    ];
    return (_jsxs(_Fragment, { children: [_jsx(PageHeader, { title: t("soc.nav.visitors"), description: t("soc.visitors.desc"), actions: _jsxs(_Fragment, { children: [_jsx(SearchBox, { value: q, onChange: setQ, placeholder: t("soc.visitors.search") }), _jsx(Button, { icon: _jsx(Download, { className: "size-4" }), disabled: rows.length === 0, onClick: () => downloadCsv("visitors.csv", rows.map((v) => ({
                                name: v.visitorName,
                                phone: v.phone,
                                flat: v.flatNumber,
                                purpose: v.purpose,
                                vehicle: v.vehicleNumber,
                                entry: v.entryTime,
                                exit: v.exitTime,
                                status: v.status,
                                guard: v.guardName,
                            }))), children: "CSV" })] }) }), _jsx(Segmented, { className: "mb-3", value: status, onChange: setStatus, options: [
                    { value: "all", label: t("soc.filter.all"), count: all.length },
                    ...VISITOR_STATUSES.map((s) => ({ value: s, label: visitorLabel(s), count: all.filter((v) => v.status === s).length })),
                ] }), list.error ? (_jsx(ErrorState, { error: list.error, onRetry: list.refetch })) : (_jsx(DataTable, { columns: columns, rows: rows, rowKey: (v) => v.docId, loading: list.isLoading, empty: _jsx(EmptyState, { icon: _jsx(DoorOpen, { className: "size-5" }), title: t("soc.visitors.empty") }) }))] }));
}
