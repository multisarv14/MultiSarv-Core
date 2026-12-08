import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { ArrowRight, ChevronRight, CircleDot, MessageSquare, Pencil, PlusCircle, Send, UserPlus } from "lucide-react";
import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { toast } from "sonner";
import { addTicketComment, KIND_META, useTicket, useTicketComments, useTicketPeople } from "@/api/tickets";
import { MentionText, MentionTextarea, mentionsIn } from "@/components/MentionTextarea";
import { rise } from "@/components/ui/motion";
import { ErrorState } from "@/components/ui/data";
import { Avatar, Button, Card, CardHeader, EmptyState, KV, Skeleton } from "@/components/ui/primitives";
import { useAdmin } from "@/context/session";
import { t } from "@/i18n";
import { ago, dateTime } from "@/lib/format";
import { errorMessage } from "@/lib/firebase";
import { AssignModal, KIND_LABEL, ModuleName, PersonCell, PriorityBadge, ProjectName, StatusBadge, StatusMenu, statusLabel, TicketFormModal, useTicketPerms, } from "./shared";
/** Comments / Updates thread madhli ek nond. */
function Entry({ c, index, me }) {
    if (c.type === "comment") {
        return (_jsxs("li", { className: "animate-rise flex gap-3", style: rise(index), children: [_jsx(Avatar, { name: c.by?.name ?? "?", seed: c.by?.uid, size: "sm" }), _jsxs("div", { className: "min-w-0 flex-1", children: [_jsxs("p", { className: "text-xs", children: [_jsx("span", { className: "font-semibold", children: c.by?.name }), " ", _jsxs("span", { className: "text-muted", title: dateTime(c.at), children: ["\u00B7 ", ago(c.at)] })] }), _jsx("div", { className: "mt-1 rounded-xl rounded-tl-sm border border-border bg-surface-2/50 px-3 py-2 text-sm break-words whitespace-pre-wrap", children: _jsx(MentionText, { text: c.text ?? "", people: c.mentions, me: me }) })] })] }));
    }
    const Icon = c.type === "assign" ? UserPlus : c.type === "edit" ? Pencil : c.type === "created" ? PlusCircle : CircleDot;
    const what = c.type === "created" ? (t("tickets.log.created")) : c.type === "edit" ? (t("tickets.log.edited")) : c.type === "assign" ? (c.to ? (t("tickets.log.assigned", { name: c.to })) : (t("tickets.log.unassigned"))) : (_jsxs("span", { className: "inline-flex flex-wrap items-center gap-1.5", children: [t("tickets.log.status"), c.from && _jsx(StatusBadge, { status: c.from }), _jsx(ArrowRight, { className: "size-3" }), c.to && _jsx(StatusBadge, { status: c.to })] }));
    return (_jsxs("li", { className: "animate-rise flex items-center gap-3 text-xs text-muted", style: rise(index), children: [_jsx("span", { className: "flex size-7 shrink-0 items-center justify-center rounded-full bg-surface-2", children: _jsx(Icon, { className: "size-3.5" }) }), _jsxs("span", { className: "min-w-0 flex-1", children: [_jsx("span", { className: "font-medium text-text", children: c.by?.name }), " ", what] }), _jsx("span", { className: "shrink-0", title: dateTime(c.at), children: ago(c.at) })] }));
}
function TicketDetail({ kind }) {
    const { ticketId } = useParams();
    const perms = useTicketPerms(kind);
    const { data: tk, error, missing } = useTicket(ticketId);
    const comments = useTicketComments(ticketId);
    const me = useAdmin();
    // `@mention` — fakt ha ticket pahu shaknare.
    const people = useTicketPeople(ticketId).map((p) => ({ uid: p.uid, name: p.name }));
    const [text, setText] = useState("");
    const [sending, setSending] = useState(false);
    const [editing, setEditing] = useState(false);
    const [assigning, setAssigning] = useState(false);
    const base = KIND_META[kind].path;
    const send = async (e) => {
        e.preventDefault();
        if (!tk || !text.trim())
            return;
        setSending(true);
        try {
            const body = text.trim();
            const r = await addTicketComment(tk.id, body, mentionsIn(body, people));
            setText("");
            if (r.status)
                toast.success(t("tickets.toast.status", { id: tk.id, status: statusLabel(r.status) }));
        }
        catch (err) {
            toast.error(errorMessage(err));
        }
        finally {
            setSending(false);
        }
    };
    const crumbs = (_jsxs("nav", { className: "mb-4 flex items-center gap-1.5 text-xs text-muted", children: [_jsx(Link, { to: base, className: "hover:text-text", children: t(KIND_LABEL[kind]) }), _jsx(ChevronRight, { className: "size-3.5" }), _jsx("span", { className: "font-mono text-text", children: ticketId })] }));
    if (error)
        return _jsxs(_Fragment, { children: [crumbs, _jsx(ErrorState, { error: new Error(error) })] });
    if (missing || (tk && tk.kind !== kind)) {
        return (_jsxs(_Fragment, { children: [crumbs, _jsx(Card, { children: _jsx(EmptyState, { title: t("tickets.notFound", { id: ticketId ?? "" }), action: _jsx(Link, { to: base, children: _jsx(Button, { size: "sm", children: t(KIND_LABEL[kind]) }) }) }) })] }));
    }
    if (!tk) {
        return (_jsxs(_Fragment, { children: [crumbs, _jsxs("div", { className: "grid gap-4 lg:grid-cols-[1fr_320px]", children: [_jsx(Skeleton, { className: "h-96 rounded-2xl" }), _jsx(Skeleton, { className: "h-72 rounded-2xl" })] })] }));
    }
    return (_jsxs(_Fragment, { children: [crumbs, _jsxs("div", { className: "mb-5 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between", children: [_jsxs("div", { className: "min-w-0", children: [_jsxs("div", { className: "flex flex-wrap items-center gap-2", children: [_jsx("span", { className: "font-mono text-sm font-semibold text-accent", children: tk.id }), _jsx(StatusBadge, { status: tk.status })] }), _jsx("h1", { className: "mt-1 text-xl font-semibold tracking-tight break-words", children: tk.title })] }), _jsxs("div", { className: "flex flex-wrap items-center gap-2", children: [perms.edit && (_jsx(Button, { size: "md", icon: _jsx(Pencil, { className: "size-3.5" }), onClick: () => setEditing(true), children: t("tickets.edit") })), perms.assign && (_jsx(Button, { size: "md", icon: _jsx(UserPlus, { className: "size-3.5" }), onClick: () => setAssigning(true), children: tk.assignedTo ? t("tickets.reassign") : t("tickets.assign") }))] })] }), _jsxs("div", { className: "grid items-start gap-4 lg:grid-cols-[1fr_320px]", children: [_jsxs("div", { className: "space-y-4", children: [_jsxs(Card, { className: "animate-rise", children: [_jsx(CardHeader, { title: t("tickets.field.description") }), _jsx("p", { className: "px-5 pb-5 text-sm leading-relaxed whitespace-pre-wrap", children: tk.description })] }), _jsxs(Card, { className: "animate-rise", style: rise(1), children: [_jsxs("div", { className: "flex flex-wrap items-center justify-between gap-3 p-5", children: [_jsxs("div", { className: "min-w-0", children: [_jsx("p", { className: "text-xs font-medium text-muted", children: t("tickets.col.status") }), _jsx("div", { className: "mt-1.5", children: _jsx(StatusBadge, { status: tk.status }) })] }), perms.status && _jsx(StatusMenu, { ticket: tk, size: "md" })] }), tk.status === "open" && tk.assignedTo && (_jsx("p", { className: "border-t border-border px-5 py-2.5 text-[11px] text-muted", children: t("tickets.autoStartHint", { name: tk.assignedTo.name }) }))] }), _jsxs(Card, { className: "animate-rise", style: rise(2), children: [_jsx(CardHeader, { title: _jsxs("span", { className: "inline-flex items-center gap-2", children: [_jsx(MessageSquare, { className: "size-4" }), " ", t("tickets.comments")] }) }), _jsxs("div", { className: "px-5 pb-5", children: [_jsxs("form", { onSubmit: send, className: "mb-5 border-b border-border pb-5", children: [_jsx(MentionTextarea, { value: text, people: people, maxLength: 2000, onChange: setText, placeholder: t("tickets.commentPlaceholder"), className: "min-h-20", onKeyDown: (e) => {
                                                            if (e.key === "Enter" && (e.metaKey || e.ctrlKey))
                                                                send(e);
                                                        } }), _jsxs("div", { className: "mt-2 flex items-center justify-between gap-2", children: [_jsx("span", { className: "text-[11px] text-muted", children: "\u2318/Ctrl + Enter" }), _jsx(Button, { variant: "primary", size: "sm", loading: sending, disabled: !text.trim(), icon: _jsx(Send, { className: "size-3.5" }), children: t("tickets.addComment") })] })] }), !comments ? (_jsx(Skeleton, { className: "h-24" })) : (_jsx("ol", { className: "space-y-4", children: [...comments].reverse().map((c, i) => (_jsx(Entry, { c: c, index: i, me: me.uid }, c.id))) }))] })] })] }), _jsxs(Card, { className: "animate-rise order-first p-5 lg:sticky lg:top-20 lg:order-none", style: rise(0), children: [_jsxs("div", { className: "divide-y divide-border", children: [_jsx(KV, { label: t("tickets.col.id"), children: _jsx("span", { className: "font-mono", children: tk.id }) }), _jsx(KV, { label: t("tickets.col.status"), children: _jsx(StatusBadge, { status: tk.status }) }), _jsx(KV, { label: t("tickets.col.project"), children: _jsx(ProjectName, { id: tk.projectId }) }), _jsx(KV, { label: t("tickets.col.module"), children: _jsx(ModuleName, { module: tk.module }) }), _jsx(KV, { label: t("tickets.col.priority"), children: _jsx(PriorityBadge, { priority: tk.priority }) }), _jsx(KV, { label: t("tickets.col.raisedBy"), children: _jsx(PersonCell, { person: tk.raisedBy }) }), _jsx(KV, { label: t("tickets.col.assignedTo"), children: _jsx(PersonCell, { person: tk.assignedTo }) }), _jsx(KV, { label: t("tickets.col.created"), children: dateTime(tk.createdAt) }), _jsx(KV, { label: t("tickets.col.updated"), children: dateTime(tk.updatedAt) })] }), tk.status === "closed" && _jsx("p", { className: "mt-3 text-[11px] text-muted", children: t("tickets.closedFinal") })] })] }), _jsx(TicketFormModal, { kind: kind, ticket: tk, open: editing, onClose: () => setEditing(false) }), _jsx(AssignModal, { ticket: assigning ? tk : null, onClose: () => setAssigning(false) })] }));
}
export const ClientTicketDetail = () => _jsx(TicketDetail, { kind: "client" }, "client");
export const DevTicketDetail = () => _jsx(TicketDetail, { kind: "dev" }, "dev");
