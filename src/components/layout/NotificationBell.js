import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { Bell, BellRing, CheckCheck, Inbox } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { markAllRead, markRead, watchInbox } from "@/api/notifications";
import { useProject } from "@/context/project";
import { t } from "@/i18n";
import { ago } from "@/lib/format";
import { cn } from "@/lib/utils";
import { Button } from "../ui/primitives";
/**
 * Admin cha inbox (`users/{uid}/notifications`) live — navin user, KYC,
 * dispute, payout alerts. Navin aala ki bell halto ani toast.
 */
export function NotificationBell() {
    const { project, admin } = useProject();
    const navigate = useNavigate();
    const [items, setItems] = useState([]);
    const [open, setOpen] = useState(false);
    const [ring, setRing] = useState(false);
    const box = useRef(null);
    const seen = useRef(null);
    useEffect(() => {
        seen.current = null;
        return watchInbox(project, admin.uid, (next) => {
            // Pahila snapshot = juna inbox; tyanantar aalele ch "navin".
            if (seen.current) {
                const fresh = next.filter((n) => !n.isRead && !seen.current.has(n.id));
                if (fresh.length > 0) {
                    setRing(true);
                    setTimeout(() => setRing(false), 1000);
                    fresh.slice(0, 3).forEach((n) => toast(n.title, { description: n.body, icon: _jsx(BellRing, { className: "size-4" }) }));
                }
            }
            seen.current = new Set(next.map((n) => n.id));
            setItems(next);
        }, () => setItems([]));
    }, [project, admin.uid]);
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
    const openItem = (n) => {
        if (!n.isRead)
            markRead(project, admin.uid, n.id).catch(() => { });
        setOpen(false);
        if (n.taskId)
            navigate(`/p/${project.id}/tasks?task=${encodeURIComponent(n.taskId)}`);
        else if (n.kind === "kyc")
            navigate(`/p/${project.id}/kyc`);
    };
    return (_jsxs("div", { ref: box, className: "relative", children: [_jsxs(Button, { variant: "ghost", size: "icon", title: t("bell.title"), "aria-label": t("bell.title"), onClick: () => setOpen((o) => !o), className: "relative", children: [_jsx(Bell, { className: cn("size-4", ring && "animate-ring") }), unread.length > 0 && (_jsx("span", { className: "absolute top-1 right-1 flex min-w-4 items-center justify-center rounded-full bg-rose-500 px-1 text-[9px] leading-4 font-bold text-white tabular", children: unread.length > 9 ? "9+" : unread.length }))] }), open && (_jsxs("div", { className: "animate-pop absolute top-full right-0 z-40 mt-2 w-[min(22rem,calc(100vw-2rem))] overflow-hidden rounded-xl border border-border bg-surface shadow-pop", children: [_jsxs("div", { className: "flex items-center justify-between border-b border-border px-4 py-2.5", children: [_jsx("p", { className: "text-sm font-semibold", children: t("bell.title") }), unread.length > 0 && (_jsxs("button", { onClick: () => markAllRead(project, admin.uid, unread.map((n) => n.id)).catch(() => { }), className: "flex items-center gap-1 text-xs text-accent hover:underline", children: [_jsx(CheckCheck, { className: "size-3.5" }), t("bell.markAll")] }))] }), _jsxs("ul", { className: "max-h-96 divide-y divide-border overflow-y-auto", children: [items.length === 0 && (_jsxs("li", { className: "flex flex-col items-center px-6 py-10 text-center", children: [_jsx(Inbox, { className: "mb-2 size-6 text-muted" }), _jsx("p", { className: "text-sm font-medium", children: t("bell.empty") }), _jsx("p", { className: "mt-1 text-xs text-muted", children: t("bell.emptyHint") })] })), items.map((n, i) => (_jsx("li", { className: "animate-rise", style: { ["--i"]: Math.min(i, 8) }, children: _jsxs("button", { onClick: () => openItem(n), className: cn("flex w-full gap-3 px-4 py-3 text-left transition hover:bg-surface-2", !n.isRead && "bg-accent/5"), children: [_jsx("span", { className: cn("mt-1.5 size-2 shrink-0 rounded-full", n.isRead ? "bg-transparent" : "bg-accent") }), _jsxs("span", { className: "min-w-0 flex-1", children: [_jsx("span", { className: cn("block truncate text-sm", !n.isRead && "font-semibold"), children: n.title }), _jsx("span", { className: "line-clamp-2 block text-xs text-muted", children: n.body }), _jsx("span", { className: "mt-0.5 block text-[11px] text-muted/80", children: ago(n.createdAt) })] })] }) }, n.id)))] }), _jsx(Link, { to: `/p/${project.id}/notifications`, onClick: () => setOpen(false), className: "block border-t border-border px-4 py-2.5 text-center text-xs font-medium text-accent hover:bg-surface-2", children: t("bell.openPage") })] }))] }));
}
