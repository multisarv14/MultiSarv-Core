import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { ArrowLeft, AtSign, BellOff, Phone, Search, Users, Video } from "lucide-react";
import { Fragment, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { attachmentUrl, CHAT_PAGE, chatIdOf, deleteChatMessage, FORWARD_MAX_MESSAGES, listChatUsers, markChatRead, notifyModeOf, editChatMessage, reactChatMessage, receiptStatus, sendChatMessage, starChatMessages, useChatDoc, useChatGroup, useChatMessagesPaged, useMyChats, } from "@/api/chat";
import { Backdrop } from "@/components/layout/Backdrop";
import { Avatar, Button, Input, Skeleton, Spinner } from "@/components/ui/primitives";
import { t } from "@/i18n";
import { ago } from "@/lib/format";
import { errorMessage } from "@/lib/firebase";
import { cn } from "@/lib/utils";
import { Bubble, clock, MessageMenu, quoteText } from "./bubble";
import { startCall, useCurrentCall } from "./calls";
import { Composer } from "./Composer";
import { GroupAvatar, GroupInfo, NewGroupDialog } from "./groups";
import { dayTitle, DeleteDialog, ForwardDialog, MessageInfoDialog, ReactionsDialog, SearchPanel, SelectionBar } from "./tools";
export { AttachmentLink, MediaAttachment } from "./bubble";
/**
 * Internal Chat che tukde — Chat page ani bottom dock (LinkedIn sarkha) donhi vapartat.
 */
// ── Ughde chats (alert / unread sathi) ───────────────────────────────
/** Konte chats sadhya screen var ughde ahet — tyanche toast / sound nako. */
const openChats = new Map();
export const isChatOpen = (chatId) => (openChats.get(chatId) ?? 0) > 0 && document.visibilityState === "visible";
/** Ughdya conversation la baherun — search ughda / message var ja (header, Group info). */
const controllers = new Map();
export const openChatSearch = (chatId) => controllers.get(chatId)?.search();
export const jumpToMessage = (chatId, id) => controllers.get(chatId)?.jump(id);
// ── Users (ekdach — page ani dock share) ─────────────────────────────
let usersCache = null;
export const loadChatUsers = (fresh = false) => {
    if (!usersCache || fresh)
        usersCache = listChatUsers().catch((err) => ((usersCache = null), Promise.reject(err)));
    return usersCache;
};
export const peerKey = (p) => (p.kind === "user" ? p.user.uid : p.chatId);
export const peerLink = (p) => p.kind === "user" ? `/chat?with=${encodeURIComponent(p.user.uid)}` : `/chat?group=${encodeURIComponent(p.chatId)}`;
export const rowPeer = (r) => (r.kind === "user" ? { kind: "user", user: r.user } : { kind: "group", chatId: r.chat.id });
/** Majhi group notification nivad (1:1 nehmi "all"). */
export const notifyMode = (c, me) => (c?.group ? notifyModeOf(c.group, me) : "all");
export const isMuted = (c, me) => notifyMode(c, me) === "off";
/** Shevatcha message mala alert karava ka — "mentions" madhe fakt mention / majhya message la reply. */
export function wantsAlert(c, me) {
    const mode = notifyMode(c, me);
    if (mode === "off")
        return false;
    return mode === "all" || c.lastMentions.includes(me) || c.lastReplyToBy === me;
}
/** Users + groups — recent adhi, mag naav; unread count (alert nako asleele sodun). */
export function useChatDirectory(me, enabled = true) {
    const [users, setUsers] = useState(null);
    const chats = useMyChats(me);
    useEffect(() => {
        if (!enabled)
            return;
        let alive = true;
        loadChatUsers()
            .then((u) => alive && setUsers(u))
            .catch((err) => {
            if (!alive)
                return;
            toast.error(errorMessage(err));
            setUsers([]);
        });
        return () => {
            alive = false;
        };
    }, [enabled]);
    const rows = useMemo(() => {
        const byOther = new Map((chats ?? []).filter((c) => !c.group).map((c) => [c.other, c]));
        const people = (users ?? []).map((u) => ({ kind: "user", key: u.uid, user: u, chat: byOther.get(u.uid) }));
        const groups = (chats ?? []).filter((c) => c.group).map((c) => ({ kind: "group", key: c.id, chat: c }));
        const label = (r) => (r.kind === "user" ? r.user.name : r.chat.group.name);
        return [...groups, ...people].sort((a, b) => (b.chat?.updatedAt?.getTime() ?? 0) - (a.chat?.updatedAt?.getTime() ?? 0) || label(a).localeCompare(label(b)));
    }, [users, chats]);
    const unread = (chats ?? []).filter((c) => {
        if (!c.unread)
            return false;
        const mode = notifyMode(c, me);
        return mode === "all" || (mode === "mentions" && c.mentioned);
    }).length;
    return { users, chats, rows, unread };
}
// ── List ──────────────────────────────────────────────────────────────
export function ChatList({ me, rows, users, loading, selected, onOpen, header, }) {
    const [q, setQ] = useState("");
    const [creating, setCreating] = useState(false);
    const term = q.trim().toLowerCase();
    // Group naav kinva tyatla konihi member.
    const list = term
        ? rows.filter((r) => r.kind === "user"
            ? r.user.name.toLowerCase().includes(term) || r.user.email.toLowerCase().includes(term)
            : r.chat.group.name.toLowerCase().includes(term) ||
                r.chat.group.members.some((m) => m !== me && (r.chat.group.names[m] ?? "").toLowerCase().includes(term)))
        : rows;
    return (_jsxs("div", { className: "flex min-h-0 flex-1 flex-col", children: [_jsxs("div", { className: "space-y-2 border-b border-border p-3", children: [header, _jsxs("div", { className: "flex gap-2", children: [_jsx("div", { className: "min-w-0 flex-1", children: _jsx(Input, { icon: _jsx(Search, { className: "size-4" }), placeholder: t("chat.searchChats"), value: q, onChange: (e) => setQ(e.target.value) }) }), _jsx(Button, { variant: "secondary", size: "icon", className: "shrink-0", onClick: () => setCreating(true), disabled: !users?.length, title: t("group.new"), "aria-label": t("group.new"), children: _jsx(Users, { className: "size-4" }) })] })] }), _jsx("ul", { className: "min-h-0 flex-1 overflow-y-auto overscroll-contain p-1.5", children: loading ? ([0, 1, 2, 3].map((i) => _jsx(Skeleton, { className: "m-1.5 h-12 rounded-xl" }, i))) : list.length === 0 ? (_jsx("li", { className: "px-4 py-10 text-center text-xs text-muted", children: term ? t("chat.searchNone") : t("chat.noUsers") })) : (list.map((r) => {
                    const c = r.chat;
                    const quiet = !!c && !wantsAlert(c, me) && !c.mentioned;
                    const muted = isMuted(c, me);
                    // Search: group member match zala tar to dakhva.
                    const matched = term && r.kind === "group" && !r.chat.group.name.toLowerCase().includes(term)
                        ? r.chat.group.members.filter((m) => m !== me && (r.chat.group.names[m] ?? "").toLowerCase().includes(term)).map((m) => r.chat.group.names[m])
                        : null;
                    const preview = matched
                        ? matched.join(", ")
                        : !c
                            ? r.kind === "user"
                                ? (r.user.role ?? r.user.email)
                                : ""
                            : c.lastDeleted
                                ? `🚫 ${t("chat.deleted")}`
                                : (c.lastSystem ? "" : c.lastBy === me ? `${t("chat.you")}: ` : r.kind === "group" && c.lastByName ? `${c.lastByName}: ` : "") +
                                    // Mobile `ChatSummary.preview` sarkha — voice la "🎤" yeto.
                                    (c.lastText || (c.lastAttachment === "🎤" ? `🎤 ${t("chat.voice")}` : c.lastAttachment ? `📎 ${c.lastAttachment}` : ""));
                    return (_jsx("li", { children: _jsxs("button", { type: "button", onClick: () => onOpen(rowPeer(r)), className: cn("flex w-full items-center gap-3 rounded-xl px-2.5 py-2.5 text-left transition hover:bg-surface-2", r.key === selected && "bg-accent/10"), children: [r.kind === "user" ? (_jsx(Avatar, { name: r.user.name || r.user.email, seed: r.user.uid, size: "sm" })) : (_jsx(GroupAvatar, { photo: r.chat.group.photo, seed: r.chat.id, size: "sm" })), _jsxs("span", { className: "min-w-0 flex-1", children: [_jsxs("span", { className: "flex items-center justify-between gap-2", children: [_jsx("span", { className: cn("truncate text-sm", c?.unread ? "font-semibold" : "font-medium"), children: r.kind === "user" ? r.user.name : r.chat.group.name }), c?.updatedAt && _jsx("span", { className: cn("shrink-0 text-[10px]", c.unread && !quiet ? "font-semibold text-accent" : "text-muted"), children: ago(c.updatedAt) })] }), _jsxs("span", { className: "flex items-center gap-1.5", children: [_jsx("span", { className: cn("min-w-0 flex-1 truncate text-xs", c?.unread && !quiet ? "text-text" : "text-muted"), children: preview }), muted && _jsx(BellOff, { className: "size-3 shrink-0 text-muted", "aria-label": t("group.muted") }), c?.mentioned && (_jsx("span", { className: "flex size-4.5 shrink-0 items-center justify-center rounded-full bg-accent text-accent-fg", title: t("chat.mentionedYou"), children: _jsx(AtSign, { className: "size-3" }) })), c?.unread && (_jsx("span", { className: cn("flex h-4.5 min-w-4.5 shrink-0 items-center justify-center rounded-full px-1 text-[10px] leading-none font-bold tabular", quiet ? "bg-muted/30 text-text" : "bg-accent text-accent-fg"), children: c.unreadCount > 99 ? "99+" : c.unreadCount }))] })] })] }) }, r.key));
                })) }), creating && users && (_jsx(NewGroupDialog, { me: me, users: users, onClose: () => setCreating(false), onCreated: (chatId) => {
                    setCreating(false);
                    onOpen({ kind: "group", chatId });
                } }))] }));
}
// ── Conversation ──────────────────────────────────────────────────────
const peerChatId = (me, p) => (p.kind === "user" ? chatIdOf(me, p.user.uid) : p.chatId);
function SearchButton({ chatId }) {
    return (_jsx(Button, { variant: "ghost", size: "icon", className: "shrink-0", onClick: () => openChatSearch(chatId), title: t("chat.searchIn"), "aria-label": t("chat.searchIn"), children: _jsx(Search, { className: "size-4" }) }));
}
export function ChatHeader({ me, peer, onBack, actions, backMobileOnly, }) {
    const back = onBack && (_jsx(Button, { variant: "ghost", size: "icon", className: cn("-ml-1 shrink-0", backMobileOnly && "md:hidden"), onClick: onBack, "aria-label": t("act.close"), children: _jsx(ArrowLeft, { className: "size-4" }) }));
    if (peer.kind === "group")
        return _jsx(GroupHeader, { me: me, chatId: peer.chatId, back: back, actions: actions });
    const other = peer.user;
    return (_jsxs("header", { className: "flex items-center gap-3 border-b border-border px-3 py-2.5", children: [back, _jsx(Avatar, { name: other.name || other.email, seed: other.uid, size: "sm" }), _jsxs("div", { className: "min-w-0 flex-1", children: [_jsx("p", { className: "truncate text-sm font-semibold", children: other.name }), _jsx("p", { className: "truncate text-[11px] text-muted", children: other.role ? `${other.role} · ${other.email}` : other.email })] }), _jsx(CallButtons, { me: me, peer: other }), _jsx(SearchButton, { chatId: peerChatId(me, peer) }), actions] }));
}
/** 1:1 header — audio / video call (WhatsApp sarkha). Group madhe nahi. */
function CallButtons({ me, peer }) {
    const call = useCurrentCall();
    const busy = !!call && !call.ended;
    return (_jsxs(_Fragment, { children: [_jsx(Button, { variant: "ghost", size: "icon", className: "shrink-0", disabled: busy, onClick: () => startCall(me, { uid: peer.uid, name: peer.name }, "video"), title: t("call.startVideo"), "aria-label": t("call.startVideo"), children: _jsx(Video, { className: "size-4" }) }), _jsx(Button, { variant: "ghost", size: "icon", className: "shrink-0", disabled: busy, onClick: () => startCall(me, { uid: peer.uid, name: peer.name }, "audio"), title: t("call.startVoice"), "aria-label": t("call.startVoice"), children: _jsx(Phone, { className: "size-4" }) })] }));
}
/** Group header — click → Group info (WhatsApp sarkha). */
function GroupHeader({ me, chatId, back, actions }) {
    const chat = useChatGroup(chatId, me);
    const [info, setInfo] = useState(false);
    const g = chat ? chat.group : null;
    const names = g
        ? g.members
            .filter((m) => m !== me)
            .map((m) => g.names[m] ?? "")
            .filter(Boolean)
            .sort((a, b) => a.localeCompare(b))
        : [];
    return (_jsxs("header", { className: "flex items-center gap-3 border-b border-border px-3 py-2.5", children: [back, _jsxs("button", { type: "button", onClick: () => g && setInfo(true), disabled: !g, className: "flex min-w-0 flex-1 items-center gap-3 text-left", title: t("group.info"), children: [_jsx(GroupAvatar, { photo: g?.photo ?? null, seed: chatId, size: "sm" }), _jsxs("span", { className: "min-w-0 flex-1", children: [_jsx("span", { className: "block truncate text-sm font-semibold", children: g ? g.name : chat === false ? t("group.unavailable") : "…" }), _jsx("span", { className: "block truncate text-[11px] text-muted", children: g ? [t("chat.you"), ...names].join(", ") : "" })] }), g && notifyModeOf(g, me) === "off" && _jsx(BellOff, { className: "size-3.5 shrink-0 text-muted", "aria-label": t("group.muted") })] }), g && _jsx(SearchButton, { chatId: chatId }), actions, info && chat && _jsx(GroupInfo, { me: me, chat: chat, onClose: () => setInfo(false) })] }));
}
/** Messages + input. `header` nako asel tar (dock popup swatahcha header deto) `header={false}`. */
export function Conversation({ me, peer, onBack, header = true, focusId, }) {
    const chatId = peerChatId(me, peer);
    const [limit, setLimit] = useState(CHAT_PAGE);
    const { messages, hasMore, loadingMore } = useChatMessagesPaged(chatId, me, limit);
    // Chat doc — ✓✓, group members / settings, mi ajun member ahe ka.
    const chat = useChatDoc(chatId, me);
    const g = chat ? chat.group : null;
    const left = peer.kind === "group" && chat === false;
    const blocked = !!g?.onlyAdminsSend && !g.admins.includes(me);
    const [reply, setReply] = useState(null);
    /** "Edit" nivadlela swatahcha message — composer madhe tyacha text. */
    const [editing, setEditing] = useState(null);
    const [selected, setSelected] = useState(null);
    const [search, setSearch] = useState(false);
    const [menu, setMenu] = useState(null);
    const [forwardIds, setForwardIds] = useState(null);
    const [infoMsg, setInfoMsg] = useState(null);
    const [reactionsMsg, setReactionsMsg] = useState(null);
    const [deleting, setDeleting] = useState(null);
    const [busy, setBusy] = useState(false);
    const list = useRef(null);
    /** User khali ahe ka (juna history vachat nahi). */
    const atBottom = useRef(true);
    const lastSeen = useRef(null);
    /** "Load earlier" nantar scroll jaga tashich. */
    const restore = useRef(null);
    const pendingJump = useRef(focusId ?? null);
    /** Ughadla tevha pahila na vachlela message ("N unread messages" resha). */
    const [firstUnread, setFirstUnread] = useState(undefined);
    const names = useMemo(() => (peer.kind === "user" ? { [peer.user.uid]: peer.user.name } : { ...(g?.names ?? {}) }), [peer, g?.names]);
    const mentionables = useMemo(() => (g ? g.members.filter((u) => u !== me && g.names[u]).map((u) => ({ uid: u, name: g.names[u] })).sort((a, b) => a.name.localeCompare(b.name)) : undefined), [g, me]);
    const byId = useMemo(() => new Map((messages ?? []).map((m) => [m.id, m])), [messages]);
    // Ha chat ughda — tyache alerts nako.
    useEffect(() => {
        openChats.set(chatId, (openChats.get(chatId) ?? 0) + 1);
        return () => {
            openChats.set(chatId, (openChats.get(chatId) ?? 1) - 1);
        };
    }, [chatId]);
    /**
     * "Read" fakt user kharach pahat asel tar: ha conversation screen var ughda, tab disto ani
     * window la focus (dusrya app / window madhe asel tar fakt delivered).
     */
    const markIfViewing = () => {
        if (document.visibilityState !== "visible" || !document.hasFocus())
            return;
        markChatRead(chatId).catch(() => { });
    };
    // Pahilya load la — konta message pasun na vachlele.
    useEffect(() => {
        if (firstUnread !== undefined || !messages || chat === null)
            return;
        const read = chat ? (chat.reads[me]?.getTime() ?? 0) : 0;
        setFirstUnread(chat && chat.unread ? (messages.find((m) => m.by !== me && !m.system && (m.at?.getTime() ?? 0) > read)?.id ?? null) : null);
    }, [messages, chat, me, firstUnread]);
    // Navin message: khali asel kiva swatah pathavla tarach scroll; dusryacha asel tar "vachla".
    useEffect(() => {
        const last = messages?.[messages.length - 1];
        if (!last || last.id === lastSeen.current)
            return;
        const first = lastSeen.current === null;
        lastSeen.current = last.id;
        const el = list.current;
        // Notification varun ughadla — tya message var (jump), khali nahi.
        if (el && !(first && focusId) && (first || atBottom.current || last.by === me)) {
            if (first && firstUnread)
                list.current?.querySelector(`[data-unread]`)?.scrollIntoView({ block: "start" });
            else
                el.scrollTop = el.scrollHeight;
        }
        if (last.by !== me && !left)
            markIfViewing();
    }, [messages, chatId, me, left, firstUnread, focusId]);
    // Tab / window parat samor (focus) — tevhach "vachla" (blue ✓✓).
    const unreadNow = !!chat && chat.unread;
    useEffect(() => {
        const on = () => unreadNow && !left && markIfViewing();
        document.addEventListener("visibilitychange", on);
        window.addEventListener("focus", on);
        return () => {
            document.removeEventListener("visibilitychange", on);
            window.removeEventListener("focus", on);
        };
    }, [chatId, unreadNow, left]);
    // Juna messages load zale — scroll jaga tashich; rahilela jump.
    useLayoutEffect(() => {
        if (loadingMore)
            return;
        const el = list.current;
        if (el && restore.current !== null) {
            el.scrollTop = el.scrollHeight - restore.current;
            restore.current = null;
        }
        if (pendingJump.current && messages) {
            const id = pendingJump.current;
            if (byId.has(id) || !hasMore) {
                pendingJump.current = null;
                requestAnimationFrame(() => jump(id));
            }
            else {
                loadMore();
            }
        }
    });
    const loadMore = () => {
        if (loadingMore)
            return;
        const el = list.current;
        if (el)
            restore.current = el.scrollHeight - el.scrollTop;
        setLimit((l) => l + CHAT_PAGE);
    };
    /** Quote / search / starred var click — mool message kade scroll (juna asel tar load karun). */
    const jump = (id) => {
        const el = list.current?.querySelector(`[data-msg="${id}"]`);
        if (!el) {
            if (loadingMore)
                pendingJump.current = id;
            else if (hasMore) {
                pendingJump.current = id;
                loadMore();
            }
            else
                toast(t("chat.notLoaded"));
            return;
        }
        el.scrollIntoView({ block: "center", behavior: "smooth" });
        el.classList.add("ring-2", "ring-accent/50");
        setTimeout(() => el.classList.remove("ring-2", "ring-accent/50"), 1400);
    };
    const jumpRef = useRef(jump);
    jumpRef.current = jump;
    useEffect(() => {
        const c = { search: () => setSearch(true), jump: (id) => jumpRef.current(id) };
        controllers.set(chatId, c);
        return () => {
            if (controllers.get(chatId) === c)
                controllers.delete(chatId);
        };
    }, [chatId]);
    const onSend = async ({ text, file, duration, mentions }) => {
        try {
            await sendChatMessage(me, peer.kind === "user" ? { to: peer.user.uid } : { chatId }, text, file, { replyTo: reply?.id ?? null, duration, mentions });
            setReply(null);
            return true;
        }
        catch (err) {
            toast.error(errorMessage(err));
            return false;
        }
    };
    const onEdit = async (text, mentions) => {
        if (!editing)
            return false;
        try {
            await editChatMessage(chatId, editing.id, text, mentions);
            setEditing(null);
            return true;
        }
        catch (err) {
            toast.error(errorMessage(err));
            return false;
        }
    };
    // ── ✓ / ✓✓ — pratyek recipient vegla (message var live) ──
    const receiptOf = (m) => (m.by !== me || m.system || m.call ? null : receiptStatus(m, chat));
    // ── Actions ──
    const react = (m, emoji) => reactChatMessage(chatId, m.id, emoji).catch((err) => toast.error(errorMessage(err)));
    const copy = async (text) => {
        try {
            await navigator.clipboard.writeText(text);
            toast.success(t("chat.copied"));
        }
        catch {
            toast.error(t("chat.copyFailed"));
        }
    };
    const share = async (m) => {
        try {
            if (m.attachment) {
                const url = await attachmentUrl(m.attachment.path);
                const blob = await fetch(url).then((r) => (r.ok ? r.blob() : Promise.reject(new Error(String(r.status)))));
                const file = new File([blob], m.attachment.name, { type: m.attachment.type });
                if (navigator.canShare?.({ files: [file] }))
                    return await navigator.share({ files: [file], text: m.text || undefined });
            }
            await navigator.share({ text: m.text || m.attachment?.name || "" });
        }
        catch (err) {
            if (err?.name !== "AbortError")
                toast.error(t("chat.shareFailed"));
        }
    };
    const star = (ids, starred) => starChatMessages(chatId, ids, starred)
        .then(() => toast.success(starred ? t("chat.starred") : t("chat.unstarred")))
        .catch((err) => toast.error(errorMessage(err)));
    const onAction = (m, a) => {
        if (a === "reply")
            (setEditing(null), setReply(m));
        else if (a === "edit")
            (setReply(null), setEditing(m));
        else if (a === "copy")
            copy(m.text);
        else if (a === "forward")
            setForwardIds([m.id]);
        else if (a === "star")
            star([m.id], !m.starred);
        else if (a === "select")
            setSelected([m.id]);
        else if (a === "share")
            share(m);
        else if (a === "info")
            setInfoMsg(m.id);
        else if (a === "delete")
            setDeleting([m.id]);
    };
    const picked = (selected ?? []).map((id) => byId.get(id)).filter((m) => !!m);
    const ordered = [...picked].sort((a, b) => (a.at?.getTime() ?? 0) - (b.at?.getTime() ?? 0));
    const toDelete = (deleting ?? []).map((id) => byId.get(id)).filter((m) => !!m);
    const canDeleteForEveryone = toDelete.length > 0 && toDelete.every((m) => m.by === me && !m.deleted && !m.system);
    const doDelete = async (everyone) => {
        setBusy(true);
        try {
            for (const m of toDelete)
                await deleteChatMessage(chatId, m.id, everyone);
            setDeleting(null);
            setSelected(null);
        }
        catch (err) {
            toast.error(errorMessage(err));
        }
        finally {
            setBusy(false);
        }
    };
    const forwardSelected = () => {
        const ids = ordered.filter((m) => !m.deleted && !m.system).map((m) => m.id);
        if (!ids.length)
            return;
        if (ids.length > FORWARD_MAX_MESSAGES)
            return void toast.error(t("chat.forwardTooMany", { max: FORWARD_MAX_MESSAGES }));
        setForwardIds(ids);
    };
    const copySelected = () => {
        const live = ordered.filter((m) => !m.deleted && !m.system && m.text);
        if (!live.length)
            return;
        copy(live.length === 1
            ? live[0].text
            : live.map((m) => `[${m.at ? `${dayTitle(m.at)}, ${clock(m.at)}` : ""}] ${m.by === me ? t("chat.you") : m.byName}: ${m.text}`).join("\n"));
        setSelected(null);
    };
    const toggleSelect = (id) => setSelected((s) => (s ? (s.includes(id) ? s.filter((x) => x !== id) : [...s, id]) : [id]));
    const unreadCount = firstUnread && messages ? messages.slice(messages.findIndex((m) => m.id === firstUnread)).filter((m) => m.by !== me && !m.system).length : 0;
    const infoM = infoMsg ? byId.get(infoMsg) : null;
    const reactionsM = reactionsMsg ? byId.get(reactionsMsg) : null;
    return (_jsxs(_Fragment, { children: [header && _jsx(ChatHeader, { me: me, peer: peer, onBack: onBack, backMobileOnly: true }), _jsxs("div", { className: "relative isolate flex min-h-0 flex-1 flex-col overflow-hidden", children: [_jsx(Backdrop, {}), _jsx("div", { ref: list, onScroll: (e) => {
                            const el = e.currentTarget;
                            atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
                            if (menu)
                                setMenu(null);
                        }, className: "relative min-h-0 flex-1 space-y-3 overflow-x-hidden overflow-y-auto overscroll-contain px-3 py-4", children: !messages ? (_jsx("div", { className: "flex h-full items-center justify-center", children: _jsx(Spinner, {}) })) : messages.length === 0 ? (_jsx("p", { className: "py-10 text-center text-xs text-muted", children: peer.kind === "user" ? t("chat.empty", { name: peer.user.name }) : left ? t("group.notMember") : t("group.empty") })) : (_jsxs(_Fragment, { children: [hasMore && (_jsx("div", { className: "text-center", children: _jsx(Button, { size: "sm", variant: "ghost", onClick: loadMore, loading: loadingMore, children: t("chat.loadEarlier") }) })), messages.map((m, i) => {
                                    const prev = messages[i - 1];
                                    const newDay = m.at && (!prev?.at || prev.at.toDateString() !== m.at.toDateString());
                                    return (_jsxs(Fragment, { children: [newDay && (_jsx("div", { className: "sticky top-0 z-[1] flex justify-center py-1", children: _jsx("span", { className: "rounded-lg border border-border bg-surface px-2.5 py-0.5 text-[11px] font-medium text-muted shadow-sm", children: dayTitle(m.at) }) })), m.id === firstUnread && (_jsxs("div", { "data-unread": true, className: "flex items-center gap-3 py-1 text-[11px] font-semibold text-accent", children: [_jsx("span", { className: "h-px flex-1 bg-accent/30" }), t("chat.unreadN", { n: unreadCount }), _jsx("span", { className: "h-px flex-1 bg-accent/30" })] })), _jsx(Bubble, { m: m, me: me, names: names, group: peer.kind === "group", receipt: receiptOf(m), selecting: !!selected, selected: !!selected?.includes(m.id), onSelect: () => toggleSelect(m.id), onReply: () => !left && !blocked && setReply(m), onJump: jump, onMenu: (msg, x, y) => setMenu({ m: msg, x, y }), onReactions: () => setReactionsMsg(m.id), onCallBack: peer.kind === "user" ? (type) => startCall(me, { uid: peer.user.uid, name: peer.user.name }, type) : undefined })] }, m.id));
                                })] })) }), search && messages && (_jsx(SearchPanel, { messages: messages, names: names, me: me, hasMore: hasMore, onMore: loadMore, onClose: () => setSearch(false), onPick: (id) => {
                            setSearch(false);
                            requestAnimationFrame(() => jump(id));
                        } })), selected ? (_jsx(SelectionBar, { count: picked.length, allStarred: picked.length > 0 && picked.every((m) => m.starred), onCopy: copySelected, onForward: forwardSelected, onStar: () => {
                            const all = picked.every((m) => m.starred);
                            star(picked.filter((m) => !m.deleted && !m.system).map((m) => m.id), !all).then(() => setSelected(null));
                        }, onDelete: () => setDeleting(picked.map((m) => m.id)), onCancel: () => setSelected(null) })) : left ? (_jsx("p", { className: "relative border-t border-border bg-surface-2/50 px-4 py-3 text-center text-xs text-muted", children: t("group.notMember") })) : blocked ? (_jsx("p", { className: "relative border-t border-border bg-surface-2/50 px-4 py-3 text-center text-xs text-muted", children: t("group.onlyAdminsCanSend") })) : (_jsx(Composer, { me: me, reply: reply, onCancelReply: () => setReply(null), onSend: onSend, quote: quoteText, mentionables: mentionables, editing: editing, onCancelEdit: () => setEditing(null), onEdit: onEdit }))] }), menu && (_jsx(MessageMenu, { m: menu.m, me: me, x: menu.x, y: menu.y, onClose: () => setMenu(null), onReact: (e) => react(menu.m, e), onAction: (a) => onAction(menu.m, a) })), forwardIds && (_jsx(ForwardDialog, { me: me, chatId: chatId, ids: forwardIds, onClose: () => setForwardIds(null), onDone: () => {
                    setForwardIds(null);
                    setSelected(null);
                } })), infoM && chat && _jsx(MessageInfoDialog, { m: infoM, chat: chat, names: names, onClose: () => setInfoMsg(null) }), reactionsM && _jsx(ReactionsDialog, { m: reactionsM, me: me, names: names, onReact: (e) => react(reactionsM, e), onClose: () => setReactionsMsg(null) }), deleting && toDelete.length > 0 && (_jsx(DeleteDialog, { count: toDelete.length, forEveryone: canDeleteForEveryone, busy: busy, onDelete: doDelete, onClose: () => setDeleting(null) }))] }));
}
