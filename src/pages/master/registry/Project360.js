import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { AlertTriangle, ArrowLeft, ExternalLink } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import { dayDate, shortDate, TYPE_LABEL, useRegProject } from "@/api/registry";
import { ErrorState } from "@/components/ui/data";
import { Badge, Card, CardHeader, EmptyState, KV, Skeleton } from "@/components/ui/primitives";
import { ago, DataBadge, Platforms } from "./shared";
const ORDER = ["gcpProject", "firebaseApp", "hostingSite", "database", "repo", "playApp", "iosApp", "domain"];
/** Resource cha mukhya tapshil — fakt provider ne dilele fields. */
function detail(r) {
    const m = r.metadata;
    switch (r.type) {
        case "gcpProject":
            return [m.projectId, m.billingEnabled === true ? "billing on" : m.billingEnabled === false ? "billing off" : null, Array.isArray(m.functions) ? `${m.functions.length} functions` : null].filter(Boolean).join(" · ");
        case "firebaseApp":
            return [m.platform, m.packageName ?? m.bundleId ?? m.appId].filter(Boolean).join(" · ");
        case "hostingSite":
            return [m.defaultUrl, m.lastRelease?.time ? `released ${ago(m.lastRelease.time)}` : null].filter(Boolean).join(" · ");
        case "database":
            return [m.kind, m.location, m.edition ?? m.tier].filter(Boolean).join(" · ");
        case "repo":
            return [m.visibility, m.defaultBranch, m.lastCommit?.date ? `commit ${ago(m.lastCommit.date)}` : null, typeof m.openPrs === "number" ? `${m.openPrs} open PRs` : null, m.lastRun ? `CI ${m.lastRun.conclusion ?? m.lastRun.status}` : null].filter(Boolean).join(" · ");
        case "playApp":
            return m.live ? `Live ${m.liveVersion ?? ""}` : "Not live";
        case "iosApp":
            return [m.bundleId, m.stage, m.version].filter(Boolean).join(" · ");
        case "domain":
            return m.status ?? "";
        default:
            return "";
    }
}
/** PR-19 — ekach project che sagle: cloud, apps, code, deploys, stores, domains, history. */
export function RegistryProject() {
    const { id } = useParams();
    const { data, isLoading, error, refetch } = useRegProject(id);
    if (error)
        return _jsx(ErrorState, { error: error, onRetry: () => refetch() });
    if (isLoading || !data)
        return _jsx(Skeleton, { className: "h-96" });
    const { project: p, resources, deployments, domains, activities } = data;
    const groups = ORDER.map((t) => [t, resources.filter((r) => r.type === t)]).filter(([, rs]) => rs.length);
    return (_jsxs(_Fragment, { children: [_jsxs(Link, { to: "/registry/projects", className: "mb-3 inline-flex items-center gap-1 text-xs text-muted hover:text-text", children: [_jsx(ArrowLeft, { className: "size-3.5" }), " All projects"] }), _jsxs("div", { className: "mb-5 flex flex-wrap items-end justify-between gap-3", children: [_jsxs("div", { children: [_jsx("h1", { className: "text-xl font-semibold tracking-tight", children: p.name }), _jsx("p", { className: "mt-1 text-sm text-muted", children: p.tagline || p.id })] }), _jsxs("div", { className: "flex items-center gap-3", children: [_jsx(Platforms, { p: p.platforms }), _jsx(DataBadge, { status: p.syncStatus ?? "notAvailable", at: p.lastSync })] })] }), p.warnings.length > 0 && (_jsx(Card, { className: "mb-4 border-amber-500/40 p-4", children: p.warnings.map((w) => (_jsxs("p", { className: "flex items-start gap-2 text-sm text-amber-700 dark:text-amber-400", children: [_jsx(AlertTriangle, { className: "mt-0.5 size-4 shrink-0" }), " ", w] }, w))) })), _jsxs("div", { className: "grid gap-4 lg:grid-cols-3", children: [_jsx(Card, { className: "p-5", children: _jsxs("div", { className: "space-y-3 text-sm", children: [_jsx(KV, { label: "Firebase project", children: p.firebaseProjectId ?? "—" }), _jsx(KV, { label: "Last commit", children: p.lastCommit?.date ? `${shortDate(p.lastCommit.date)} · ${p.lastCommit.author}` : "—" }), _jsx(KV, { label: "Last deploy", children: p.lastDeploy?.time ? `${shortDate(p.lastDeploy.time)} · ${p.lastDeploy.site}` : "—" }), _jsx(KV, { label: "Google Play", children: p.play ? (p.play.live ? `Live ${p.play.version ?? ""}` : "Not live") : "—" }), _jsx(KV, { label: "App Store", children: p.appStore?.stage ?? "—" }), _jsx(KV, { label: "Databases", children: p.databases.length ? p.databases.map((d) => `${d.kind} (${d.name})`).join(", ") : "—" })] }) }), _jsxs(Card, { className: "lg:col-span-2", children: [_jsx(CardHeader, { title: "Recent deployments", subtitle: "Firebase Hosting releases" }), deployments.length ? (_jsx("ul", { className: "divide-y divide-border", children: deployments.slice(0, 8).map((d) => (_jsxs("li", { className: "flex flex-wrap items-center gap-3 px-5 py-2.5 text-sm", children: [_jsx("span", { className: "w-40 text-xs text-muted", children: shortDate(d.at) }), _jsx(Badge, { tone: d.status === "FINALIZED" ? "green" : "neutral", children: d.type ?? d.status ?? "release" }), _jsx("span", { className: "flex-1 truncate text-xs", children: d.actor })] }, d.id))) })) : (_jsx(EmptyState, { title: "No deployments found", description: "No hosting site is mapped, or it has no releases." }))] })] }), _jsxs(Card, { className: "mt-4", children: [_jsx(CardHeader, { title: "Resources", subtitle: "Everything mapped to this project, as read from each provider" }), groups.length ? (_jsx("div", { className: "divide-y divide-border", children: groups.map(([type, rs]) => (_jsxs("div", { className: "px-5 py-3", children: [_jsxs("p", { className: "mb-2 text-xs font-semibold tracking-wide text-muted uppercase", children: [TYPE_LABEL[type], " \u00B7 ", rs.length] }), _jsx("ul", { className: "space-y-1.5", children: rs.map((r) => (_jsxs("li", { className: "flex flex-wrap items-center gap-2 text-sm", children: [_jsx("span", { className: "font-medium", children: r.name }), _jsx("span", { className: "min-w-0 flex-1 truncate text-xs text-muted", children: detail(r) }), r.mapping.mappedBy === "admin" && _jsx(Badge, { tone: "violet", children: "Linked by admin" }), (r.metadata.url || r.metadata.consoleUrl) && (_jsx("a", { href: r.metadata.url ?? r.metadata.consoleUrl, target: "_blank", rel: "noreferrer", className: "text-muted hover:text-text", children: _jsx(ExternalLink, { className: "size-3.5" }) })), _jsx(DataBadge, { status: r.dataStatus, at: r.lastFetchedAt, detail: r.statusDetail, compact: true })] }, r.id))) })] }, type))) })) : (_jsx(EmptyState, { title: "Nothing mapped yet", description: "Link resources to this project from Pending Mappings." }))] }), _jsxs("div", { className: "mt-4 grid gap-4 lg:grid-cols-3", children: [_jsxs(Card, { children: [_jsx(CardHeader, { title: "Domains", subtitle: "Expiry from the registry (RDAP)" }), domains.length ? (_jsx("ul", { className: "divide-y divide-border", children: domains.map((d) => (_jsxs("li", { className: "flex items-center gap-2 px-5 py-2.5 text-sm", children: [_jsx("span", { className: "flex-1 truncate", children: d.domain }), _jsx("span", { className: "text-xs text-muted", children: d.expiry ? `expires ${dayDate(d.expiry)}` : "" }), _jsx(DataBadge, { status: d.status, detail: d.detail, compact: true })] }, d.domain))) })) : (_jsx(EmptyState, { title: "No custom domains" }))] }), _jsxs(Card, { className: "lg:col-span-2", children: [_jsx(CardHeader, { title: "History", subtitle: "Commits, CI runs, deploys, mapping changes" }), activities.length ? (_jsx("ul", { className: "max-h-[28rem] divide-y divide-border overflow-y-auto", children: activities.map((a) => (_jsxs("li", { className: "flex items-start gap-3 px-5 py-2.5 text-sm", children: [_jsx("span", { className: "w-28 shrink-0 text-xs text-muted", children: ago(a.at) }), _jsx(Badge, { tone: a.source === "system" ? "violet" : "neutral", children: a.type }), _jsxs("span", { className: "min-w-0 flex-1", children: [a.url ? (_jsx("a", { href: a.url, target: "_blank", rel: "noreferrer", className: "hover:underline", children: a.title })) : (a.title), _jsx("span", { className: "block text-[11px] text-muted", children: a.actor })] })] }, a.id))) })) : (_jsx(EmptyState, { title: "No activity yet" }))] })] })] }));
}
