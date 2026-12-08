import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { ArrowRight, Check, ChevronDown, Loader2, UserMinus, UserPlus } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { assignTicket, NEXT_STATUS, raiseTicket, setTicketStatus, updateTicket, useAssignees, KIND_META, TICKET_PRIORITIES, } from "@/api/tickets";
import { NAV, navFor, SOCIETY_NAV } from "@/components/layout/nav";
import { ProjectMark } from "@/components/layout/ProjectSwitcher";
import { Modal } from "@/components/ui/overlay";
import { Avatar, Badge, Button, Input, Label, Select, Spinner, Textarea } from "@/components/ui/primitives";
import { findTicketProject, MULTISARV_PROJECT, useProjects } from "@/context/projects";
import { canModule, isSuper, useAdmin, useVisibleProjects } from "@/context/session";
import { t } from "@/i18n";
import { errorMessage } from "@/lib/firebase";
import { cn } from "@/lib/utils";
// ── Labels / permissions ─────────────────────────────────────────────
export const KIND_LABEL = {
    client: "master.nav.clientTickets",
    dev: "master.nav.devTickets",
};
const STATUS_META = {
    open: { label: "tickets.status.open", tone: "blue" },
    inProcess: { label: "tickets.status.inProcess", tone: "amber" },
    uat: { label: "tickets.status.uat", tone: "cyan" },
    closed: { label: "tickets.status.closed", tone: "green" },
    hold: { label: "tickets.status.hold", tone: "violet" },
};
export const statusLabel = (s) => t(STATUS_META[s].label);
export function StatusBadge({ status }) {
    return (_jsx(Badge, { tone: STATUS_META[status].tone, dot: true, children: statusLabel(status) }));
}
/** Current admin la ya ticket module madhe kay karta yeta. */
export function useTicketPerms(kind) {
    const me = useAdmin();
    const can = (p) => canModule(me, KIND_META[kind].module, p);
    return { view: can("view"), raise: can("raise"), edit: can("edit"), assign: can("assign"), status: can("status") };
}
const PRIORITY_META = {
    medium: { label: "tickets.priority.medium", tone: "blue" },
    low: { label: "tickets.priority.low", tone: "neutral" },
    high: { label: "tickets.priority.high", tone: "amber" },
    critical: { label: "tickets.priority.critical", tone: "red" },
    showstopper: { label: "tickets.priority.showstopper", tone: "violet" },
};
export const priorityLabel = (p) => t(PRIORITY_META[p].label);
export function PriorityBadge({ priority }) {
    return _jsx(Badge, { tone: PRIORITY_META[priority].tone, children: priorityLabel(priority) });
}
/**
 * Ticket sathi app modules — project che menus (`navFor`, core `menusFor` sobat same).
 * Multisarv (core) la app modules nahit → rikama.
 */
