import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { Bell, BellOff, BellRing, ChevronDown, ChevronUp, Maximize2, MessageCircle, Minus, Users, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useLocation, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { chatIdOf, markChatDelivered, testCorePush } from "@/api/chat";
import { Avatar, Button } from "@/components/ui/primitives";
import { useAdmin } from "@/context/session";
import { t } from "@/i18n";
import { playChime } from "@/lib/chime";
import { corePushState, enableCorePush, refreshCorePush, refreshCorePushOnStart } from "@/lib/corePush";
import { cn } from "@/lib/utils";
import { ChatHeader, ChatList, Conversation, isChatOpen, peerKey, peerLink, useChatDirectory, wantsAlert } from "./parts";
const openers = new Set();
export const openChatWith = (uid) => openers.forEach((f) => f({ uid }));
export const openGroupChat = (chatId) => openers.forEach((f) => f({ chatId }));
const MAX_POPUPS = 2;
/**
 * LinkedIn sarkha Messaging dock — sagle panel pages var (Chat page sodun).
 * Desktop: khali ujvikade bar → list; person var click → khali popup window.
 * Mobile: floating button → bottom sheet (list → conversation).
 * Navin message: toast + sound (tab ughda asel tar); band asel tar push (service worker).
 */
/** Messaging list ughadi ki band — reload nantar pan tasach (default band). */
const DOCK_OPEN_KEY = "chatDock.open";
export function ChatDock() {
    const me = useAdmin();
    const { pathname } = useLocation();
    const navigate = useNavigate();
    const onChatPage = pathname.startsWith("/chat");
    const { users, chats, rows, unread } = useChatDirectory(me.uid);
    const [listOpen, setListOpenState] = useState(() => localStorage.getItem(DOCK_OPEN_KEY) === "1");
    const setListOpen = (f) => setListOpenState((o) => {
        const n = f(o);
        localStorage.setItem(DOCK_OPEN_KEY, n ? "1" : "0");
        return n;
    });
    const [popups, setPopups] = useState([]);
    const [sheet, setSheet] = useState(null);
    const desktop = useDesktop();
    const open = (peer) => {
        if (onChatPage)
            return navigate(peerLink(peer));
        if (!desktop)
            return setSheet(peer);
        const key = peerKey(peer);
        setPopups((p) => [{ peer, min: false }, ...p.filter((x) => peerKey(x.peer) !== key)].slice(0, MAX_POPUPS));
    };
    const openRef = useRef(open);
    openRef.current = open;
    // Toast / notification click → chat ughda.
    useEffect(() => {
        const f = (to) => {
            if ("chatId" in to)
                return openRef.current({ kind: "group", chatId: to.chatId });
            const u = users?.find((x) => x.uid === to.uid);
            if (u)
                openRef.current({ kind: "user", user: u });
            else
                navigate(`/chat?with=${encodeURIComponent(to.uid)}`);
        };
        openers.add(f);
        return () => {
            openers.delete(f);
        };
    }, [users, navigate]);
    // Push token taja (permission aadhich dili asel tar) — login nantar navin, app parat samor aala ki taja.
    useEffect(() => {
        refreshCorePushOnStart();
        let last = Date.now();
        const onShow = () => {
            if (document.visibilityState !== "visible" || Date.now() - last < 10 * 60_000)
                return;
            last = Date.now();
            refreshCorePush();
        };
        document.addEventListener("visibilitychange", onShow);
        return () => document.removeEventListener("visibilitychange", onShow);
    }, []);
    // ✓✓ — navin messages ya device var pohochle (ekach chat / vel ekdach).
    const acked = useRef(new Map());
    useEffect(() => {
        if (!chats)
            return;
        const due = chats.filter((c) => {
            const at = c.updatedAt?.getTime() ?? 0;
            const mine = c.delivered[me.uid]?.getTime() ?? 0;
            const read = c.reads[me.uid]?.getTime() ?? 0;
            return c.lastBy !== me.uid && !c.lastSystem && at > Math.max(mine, read) && (acked.current.get(c.id) ?? 0) < at;
        });
        if (!due.length)
            return;
        for (const c of due)
            acked.current.set(c.id, c.updatedAt?.getTime() ?? 0);
        markChatDelivered(due.map((c) => c.id)).catch(() => { });
    }, [chats, me.uid]);
    // Navin message — toast + sound (ughda chat sodun).
    const seen = useRef(null);
    useEffect(() => {
        if (!chats)
            return;
        const prev = seen.current;
        seen.current = new Map(chats.map((c) => [c.id, c.updatedAt?.getTime() ?? 0]));
        if (!prev)
            return; // pahila snapshot = juna
        for (const c of chats) {
            const at = c.updatedAt?.getTime() ?? 0;
            if (!c.unread || c.lastBy === me.uid || at <= (prev.get(c.id) ?? 0) || isChatOpen(c.id) || !wantsAlert(c, me.uid))
                continue;
            const body = c.lastText || (c.lastAttachment ? `📎 ${c.lastAttachment}` : "");
            // Push chalu asel tar phone notification cha sound vajto — double sound nako.
            if (!("Notification" in window) || Notification.permission !== "granted")
                playChime();
            if (c.group) {
                // Group: naav, pathavnara, preview.
                toast(c.group.name, {
                    id: `chat-${c.id}`,
                    description: c.lastSystem || !c.lastByName
                        ? body
                        : c.lastMentions.includes(me.uid)
                            ? `${t("chat.mentionedBy", { name: c.lastByName })}: ${body}`
                            : c.lastReplyToBy === me.uid
                                ? `${t("chat.repliedBy", { name: c.lastByName })}: ${body}`
                                : `${c.lastByName}: ${body}`,
                    icon: _jsx(Users, { className: "size-4" }),
                    action: { label: t("chat.open"), onClick: () => openGroupChat(c.id) },
                });
                continue;
            }
            const from = users?.find((u) => u.uid === c.other);
            toast(from?.name ?? t("master.nav.chat"), {
                id: `chat-${c.id}`,
                description: body,
                icon: _jsx(MessageCircle, { className: "size-4" }),
                action: { label: t("chat.open"), onClick: () => openChatWith(c.other) },
            });
        }
    }, [chats, users, me.uid]);
    // Dock khali content zakat nahi: shell cha <main> ha `--dock-space` evdhi khali jaga sodto.
    useEffect(() => {
        if (onChatPage)
            return;
        document.documentElement.style.setProperty("--dock-space", desktop ? "3.5rem" : "4.5rem");
        return () => {
            document.documentElement.style.removeProperty("--dock-space");
        };
    }, [onChatPage, desktop]);
    if (onChatPage)
        return null;
    const listHeader = _jsx(PushToggle, { compact: true });
    // ── Mobile: floating button + bottom sheet ──
    if (!desktop) {
        const current = sheet && sheet !== "list" ? sheet : null;
        return (_jsxs(_Fragment, { children: [!sheet && (_jsxs("button", { type: "button", onClick: () => setSheet("list"), "aria-label": t("chat.messaging"), className: "fixed right-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-30 flex size-13 items-center justify-center rounded-full bg-accent text-accent-fg shadow-pop transition active:scale-95", children: [_jsx(MessageCircle, { className: "size-6" }), unread > 0 && _jsx(UnreadDot, { n: unread, className: "absolute -top-0.5 -right-0.5" })] })), sheet &&
                    createPortal(_jsxs("div", { className: "fixed inset-0 z-40", children: [_jsx("div", { className: "animate-fade absolute inset-0 bg-black/40", onClick: () => setSheet(null) }), _jsxs("div", { className: "animate-pop absolute inset-x-0 bottom-0 flex h-[88dvh] flex-col overflow-hidden rounded-t-2xl border border-border bg-surface pb-[env(safe-area-inset-bottom)] shadow-pop", children: [_jsx("div", { className: "mx-auto mt-2 h-1 w-10 shrink-0 rounded-full bg-border" }), current ? (_jsxs(_Fragment, { children: [_jsx(ChatHeader, { me: me.uid, peer: current, onBack: () => setSheet("list"), actions: _jsx(Button, { variant: "ghost", size: "icon", onClick: () => setSheet(null), "aria-label": t("act.close"), children: _jsx(X, { className: "size-4" }) }) }), _jsx(Conversation, { me: me.uid, peer: current, header: false }, peerKey(current))] })) : (_jsxs(_Fragment, { children: [_jsxs("div", { className: "flex items-center justify-between px-4 pt-2", children: [_jsx("p", { className: "text-base font-semibold", children: t("chat.messaging") }), _jsx(Button, { variant: "ghost", size: "icon", onClick: () => setSheet(null), "aria-label": t("act.close"), children: _jsx(X, { className: "size-4" }) })] }), _jsx(ChatList, { me: me.uid, rows: rows, users: users, loading: !users, onOpen: open, header: listHeader })] }))] })] }), document.body)] }));
    }
    // ── Desktop: bottom dock (list + popups) ──
    return createPortal(_jsxs("div", { className: "pointer-events-none fixed right-4 bottom-0 z-30 flex flex-row-reverse items-end gap-3", children: [_jsxs("div", { className: "pointer-events-auto flex w-72 flex-col overflow-hidden rounded-t-xl border border-b-0 border-border bg-surface shadow-pop", children: [_jsxs("button", { type: "button", onClick: () => setListOpen((o) => !o), className: "flex h-12 items-center gap-2.5 px-3 text-left hover:bg-surface-2/60", children: [_jsxs("span", { className: "relative", children: [_jsx(Avatar, { name: me.name || me.email, seed: me.uid, size: "sm" }), _jsx("span", { className: "absolute -right-0.5 -bottom-0.5 size-2.5 rounded-full bg-emerald-500 ring-2 ring-surface" })] }), _jsx("span", { className: "flex-1 text-sm font-semibold", children: t("chat.messaging") }), unread > 0 && _jsx(UnreadDot, { n: unread }), listOpen ? _jsx(ChevronDown, { className: "size-4 text-muted" }) : _jsx(ChevronUp, { className: "size-4 text-muted" })] }), listOpen && (_jsx("div", { className: "flex h-[min(30rem,70dvh)] flex-col border-t border-border", children: _jsx(ChatList, { me: me.uid, rows: rows, users: users, loading: !users, onOpen: open, header: listHeader }) }))] }), popups.map(({ peer, min }) => {
                const key = peerKey(peer);
                const chatId = peer.kind === "user" ? chatIdOf(me.uid, peer.user.uid) : peer.chatId;
                const chat = chats?.find((c) => c.id === chatId);
                const toggle = () => setPopups((p) => p.map((x) => (peerKey(x.peer) === key ? { ...x, min: !x.min } : x)));
                const close = () => setPopups((p) => p.filter((x) => peerKey(x.peer) !== key));
                return (_jsxs("div", { className: "animate-pop pointer-events-auto flex w-80 flex-col overflow-hidden rounded-t-xl border border-b-0 border-border bg-surface shadow-pop", children: [_jsxs("div", { className: cn("flex items-center gap-1", min && "cursor-pointer"), onClick: min ? toggle : undefined, children: [_jsx("div", { className: "min-w-0 flex-1", children: _jsx(ChatHeader, { me: me.uid, peer: peer }) }), min && chat?.unread && _jsx(UnreadDot, { n: 1 }), _jsxs("div", { className: "flex items-center pr-1.5", onClick: (e) => e.stopPropagation(), children: [_jsx(Button, { variant: "ghost", size: "icon", className: "size-7", onClick: () => navigate(peerLink(peer)), title: t("chat.expand"), "aria-label": t("chat.expand"), children: _jsx(Maximize2, { className: "size-3.5" }) }), _jsx(Button, { variant: "ghost", size: "icon", className: "size-7", onClick: toggle, title: t("chat.minimize"), "aria-label": t("chat.minimize"), children: _jsx(Minus, { className: "size-3.5" }) }), _jsx(Button, { variant: "ghost", size: "icon", className: "size-7", onClick: close, "aria-label": t("act.close"), children: _jsx(X, { className: "size-3.5" }) })] })] }), !min && (_jsx("div", { className: "flex h-[min(26rem,65dvh)] flex-col", children: _jsx(Conversation, { me: me.uid, peer: peer, header: false }, key) }))] }, key));
            })] }), document.body);
}
function UnreadDot({ n, className }) {
    return (_jsx("span", { className: cn("flex min-w-5 items-center justify-center rounded-full bg-rose-500 px-1.5 text-[10px] leading-5 font-bold text-white tabular", className), children: n > 9 ? "9+" : n }));
}
/** md (768px) paryant mobile — bottom sheet. */
function useDesktop() {
    const q = "(min-width: 768px)";
    const [desktop, setDesktop] = useState(() => window.matchMedia(q).matches);
    useEffect(() => {
        const m = window.matchMedia(q);
        const on = () => setDesktop(m.matches);
        m.addEventListener("change", on);
        return () => m.removeEventListener("change", on);
    }, []);
    return desktop;
}
/** Push notifications chalu kara (permission user click var — iOS PWA la garjeche). */
export function PushToggle({ compact }) {
    const [state, setState] = useState(null);
    const [busy, setBusy] = useState(false);
    useEffect(() => {
        corePushState().then(setState);
    }, []);
    if (!state || state === "unsupported")
        return null;
    if (state === "granted") {
        return (_jsx(Button, { size: "sm", variant: "ghost", className: cn(compact && "w-full justify-center"), loading: busy, icon: _jsx(BellRing, { className: "size-3.5" }), onClick: async () => {
                setBusy(true);
                try {
                    await enableCorePush(); // token taja
                    const r = await testCorePush();
                    if (r.sent > 0)
                        toast.success(t("chat.pushTestSent", { n: r.sent }));
                    else
                        toast.error(t("chat.pushNoDevice"));
                }
                catch {
                    toast.error(t("chat.pushFailed"));
                }
                finally {
                    setBusy(false);
                }
            }, children: t("chat.pushTest") }));
    }
    if (state === "denied") {
        return (_jsxs("p", { className: cn("flex items-center gap-1.5 text-[11px] text-muted", !compact && "rounded-lg border border-border px-2.5 py-1.5"), children: [_jsx(BellOff, { className: "size-3.5 shrink-0" }), " ", t("chat.pushBlocked")] }));
    }
    return (_jsx(Button, { size: "sm", variant: compact ? "secondary" : "primary", className: cn(compact && "w-full justify-center"), loading: busy, icon: _jsx(Bell, { className: "size-3.5" }), onClick: async () => {
            setBusy(true);
            try {
                const s = await enableCorePush();
                setState(s);
                if (s === "granted") {
                    playChime();
                    toast.success(t("chat.pushOn"));
                }
            }
            catch {
                toast.error(t("chat.pushFailed"));
            }
            finally {
                setBusy(false);
            }
        }, children: t("chat.pushEnable") }));
}
