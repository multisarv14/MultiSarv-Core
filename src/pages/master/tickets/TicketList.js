import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { ArrowDownWideNarrow, ArrowUpNarrowWide, Eye, Pencil, Plus, Search, UserPlus } from "lucide-react";
import { useMemo, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { KIND_META, TICKET_STATUSES, useTickets } from "@/api/tickets";
import { DataTable, ErrorState, PageHeader } from "@/components/ui/data";
import { Button, EmptyState, Input, Segmented, Select } from "@/components/ui/primitives";
import { findTicketProject } from "@/context/projects";
import { isSuper, useAdmin } from "@/context/session";
import { t } from "@/i18n";
import { date, dateTime } from "@/lib/format";
import { AssignModal, KIND_LABEL, ModuleName, PersonCell, PriorityBadge, ProjectName, statusLabel, StatusBadge, StatusMenu, TicketFormModal, useTicketPerms, } from "./shared";
import { SORT_KEYS, SORT_LABEL, sortTickets } from "./sort";
/** Client Tickets / Dev Tickets — sopi list, search, filter ani actions. */
function TicketList({ kind }) {
    const me = useAdmin();
    const navigate = useNavigate();
    const perms = useTicketPerms(kind);
    const { data, error } = useTickets(kind, !isSuper(me));
    const [status, setStatus] = useState("all");
    const [project, setProject] = useState("");
    const [who, setWho] = useState("all");
    const [q, setQ] = useState("");
    // Default: juni tickets adhi.
    const [sort, setSort] = useState("date");
    const [dir, setDir] = useState("asc");
    const [raising, setRaising] = useState(false);
    const [editing, setEditing] = useState(null);
    const [assigning, setAssigning] = useState(null);
    const base = KIND_META[kind].path;
    const counts = useMemo(() => {
        const c = { all: 0, open: 0, inProcess: 0, uat: 0, closed: 0, hold: 0 };
        (data ?? []).forEach((tk) => {
            c.all++;
            c[tk.status]++;
        });
        return c;
    }, [data]);
    const projects = useMemo(() => [...new Set((data ?? []).map((tk) => tk.projectId))], [data]);
    const rows = useMemo(() => {
        const term = q.trim().toLowerCase();
        const list = (data ?? []).filter((tk) => (status === "all" || tk.status === status) &&
            (!project || tk.projectId === project) &&
            (who === "all" ||
                (who === "mine" && tk.assignedTo?.uid === me.uid) ||
                (who === "raisedByMe" && tk.raisedBy?.uid === me.uid) ||
                (who === "unassigned" && !tk.assignedTo)) &&
            (!term ||
                tk.id.toLowerCase().includes(term) ||
                tk.title.toLowerCase().includes(term) ||
                tk.raisedBy?.name.toLowerCase().includes(term) ||
                tk.assignedTo?.name.toLowerCase().includes(term)));
        return sortTickets(list, sort, dir);
    }, [data, status, project, who, q, me.uid, sort, dir]);
    const columns = [
        {
            key: "id",
            header: t("tickets.col.id"),
            sticky: true,
            cell: (tk) => (_jsx(Link, { to: `${base}/${tk.id}`, className: "font-mono text-xs font-semibold whitespace-nowrap text-accent hover:underline", onClick: (e) => e.stopPropagation(), children: tk.id })),
        },
        {
            key: "title",
            header: t("tickets.col.title"),
            cell: (tk) => _jsx("span", { className: "line-clamp-2 min-w-48 max-w-72 font-medium", children: tk.title }),
        },
        { key: "project", header: t("tickets.col.project"), cell: (tk) => _jsx(ProjectName, { id: tk.projectId }), hideSm: true },
        { key: "module", header: t("tickets.col.module"), cell: (tk) => _jsx(ModuleName, { module: tk.module }), hideSm: true, hideMd: true },
        { key: "priority", header: t("tickets.col.priority"), cell: (tk) => _jsx(PriorityBadge, { priority: tk.priority }) },
        { key: "raisedBy", header: t("tickets.col.raisedBy"), cell: (tk) => _jsx(PersonCell, { person: tk.raisedBy }), hideSm: true, hideMd: true },
        { key: "assignedTo", header: t("tickets.col.assignedTo"), cell: (tk) => _jsx(PersonCell, { person: tk.assignedTo }) },
        { key: "status", header: t("tickets.col.status"), cell: (tk) => _jsx(StatusBadge, { status: tk.status }) },
        {
            key: "created",
            header: t("tickets.col.created"),
            cell: (tk) => (_jsx("span", { className: "text-xs whitespace-nowrap text-muted", title: dateTime(tk.createdAt), children: date(tk.createdAt) })),
            hideSm: true,
        },
        {
            key: "action",
            header: t("tickets.col.action"),
            className: "text-right",
            cell: (tk) => (_jsxs("div", { className: "flex items-center justify-end gap-1", onClick: (e) => e.stopPropagation(), children: [_jsx(Button, { size: "icon", variant: "ghost", className: "size-8", title: t("tickets.view"), onClick: () => navigate(`${base}/${tk.id}`), children: _jsx(Eye, { className: "size-4" }) }), perms.edit && (_jsx(Button, { size: "icon", variant: "ghost", className: "size-8", title: t("tickets.edit"), onClick: () => setEditing(tk), children: _jsx(Pencil, { className: "size-4" }) })), perms.assign && (_jsx(Button, { size: "icon", variant: "ghost", className: "size-8", title: tk.assignedTo ? t("tickets.reassign") : t("tickets.assign"), onClick: () => setAssigning(tk), children: _jsx(UserPlus, { className: "size-4" }) })), perms.status && _jsx(StatusMenu, { ticket: tk })] })),
        },
    ];
    return (_jsxs(_Fragment, { children: [_jsx(PageHeader, { title: t(KIND_LABEL[kind]), description: t(kind === "client" ? "tickets.client.desc" : "tickets.dev.desc"), actions: perms.raise && (_jsx(Button, { variant: "primary", icon: _jsx(Plus, { className: "size-4" }), onClick: () => setRaising(true), children: t("tickets.raise") })) }), _jsxs("div", { className: "mb-4 flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between", children: [_jsx(Segmented, { value: status, onChange: setStatus, options: [
                            ...TICKET_STATUSES.map((s) => ({ value: s, label: statusLabel(s), count: counts[s] })),
                            { value: "all", label: t("word.all"), count: counts.all },
                        ] }), _jsxs("div", { className: "grid grid-cols-2 gap-2 sm:flex sm:flex-wrap sm:items-center", children: [_jsxs(Select, { className: "w-full sm:w-40", value: who, onChange: (e) => setWho(e.target.value), children: [_jsx("option", { value: "all", children: t("tickets.filter.everyone") }), _jsx("option", { value: "mine", children: t("tickets.filter.mine") }), _jsx("option", { value: "raisedByMe", children: t("tickets.filter.raisedByMe") }), _jsx("option", { value: "unassigned", children: t("tickets.unassigned") })] }), projects.length > 1 && (_jsxs(Select, { className: "w-full sm:w-40", value: project, onChange: (e) => setProject(e.target.value), children: [_jsx("option", { value: "", children: t("tickets.filter.allProjects") }), projects.map((id) => (_jsx("option", { value: id, children: findTicketProject(id)?.name ?? id }, id)))] })), _jsxs("div", { className: "col-span-2 flex gap-2", children: [_jsx(Select, { className: "w-full sm:w-44", "aria-label": t("tickets.sort.label"), value: sort, onChange: (e) => setSort(e.target.value), children: SORT_KEYS.map((k) => (_jsxs("option", { value: k, children: [t("tickets.sort.label"), ": ", t(SORT_LABEL[k])] }, k))) }), _jsx(Button, { size: "icon", className: "shrink-0", title: t(dir === "asc" ? "tickets.sort.asc" : "tickets.sort.desc"), "aria-label": t(dir === "asc" ? "tickets.sort.asc" : "tickets.sort.desc"), onClick: () => setDir((d) => (d === "asc" ? "desc" : "asc")), children: dir === "asc" ? _jsx(ArrowUpNarrowWide, { className: "size-4" }) : _jsx(ArrowDownWideNarrow, { className: "size-4" }) })] }), _jsx("div", { className: "col-span-2 sm:w-64", children: _jsx(Input, { icon: _jsx(Search, { className: "size-4" }), placeholder: t("tickets.search"), value: q, onChange: (e) => setQ(e.target.value) }) })] })] }), error ? (_jsx(ErrorState, { error: new Error(error) })) : (_jsx(DataTable, { columns: columns, rows: rows, rowKey: (tk) => tk.id, loading: !data, onRowClick: (tk) => navigate(`${base}/${tk.id}`), card: (tk) => (_jsxs("div", { className: "space-y-2", children: [_jsxs("div", { className: "flex items-center justify-between gap-2", children: [_jsx("span", { className: "font-mono text-xs font-semibold text-accent", children: tk.id }), _jsx(StatusBadge, { status: tk.status })] }), _jsx("p", { className: "line-clamp-2 text-sm font-medium", children: tk.title }), _jsxs("div", { className: "flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-muted", children: [_jsx(PriorityBadge, { priority: tk.priority }), _jsx(PersonCell, { person: tk.assignedTo }), _jsx("span", { children: date(tk.createdAt) })] })] })), empty: _jsx(EmptyState, { title: data?.length ? t("tickets.noMatch") : t("tickets.empty"), description: !data?.length && perms.raise ? t("tickets.emptyHint") : undefined, action: !data?.length &&
                        perms.raise && (_jsx(Button, { size: "sm", variant: "primary", icon: _jsx(Plus, { className: "size-3.5" }), onClick: () => setRaising(true), children: t("tickets.raise") })) }) })), _jsx(TicketFormModal, { kind: kind, open: raising, onClose: () => setRaising(false), onRaised: (id) => navigate(`${base}/${id}`) }), _jsx(TicketFormModal, { kind: kind, ticket: editing, open: !!editing, onClose: () => setEditing(null) }), _jsx(AssignModal, { ticket: assigning, onClose: () => setAssigning(null) })] }));
}
export const ClientTickets = () => _jsx(TicketList, { kind: "client" }, "client");
export const DevTickets = () => _jsx(TicketList, { kind: "dev" }, "dev");
