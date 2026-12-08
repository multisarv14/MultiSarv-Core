import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { Bell, BellRing, CheckCheck, Inbox, Ticket } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { markAllCoreRead, markCoreRead, watchCoreInbox } from "@/api/core";
import { useAdmin } from "@/context/session";
import { t } from "@/i18n";
import { ago } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Button } from "../ui/primitives";
/**
 * Master panel cha bell — Super Admin ne Core Users na pathavlelya notices ani
 * ticket notifications (`admins/{uid}/inbox`) live. Project bell (NotificationBell) sarkhach.
 */
export function CoreNotificationBell() {
    const me = useAdmin();
    const navigate = useNavigate();
    const [items, setItems] = useState([]);
    const [open, setOpen] = useState(false);
    const [ring, setRing] = useState(false);
    const box = useRef(null);
    const seen = useRef(null);
    useEffect(() => {
        seen.current = null;
        return watchCoreInbox(me.uid, (next) => {
            // Pahila snapshot = juna inbox; tyanantar aalele ch "navin".
            if (seen.current) {
                const fresh = next.filter((n) => !n.isRead && !seen.current.has(n.id));
                if (fresh.length > 0) {
                    setRing(true);
                    setTimeout(() => setRing(false), 1000);
                    fresh.slice(0, 3).forEach((n) => toast(n.title, {
                        description: n.body.split("\n").slice(0, 2).join(" · "),
                        icon: n.type === "ticket" ? _jsx(Ticket, { className: "size-4" }) : _jsx(BellRing, { className: "size-4" }),
                        ...(n.link && { action: { label: t("bell.open"), onClick: () => openItem(n) } }),
                    }));
                }
            }
            seen.current = new Set(next.map((n) => n.id));
            setItems(next);
        });
    }, [me.uid]);
    useEffect(() => {
        if (!open)
            return;
        const close = (e) => !box.current?.contains(e.target) && setOpen(false);
        const esc = (e) => e.key === "Escape" && setOpen(false);
        document.addEventListener("mousedown", close);
        document.addEventListener("keydown", esc);
        return () => {
            document.removeEventListener("mousedown", close);
            document.removeEventListener("keydown", esc);
        };
    }, [open]);
    const unread = items.filter((n) => !n.isRead);
    /** Vachla + ticket asel tar ughda. */
    function openItem(n) {
        if (!n.isRead)
            markCoreRead(me.uid, n.id).catch(() => { });
        if (n.link) {
            setOpen(false);
            navigate(n.link);
        }
    }
    return (_jsxs("div", { ref: box, className: "relative", children: [_jsxs(Button, { variant: "ghost", size: "icon", title: t("bell.title"), "aria-label": t("bell.title"), onClick: () => setOpen((o) => !o), className: "relative", children: [_jsx(Bell, { className: cn("size-4", ring && "animate-ring") }), unread.length > 0 && (_jsx("span", { className: "absolute top-1 right-1 flex min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] leading-4 font-bold text-white tabular", children: unread.length > 9 ? "9+" : unread.length }))] }), open && (_jsxs("div", { className: "animate-pop absolute top-full right-0 z-40 mt-2 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-xl border border-border bg-surface shadow-pop", children: [_jsxs("div", { className: "flex items-center justify-between border-b border-border px-4 py-2.5", children: [_jsx("p", { className: "text-sm font-semibold", children: t("bell.title") }), unread.length > 0 && (_jsxs("button", { onClick: () => markAllCoreRead(me.uid, unread.map((n) => n.id)).catch(() => { }), className: "flex items-center gap-1 text-xs text-accent hover:underline", children: [_jsx(CheckCheck, { className: "size-3.5" }), t("bell.markAll")] }))] }), _jsxs("ul", { className: "max-h-96 divide-y divide-border overflow-y-auto", children: [items.length === 0 && (_jsxs("li", { className: "flex flex-col items-center px-6 py-10 text-center", children: [_jsx(Inbox, { className: "mb-2 size-6 text-muted" }), _jsx("p", { className: "text-sm font-medium", children: t("bell.empty") })] })), items.map((n, i) => (_jsx("li", { className: "animate-rise", style: { ["--i"]: Math.min(i, 8) }, children: _jsxs("button", { onClick: () => openItem(n), className: cn("flex w-full gap-3 px-4 py-3 text-left transition hover:bg-surface-2", !n.isRead && "bg-accent/5"), children: [_jsx("span", { className: cn("mt-1.5 size-2 shrink-0 rounded-full", n.isRead ? "bg-transparent" : "bg-accent") }), n.type === "ticket" && _jsx(Ticket, { className: "mt-0.5 size-4 shrink-0 text-muted" }), _jsxs("span", { className: "min-w-0 flex-1", children: [_jsx("span", { className: cn("block text-sm break-words", !n.isRead && "font-semibold"), children: n.title }), _jsx("span", { className: "block text-xs break-words whitespace-pre-line text-muted", children: n.body }), _jsxs("span", { className: "mt-0.5 block text-[11px] text-muted/80", children: [n.byName, " \u00B7 ", ago(n.createdAt)] })] })] }) }, n.id)))] })] }))] }));
}
