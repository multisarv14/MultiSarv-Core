import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { AlertTriangle, Search } from "lucide-react";
import { useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useRegProjects } from "@/api/registry";
import { DataTable, ErrorState, PageHeader } from "@/components/ui/data";
import { Badge, Input, Select } from "@/components/ui/primitives";
import { ago, DataBadge, Platforms } from "./shared";
/** PR-18 — sagle Core projects, pratyek column sobat tyacha data status. Row → 360° view. */
export function RegistryProjects() {
    const { data, isLoading, error, refetch } = useRegProjects();
    const nav = useNavigate();
    const [q, setQ] = useState("");
    const [filter, setFilter] = useState("all");
    const rows = useMemo(() => {
        const s = q.trim().toLowerCase();
        return (data?.projects ?? []).filter((p) => (!s || p.name.toLowerCase().includes(s) || p.id.includes(s) || (p.firebaseProjectId ?? "").includes(s)) &&
            (filter === "all" ||
                (filter === "warnings" && p.warnings.length > 0) ||
                (filter === "unmapped" && !p.counts.cloud && !p.counts.repos) ||
                (filter === "live" && (p.play?.live || p.appStore?.stage === "Live"))));
    }, [data, q, filter]);
    if (error)
        return _jsx(ErrorState, { error: error, onRetry: () => refetch() });
    const cols = [
        {
            key: "name",
            header: "Project",
            sticky: true,
            cell: (p) => (_jsxs("div", { className: "min-w-40", children: [_jsxs("p", { className: "flex items-center gap-1.5 font-medium", children: [p.name, p.warnings.length > 0 && (_jsx("span", { title: p.warnings.join("\n"), className: "text-amber-500", children: _jsx(AlertTriangle, { className: "size-3.5" }) }))] }), _jsx("p", { className: "text-[11px] text-muted", children: p.firebaseProjectId ?? "No Firebase project linked" })] })),
        },
        { key: "platforms", header: "Platforms", cell: (p) => (p.counts.apps ? _jsx(Platforms, { p: p.platforms }) : _jsx(DataBadge, { status: p.appsStatus ?? "notAvailable", detail: "No apps mapped", compact: true })) },
        {
            key: "commit",
            header: "Last commit",
            cell: (p) => p.lastCommit?.date ? (_jsxs("span", { title: `${p.lastCommit.repo}: ${p.lastCommit.message ?? ""}`, className: "text-xs", children: [ago(p.lastCommit.date), " ", _jsxs("span", { className: "text-muted", children: ["\u00B7 ", p.lastCommit.author] })] })) : (_jsx(DataBadge, { status: p.counts.repos ? p.lastCommit?.status ?? "notAvailable" : "notAvailable", detail: p.counts.repos ? "No commit data" : "No repo mapped", compact: true })),
        },
        {
            key: "deploy",
            header: "Last deploy",
            hideSm: true,
            cell: (p) => p.lastDeploy?.time ? (_jsx("span", { title: `${p.lastDeploy.site} · ${p.lastDeploy.type ?? ""}`, className: "text-xs", children: ago(p.lastDeploy.time) })) : (_jsx(DataBadge, { status: "notAvailable", detail: p.counts.sites ? "No hosting release" : "No hosting site mapped", compact: true })),
        },
        {
            key: "stores",
            header: "Stores",
            hideMd: true,
            cell: (p) => (_jsxs("span", { className: "flex flex-wrap gap-1", children: [p.play ? _jsxs(Badge, { tone: p.play.live ? "green" : "neutral", children: ["Play ", p.play.live ? (p.play.version ?? "live") : "not live"] }) : null, p.appStore ? _jsxs(Badge, { tone: p.appStore.stage === "Live" ? "green" : "blue", children: ["iOS ", p.appStore.stage ?? "—"] }) : null, !p.play && !p.appStore && _jsx("span", { className: "text-xs text-muted", children: "\u2014" })] })),
        },
        { key: "db", header: "Database", hideMd: true, cell: (p) => _jsx("span", { className: "text-xs", children: p.databases.length ? [...new Set(p.databases.map((d) => d.kind))].join(", ") : "—" }) },
        { key: "sync", header: "Sync", cell: (p) => _jsx(DataBadge, { status: p.syncStatus ?? "notAvailable", at: p.lastSync, detail: p.syncStatus ? null : "Nothing mapped yet" }) },
    ];
    return (_jsxs(_Fragment, { children: [_jsx(PageHeader, { title: "All Projects", description: "Every Core project with the cloud, code and store resources mapped to it. Hover a badge for when it was last read." }), _jsxs("div", { className: "mb-3 flex flex-col gap-2 sm:flex-row", children: [_jsx(Input, { icon: _jsx(Search, { className: "size-4" }), placeholder: "Search name or Firebase ID", value: q, onChange: (e) => setQ(e.target.value), className: "sm:max-w-72" }), _jsxs(Select, { value: filter, onChange: (e) => setFilter(e.target.value), className: "sm:w-56", children: [_jsx("option", { value: "all", children: "All projects" }), _jsx("option", { value: "warnings", children: "With naming warnings" }), _jsx("option", { value: "unmapped", children: "Nothing mapped" }), _jsx("option", { value: "live", children: "Live in a store" })] })] }), _jsx(DataTable, { columns: cols, rows: rows, rowKey: (p) => p.id, loading: isLoading, onRowClick: (p) => nav(`/registry/projects/${p.id}`), empty: "No projects match", card: (p) => (_jsxs("div", { className: "space-y-1.5", children: [_jsxs("div", { className: "flex items-center justify-between gap-2", children: [_jsx("p", { className: "font-medium", children: p.name }), _jsx(DataBadge, { status: p.syncStatus ?? "notAvailable", at: p.lastSync, compact: true })] }), _jsxs("div", { className: "flex items-center gap-3 text-xs text-muted", children: [_jsx(Platforms, { p: p.platforms }), _jsxs("span", { children: ["Commit ", ago(p.lastCommit?.date)] }), _jsxs("span", { children: ["Deploy ", ago(p.lastDeploy?.time)] })] }), p.warnings.length > 0 && _jsx("p", { className: "text-xs text-amber-600", children: p.warnings[0] })] })) })] }));
}
