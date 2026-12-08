import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { AlertTriangle, BellOff, BellRing, Briefcase, Building2, CheckCircle2, Download, FlaskConical, Globe2, Hash, Inbox, MapPin, Megaphone, Phone, Search, Send, ShieldCheck, Smartphone, Tags, UserRound, Users, XCircle, } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { watchBroadcast, } from "@/api/notifications";
import { DataTable, ErrorState, PageHeader } from "@/components/ui/data";
import { CountUp, rise } from "@/components/ui/motion";
import { ConfirmDialog, Drawer } from "@/components/ui/overlay";
import { Avatar, Badge, Button, Card, CardHeader, EmptyState, Input, Label, Segmented, Select, Skeleton, Spinner, Textarea, Toggle, } from "@/components/ui/primitives";
import { roleLabel } from "@/components/ui/status";
import { useProject } from "@/context/project";
import { useAudienceEstimate, useBroadcasts, useCategories, useNotificationSettings, useRecipients, useSendBroadcast, useUpdateNotificationSettings, } from "@/hooks/queries";
import { LANGUAGES, t, useLang } from "@/i18n";
import { errorMessage } from "@/lib/firebase";
import { ago, dateTime, num } from "@/lib/format";
import { enablePush, pushState } from "@/lib/push";
import { cn, downloadCsv } from "@/lib/utils";
// ── Shared bits ──────────────────────────────────────────────────────
const TITLE_MAX = 80;
const BODY_MAX = 500;
const parsePhones = (raw) => [
    ...new Set(raw
        .split(/[\s,;]+/)
        .map((p) => p.replace(/\D/g, "").slice(-10))
        .filter((p) => p.length === 10)),
];
/** Status = state → reserved status rang + icon + label (rang ekta kadhich nahi). */
const DELIVERY = {
    sent: { tone: "green", bar: "bg-emerald-500", icon: CheckCircle2, label: "notif.delivery.sent" },
    partial: { tone: "amber", bar: "bg-amber-500", icon: AlertTriangle, label: "notif.delivery.partial" },
    noToken: { tone: "neutral", bar: "bg-slate-400 dark:bg-slate-500", icon: Inbox, label: "notif.delivery.noToken" },
    failed: { tone: "red", bar: "bg-rose-500", icon: XCircle, label: "notif.delivery.failed" },
    error: { tone: "red", bar: "bg-rose-700", icon: XCircle, label: "notif.delivery.error" },
};
const DELIVERY_ORDER = ["sent", "partial", "noToken", "failed", "error"];
function DeliveryBadge({ status }) {
    const d = DELIVERY[status];
    return (_jsxs(Badge, { tone: d.tone, children: [_jsx(d.icon, { className: "size-3" }), t(d.label)] }));
}
/** Ekach stacked bar — pratyek segment madhe 2px gap, khali legend. */
function DeliveryBar({ stats, live, className }) {
    const total = Math.max(1, stats.targeted);
    return (_jsx("div", { className: cn("flex h-2.5 gap-0.5 overflow-hidden rounded-full bg-surface-2", className), children: DELIVERY_ORDER.map((k) => stats[k] > 0 ? (_jsx("div", { title: `${t(DELIVERY[k].label)}: ${num(stats[k])}`, className: cn("h-full transition-[width] duration-700 ease-out first:rounded-l-full last:rounded-r-full", DELIVERY[k].bar, live && "progress-stripes"), style: { width: `${(stats[k] / total) * 100}%` } }, k)) : null) }));
}
const pushReach = (s) => (s.targeted ? Math.round(((s.sent + s.partial) / s.targeted) * 100) : 0);
function audienceSummary(a, adminUid) {
    if (a.uids?.length)
        return a.uids.length === 1 && a.uids[0] === adminUid ? t("notif.audienceSummary.self") : `${a.uids.length}`;
    if (a.phones?.length)
        return t("notif.audienceSummary.phones", { n: a.phones.length });
    const plural = { customer: "role.customers", worker: "role.workers", business: "role.businesses" };
    const who = a.roles?.length ? a.roles.map((r) => t(plural[r])).join(" + ") : t("notif.audienceSummary.all");
    if (a.skill)
        return t("notif.audienceSummary.skill", { who, skill: a.skill });
    if (a.city)
        return t("notif.audienceSummary.city", { who, city: a.city });
    return who;
}
const TYPE_META = {
    announcement: { tone: "accent", icon: Megaphone, label: "notif.type.announcement" },
    newTask: { tone: "blue", icon: Briefcase, label: "notif.type.newTask" },
    test: { tone: "neutral", icon: FlaskConical, label: "notif.type.test" },
};
function TypeBadge({ type }) {
    const m = TYPE_META[type] ?? TYPE_META.announcement;
    return (_jsxs(Badge, { tone: m.tone, children: [_jsx(m.icon, { className: "size-3" }), t(m.label)] }));
}
function StatusPill({ b }) {
    if (b.status === "done")
        return null;
    const tone = b.status === "failed" ? "red" : "amber";
    return (_jsx(Badge, { tone: tone, dot: true, children: t(`notif.status.${b.status}`) }));
}
/** Broadcast doc live (pathavtana stats chadhtat). */
function useLiveBroadcast(initial) {
    const { project } = useProject();
    const [live, setLive] = useState(initial);
    useEffect(() => {
        setLive(initial);
        if (!initial)
            return;
        return watchBroadcast(project, initial.id, setLive);
    }, [project, initial]);
    return live;
}
// ── Page ─────────────────────────────────────────────────────────────
export function Notifications() {
    const [params, setParams] = useSearchParams();
    const tab = params.get("tab") || "compose";
    const [report, setReport] = useState(null);
    const setTab = (v) => {
        const next = new URLSearchParams(params);
        next.set("tab", v);
        setParams(next, { replace: true });
    };
    return (_jsxs(_Fragment, { children: [_jsx(PageHeader, { title: t("notif.title"), description: t("notif.subtitle"), actions: _jsx(Segmented, { value: tab, onChange: setTab, options: [
                        { value: "compose", label: t("notif.tab.compose") },
                        { value: "history", label: t("notif.tab.history") },
                        { value: "auto", label: t("notif.tab.auto") },
                    ] }) }), _jsxs("div", { className: "animate-rise", children: [tab === "compose" && _jsx(Compose, { onReport: setReport }), tab === "history" && _jsx(History, { onOpen: setReport }), tab === "auto" && _jsx(Automatic, {})] }, tab), _jsx(ReportDrawer, { broadcast: report, onClose: () => setReport(null) })] }));
}
const AUDIENCES = [
    { kind: "all", icon: Globe2, label: () => t("notif.aud.all"), hint: "notif.aud.allHint" },
    { kind: "customer", icon: UserRound, label: () => t("role.customers"), hint: "notif.aud.customersHint" },
    { kind: "worker", icon: Briefcase, label: () => t("role.workers"), hint: "notif.aud.workersHint" },
    { kind: "business", icon: Building2, label: () => t("role.businesses"), hint: "notif.aud.businessesHint" },
    { kind: "skill", icon: Tags, label: () => t("notif.aud.skill"), hint: "notif.aud.skillHint" },
    { kind: "city", icon: MapPin, label: () => t("notif.aud.city"), hint: "notif.aud.cityHint" },
    { kind: "phones", icon: Phone, label: () => t("notif.aud.phones"), hint: "notif.aud.phonesHint" },
];
function Compose({ onReport }) {
    const { project, admin } = useProject();
    const [uiLang] = useLang();
    const [editLang, setEditLang] = useState(uiLang);
    const [text, setText] = useState({
        en: { title: "", body: "" },
        hi: { title: "", body: "" },
        mr: { title: "", body: "" },
        gu: { title: "", body: "" },
    });
    const [kind, setKind] = useState("all");
    const [skill, setSkill] = useState("");
    const [city, setCity] = useState("");
    const [phonesRaw, setPhonesRaw] = useState("");
    const [confirm, setConfirm] = useState(false);
    const [sentId, setSentId] = useState(null);
    const categories = useCategories();
    const send = useSendBroadcast();
    const phones = useMemo(() => parsePhones(phonesRaw), [phonesRaw]);
    const audience = useMemo(() => {
        switch (kind) {
            case "customer":
            case "worker":
            case "business":
                return { roles: [kind] };
            case "skill":
                return { roles: ["worker", "business"], skill: skill || null };
            case "city":
                return { city: city.trim() || null };
            case "phones":
                return { phones };
            default:
                return {};
        }
    }, [kind, skill, city, phones]);
    const audienceReady = (kind !== "skill" || !!skill) && (kind !== "city" || !!city.trim()) && (kind !== "phones" || phones.length > 0);
    const estimate = useAudienceEstimate(audience);
    const filled = (l) => text[l].title.trim().length >= 2 && text[l].body.trim().length >= 2;
    const payload = Object.fromEntries(LANGUAGES.filter((l) => filled(l.code)).map((l) => [l.code, { title: text[l.code].title.trim(), body: text[l.code].body.trim() }]));
    const hasText = Object.keys(payload).length > 0;
    const preview = filled(editLang) ? text[editLang] : (payload.en ?? Object.values(payload)[0]);
    const set = (field, v) => setText((s) => ({ ...s, [editLang]: { ...s[editLang], [field]: v } }));
    const doSend = (test) => {
        if (!hasText)
            return toast.error(t("notif.send.needText"));
        if (!test && !audienceReady)
            return toast.error(t("notif.send.needAudience"));
        send.mutate({ text: payload, audience, test }, {
            onSuccess: (r) => {
                setConfirm(false);
                if (!test)
                    setSentId(r.id);
            },
        });
    };
    const audienceText = audienceSummary(audience, admin.uid);
    return (_jsxs("div", { className: "grid gap-4 lg:grid-cols-[1fr_340px]", children: [_jsxs("div", { className: "space-y-4", children: [_jsxs(Card, { className: "animate-rise", style: rise(0), children: [_jsx(CardHeader, { title: t("notif.compose.message"), subtitle: t("notif.compose.messageHint"), action: _jsx("div", { className: "inline-flex rounded-lg bg-surface-2 p-0.5", children: LANGUAGES.map((l) => (_jsxs("button", { onClick: () => setEditLang(l.code), title: l.label, className: cn("relative rounded-md px-2.5 py-1.5 text-xs font-medium transition", editLang === l.code ? "bg-surface text-text shadow-card" : "text-muted hover:text-text"), children: [l.short, filled(l.code) && _jsx("span", { className: "absolute top-1 right-1 size-1.5 rounded-full bg-emerald-500" })] }, l.code))) }) }), _jsxs("div", { className: "space-y-3 px-5 pb-5", children: [_jsxs("div", { children: [_jsx(Label, { hint: `${text[editLang].title.length}/${TITLE_MAX}`, children: t("notif.compose.titleLabel") }), _jsx(Input, { value: text[editLang].title, maxLength: TITLE_MAX, lang: editLang, placeholder: t("notif.compose.titlePh"), onChange: (e) => set("title", e.target.value) })] }), _jsxs("div", { children: [_jsx(Label, { hint: `${text[editLang].body.length}/${BODY_MAX}`, children: t("notif.compose.bodyLabel") }), _jsx(Textarea, { value: text[editLang].body, maxLength: BODY_MAX, lang: editLang, rows: 4, placeholder: t("notif.compose.bodyPh"), onChange: (e) => set("body", e.target.value) })] }), editLang !== "en" && filled("en") && !filled(editLang) && (_jsx("button", { onClick: () => setText((s) => ({ ...s, [editLang]: { ...s.en } })), className: "text-xs text-accent hover:underline", children: t("notif.compose.copyEn") }))] })] }), _jsxs(Card, { className: "animate-rise", style: rise(1), children: [_jsx(CardHeader, { title: t("notif.compose.audience"), action: _jsx("span", { className: "text-xs font-medium text-muted tabular", children: estimate.isFetching ? (_jsx(Spinner, { className: "size-4" })) : estimate.data != null ? (t("notif.aud.estimate", { n: num(estimate.data) })) : (t("notif.aud.estimateLater")) }) }), _jsxs("div", { className: "px-5 pb-5", children: [_jsx("div", { className: "grid grid-cols-2 gap-2 sm:grid-cols-4", children: AUDIENCES.map((a, i) => (_jsxs("button", { onClick: () => setKind(a.kind), style: rise(i), className: cn("animate-rise flex flex-col items-start gap-1.5 rounded-xl border p-3 text-left transition hover:-translate-y-0.5", kind === a.kind
                                                ? "border-accent bg-accent/8 ring-3 ring-[var(--ring)]"
                                                : "border-border hover:border-accent/40 hover:bg-surface-2/60"), children: [_jsx(a.icon, { className: cn("size-4", kind === a.kind ? "text-accent" : "text-muted") }), _jsx("span", { className: "text-sm font-medium", children: a.label() }), _jsx("span", { className: "text-[11px] leading-snug text-muted", children: t(a.hint) })] }, a.kind))) }), kind === "skill" && (_jsx("div", { className: "animate-rise mt-3", children: _jsxs(Select, { value: skill, onChange: (e) => setSkill(e.target.value), children: [_jsx("option", { value: "", children: t("notif.aud.pickCategory") }), categories.data?.map((c) => (_jsx("option", { value: c.name, children: c.name }, c.id)))] }) })), kind === "city" && (_jsx("div", { className: "animate-rise mt-3", children: _jsx(Input, { icon: _jsx(MapPin, { className: "size-4" }), value: city, placeholder: t("notif.aud.cityPh"), onChange: (e) => setCity(e.target.value) }) })), kind === "phones" && (_jsxs("div", { className: "animate-rise mt-3", children: [_jsx(Label, { hint: t("notif.aud.phonesCount", { n: phones.length }), children: t("notif.aud.phones") }), _jsx(Textarea, { value: phonesRaw, rows: 3, placeholder: t("notif.aud.phonesPh"), onChange: (e) => setPhonesRaw(e.target.value) })] }))] })] }), _jsxs("div", { className: "flex flex-wrap items-center justify-end gap-2", children: [_jsx(Button, { icon: _jsx(FlaskConical, { className: "size-4" }), loading: send.isPending && send.variables?.test, onClick: () => doSend(true), children: t("notif.send.test") }), _jsx(Button, { variant: "primary", icon: _jsx(Send, { className: "size-4" }), disabled: !hasText || !audienceReady, onClick: () => setConfirm(true), children: t("notif.send.go") })] }), sentId && _jsx(SendProgress, { id: sentId, estimate: estimate.data ?? null, onReport: onReport })] }), _jsx("div", { className: "space-y-4", children: _jsx(PhonePreview, { title: preview?.title, body: preview?.body, lang: editLang, appName: project.name }) }), _jsx(ConfirmDialog, { open: confirm, onClose: () => setConfirm(false), onConfirm: () => doSend(false), title: t("notif.send.confirmTitle"), description: t("notif.send.confirmBody", { audience: audienceText }), confirmLabel: t("act.send"), loading: send.isPending })] }));
}
/** Phone lock-screen sarkha preview — admin la "user la kasa disel" kalte. */
function PhonePreview({ title, body, lang, appName }) {
    const time = new Intl.DateTimeFormat(`${lang}-IN-u-nu-latn`, { hour: "numeric", minute: "2-digit" }).format(new Date());
    return (_jsxs(Card, { className: "animate-rise overflow-hidden lg:sticky lg:top-20", style: rise(1), children: [_jsx(CardHeader, { title: t("notif.preview") }), _jsx("div", { className: "px-5 pb-6", children: _jsxs("div", { className: "mx-auto w-full max-w-[260px] rounded-[2.2rem] border-[6px] border-text/85 bg-gradient-to-b from-indigo-500 via-violet-500 to-fuchsia-500 p-3 shadow-pop", children: [_jsx("div", { className: "mx-auto mb-6 h-4 w-20 rounded-full bg-black/70" }), _jsx("p", { className: "text-center text-4xl font-light text-white tabular", children: time }), _jsxs("div", { className: "animate-pop mt-8 mb-24 rounded-2xl bg-white/85 p-3 text-slate-900 shadow-lg backdrop-blur", children: [_jsxs("div", { className: "mb-1 flex items-center gap-1.5 text-[10px] font-medium text-slate-500 uppercase", children: [_jsx("span", { className: "flex size-4 items-center justify-center rounded bg-indigo-600 text-[8px] font-bold text-white", children: appName.slice(0, 1) }), appName, _jsx("span", { className: "ml-auto normal-case", children: t("notif.preview.now") })] }), _jsx("p", { lang: lang, className: "text-[13px] font-semibold leading-snug break-words", children: title || t("notif.preview.emptyTitle") }), _jsx("p", { lang: lang, className: "mt-0.5 line-clamp-4 text-xs leading-snug break-words text-slate-700", children: body || t("notif.preview.emptyBody") })] }, `${title}|${body}`)] }) })] }));
}
function SendProgress({ id, estimate, onReport }) {
    const { project } = useProject();
    const [b, setB] = useState(null);
    useEffect(() => watchBroadcast(project, id, setB), [project, id]);
    const done = b?.status === "done";
    const sending = !b || b.status === "queued" || b.status === "sending";
    return (_jsxs(Card, { className: "animate-pop overflow-hidden", children: [_jsxs("div", { className: "flex items-center gap-3 px-5 pt-4", children: [_jsx("span", { className: cn("flex size-9 items-center justify-center rounded-xl", done ? "bg-emerald-500/10 text-emerald-600" : "bg-accent/10 text-accent"), children: done ? _jsx(CheckCircle2, { className: "size-5" }) : _jsx(Send, { className: "size-4 animate-pulse" }) }), _jsxs("div", { className: "min-w-0 flex-1", children: [_jsx("p", { className: "text-sm font-semibold", children: t(done ? "notif.progress.done" : "notif.progress.title") }), _jsx("p", { className: "truncate text-xs text-muted", children: b?.title })] }), b && done && (_jsx(Button, { size: "sm", onClick: () => onReport(b), children: t("notif.report.open") }))] }), _jsxs("div", { className: "px-5 pt-3 pb-4", children: [b && b.stats.targeted > 0 ? (_jsx(DeliveryBar, { stats: b.stats, live: sending })) : (_jsx("div", { className: "progress-stripes h-2.5 rounded-full bg-accent/60", style: { width: estimate ? "8%" : "100%" } })), b && _jsx(StatTiles, { stats: b.stats, compact: true }), b?.status === "failed" && _jsx("p", { className: "mt-2 text-xs text-rose-600", children: t("notif.report.failure", { msg: b.failure ?? "" }) })] })] }));
}
function StatTiles({ stats, compact }) {
    const tiles = [
        { label: t("notif.stat.targeted"), value: stats.targeted, icon: Users, cls: "text-text" },
        { label: t("notif.stat.pushed"), value: stats.sent + stats.partial, icon: Smartphone, cls: "text-emerald-600 dark:text-emerald-400" },
        { label: t("notif.stat.inboxOnly"), value: stats.noToken, icon: Inbox, cls: "text-muted" },
        { label: t("notif.stat.failed"), value: stats.failed + stats.error, icon: XCircle, cls: "text-rose-600 dark:text-rose-400" },
    ];
    return (_jsx("div", { className: cn("mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4", compact && "text-xs"), children: tiles.map((x, i) => (_jsxs("div", { className: "animate-rise rounded-xl bg-surface-2/60 p-2.5", style: rise(i), children: [_jsxs("p", { className: "flex items-center gap-1 text-[11px] text-muted", children: [_jsx(x.icon, { className: "size-3" }), x.label] }), _jsx("p", { className: cn("text-lg font-semibold tabular", x.cls), children: _jsx(CountUp, { value: x.value, format: num }) })] }, x.label))) }));
}
// ── History ──────────────────────────────────────────────────────────
function History({ onOpen }) {
    const { admin } = useProject();
    const [type, setType] = useState("all");
    const { data, isLoading, error, refetch } = useBroadcasts(type === "all" ? undefined : type);
    if (error)
        return _jsx(ErrorState, { error: error, onRetry: refetch });
    const columns = [
        {
            key: "msg",
            header: t("notif.history.col.message"),
            cell: (b) => (_jsxs("div", { className: "min-w-0 max-w-md", children: [_jsxs("div", { className: "mb-1 flex flex-wrap items-center gap-1.5", children: [_jsx(TypeBadge, { type: b.type }), _jsx(StatusPill, { b: b })] }), _jsx("p", { className: "truncate font-medium", children: b.title }), _jsx("p", { className: "truncate text-xs text-muted", children: b.body })] })),
        },
        {
            key: "aud",
            header: t("notif.history.col.audience"),
            hideSm: true,
            cell: (b) => _jsx("span", { className: "text-xs text-muted", children: audienceSummary(b.audience, admin.uid) }),
        },
        {
            key: "reach",
            header: t("notif.history.col.reach"),
            cell: (b) => (_jsxs("div", { className: "w-40", children: [_jsxs("div", { className: "mb-1 flex items-baseline justify-between text-xs", children: [_jsx("span", { className: "font-semibold tabular", children: num(b.stats.targeted) }), _jsxs("span", { className: "text-muted tabular", children: [t("notif.stat.rate"), " ", pushReach(b.stats), "%"] })] }), _jsx(DeliveryBar, { stats: b.stats, live: b.status === "sending" })] })),
        },
        {
            key: "at",
            header: t("notif.history.col.sent"),
            hideSm: true,
            cell: (b) => (_jsx("span", { className: "text-xs whitespace-nowrap text-muted", title: dateTime(b.createdAt), children: ago(b.createdAt) })),
        },
    ];
    return (_jsxs("div", { className: "space-y-3", children: [_jsx(Segmented, { value: type, onChange: setType, options: [
                    { value: "all", label: t("word.all") },
                    { value: "announcement", label: t("notif.type.announcement") },
                    { value: "newTask", label: t("notif.type.newTask") },
                    { value: "test", label: t("notif.type.test") },
                ] }), _jsx(DataTable, { columns: columns, rows: data ?? [], rowKey: (b) => b.id, loading: isLoading, onRowClick: onOpen, empty: _jsx(EmptyState, { icon: _jsx(Megaphone, { className: "size-5" }), title: t("notif.history.empty"), description: t("notif.history.emptyHint") }) })] }));
}
function ReportDrawer({ broadcast, onClose }) {
    const live = useLiveBroadcast(broadcast);
    const [filter, setFilter] = useState("all");
    const [q, setQ] = useState("");
    const { admin } = useProject();
    const recipients = useRecipients(live?.id ?? null);
    useEffect(() => {
        setFilter("all");
        setQ("");
    }, [broadcast?.id]);
    // Pathavne chalu asel tar list pan taji.
    const { refetch } = recipients;
    useEffect(() => {
        if (live?.status === "sending" || live?.status === "done")
            refetch();
    }, [live?.status, live?.stats.targeted, refetch]);
    const rows = (recipients.data ?? []).filter((r) => (filter === "all" || r.status === filter) &&
        (!q || r.name.toLowerCase().includes(q.toLowerCase()) || r.phone.includes(q.replace(/\D/g, ""))));
    const counts = (recipients.data ?? []).reduce((m, r) => ((m[r.status] = (m[r.status] ?? 0) + 1), m), {});
    const exportCsv = () => downloadCsv(`notification-${live?.id}.csv`, (recipients.data ?? []).map((r) => ({
        name: r.name,
        phone: r.phone,
        roles: r.roles.join(" "),
        language: r.language,
        status: r.status,
        devices: r.devices,
        delivered: r.delivered,
        error: r.error ?? "",
    })));
    return (_jsx(Drawer, { open: !!broadcast, onClose: onClose, width: "max-w-2xl", title: t("notif.report.title"), subtitle: live ? `${dateTime(live.createdAt)} · ${audienceSummary(live.audience, admin.uid)}` : undefined, actions: _jsx(Button, { size: "sm", variant: "ghost", icon: _jsx(Download, { className: "size-3.5" }), onClick: exportCsv, disabled: !recipients.data?.length, children: t("act.exportCsv") }), children: !live ? (_jsx(Skeleton, { className: "h-40" })) : (_jsxs("div", { className: "space-y-5", children: [_jsxs("div", { className: "rounded-xl border border-border p-4", children: [_jsxs("div", { className: "mb-2 flex flex-wrap items-center gap-1.5", children: [_jsx(TypeBadge, { type: live.type }), _jsx(StatusPill, { b: live })] }), _jsx("p", { className: "font-semibold", children: live.title }), _jsx("p", { className: "mt-0.5 text-sm text-muted", children: live.body })] }), _jsxs("div", { children: [_jsx(DeliveryBar, { stats: live.stats, live: live.status === "sending" }), _jsx(StatTiles, { stats: live.stats }), _jsxs("p", { className: "mt-3 flex gap-2 text-xs leading-relaxed text-muted", children: [_jsx(ShieldCheck, { className: "mt-0.5 size-3.5 shrink-0" }), t("notif.delivery.explain")] }), live.status === "failed" && (_jsx("p", { className: "mt-2 text-xs text-rose-600", children: t("notif.report.failure", { msg: live.failure ?? "" }) }))] }), _jsxs("div", { children: [_jsx("p", { className: "mb-2 text-sm font-semibold", children: t("notif.report.who") }), _jsxs("div", { className: "mb-3 flex flex-col gap-2 sm:flex-row sm:items-center", children: [_jsx(Segmented, { value: filter, onChange: setFilter, options: [
                                        { value: "all", label: t("word.all"), count: recipients.data?.length },
                                        ...DELIVERY_ORDER.filter((k) => counts[k]).map((k) => ({ value: k, label: t(DELIVERY[k].label), count: counts[k] })),
                                    ] }), _jsx("div", { className: "sm:ml-auto sm:w-56", children: _jsx(Input, { icon: _jsx(Search, { className: "size-4" }), value: q, placeholder: t("notif.report.searchPh"), onChange: (e) => setQ(e.target.value) }) })] }), recipients.isLoading ? (_jsx(Skeleton, { className: "h-40" })) : rows.length === 0 ? (_jsx(EmptyState, { icon: _jsx(Users, { className: "size-5" }), title: t("notif.report.empty"), className: "py-8" })) : (_jsx("ul", { className: "divide-y divide-border rounded-xl border border-border", children: rows.slice(0, 300).map((r, i) => (_jsxs("li", { className: "animate-rise flex items-center gap-3 px-3 py-2.5", style: rise(Math.min(i, 10)), children: [_jsx(Avatar, { name: r.name || "?", seed: r.id, size: "sm" }), _jsxs("div", { className: "min-w-0 flex-1", children: [_jsx("p", { className: "truncate text-sm font-medium", children: r.name || t("word.unnamed") }), _jsxs("p", { className: "truncate text-[11px] text-muted tabular", children: [r.phone ? `+91 ${r.phone}` : r.id, " \u00B7 ", r.roles.filter((x) => x !== "admin").map(roleLabel).join(", "), " \u00B7 ", r.language.toUpperCase()] })] }), _jsxs("div", { className: "flex flex-col items-end gap-0.5", children: [_jsx(DeliveryBadge, { status: r.status }), r.devices > 0 && _jsx("span", { className: "text-[10px] text-muted", children: t("notif.report.devices", { n: `${r.delivered}/${r.devices}` }) })] })] }, r.id))) }))] })] })) }));
}
// ── Automatic ────────────────────────────────────────────────────────
const NEW_TASK_OPTIONS = [
    { value: "skilled", icon: Tags, label: "notif.auto.skilled", hint: "notif.auto.skilledHint" },
    { value: "city", icon: MapPin, label: "notif.auto.city", hint: "notif.auto.cityHint" },
    { value: "partners", icon: Briefcase, label: "notif.auto.partners", hint: "notif.auto.partnersHint" },
    { value: "all", icon: Globe2, label: "notif.auto.everyone", hint: "notif.auto.everyoneHint" },
    { value: "none", icon: BellOff, label: "notif.auto.none", hint: "notif.auto.noneHint" },
];
function Automatic() {
    const { data, isLoading, error, refetch } = useNotificationSettings();
    const save = useUpdateNotificationSettings();
    if (error)
        return _jsx(ErrorState, { error: error, onRetry: refetch });
    return (_jsxs("div", { className: "grid gap-4 lg:grid-cols-[1fr_380px]", children: [_jsxs(Card, { className: "animate-rise", style: rise(0), children: [_jsx(CardHeader, { title: t("notif.auto.newTask"), subtitle: t("notif.auto.newTaskHint") }), _jsx("div", { className: "space-y-2 px-5 pb-5", children: isLoading || !data
                            ? Array.from({ length: 5 }).map((_, i) => _jsx(Skeleton, { className: "h-14" }, i))
                            : NEW_TASK_OPTIONS.map((o, i) => {
                                const active = data.newTaskAudience === o.value;
                                return (_jsxs("button", { style: rise(i), disabled: save.isPending, onClick: () => !active && save.mutate({ newTaskAudience: o.value }), className: cn("animate-rise flex w-full items-center gap-3 rounded-xl border p-3 text-left transition", active ? "border-accent bg-accent/8 ring-3 ring-[var(--ring)]" : "border-border hover:border-accent/40 hover:bg-surface-2/60"), children: [_jsx("span", { className: cn("flex size-9 items-center justify-center rounded-lg", active ? "bg-accent text-accent-fg" : "bg-surface-2 text-muted"), children: _jsx(o.icon, { className: "size-4" }) }), _jsxs("span", { className: "min-w-0 flex-1", children: [_jsx("span", { className: "block text-sm font-medium", children: t(o.label) }), _jsx("span", { className: "block text-xs text-muted", children: t(o.hint) })] }), _jsx("span", { className: cn("flex size-5 items-center justify-center rounded-full border-2 transition", active ? "border-accent" : "border-border"), children: active && _jsx("span", { className: "animate-pop size-2.5 rounded-full bg-accent" }) })] }, o.value));
                            }) })] }), _jsxs("div", { className: "space-y-4", children: [_jsxs(Card, { className: "animate-rise", style: rise(1), children: [_jsx(CardHeader, { title: t("notif.auto.admin"), subtitle: t("notif.auto.adminHint") }), _jsx("div", { className: "divide-y divide-border px-5 pb-3", children: [
                                    { key: "adminOnNewUser", label: "notif.auto.onNewUser", hint: "notif.auto.onNewUserHint", icon: UserRound },
                                    { key: "adminOnNewTask", label: "notif.auto.onNewTask", hint: "notif.auto.onNewTaskHint", icon: Hash },
                                ].map((row) => (_jsxs("div", { className: "flex items-center gap-3 py-3", children: [_jsx(row.icon, { className: "size-4 text-muted" }), _jsxs("div", { className: "min-w-0 flex-1", children: [_jsx("p", { className: "text-sm font-medium", children: t(row.label) }), _jsx("p", { className: "text-xs text-muted", children: t(row.hint) })] }), isLoading || !data ? (_jsx(Skeleton, { className: "h-6 w-11 rounded-full" })) : (_jsx(Toggle, { checked: data[row.key], disabled: save.isPending, onChange: (v) => save.mutate({ [row.key]: v }) }))] }, row.key))) })] }), _jsx(PushCard, {})] })] }));
}
function PushCard() {
    const { project } = useProject();
    const [state, setState] = useState(null);
    const [busy, setBusy] = useState(false);
    useEffect(() => {
        pushState(project).then(setState);
    }, [project]);
    const enable = async () => {
        setBusy(true);
        try {
            const s = await enablePush(project);
            setState(s);
            if (s === "granted")
                toast.success(t("push.enabled"));
        }
        catch (e) {
            toast.error(errorMessage(e));
        }
        finally {
            setBusy(false);
        }
    };
    let body;
    if (state === null)
        body = _jsx(Skeleton, { className: "h-9 w-32" });
    else if (state === "granted")
        body = (_jsxs("p", { className: "flex items-center gap-2 text-sm font-medium text-emerald-600 dark:text-emerald-400", children: [_jsx(CheckCircle2, { className: "size-4" }), t("push.on")] }));
    else if (state === "unsupported")
        body = _jsx("p", { className: "text-xs text-muted", children: t("push.unsupported") });
    else if (state === "noVapid")
        body = (_jsx("p", { className: "text-xs leading-relaxed text-muted", children: t("push.noVapid", { env: `VITE_${project.id.toUpperCase()}_VAPID_KEY` }) }));
    else if (state === "denied")
        body = _jsx("p", { className: "text-xs leading-relaxed text-rose-600", children: t("push.denied") });
    else
        body = (_jsx(Button, { variant: "primary", icon: _jsx(BellRing, { className: "size-4" }), loading: busy, onClick: enable, children: t("push.enable") }));
    return (_jsxs(Card, { className: "animate-rise", style: rise(2), children: [_jsx(CardHeader, { title: t("push.title"), subtitle: t("push.desc") }), _jsx("div", { className: "px-5 pb-5", children: body })] }));
}
