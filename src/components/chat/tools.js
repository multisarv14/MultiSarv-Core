import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { CalendarDays, Check, CheckCheck, Copy, Forward, Search, Star, StarOff, Trash2, X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { FORWARD_MAX_TARGETS, forwardChatMessages, receiptsOf, useMyChats, } from "@/api/chat";
import { Modal } from "@/components/ui/overlay";
import { Avatar, Button, Input } from "@/components/ui/primitives";
import { t } from "@/i18n";
import { date, dateTime } from "@/lib/format";
import { errorMessage } from "@/lib/firebase";
import { cn } from "@/lib/utils";
import { clock, quoteText } from "./bubble";
import { GroupAvatar } from "./groups";
import { loadChatUsers } from "./parts";
/** Conversation chi sadhane — search, forward, info, reactions, delete, select. */
const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
/** "Today" / "Yesterday" / tarikh — messages madhla date separator. */
export function dayTitle(d) {
    const now = new Date();
    if (sameDay(d, now))
        return t("chat.today");
    const y = new Date(now);
    y.setDate(now.getDate() - 1);
    if (sameDay(d, y))
        return t("chat.yesterday");
    return date(d);
}
// ── Search ───────────────────────────────────────────────────────────
/**
 * Conversation madhe shodh — text, pathavnara, `@mention`, file naav, tarikh.
 * Fakt load zalele messages; "Search older" ne juna pan.
 */
export function SearchPanel({ messages, names, me, hasMore, onMore, onPick, onClose, }) {
    const [q, setQ] = useState("");
    const [day, setDay] = useState("");
    const term = q.trim().toLowerCase();
    const results = useMemo(() => {
        if (!term && !day)
            return [];
        const on = day ? new Date(`${day}T00:00:00`) : null;
        return messages
            .filter((m) => !m.system && !m.deleted)
            .filter((m) => !on || (m.at && sameDay(m.at, on)))
            .filter((m) => {
            if (!term)
                return true;
            if (term.startsWith("@")) {
                const who = term.slice(1);
                return m.mentions.some((u) => (names[u] ?? "").toLowerCase().includes(who));
            }
            return (m.text.toLowerCase().includes(term) ||
                (m.by === me ? t("chat.you") : m.byName).toLowerCase().includes(term) ||
                !!m.attachment?.name.toLowerCase().includes(term));
        })
            .reverse();
    }, [messages, term, day, names, me]);
    return (_jsxs("div", { className: "absolute inset-0 z-10 flex flex-col bg-surface", children: [_jsxs("div", { className: "flex items-center gap-2 border-b border-border p-2", children: [_jsx("div", { className: "min-w-0 flex-1", children: _jsx(Input, { icon: _jsx(Search, { className: "size-4" }), autoFocus: true, placeholder: t("chat.searchIn"), value: q, onChange: (e) => setQ(e.target.value) }) }), _jsxs("label", { className: "relative flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-lg border border-border text-muted hover:text-text", title: t("chat.searchDate"), children: [_jsx(CalendarDays, { className: cn("size-4", day && "text-accent") }), _jsx("input", { type: "date", value: day, onChange: (e) => setDay(e.target.value), className: "absolute inset-0 cursor-pointer opacity-0", "aria-label": t("chat.searchDate") })] }), _jsx(Button, { variant: "ghost", size: "icon", onClick: onClose, "aria-label": t("act.close"), children: _jsx(X, { className: "size-4" }) })] }), day && (_jsxs("div", { className: "flex items-center gap-2 border-b border-border px-3 py-1.5 text-xs", children: [_jsx(CalendarDays, { className: "size-3.5 text-accent" }), " ", date(new Date(`${day}T00:00:00`)), _jsx("button", { type: "button", className: "ml-auto text-muted hover:text-text", onClick: () => setDay(""), children: _jsx(X, { className: "size-3.5" }) })] })), _jsxs("ul", { className: "min-h-0 flex-1 overflow-y-auto overscroll-contain p-1.5", children: [!term && !day ? (_jsx("li", { className: "px-4 py-10 text-center text-xs text-muted", children: t("chat.searchHint") })) : results.length === 0 ? (_jsx("li", { className: "px-4 py-10 text-center text-xs text-muted", children: t("chat.searchNone") })) : (results.map((m) => (_jsx("li", { children: _jsxs("button", { type: "button", onClick: () => onPick(m.id), className: "w-full rounded-xl px-3 py-2 text-left hover:bg-surface-2", children: [_jsxs("span", { className: "flex items-center justify-between gap-2 text-[11px] text-muted", children: [_jsx("span", { className: "truncate font-medium text-text", children: m.by === me ? t("chat.you") : m.byName }), _jsx("span", { className: "shrink-0", children: dateTime(m.at) })] }), _jsx("span", { className: "line-clamp-2 text-sm", children: quoteText(m) })] }) }, m.id)))), hasMore && (term || day) && (_jsx("li", { className: "p-2 text-center", children: _jsx(Button, { size: "sm", variant: "ghost", onClick: onMore, children: t("chat.searchOlder") }) }))] })] }));
}
/** Konala forward — people + groups (jithe mi pathavu shakto), kamal 5. */
export function ForwardDialog({ me, chatId, ids, onClose, onDone }) {
    const chats = useMyChats(me);
    const [users, setUsers] = useState(null);
    const [picked, setPicked] = useState([]);
    const [q, setQ] = useState("");
    const [busy, setBusy] = useState(false);
    useEffect(() => {
        let alive = true;
        loadChatUsers()
            .then((u) => alive && setUsers(u))
            .catch(() => alive && setUsers([]));
        return () => {
            alive = false;
        };
    }, []);
    const options = useMemo(() => {
        const recent = new Map((chats ?? []).map((c) => [c.id, c.updatedAt?.getTime() ?? 0]));
        const groups = (chats ?? [])
            .filter((c) => c.group && (!c.group.onlyAdminsSend || c.group.admins.includes(me)))
            .map((c) => ({ key: c.id, label: c.group.name, target: { chatId: c.id }, chat: c }));
        const people = (users ?? []).map((u) => ({ key: u.uid, label: u.name, target: { to: u.uid }, user: u }));
        const at = (p) => recent.get(p.chat ? p.chat.id : [me, p.key].sort().join("__")) ?? 0;
        return [...groups, ...people].sort((a, b) => at(b) - at(a) || a.label.localeCompare(b.label));
    }, [chats, users, me]);
    const term = q.trim().toLowerCase();
    const list = term ? options.filter((o) => o.label.toLowerCase().includes(term) || o.user?.email.toLowerCase().includes(term)) : options;
    const send = async () => {
        setBusy(true);
        try {
            await forwardChatMessages(chatId, ids, options.filter((o) => picked.includes(o.key)).map((o) => o.target));
            toast.success(t("chat.forwardedTo", { n: picked.length }));
            onDone();
        }
        catch (err) {
            toast.error(errorMessage(err));
        }
        finally {
            setBusy(false);
        }
    };
    return (_jsx(Modal, { open: true, onClose: busy ? () => { } : onClose, title: t("chat.forwardTo"), description: t("chat.forwardLimit", { n: picked.length, max: FORWARD_MAX_TARGETS }), footer: _jsxs(_Fragment, { children: [_jsx(Button, { onClick: onClose, disabled: busy, children: t("act.cancel") }), _jsx(Button, { variant: "primary", icon: _jsx(Forward, { className: "size-4" }), loading: busy, disabled: !picked.length, onClick: send, children: t("chat.forward") })] }), children: _jsxs("div", { className: "space-y-3", children: [_jsx(Input, { icon: _jsx(Search, { className: "size-4" }), autoFocus: true, placeholder: t("chat.search"), value: q, onChange: (e) => setQ(e.target.value) }), _jsx("ul", { className: "max-h-[min(24rem,50dvh)] space-y-0.5 overflow-y-auto overscroll-contain", children: list.map((o) => {
                        const on = picked.includes(o.key);
                        const full = !on && picked.length >= FORWARD_MAX_TARGETS;
                        return (_jsx("li", { children: _jsxs("button", { type: "button", disabled: full, onClick: () => setPicked((p) => (on ? p.filter((x) => x !== o.key) : [...p, o.key])), className: "flex w-full items-center gap-3 rounded-xl px-2 py-2 text-left hover:bg-surface-2 disabled:opacity-50", children: [o.chat ? _jsx(GroupAvatar, { photo: o.chat.group.photo, seed: o.chat.id, size: "sm" }) : _jsx(Avatar, { name: o.label, seed: o.key, size: "sm" }), _jsxs("span", { className: "min-w-0 flex-1", children: [_jsx("span", { className: "block truncate text-sm font-medium", children: o.label }), _jsx("span", { className: "block truncate text-[11px] text-muted", children: o.chat ? t("group.members", { n: o.chat.group.members.length }) : (o.user?.role ?? o.user?.email) })] }), _jsx("span", { className: cn("flex size-5 shrink-0 items-center justify-center rounded-full border-2", on ? "border-accent bg-accent text-accent-fg" : "border-border"), children: on && _jsx(Check, { className: "size-3", strokeWidth: 3 }) })] }) }, o.key));
                    }) })] }) }));
}
// ── Message info (✓✓ konakade) ───────────────────────────────────────
export function MessageInfoDialog({ m, chat, names, onClose, }) {
    // Pratyek recipient — exact vel message var (juna message la vel nasel).
    const rows = receiptsOf(m, chat).map((r) => ({
        uid: r.uid,
        name: names[r.uid] ?? "—",
        read: (r.read ? (r.readAt ?? true) : null),
        delivered: (r.delivered ? (r.deliveredAt ?? true) : null),
    }));
    const readBy = rows.filter((r) => r.read);
    const deliveredTo = rows.filter((r) => !r.read && r.delivered);
    const pending = rows.filter((r) => !r.read && !r.delivered);
    const section = (title, list, when) => list.length > 0 && (_jsxs("div", { className: "space-y-1", children: [_jsx("p", { className: "flex items-center gap-1.5 text-xs font-medium text-muted", children: title }), list.map((r) => (_jsxs("div", { className: "flex items-center gap-3 py-1", children: [_jsx(Avatar, { name: r.name, seed: r.uid, size: "sm" }), _jsx("span", { className: "min-w-0 flex-1 truncate text-sm", children: r.name }), _jsx("span", { className: "shrink-0 text-[11px] text-muted", children: when(r) instanceof Date ? dateTime(when(r)) : "" })] }, r.uid)))] }));
    return (_jsx(Modal, { open: true, onClose: onClose, title: t("chat.info"), size: "sm", children: _jsxs("div", { className: "space-y-4", children: [_jsxs("div", { className: "rounded-xl bg-surface-2/60 px-3 py-2 text-sm", children: [_jsx("p", { className: "line-clamp-4 whitespace-pre-wrap", children: quoteText(m) }), _jsx("p", { className: "mt-1 text-right text-[10px] text-muted", children: clock(m.at) })] }), section(_jsxs(_Fragment, { children: [_jsx(CheckCheck, { className: "size-3.5 text-sky-500" }), " ", t("chat.status.read")] }), readBy, (r) => r.read), section(_jsxs(_Fragment, { children: [_jsx(CheckCheck, { className: "size-3.5" }), " ", t("chat.status.delivered")] }), deliveredTo, (r) => r.delivered), section(_jsxs(_Fragment, { children: [_jsx(Check, { className: "size-3.5" }), " ", t("chat.status.sent")] }), pending, () => null)] }) }));
}
// ── Reactions (konakonache) ──────────────────────────────────────────
export function ReactionsDialog({ m, me, names, onReact, onClose, }) {
    const all = Object.entries(m.reactions);
    const emojis = [...new Set(all.map(([, e]) => e))];
    const [tab, setTab] = useState(null);
    const list = tab ? all.filter(([, e]) => e === tab) : all;
    return (_jsxs(Modal, { open: true, onClose: onClose, title: t("chat.reactions"), size: "sm", children: [_jsxs("div", { className: "mb-3 flex gap-1 overflow-x-auto", children: [_jsxs("button", { type: "button", onClick: () => setTab(null), className: cn("rounded-full px-3 py-1 text-xs font-medium", !tab ? "bg-accent/15 text-accent" : "text-muted hover:bg-surface-2"), children: [t("chat.all"), " ", all.length] }), emojis.map((e) => (_jsxs("button", { type: "button", onClick: () => setTab(e), className: cn("rounded-full px-3 py-1 text-sm", tab === e ? "bg-accent/15" : "hover:bg-surface-2"), children: [e, " ", _jsx("span", { className: "text-xs text-muted", children: all.filter(([, x]) => x === e).length })] }, e)))] }), _jsx("ul", { className: "space-y-1", children: list.map(([uid, e]) => (_jsx("li", { children: _jsxs("button", { type: "button", disabled: uid !== me, onClick: () => {
                            onReact(null);
                            onClose();
                        }, className: "flex w-full items-center gap-3 rounded-lg px-1 py-1.5 text-left enabled:hover:bg-surface-2", children: [_jsx(Avatar, { name: names[uid] ?? "—", seed: uid, size: "sm" }), _jsxs("span", { className: "min-w-0 flex-1", children: [_jsx("span", { className: "block truncate text-sm", children: uid === me ? t("chat.you") : (names[uid] ?? "—") }), uid === me && _jsx("span", { className: "block text-[11px] text-muted", children: t("chat.tapToRemove") })] }), _jsx("span", { className: "text-lg", children: e })] }) }, uid))) })] }));
}
// ── Delete ───────────────────────────────────────────────────────────
/** WhatsApp sarkha: sagle majhe (ani delete na zalele) asel tarach "for everyone". */
export function DeleteDialog({ count, forEveryone, busy, onDelete, onClose }) {
    return (_jsx(Modal, { open: true, onClose: busy ? () => { } : onClose, title: count > 1 ? t("chat.deleteMany", { n: count }) : t("chat.deleteOne"), size: "sm", footer: _jsxs(_Fragment, { children: [_jsx(Button, { onClick: onClose, disabled: busy, children: t("act.cancel") }), _jsx(Button, { variant: "secondary", loading: busy, onClick: () => onDelete(false), children: t("chat.deleteForMe") }), forEveryone && (_jsx(Button, { variant: "danger", disabled: busy, onClick: () => onDelete(true), children: t("chat.deleteForEveryone") }))] }), children: _jsx("p", { className: "text-sm text-muted", children: forEveryone ? t("chat.deleteHintEveryone") : t("chat.deleteHint") }) }));
}
// ── Select ───────────────────────────────────────────────────────────
/** Composer chya jagi — nivadlelya messages var actions. */
export function SelectionBar({ count, allStarred, onCopy, onForward, onStar, onDelete, onCancel, }) {
    const btn = (label, icon, onClick, danger) => (_jsx(Button, { variant: "ghost", size: "icon", disabled: !count, onClick: onClick, title: label, "aria-label": label, className: cn(danger && "text-rose-600 hover:text-rose-600"), children: icon }));
    return (_jsxs("div", { className: "relative flex items-center gap-1 border-t border-border bg-surface-2/50 px-2 py-2", children: [_jsx(Button, { variant: "ghost", size: "icon", onClick: onCancel, "aria-label": t("act.cancel"), children: _jsx(X, { className: "size-4" }) }), _jsx("span", { className: "flex-1 text-sm font-medium", children: t("chat.selectedN", { n: count }) }), btn(t("chat.copy"), _jsx(Copy, { className: "size-4" }), onCopy), btn(allStarred ? t("chat.unstar") : t("chat.star"), allStarred ? _jsx(StarOff, { className: "size-4" }) : _jsx(Star, { className: "size-4" }), onStar), btn(t("chat.forward"), _jsx(Forward, { className: "size-4" }), onForward), btn(t("chat.delete"), _jsx(Trash2, { className: "size-4" }), onDelete, true)] }));
}
