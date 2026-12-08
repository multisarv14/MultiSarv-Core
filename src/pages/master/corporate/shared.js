import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { Archive, ArchiveRestore, Eye, FilePlus2, FileX2, Pencil, Plus } from "lucide-react";
import { fieldLabel, kindSingular, optionLabel, useCorpSchema, } from "@/api/corporate";
import { Avatar, Badge } from "@/components/ui/primitives";
import { t } from "@/i18n";
import { ago, date, dateTime, money, num } from "@/lib/format";
import { cn } from "@/lib/utils";
/** Schema + lookups (kind / section). */
export function useSchema() {
    const q = useCorpSchema();
    const schema = q.data;
    return {
        ...q,
        schema,
        kind: (k) => schema?.kinds.find((x) => x.kind === k),
        section: (s) => schema?.sections.find((x) => x.key === s),
    };
}
/** "2026-03-31" → Date (local, timezone shift nako). */
export const ymd = (s) => {
    if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s))
        return null;
    const [y, m, d] = s.split("-").map(Number);
    return new Date(y, m - 1, d);
};
const STATUS_TONE = {
    active: "green",
    completed: "green",
    passed: "green",
    held: "green",
    filed: "green",
    received: "green",
    signed: "green",
    pending: "amber",
    scheduled: "blue",
    proposed: "blue",
    prospect: "blue",
    draft: "neutral",
    adjourned: "amber",
    objected: "amber",
    resigned: "neutral",
    inactive: "neutral",
    exited: "neutral",
    withdrawn: "neutral",
    notApplicable: "neutral",
    transferred: "neutral",
    abandoned: "neutral",
    expired: "red",
    disqualified: "red",
    rejected: "red",
    cancelled: "red",
    refunded: "red",
    terminated: "red",
};
/** Status sarkhe select — rang; baki select sadha badge. */
export function OptionBadge({ field, value }) {
    if (value == null || value === "")
        return _jsx("span", { className: "text-muted", children: "\u2014" });
    const tone = field.key.toLowerCase().includes("status") ? (STATUS_TONE[String(value)] ?? "neutral") : "neutral";
    return _jsx(Badge, { tone: tone, children: optionLabel(field, value) });
}
/** Field cha vachanya-yogya text (CSV, history). */
export function plainValue(field, value, refTitle) {
    if (value == null || value === "")
        return "";
    switch (field.type) {
        case "money":
            return money(Number(value));
        case "percent":
            return `${Number(value).toLocaleString("en-IN", { maximumFractionDigits: 2 })}%`;
        case "number":
            return num(Number(value));
        case "date":
            return date(ymd(value));
        case "bool":
            return value === true ? t("word.yes") : t("word.no");
        case "select":
            return optionLabel(field, value);
        case "ref":
            return refTitle ?? String(value);
        default:
            return String(value);
    }
}
/** Table / detail madhla value. `onRef` = ref var click (to record ughadto). */
export function FieldValue({ field, row, onRef, full, }) {
    const v = row[field.key];
    if (v == null || v === "")
        return _jsx("span", { className: "text-muted", children: "\u2014" });
    const f = field;
    switch (f.type) {
        case "select":
            return _jsx(OptionBadge, { field: f, value: v });
        case "bool":
            return _jsx(Badge, { tone: v ? "green" : "neutral", children: v ? t("word.yes") : t("word.no") });
        case "ref": {
            const title = row._refs?.[f.key] ?? String(v);
            return onRef && f.ref ? (_jsx("button", { type: "button", className: "text-left font-medium text-accent hover:underline", onClick: (e) => {
                    e.stopPropagation();
                    onRef(f.ref, String(v));
                }, children: title })) : (_jsx("span", { children: title }));
        }
        case "email":
            return (_jsx("a", { className: "text-accent hover:underline", href: `mailto:${v}`, onClick: (e) => e.stopPropagation(), children: String(v) }));
        case "url":
            return (_jsx("a", { className: "break-all text-accent hover:underline", href: String(v), target: "_blank", rel: "noreferrer noopener", onClick: (e) => e.stopPropagation(), children: String(v).replace(/^https?:\/\//, "") }));
        case "textarea":
            return _jsx("span", { className: cn("whitespace-pre-wrap", !full && "line-clamp-2"), children: String(v) });
        case "money":
        case "number":
        case "percent":
            return _jsx("span", { className: "tabular", children: plainValue(f, v) });
        case "text":
            return _jsx("span", { className: cn(f.pattern && "font-mono text-xs"), children: String(v) });
        default:
            return _jsx("span", { children: plainValue(f, v) });
    }
}
/** Computed fields — compliance overdue / days left la vishesh rang. */
export function ComputedValue({ kind, field, row }) {
    const v = row[field.key];
    if (field.key === "overdue")
        return v ? _jsx(Badge, { tone: "red", children: t("corp.overdue") }) : _jsx("span", { className: "text-muted", children: "\u2014" });
    if ((field.key === "daysLeft" || field.key === "daysToRenewal") && typeof v === "number") {
        if (kind.kind === "compliance" && row.status !== "pending")
            return _jsx("span", { className: "text-muted", children: "\u2014" });
        return _jsx(DaysBadge, { days: v });
    }
    return _jsx(FieldValue, { field: field, row: row });
}
export function DaysBadge({ days }) {
    if (days < 0)
        return _jsx(Badge, { tone: "red", children: t("corp.daysAgo", { n: -days }) });
    if (days === 0)
        return _jsx(Badge, { tone: "red", children: t("corp.today") });
    return _jsx(Badge, { tone: days <= 7 ? "amber" : days <= 30 ? "blue" : "neutral", children: t("corp.daysLeft", { n: days }) });
}
// ── Form validation (server `corporate.ts` sobat same) ───────────────
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE = /^\+?[\d\s()-]{6,20}$/;
export function validate(f, v, schema) {
    const empty = v == null || (typeof v === "string" && v.trim() === "");
    if (empty)
        return f.required && f.type !== "bool" ? t("corp.err.required") : null;
    const s = typeof v === "string" ? v.trim() : v;
    switch (f.type) {
        case "text":
        case "textarea":
            if (String(s).length > (f.max ?? (f.type === "text" ? 200 : 5000)))
                return t("corp.err.tooLong", { n: f.max ?? (f.type === "text" ? 200 : 5000) });
            if (f.pattern && !new RegExp(schema.patterns[f.pattern]).test(String(s).toUpperCase().replace(/\s+/g, "")))
                return t("corp.err.format", { example: f.hint ?? patternExample(f.pattern) });
            return null;
        case "email":
            return EMAIL.test(String(s)) ? null : t("core.err.badEmail");
        case "phone":
            return PHONE.test(String(s)) ? null : t("corp.err.phone");
        case "url":
            return /^(https?:\/\/)?[^\s/$.?#].[^\s]*$/i.test(String(s)) ? null : t("corp.err.url");
        case "number":
        case "money":
        case "percent": {
            const n = Number(String(s).replace(/,/g, ""));
            if (!Number.isFinite(n) || n < 0)
                return t("corp.err.number");
            if (f.type === "percent" && n > 100)
                return t("corp.err.percent");
            return null;
        }
        default:
            return null;
    }
}
const EXAMPLES = { pan: "AAAAA0000A", tan: "AAAA00000A", gstin: "27AAAAA0000A1Z5", cin: "U72900MH2020PTC123456", din: "01234567" };
export const patternExample = (p) => EXAMPLES[p] ?? "";
/**
 * Prakar-nihay disnare fields — share transaction madhe allotment la "From" nako,
 * buy-back la "To" nako (server pan hech kadhto).
 */
export function isVisible(kind, field, form) {
    if (kind === "shareTxns") {
        const type = String(form.type ?? "");
        if (field.key === "fromHolder")
            return ["transfer", "transmission", "buyback"].includes(type);
        if (field.key === "toHolder")
            return type !== "buyback";
    }
    if (kind === "compliance" && (field.key === "filedDate" || field.key === "srn"))
        return form.status === "filed";
    if (kind === "directors" && field.key === "resignationDate")
        return form.status !== "active" || !!form.resignationDate;
    if (kind === "resolutions" && field.key === "filingRef")
        return form.filingRequired === true;
    return true;
}
// ── History ──────────────────────────────────────────────────────────
const ACTION_META = {
    create: { icon: _jsx(Plus, { className: "size-3.5" }), tone: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400", label: "corp.act.create" },
    update: { icon: _jsx(Pencil, { className: "size-3.5" }), tone: "bg-sky-500/10 text-sky-600 dark:text-sky-400", label: "corp.act.update" },
    archive: { icon: _jsx(Archive, { className: "size-3.5" }), tone: "bg-rose-500/10 text-rose-600 dark:text-rose-400", label: "corp.act.archive" },
    restore: { icon: _jsx(ArchiveRestore, { className: "size-3.5" }), tone: "bg-violet-500/10 text-violet-600 dark:text-violet-400", label: "corp.act.restore" },
    fileAdd: { icon: _jsx(FilePlus2, { className: "size-3.5" }), tone: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400", label: "corp.act.fileAdd" },
    fileRemove: { icon: _jsx(FileX2, { className: "size-3.5" }), tone: "bg-rose-500/10 text-rose-600 dark:text-rose-400", label: "corp.act.fileRemove" },
    fileView: { icon: _jsx(Eye, { className: "size-3.5" }), tone: "bg-surface-2 text-muted", label: "corp.act.fileView" },
};
export const HISTORY_ACTIONS = Object.keys(ACTION_META);
export const actionLabel = (a) => t(ACTION_META[a]?.label ?? "corp.act.update");
/** Badalachi yadi — konta field, juna → navin. */
export function HistoryList({ items, schema, showRecord, onOpen, }) {
    if (!items.length)
        return _jsx("p", { className: "py-6 text-center text-xs text-muted", children: t("corp.history.empty") });
    return (_jsx("ol", { className: "relative space-y-4 border-l border-border pl-5", children: items.map((h) => {
            const meta = ACTION_META[h.action] ?? ACTION_META.update;
            const def = schema.kinds.find((k) => k.kind === h.kind);
            return (_jsxs("li", { className: "relative", children: [_jsx("span", { className: cn("absolute top-0 -left-[31px] flex size-5 items-center justify-center rounded-full ring-4 ring-bg", meta.tone), children: meta.icon }), _jsxs("div", { className: "flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs", children: [_jsx(Avatar, { name: h.byName || h.byEmail, seed: h.by, size: "sm" }), _jsx("span", { className: "font-semibold", children: h.byName || h.byEmail }), _jsx("span", { className: "text-muted", children: actionLabel(h.action) }), showRecord && def && (_jsxs(_Fragment, { children: [_jsx("span", { className: "text-muted", children: "\u00B7" }), _jsx(Badge, { tone: "neutral", children: kindSingular(def) }), _jsx("button", { type: "button", disabled: !onOpen || h.action === "archive", className: "font-medium text-accent enabled:hover:underline disabled:text-text", onClick: () => onOpen?.(h.kind, h.recordId), children: h.recordTitle })] })), _jsx("span", { className: "ml-auto text-muted", title: dateTime(h.at ? new Date(h.at) : null), children: ago(h.at ? new Date(h.at) : null) })] }), h.file && _jsxs("p", { className: "mt-1 text-xs text-muted", children: ["\uD83D\uDCCE ", h.file.name] }), h.reason && h.reason !== "recurrence" && _jsxs("p", { className: "mt-1 text-xs text-muted", children: ["\u201C", h.reason, "\u201D"] }), h.reason === "recurrence" && _jsx("p", { className: "mt-1 text-xs text-muted", children: t("corp.history.recurrence") }), h.changes?.length > 0 && def && (_jsx("div", { className: "mt-2 overflow-hidden rounded-lg border border-border", children: _jsx("table", { className: "w-full text-xs", children: _jsx("tbody", { className: "divide-y divide-border", children: h.changes.map((c) => {
                                    const f = def.fields.find((x) => x.key === c.field);
                                    if (!f)
                                        return null;
                                    return (_jsxs("tr", { children: [_jsx("td", { className: "w-1/3 bg-surface-2/50 px-2.5 py-1.5 font-medium", children: fieldLabel(f) }), h.action === "update" && (_jsx("td", { className: "px-2.5 py-1.5 text-muted line-through decoration-rose-400/60", children: _jsx(Clip, { children: plainValue(f, c.from) || "—" }) })), _jsx("td", { className: "px-2.5 py-1.5", children: _jsx(Clip, { children: plainValue(f, c.to) || "—" }) })] }, c.field));
                                }) }) }) }))] }, h.id));
        }) }));
}
const Clip = ({ children }) => (_jsx("span", { className: "line-clamp-3 break-words whitespace-pre-wrap", title: children.length > 120 ? children : undefined, children: f(children) }));
const f = (s) => (s.length > 400 ? s.slice(0, 400) + "…" : s);
export const fileSize = (n) => (n >= 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(n / 1024))} KB`);
