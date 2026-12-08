import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { AlertTriangle, Boxes, Cloud, GitBranch, Globe, Link2Off, PlugZap, RefreshCw, Smartphone, Store, Tablet, TimerOff, XCircle } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { PROVIDER_LABEL, shortDate, useRegOverview, useRegRefresh } from "@/api/registry";
import { ErrorState, PageHeader, StatCard } from "@/components/ui/data";
import { Button, Card, CardHeader } from "@/components/ui/primitives";
import { ago, IntegrationBadge } from "./shared";
/** PR-22 — Registry cha ekandar chitra. Pratyek card var click → tyach filter sobat list. */
export function RegistryDashboard() {
    const { data, isLoading, error, refetch } = useRegOverview();
    const refresh = useRegRefresh();
    const nav = useNavigate();
    if (error)
        return _jsx(ErrorState, { error: error, onRetry: () => refetch() });
    const c = data?.counts;
    const none = data && data.integrations.every((i) => i.status === "notConnected");
    const cards = [
        { label: "Core projects", v: c?.coreProjects, icon: _jsx(Boxes, { className: "size-4" }), to: "/registry/projects" },
        { label: "Cloud projects", v: c?.cloudProjects, icon: _jsx(Cloud, { className: "size-4" }), to: "/registry/pending?type=gcpProject&status=all", tone: "blue" },
        { label: "GitHub repos", v: c?.repos, icon: _jsx(GitBranch, { className: "size-4" }), to: "/registry/pending?type=repo&status=all", tone: "violet" },
        { label: "Web apps", v: c?.webApps, icon: _jsx(Globe, { className: "size-4" }), to: "/registry/pending?type=firebaseApp&status=all", tone: "blue" },
        { label: "Android apps", v: c?.androidApps, icon: _jsx(Smartphone, { className: "size-4" }), to: "/registry/pending?type=firebaseApp&status=all", tone: "green" },
        { label: "iOS apps", v: c?.iosApps, icon: _jsx(Tablet, { className: "size-4" }), to: "/registry/pending?type=firebaseApp&status=all" },
        { label: "Live store apps", v: c?.liveStoreApps, icon: _jsx(Store, { className: "size-4" }), to: "/registry/projects", tone: "green" },
        { label: "Pending mappings", v: c?.pendingMappings, icon: _jsx(Link2Off, { className: "size-4" }), to: "/registry/pending", tone: "amber" },
        { label: "Naming mismatches", v: c?.namingMismatches, icon: _jsx(AlertTriangle, { className: "size-4" }), to: "/registry/pending?tab=mismatch", tone: "amber" },
        { label: "Inactive repos (30 d)", v: c?.inactiveRepos, icon: _jsx(TimerOff, { className: "size-4" }), to: "/registry/pending?type=repo&status=all", tone: "amber" },
        { label: "Failed syncs (7 d)", v: c?.failedSyncs, icon: _jsx(XCircle, { className: "size-4" }), to: "/registry/integrations", tone: "red" },
        { label: "Integration errors", v: c?.integrationErrors, icon: _jsx(PlugZap, { className: "size-4" }), to: "/registry/integrations", tone: "red" },
        { label: "Domains expiring (30 d)", v: c?.expiringDomains, icon: _jsx(Globe, { className: "size-4" }), to: "/registry/projects", tone: "red" },
    ];
    return (_jsxs(_Fragment, { children: [_jsx(PageHeader, { title: "Project Registry", description: `Live technical picture of every Core project — read from Google Cloud, Firebase, GitHub and the stores. Last sync: ${shortDate(data?.lastSync)}`, actions: _jsx(Button, { icon: _jsx(RefreshCw, { className: "size-4" }), onClick: refresh, children: "Refresh" }) }), none && (_jsxs(Card, { className: "mb-4 border-amber-500/40 p-4 text-sm", children: ["No integration is connected yet, so nothing is shown as verified.", " ", _jsx("button", { className: "font-medium text-accent hover:underline", onClick: () => nav("/registry/integrations"), children: "Connect Google Cloud and GitHub \u2192" })] })), _jsx("div", { className: "grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4", children: cards.map((k, i) => (_jsx(StatCard, { index: i, label: k.label, value: k.v ?? 0, icon: k.icon, tone: k.tone, loading: isLoading, onClick: () => nav(k.to) }, k.label))) }), _jsxs(Card, { className: "mt-4", children: [_jsx(CardHeader, { title: "Integrations" }), _jsx("ul", { className: "divide-y divide-border", children: data?.integrations.map((i) => (_jsxs("li", { className: "flex flex-wrap items-center gap-3 px-4 py-3 text-sm", children: [_jsx("span", { className: "min-w-48 font-medium", children: PROVIDER_LABEL[i.provider] }), _jsx(IntegrationBadge, { status: i.status }), _jsxs("span", { className: "text-xs text-muted", children: ["Last success ", ago(i.lastSuccessAt)] }), i.lastError && _jsx("span", { className: "w-full truncate text-xs text-rose-600 sm:w-auto sm:flex-1", title: i.lastError, children: i.lastError })] }, i.provider))) })] })] }));
}
