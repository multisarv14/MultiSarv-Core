import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { ExternalLink } from "lucide-react";
import { useState } from "react";
import { PROVIDER_LABEL, shortDate, useRegHistory, useRegProjects } from "@/api/registry";
import { DataTable, ErrorState, PageHeader } from "@/components/ui/data";
import { Badge, Input, Select } from "@/components/ui/primitives";
const TYPES = ["commit", "pullRequest", "actionsRun", "deploy", "storeRelease", "mapping", "integration", "sync", "error"];
/** PR-21 — sagla itihas (provider ani system), filters sobat. */
export function RegistryHistory() {
    const [f, setF] = useState({});
    const set = (k) => (e) => setF((x) => {
        const n = { ...x, [k]: e.target.value };
        if (!e.target.value)
            delete n[k];
        return n;
    });
    const { data, isLoading, error, refetch } = useRegHistory(f);
    const projects = useRegProjects();
    const names = new Map((projects.data?.projects ?? []).map((p) => [p.id, p.name]));
    if (error)
        return _jsx(ErrorState, { error: error, onRetry: () => refetch() });
    const cols = [
        { key: "at", header: "When", cell: (a) => _jsx("span", { className: "text-xs whitespace-nowrap", children: shortDate(a.at) }) },
        { key: "type", header: "Type", cell: (a) => _jsx(Badge, { tone: a.source === "system" ? "violet" : a.type === "error" ? "red" : "neutral", children: a.type }) },
        {
            key: "title",
            header: "What",
            cell: (a) => (_jsxs("span", { className: "inline-flex items-center gap-1.5", children: [a.title, a.url && (_jsx("a", { href: a.url, target: "_blank", rel: "noreferrer", className: "text-muted hover:text-text", onClick: (e) => e.stopPropagation(), children: _jsx(ExternalLink, { className: "size-3.5" }) }))] })),
        },
        { key: "project", header: "Project", hideSm: true, cell: (a) => _jsx("span", { className: "text-xs", children: a.projectId ? (names.get(a.projectId) ?? a.projectId) : "—" }) },
        { key: "actor", header: "By", hideMd: true, cell: (a) => _jsx("span", { className: "text-xs", children: a.actor }) },
        { key: "source", header: "Source", hideMd: true, cell: (a) => _jsx("span", { className: "text-xs text-muted", children: a.source === "system" ? "System" : (PROVIDER_LABEL[a.provider ?? ""] ?? "Provider") }) },
    ];
    return (_jsxs(_Fragment, { children: [_jsx(PageHeader, { title: "History", description: "Commits, CI runs, deployments, store releases, mapping and integration changes \u2014 newest first." }), _jsxs("div", { className: "mb-3 grid grid-cols-2 gap-2 md:flex md:flex-wrap", children: [_jsxs(Select, { value: f.projectId ?? "", onChange: set("projectId"), className: "md:w-48", children: [_jsx("option", { value: "", children: "All projects" }), projects.data?.projects.map((p) => (_jsx("option", { value: p.id, children: p.name }, p.id)))] }), _jsxs(Select, { value: f.type ?? "", onChange: set("type"), className: "md:w-40", children: [_jsx("option", { value: "", children: "All types" }), TYPES.map((t) => (_jsx("option", { children: t }, t)))] }), _jsxs(Select, { value: f.provider ?? "", onChange: set("provider"), className: "md:w-48", children: [_jsx("option", { value: "", children: "All providers" }), ["gcp", "github", "play", "asc"].map((p) => (_jsx("option", { value: p, children: PROVIDER_LABEL[p] }, p)))] }), _jsxs(Select, { value: f.source ?? "", onChange: set("source"), className: "md:w-36", children: [_jsx("option", { value: "", children: "Any source" }), _jsx("option", { value: "provider", children: "Provider" }), _jsx("option", { value: "system", children: "System" })] }), _jsx(Input, { placeholder: "Actor", value: f.actor ?? "", onChange: set("actor"), className: "md:w-40" }), _jsx(Input, { type: "date", value: f.from ?? "", onChange: set("from"), className: "md:w-40" }), _jsx(Input, { type: "date", value: f.to ?? "", onChange: set("to"), className: "md:w-40" })] }), _jsx(DataTable, { columns: cols, rows: data?.rows ?? [], rowKey: (a) => a.id, loading: isLoading, empty: "No activity for these filters", card: (a) => (_jsxs("div", { children: [_jsx("p", { className: "text-sm", children: a.title }), _jsxs("p", { className: "mt-0.5 text-xs text-muted", children: [shortDate(a.at), " \u00B7 ", a.type, " \u00B7 ", a.actor] })] })), footer: data?.more ? _jsx("p", { className: "px-4 py-2 text-xs text-muted", children: "Showing the latest matches \u2014 narrow the dates to see older activity." }) : undefined })] }));
}
