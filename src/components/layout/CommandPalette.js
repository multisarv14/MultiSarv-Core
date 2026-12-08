import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { CornerDownLeft, Hash, Search, User } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { allows, useProject } from "@/context/project";
import { useAdmin, useVisibleProjects } from "@/context/session";
import { t as tr } from "@/i18n";
import { cn } from "@/lib/utils";
import { NAV } from "./nav";
import { ProjectMark } from "./ProjectSwitcher";
/** ⌘K / Ctrl+K — page, project, user (phone) kinva task id var thet. */
export function CommandPalette({ open, onClose }) {
    const { project, menus } = useProject();
    const me = useAdmin();
    const visible = useVisibleProjects(me);
    const navigate = useNavigate();
    const [q, setQ] = useState("");
    const [active, setActive] = useState(0);
    const input = useRef(null);
    useEffect(() => {
        if (open) {
            setQ("");
            setActive(0);
            setTimeout(() => input.current?.focus(), 0);
        }
    }, [open]);
    const items = useMemo(() => {
        const base = `/p/${project.id}`;
        const term = q.trim();
        const t = term.toLowerCase();
        const go = (to) => () => {
            navigate(to);
            onClose();
        };
        const dynamic = [];
        const digits = term.replace(/\D/g, "");
        if (digits.length >= 10) {
            dynamic.push({
                id: "phone",
                label: tr("palette.searchPhone", { phone: digits.slice(-10) }),
                hint: tr("palette.hint.users"),
                icon: _jsx(User, { className: "size-4" }),
                run: go(`${base}/users?q=${digits.slice(-10)}`),
            });
        }
        if (/^[A-Za-z0-9_-]{4,64}$/.test(term) && digits.length < 10) {
            dynamic.push({
                id: "task",
                label: tr("palette.openTask", { id: term }),
                hint: tr("palette.hint.taskId"),
                icon: _jsx(Hash, { className: "size-4" }),
                run: go(`${base}/tasks?task=${encodeURIComponent(term)}`),
            }, {
                id: "user",
                label: tr("palette.openUser", { id: term }),
                hint: tr("palette.hint.userId"),
                icon: _jsx(User, { className: "size-4" }),
                run: go(`${base}/users?user=${encodeURIComponent(term)}`),
            });
        }
        const pages = NAV.filter((n) => allows(menus, n.menu)).map((n) => ({
            id: `nav-${n.to}`,
            label: tr(n.label),
            hint: tr(n.group),
            icon: _jsx(n.icon, { className: "size-4" }),
            run: go(`${base}/${n.to}`),
        }));
        const projects = visible.filter((p) => p.firebase && p.id !== project.id).map((p) => ({
            id: `p-${p.id}`,
            label: `${tr("shell.switchProject")}: ${p.name}`,
            hint: tr("palette.hint.project"),
            icon: _jsx(ProjectMark, { project: p, size: "sm" }),
            run: go(`/p/${p.id}`),
        }));
        const match = (i) => !t || i.label.toLowerCase().includes(t) || i.hint?.toLowerCase().includes(t);
        return [...pages.filter(match), ...projects.filter(match), ...dynamic];
    }, [q, project.id, navigate, onClose, menus, visible]);
    useEffect(() => setActive(0), [q]);
    if (!open)
        return null;
    const onKey = (e) => {
        if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((a) => Math.min(a + 1, items.length - 1));
        }
        else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => Math.max(a - 1, 0));
        }
        else if (e.key === "Enter") {
            items[active]?.run();
        }
        else if (e.key === "Escape") {
            onClose();
        }
    };
    return createPortal(_jsxs("div", { className: "fixed inset-0 z-50 flex items-start justify-center p-4 pt-[12vh]", children: [_jsx("div", { className: "animate-fade absolute inset-0 bg-black/50 backdrop-blur-sm", onClick: onClose }), _jsxs("div", { className: "animate-pop relative w-full max-w-lg overflow-hidden rounded-2xl border border-border bg-surface shadow-pop", children: [_jsxs("div", { className: "flex items-center gap-3 border-b border-border px-4", children: [_jsx(Search, { className: "size-4 text-muted" }), _jsx("input", { ref: input, value: q, onChange: (e) => setQ(e.target.value), onKeyDown: onKey, placeholder: tr("palette.placeholder"), className: "h-12 min-w-0 flex-1 bg-transparent text-sm outline-none pointer-coarse:text-base placeholder:text-muted" }), _jsx("kbd", { className: "rounded border border-border px-1.5 text-[10px] text-muted pointer-coarse:hidden", children: "ESC" })] }), _jsxs("ul", { className: "max-h-80 overflow-y-auto p-1.5", children: [items.length === 0 && _jsx("li", { className: "px-3 py-6 text-center text-sm text-muted", children: tr("palette.noMatch") }), items.map((item, i) => (_jsx("li", { children: _jsxs("button", { onMouseEnter: () => setActive(i), onClick: item.run, className: cn("flex w-full items-center gap-3 rounded-lg px-3 py-2 text-left text-sm", i === active ? "bg-accent/10 text-text" : "text-muted"), children: [_jsx("span", { className: cn(i === active && "text-accent"), children: item.icon }), _jsx("span", { className: "flex-1 truncate text-text", children: item.label }), item.hint && _jsx("span", { className: "text-[11px] text-muted", children: item.hint }), i === active && _jsx(CornerDownLeft, { className: "size-3.5 text-muted" })] }) }, item.id)))] })] })] }), document.body);
}
