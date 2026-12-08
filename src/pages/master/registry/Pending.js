import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { AlertTriangle, Check, EyeOff, Link2, Search, Undo2 } from "lucide-react";
import { useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { mapResource, PROVIDER_LABEL, TYPE_LABEL, useRegRefresh, useRegResources } from "@/api/registry";
import { DataTable, ErrorState, PageHeader } from "@/components/ui/data";
import { Modal } from "@/components/ui/overlay";
import { Badge, Button, Card, EmptyState, Input, Segmented, Select } from "@/components/ui/primitives";
import { isSuper, useAdmin } from "@/context/session";
import { errorMessage } from "@/lib/firebase";
import { DataBadge } from "./shared";
const MAP_TONE = { mapped: "green", suggested: "blue", pending: "amber", ignored: "neutral" };
/** PR-16 / PR-17 — na-jodlele resources (link / accept / ignore) ani naming mismatches. */
export function RegistryPending() {
    const { data, isLoading, error, refetch } = useRegResources();
    const refresh = useRegRefresh();
    const admin = useAdmin();
    const canEdit = isSuper(admin);
    const [params, setParams] = useSearchParams();
    const tab = params.get("tab") || "pending";
    const type = params.get("type") ?? "";
    const status = params.get("status") ?? "open";
    const set = (k, v) => {
        const n = new URLSearchParams(params);
        if (v)
            n.set(k, v);
        else
            n.delete(k);
        setParams(n, { replace: true });
    };
    const [q, setQ] = useState("");
    const [linking, setLinking] = useState(null);
    const [busy, setBusy] = useState(null);
    const names = useMemo(() => new Map((data?.projects ?? []).map((p) => [p.id, p.name])), [data]);
    const rows = useMemo(() => {
        const s = q.trim().toLowerCase();
        return (data?.resources ?? [])
            .filter((r) => r.provider !== "rdap")
            .filter((r) => !type || r.type === type)
            .filter((r) => (status === "all" ? true : status === "open" ? r.mapping.status === "pending" || r.mapping.status === "suggested" : r.mapping.status === status))
            .filter((r) => !s || r.name.toLowerCase().includes(s) || r.externalId.toLowerCase().includes(s))
            .sort((a, b) => a.type.localeCompare(b.type) || a.name.localeCompare(b.name));
    }, [data, q, type, status]);
    const act = async (r, action, projectId) => {
        setBusy(r.id);
        try {
            await mapResource(r.id, action, projectId);
            toast.success(action === "ignore" ? "Ignored" : action === "unlink" ? "Unlinked" : "Linked");
            setLinking(null);
            refresh();
        }
        catch (e) {
            toast.error(errorMessage(e));
        }
        finally {
            setBusy(null);
        }
    };
    if (error)
        return _jsx(ErrorState, { error: error, onRetry: () => refetch() });
    const cols = [
        {
            key: "name",
            header: "Resource",
            cell: (r) => (_jsxs("div", { className: "min-w-44", children: [_jsx("p", { className: "font-medium", children: r.name }), _jsxs("p", { className: "text-[11px] text-muted", children: [TYPE_LABEL[r.type], " \u00B7 ", PROVIDER_LABEL[r.provider] ?? r.provider, r.parent ? ` · ${r.parent}` : ""] })] })),
        },
        {
            key: "map",
            header: "Mapping",
            cell: (r) => (_jsxs("div", { className: "space-y-0.5", children: [_jsx(Badge, { tone: MAP_TONE[r.mapping.status], children: r.mapping.status === "mapped" ? `→ ${names.get(r.mapping.projectId ?? "") ?? r.mapping.projectId}` : r.mapping.status === "suggested" ? `Suggested: ${names.get(r.mapping.suggested ?? "") ?? r.mapping.suggested}` : r.mapping.status }), r.mapping.reason && _jsx("p", { className: "text-[11px] text-muted", children: r.mapping.reason })] })),
        },
        { key: "status", header: "Data", hideSm: true, cell: (r) => _jsx(DataBadge, { status: r.dataStatus, at: r.lastFetchedAt, detail: r.statusDetail }) },
        {
            key: "act",
            header: "",
            cell: (r) => canEdit && (_jsxs("div", { className: "flex justify-end gap-1.5", onClick: (e) => e.stopPropagation(), children: [r.mapping.status === "suggested" && (_jsx(Button, { size: "sm", variant: "primary", icon: _jsx(Check, { className: "size-3.5" }), loading: busy === r.id, onClick: () => act(r, "accept"), children: "Accept" })), _jsx(Button, { size: "sm", icon: _jsx(Link2, { className: "size-3.5" }), onClick: () => setLinking(r), children: r.mapping.status === "mapped" ? "Change" : "Link" }), r.mapping.status === "mapped" || r.mapping.status === "ignored" ? (_jsx(Button, { size: "sm", variant: "ghost", icon: _jsx(Undo2, { className: "size-3.5" }), disabled: busy === r.id, onClick: () => act(r, "unlink"), title: "Back to automatic mapping" })) : (_jsx(Button, { size: "sm", variant: "ghost", icon: _jsx(EyeOff, { className: "size-3.5" }), disabled: busy === r.id, onClick: () => act(r, "ignore"), title: "Ignore (not part of any project)" }))] })),
        },
    ];
    return (_jsxs(_Fragment, { children: [_jsx(PageHeader, { title: "Pending Mappings", description: "Cloud projects, apps, repos and domains that are not tied to a Core project yet. Admin links are never changed by automatic mapping." }), _jsx(Segmented, { className: "mb-3", value: tab, onChange: (t) => set("tab", t === "pending" ? "" : t), options: [
                    { value: "pending", label: "Resources", count: (data?.resources ?? []).filter((r) => r.provider !== "rdap" && (r.mapping.status === "pending" || r.mapping.status === "suggested")).length },
                    { value: "mismatch", label: "Naming mismatches", count: data?.mismatches.length },
                ] }), tab === "pending" ? (_jsxs(_Fragment, { children: [_jsxs("div", { className: "mb-3 flex flex-col gap-2 sm:flex-row", children: [_jsx(Input, { icon: _jsx(Search, { className: "size-4" }), placeholder: "Search name or ID", value: q, onChange: (e) => setQ(e.target.value), className: "sm:max-w-72" }), _jsxs(Select, { value: type, onChange: (e) => set("type", e.target.value), className: "sm:w-48", children: [_jsx("option", { value: "", children: "All types" }), Object.keys(TYPE_LABEL).map((t) => (_jsx("option", { value: t, children: TYPE_LABEL[t] }, t)))] }), _jsxs(Select, { value: status, onChange: (e) => set("status", e.target.value === "open" ? "" : e.target.value), className: "sm:w-48", children: [_jsx("option", { value: "open", children: "Pending + suggested" }), _jsx("option", { value: "suggested", children: "Suggested" }), _jsx("option", { value: "mapped", children: "Mapped" }), _jsx("option", { value: "ignored", children: "Ignored" }), _jsx("option", { value: "all", children: "All" })] })] }), _jsx(DataTable, { columns: cols, rows: rows, rowKey: (r) => r.id, loading: isLoading, empty: _jsx(EmptyState, { title: "Nothing pending", description: "Every resource found is mapped or ignored." }) })] })) : (_jsx(Card, { children: data?.mismatches.length ? (_jsx("ul", { className: "divide-y divide-border", children: data.mismatches.map((m) => (_jsxs("li", { className: "px-5 py-3", children: [_jsx("p", { className: "font-medium", children: m.name }), m.issues.map((i) => (_jsxs("p", { className: "mt-1 flex items-start gap-2 text-sm text-amber-700 dark:text-amber-400", children: [_jsx(AlertTriangle, { className: "mt-0.5 size-4 shrink-0" }), " ", i] }, i)))] }, m.projectId))) })) : (_jsx(EmptyState, { title: isLoading ? "Loading…" : "No naming mismatches" })) })), _jsx(LinkModal, { resource: linking, projects: data?.projects ?? [], busy: !!busy, onClose: () => setLinking(null), onLink: (pid) => linking && act(linking, "link", pid) })] }));
}
function LinkModal({ resource, projects, busy, onClose, onLink }) {
    const [pid, setPid] = useState("");
    return (_jsx(Modal, { open: !!resource, onClose: onClose, title: `Link ${resource?.name ?? ""}`, description: "Pick the Core project this resource belongs to. Apps and sites inside a cloud project follow it automatically.", footer: _jsxs(_Fragment, { children: [_jsx(Button, { onClick: onClose, children: "Cancel" }), _jsx(Button, { variant: "primary", disabled: !pid, loading: busy, onClick: () => onLink(pid), children: "Link" })] }), children: _jsxs(Select, { value: pid, onChange: (e) => setPid(e.target.value), children: [_jsx("option", { value: "", children: "Choose a project\u2026" }), projects.map((p) => (_jsx("option", { value: p.id, children: p.name }, p.id)))] }) }));
}
