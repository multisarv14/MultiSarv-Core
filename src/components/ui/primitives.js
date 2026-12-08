import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { Loader2 } from "lucide-react";
import { forwardRef, useState } from "react";
import { cn } from "@/lib/utils";
import { initials } from "@/lib/format";
const variants = {
    primary: "bg-accent text-accent-fg hover:brightness-110 shadow-sm",
    secondary: "bg-surface text-text border border-border hover:bg-surface-2",
    ghost: "text-muted hover:text-text hover:bg-surface-2",
    danger: "bg-rose-600 text-white hover:bg-rose-500 shadow-sm",
    success: "bg-emerald-600 text-white hover:bg-emerald-500 shadow-sm",
};
const sizes = {
    sm: "h-8 px-3 text-xs gap-1.5 pointer-coarse:h-9",
    md: "h-9 px-3.5 text-sm gap-2 pointer-coarse:h-10",
    lg: "h-11 px-5 text-sm gap-2",
    icon: "h-9 w-9 justify-center pointer-coarse:size-10",
};
export const Button = forwardRef(function Button({ variant = "secondary", size = "md", loading, icon, className, children, disabled, ...rest }, ref) {
    return (_jsxs("button", { ref: ref, className: cn("inline-flex shrink-0 items-center rounded-lg font-medium whitespace-nowrap transition-all duration-150 select-none active:scale-[0.98] disabled:pointer-events-none disabled:opacity-50", variants[variant], sizes[size], className), disabled: disabled || loading, ...rest, children: [loading ? _jsx(Loader2, { className: "size-4 animate-spin" }) : icon, children] }));
});
// ── Card ──────────────────────────────────────────────────────────────
export function Card({ className, ...rest }) {
    return (_jsx("div", { className: cn("rounded-2xl border border-border bg-surface shadow-card", className), ...rest }));
}
export function CardHeader({ title, subtitle, action, className, }) {
    return (_jsxs("div", { className: cn("flex items-start justify-between gap-4 px-5 pt-5 pb-3", className), children: [_jsxs("div", { className: "min-w-0", children: [_jsx("h3", { className: "text-sm font-semibold", children: title }), subtitle && _jsx("p", { className: "mt-0.5 text-xs text-muted", children: subtitle })] }), action] }));
}
const tones = {
    neutral: "bg-surface-2 text-muted ring-border",
    accent: "bg-accent/10 text-accent ring-accent/20",
    green: "bg-emerald-500/10 text-emerald-600 ring-emerald-500/20 dark:text-emerald-400",
    amber: "bg-amber-500/10 text-amber-700 ring-amber-500/25 dark:text-amber-400",
    red: "bg-rose-500/10 text-rose-600 ring-rose-500/20 dark:text-rose-400",
    blue: "bg-sky-500/10 text-sky-700 ring-sky-500/20 dark:text-sky-400",
    violet: "bg-violet-500/10 text-violet-700 ring-violet-500/20 dark:text-violet-400",
    cyan: "bg-cyan-500/10 text-cyan-700 ring-cyan-500/20 dark:text-cyan-400",
};
export function Badge({ tone = "neutral", dot, className, children, }) {
    return (_jsxs("span", { className: cn("inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-[11px] font-medium whitespace-nowrap ring-1 ring-inset", tones[tone], className), children: [dot && _jsx("span", { className: "size-1.5 rounded-full bg-current" }), children] }));
}
// ── Form controls ─────────────────────────────────────────────────────
const field = "w-full rounded-lg border border-border bg-surface px-3 text-sm text-text placeholder:text-muted/70 pointer-coarse:text-base transition focus:border-accent focus:outline-none focus:ring-3 focus:ring-[var(--ring)] disabled:opacity-60";
export const Input = forwardRef(function Input({ className, icon, ...rest }, ref) {
    if (!icon)
        return _jsx("input", { ref: ref, className: cn(field, "h-9 pointer-coarse:h-10", className), ...rest });
    return (_jsxs("div", { className: "relative", children: [_jsx("span", { className: "pointer-events-none absolute inset-y-0 left-3 flex items-center text-muted", children: icon }), _jsx("input", { ref: ref, className: cn(field, "h-9 pl-9 pointer-coarse:h-10", className), ...rest })] }));
});
export function Select({ className, children, ...rest }) {
    return (_jsx("select", { className: cn(/\bw-/.test(className ?? "") ? field.replace("w-full ", "") : field, "h-9 cursor-pointer pr-8 pointer-coarse:h-10", className), ...rest, children: children }));
}
/** React 19: `ref` sadha prop (chat input focus / cursor sathi). */
export function Textarea({ className, ...rest }) {
    return _jsx("textarea", { className: cn(field, "min-h-24 py-2 leading-relaxed", className), ...rest });
}
export function Label({ children, hint }) {
    return (_jsxs("div", { className: "mb-1.5 flex items-baseline justify-between", children: [_jsx("span", { className: "text-xs font-medium", children: children }), hint && _jsx("span", { className: "text-[11px] text-muted", children: hint })] }));
}
/** On / off switch. */
export function Toggle({ checked, onChange, disabled, size = "md", }) {
    return (_jsx("button", { type: "button", role: "switch", "aria-checked": checked, disabled: disabled, onClick: () => onChange(!checked), className: cn("relative shrink-0 rounded-full transition-colors duration-200 disabled:opacity-50", size === "md" ? "h-6 w-11" : "h-5 w-9", checked ? "bg-accent" : "bg-border"), children: _jsx("span", { className: cn("absolute top-0.5 left-0.5 rounded-full bg-white shadow transition-transform duration-200 ease-[cubic-bezier(0.3,1.5,0.6,1)]", size === "md" ? "size-5" : "size-4", checked && (size === "md" ? "translate-x-5" : "translate-x-4")) }) }));
}
// ── Segmented tabs ────────────────────────────────────────────────────
export function Segmented({ value, onChange, options, className, }) {
    return (_jsx("div", { className: cn("inline-flex max-w-full overflow-x-auto rounded-lg bg-surface-2 p-0.5", className), children: options.map((o) => (_jsxs("button", { onClick: () => onChange(o.value), className: cn("flex shrink-0 items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap transition pointer-coarse:py-2", value === o.value ? "bg-surface text-text shadow-card" : "text-muted hover:text-text"), children: [o.label, o.count !== undefined && o.count > 0 && (_jsx("span", { className: cn("rounded-full px-1.5 text-[10px] tabular", value === o.value ? "bg-accent text-accent-fg" : "bg-border text-muted"), children: o.count }))] }, o.value))) }));
}
// ── Feedback ──────────────────────────────────────────────────────────
export function Skeleton({ className }) {
    return (_jsx("div", { className: cn("relative overflow-hidden rounded-md bg-surface-2", className), children: _jsx("div", { className: "absolute inset-0 -translate-x-full animate-[shimmer_1.4s_infinite] bg-gradient-to-r from-transparent via-white/40 to-transparent dark:via-white/5" }) }));
}
export function Spinner({ className }) {
    return _jsx(Loader2, { className: cn("size-5 animate-spin text-muted", className) });
}
export function EmptyState({ icon, title, description, action, className, }) {
    return (_jsxs("div", { className: cn("flex flex-col items-center justify-center px-6 py-14 text-center", className), children: [icon && (_jsx("div", { className: "mb-3 flex size-12 items-center justify-center rounded-2xl bg-surface-2 text-muted", children: icon })), _jsx("p", { className: "text-sm font-semibold", children: title }), description && _jsx("p", { className: "mt-1 max-w-sm text-xs leading-relaxed text-muted", children: description }), action && _jsx("div", { className: "mt-4", children: action })] }));
}
// ── Avatar ────────────────────────────────────────────────────────────
const avatarColors = [
    "from-indigo-500 to-violet-500",
    "from-sky-500 to-cyan-500",
    "from-emerald-500 to-teal-500",
    "from-amber-500 to-orange-500",
    "from-rose-500 to-pink-500",
    "from-fuchsia-500 to-purple-500",
];
export function Avatar({ name, seed, size = "md", src, }) {
    const [broken, setBroken] = useState(false);
    const key = seed ?? name;
    let h = 0;
    for (let i = 0; i < key.length; i++)
        h = (h * 31 + key.charCodeAt(i)) | 0;
    const box = cn("inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full", size === "sm" && "size-7 text-[10px]", size === "md" && "size-9 text-xs", size === "lg" && "size-14 text-lg");
    if (src?.startsWith("https://") && !broken) {
        return (_jsx("span", { className: cn(box, "bg-surface-2"), children: _jsx("img", { src: src, alt: "", loading: "lazy", className: "size-full object-cover", onError: () => setBroken(true) }) }));
    }
    return (_jsx("span", { className: cn(box, "bg-gradient-to-br font-semibold text-white", avatarColors[Math.abs(h) % avatarColors.length]), children: initials(name) }));
}
// ── Key-value row ─────────────────────────────────────────────────────
export function KV({ label, children }) {
    return (_jsxs("div", { className: "flex items-start justify-between gap-4 py-2 text-sm", children: [_jsx("span", { className: "shrink-0 text-muted", children: label }), _jsx("span", { className: "min-w-0 text-right font-medium break-words", children: children })] }));
}