export const ticketModules = (projectId) => !projectId || projectId === MULTISARV_PROJECT.id ? [] : navFor(findTicketProject(projectId));
export const moduleLabel = (m) => {
    const n = m ? (NAV.find((x) => x.menu === m) ?? SOCIETY_NAV.find((x) => x.menu === m)) : undefined;
    return n ? t(n.label) : (m ?? "");
};
export function ModuleName({ module }) {
    return module ? _jsx("span", { className: "whitespace-nowrap", children: moduleLabel(module) }) : _jsx("span", { className: "text-muted", children: "\u2014" });
}
export function ProjectName({ id }) {
    useProjects(); // navin project aala ki naav taja
    const p = findTicketProject(id);
    if (!p)
        return _jsx("span", { className: "text-muted", children: id || "—" });
    const body = (_jsxs(_Fragment, { children: [_jsx(ProjectMark, { project: p, size: "sm" }), p.name] }));
    // Khare project → Project Overview (Multisarv la overview nahi).
    if (p.id === MULTISARV_PROJECT.id)
        return _jsx("span", { className: "inline-flex items-center gap-1.5 whitespace-nowrap", children: body });
    return (_jsx(Link, { to: `/projects/${p.id}`, onClick: (e) => e.stopPropagation(), className: "inline-flex items-center gap-1.5 whitespace-nowrap hover:text-accent", children: body }));
}
export function PersonCell({ person, empty }) {
    if (!person)
        return _jsx("span", { className: "text-xs text-muted italic", children: empty ?? t("tickets.unassigned") });
    return (_jsxs("span", { className: "inline-flex max-w-44 items-center gap-2", children: [_jsx(Avatar, { name: person.name, seed: person.uid, size: "sm" }), _jsx("span", { className: "truncate", children: person.name })] }));
}
// ── Raise / Edit ─────────────────────────────────────────────────────
export function TicketFormModal({ kind, ticket, open, onClose, onRaised, }) {
    const me = useAdmin();
    const perms = useTicketPerms(kind);
    const editing = !!ticket;
    const [title, setTitle] = useState("");
    const [description, setDescription] = useState("");
    const [projectId, setProjectId] = useState("");
    const [assignee, setAssignee] = useState("");
    const [priority, setPriority] = useState("medium");
    const [module, setModule] = useState("");
    const [busy, setBusy] = useState(false);
    const assignees = useAssignees(kind, open && !editing && perms.assign, projectId);
    // Multisarv (master panel) nehmi + projects (super admin la sagle, itaranna access aslele).
    const all = useProjects();
    const visible = useVisibleProjects(me);
    const projects = [MULTISARV_PROJECT, ...(isSuper(me) ? all : visible)];
    const options = ticket && !projects.some((p) => p.id === ticket.projectId)
        ? [...projects, ...all.filter((p) => p.id === ticket.projectId)]
        : projects;
    useEffect(() => {
        if (!open)
            return;
        setTitle(ticket?.title ?? "");
        setDescription(ticket?.description ?? "");
        setProjectId(ticket?.projectId ?? "");
        setPriority(ticket?.priority ?? "medium");
        setModule(ticket?.module ?? "");
        setAssignee("");
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [open, ticket?.id]);
    const valid = title.trim().length >= 3 && description.trim().length >= 3 && !!projectId;
    const submit = async () => {
        setBusy(true);
        try {
            const input = { title: title.trim(), description: description.trim(), projectId, priority, module: module || null };
            if (ticket) {
                await updateTicket(ticket.id, input);
                toast.success(t("tickets.toast.updated", { id: ticket.id }));
            }
            else {
                const { id } = await raiseTicket(kind, { ...input, assignee: assignee || null });
                toast.success(t("tickets.toast.raised", { id }));
                onRaised?.(id);
            }
            onClose();
        }
        catch (err) {
            toast.error(errorMessage(err));
        }
        finally {
            setBusy(false);
        }
    };
    return (_jsx(Modal, { open: open, onClose: busy ? () => { } : onClose, size: "lg", title: editing ? t("tickets.editTitle", { id: ticket.id }) : t("tickets.raiseTitle", { kind: t(KIND_LABEL[kind]) }), description: editing ? undefined : t("tickets.raiseHint"), footer: _jsxs(_Fragment, { children: [_jsx(Button, { onClick: onClose, disabled: busy, children: t("act.cancel") }), _jsx(Button, { variant: "primary", loading: busy, disabled: !valid, onClick: submit, icon: _jsx(Check, { className: "size-4" }), children: editing ? t("act.save") : t("tickets.raise") })] }), children: _jsxs("div", { className: "space-y-4", children: [_jsxs("div", { children: [_jsx(Label, { hint: `${title.trim().length}/150`, children: t("tickets.field.title") }), _jsx(Input, { autoFocus: true, value: title, maxLength: 150, onChange: (e) => setTitle(e.target.value), placeholder: t("tickets.field.titlePlaceholder") })] }), _jsxs("div", { children: [_jsx(Label, { children: t("tickets.field.description") }), _jsx(Textarea, { className: "min-h-32", value: description, onChange: (e) => setDescription(e.target.value), placeholder: t("tickets.field.descriptionPlaceholder") })] }), _jsxs("div", { className: "grid gap-4 sm:grid-cols-2", children: [_jsxs("div", { children: [_jsx(Label, { children: t("tickets.col.project") }), _jsxs(Select, { value: projectId, onChange: (e) => {
                                        setProjectId(e.target.value);
                                        // Assignee list project-nusar badalte.
                                        setAssignee("");
                                        // Navin project madhe ha module nasel tar kadha.
                                        if (!ticketModules(e.target.value).some((m) => m.menu === module))
                                            setModule("");
                                    }, children: [_jsx("option", { value: "", children: t("tickets.field.pickProject") }), options.map((p) => (_jsx("option", { value: p.id, children: p.name }, p.id)))] })] }), _jsxs("div", { children: [_jsx(Label, { children: t("tickets.col.priority") }), _jsx(Select, { value: priority, onChange: (e) => setPriority(e.target.value), children: TICKET_PRIORITIES.map((p) => (_jsx("option", { value: p, children: priorityLabel(p) }, p))) })] }), _jsxs("div", { children: [_jsx(Label, { hint: t("word.optional"), children: t("tickets.col.module") }), _jsxs(Select, { value: module, onChange: (e) => setModule(e.target.value), disabled: ticketModules(projectId).length === 0, children: [_jsx("option", { value: "", children: projectId && ticketModules(projectId).length === 0 ? t("tickets.module.none") : t("tickets.module.pick") }), ticketModules(projectId).map((m) => (_jsx("option", { value: m.menu, children: t(m.label) }, m.menu)))] })] }), !editing && perms.assign && (_jsxs("div", { children: [_jsx(Label, { hint: t("word.optional"), children: t("tickets.col.assignedTo") }), _jsxs(Select, { value: assignee, onChange: (e) => setAssignee(e.target.value), disabled: !assignees, children: [_jsx("option", { value: "", children: t("tickets.unassigned") }), assignees?.map((a) => (_jsxs("option", { value: a.uid, children: [a.name, " \u00B7 ", a.email] }, a.uid)))] })] }))] }), !editing && (_jsx("p", { className: "rounded-lg bg-surface-2/70 px-3 py-2 text-[11px] text-muted", children: t("tickets.raisedAsOpen", { status: statusLabel("open") }) }))] }) }));
}
// ── Assign / Reassign ────────────────────────────────────────────────
export function AssignModal({ ticket, onClose }) {
    const assignees = useAssignees(ticket?.kind ?? "client", !!ticket, ticket?.projectId);
    const [busy, setBusy] = useState(null);
    const pick = async (uid) => {
        if (!ticket)
            return;
        setBusy(uid ?? "none");
        try {
            await assignTicket(ticket.id, uid);
            toast.success(uid ? t("tickets.toast.assigned", { id: ticket.id }) : t("tickets.toast.unassigned", { id: ticket.id }));
            onClose();
        }
        catch (err) {
            toast.error(errorMessage(err));
        }
        finally {
            setBusy(null);
        }
    };
    const current = ticket?.assignedTo?.uid ?? null;
    return (_jsx(Modal, { open: !!ticket, onClose: busy ? () => { } : onClose, size: "sm", title: ticket?.assignedTo ? t("tickets.reassignTitle", { id: ticket?.id ?? "" }) : t("tickets.assignTitle", { id: ticket?.id ?? "" }), description: t("tickets.assignHint"), children: !assignees ? (_jsx("div", { className: "flex justify-center py-8", children: _jsx(Spinner, {}) })) : (_jsxs("ul", { className: "-mx-2 max-h-80 space-y-0.5 overflow-y-auto", children: [assignees.length === 0 && _jsx("li", { className: "px-3 py-6 text-center text-sm text-muted", children: t("tickets.noAssignees") }), assignees.map((a) => (_jsx("li", { children: _jsxs("button", { type: "button", disabled: !!busy, onClick: () => a.uid !== current && pick(a.uid), className: cn("flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition", a.uid === current ? "bg-accent/10" : "hover:bg-surface-2"), children: [_jsx(Avatar, { name: a.name, seed: a.uid, size: "sm" }), _jsxs("span", { className: "min-w-0 flex-1", children: [_jsx("span", { className: "block truncate text-sm font-medium", children: a.name }), _jsx("span", { className: "block truncate text-[11px] text-muted", children: a.email })] }), busy === a.uid ? (_jsx(Loader2, { className: "size-4 animate-spin text-muted" })) : a.uid === current ? (_jsx(Check, { className: "size-4 text-accent" })) : (_jsx(UserPlus, { className: "size-4 text-muted" }))] }) }, a.uid))), current && (_jsx("li", { className: "mt-1 border-t border-border pt-1", children: _jsxs("button", { type: "button", disabled: !!busy, onClick: () => pick(null), className: "flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm text-rose-600 transition hover:bg-rose-500/10 dark:text-rose-400", children: [busy === "none" ? _jsx(Loader2, { className: "size-4 animate-spin" }) : _jsx(UserMinus, { className: "size-4" }), t("tickets.unassign")] }) }))] })) }));
}
// ── Change status ────────────────────────────────────────────────────
/** Workflow pramane pudhche status — Open → In Process → Closed, In Process ⇄ Hold. */
export function StatusMenu({ ticket, size = "sm", align = "right" }) {
    const [open, setOpen] = useState(false);
    const [busy, setBusy] = useState(false);
    const btn = useRef(null);
    const [pos, setPos] = useState(null);
    const next = NEXT_STATUS[ticket.status];
    useEffect(() => {
        if (!open)
            return;
        const r = btn.current.getBoundingClientRect();
        setPos({ top: r.bottom + 6, left: align === "right" ? r.right - 208 : r.left });
        const close = () => setOpen(false);
        window.addEventListener("scroll", close, true);
        window.addEventListener("resize", close);
        return () => {
            window.removeEventListener("scroll", close, true);
            window.removeEventListener("resize", close);
        };
    }, [open, align]);
    const change = async (s) => {
        setOpen(false);
        setBusy(true);
        try {
            await setTicketStatus(ticket.id, s);
            toast.success(t("tickets.toast.status", { id: ticket.id, status: statusLabel(s) }));
        }
        catch (err) {
            toast.error(errorMessage(err));
        }
        finally {
            setBusy(false);
        }
    };
    return (_jsxs(_Fragment, { children: [_jsxs(Button, { ref: btn, size: size, disabled: next.length === 0, loading: busy, title: next.length === 0 ? t("tickets.closedFinal") : t("tickets.changeStatus"), onClick: (e) => {
                    e.stopPropagation();
                    setOpen((o) => !o);
                }, children: [t("tickets.status.short"), _jsx(ChevronDown, { className: "size-3.5" })] }), open &&
                pos &&
                createPortal(_jsx("div", { className: "fixed inset-0 z-50", onClick: () => setOpen(false), children: _jsxs("div", { className: "animate-pop absolute w-52 overflow-hidden rounded-xl border border-border bg-surface p-1 shadow-pop", style: { top: pos.top, left: Math.min(Math.max(8, pos.left), window.innerWidth - 216) }, onClick: (e) => e.stopPropagation(), children: [_jsx("p", { className: "px-2.5 pt-1.5 pb-1 text-[10px] font-semibold tracking-wider text-muted uppercase", children: t("tickets.moveTo") }), next.map((s) => (_jsxs("button", { type: "button", onClick: () => change(s), className: "flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-sm transition hover:bg-surface-2", children: [_jsx(StatusBadge, { status: ticket.status }), _jsx(ArrowRight, { className: "size-3.5 text-muted" }), _jsx(StatusBadge, { status: s })] }, s)))] }) }), document.body)] }));
}
