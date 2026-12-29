import { AlertTriangle, Boxes, Cloud, GitBranch, Globe, Link2Off, PlugZap, RefreshCw, Smartphone, Store, Tablet, TimerOff, XCircle } from "lucide-react";
import { useNavigate } from "react-router-dom";

import { PROVIDER_LABEL, shortDate, useRegOverview, useRegRefresh } from "@/api/registry";
import { ErrorState, PageHeader, StatCard } from "@/components/ui/data";
import { Button, Card, CardHeader } from "@/components/ui/primitives";

import { SetupChecklist as FullSetupChecklist } from "./Checklist";
import { SetupChecklist } from "./SetupChecklist";
import { ago, IntegrationBadge } from "./shared";

/** PR-22 — Registry cha ekandar chitra. Pratyek card var click → tyach filter sobat list. */
export function RegistryDashboard() {
  const { data, isLoading, error, refetch } = useRegOverview();
  const refresh = useRegRefresh();
  const nav = useNavigate();
  if (error) return <ErrorState error={error} onRetry={() => refetch()} />;
  const c = data?.counts;
  const none = data && data.integrations.every((i) => i.status === "notConnected");
  const cards: { label: string; v?: number; icon: React.ReactNode; to: string; tone?: "accent" | "green" | "amber" | "red" | "blue" | "violet" }[] = [
    { label: "Core projects", v: c?.coreProjects, icon: <Boxes className="size-4" />, to: "/registry/projects" },
    { label: "Cloud projects", v: c?.cloudProjects, icon: <Cloud className="size-4" />, to: "/registry/pending?type=gcpProject&status=all", tone: "blue" },
    { label: "GitHub repos", v: c?.repos, icon: <GitBranch className="size-4" />, to: "/registry/pending?type=repo&status=all", tone: "violet" },
    { label: "Web apps", v: c?.webApps, icon: <Globe className="size-4" />, to: "/registry/pending?type=firebaseApp&status=all", tone: "blue" },
    { label: "Android apps", v: c?.androidApps, icon: <Smartphone className="size-4" />, to: "/registry/pending?type=firebaseApp&status=all", tone: "green" },
    { label: "iOS apps", v: c?.iosApps, icon: <Tablet className="size-4" />, to: "/registry/pending?type=firebaseApp&status=all" },
    { label: "Live store apps", v: c?.liveStoreApps, icon: <Store className="size-4" />, to: "/registry/projects", tone: "green" },
    { label: "Pending mappings", v: c?.pendingMappings, icon: <Link2Off className="size-4" />, to: "/registry/pending", tone: "amber" },
    { label: "Naming mismatches", v: c?.namingMismatches, icon: <AlertTriangle className="size-4" />, to: "/registry/pending?tab=mismatch", tone: "amber" },
    { label: "Inactive repos (30 d)", v: c?.inactiveRepos, icon: <TimerOff className="size-4" />, to: "/registry/pending?type=repo&status=all", tone: "amber" },
    { label: "Failed syncs (7 d)", v: c?.failedSyncs, icon: <XCircle className="size-4" />, to: "/registry/integrations", tone: "red" },
    { label: "Integration errors", v: c?.integrationErrors, icon: <PlugZap className="size-4" />, to: "/registry/integrations", tone: "red" },
    { label: "Domains expiring (30 d)", v: c?.expiringDomains, icon: <Globe className="size-4" />, to: "/registry/projects", tone: "red" },
  ];
  return (
    <>
      <PageHeader
        title="Project Registry"
        description={`Live technical picture of every Core project — read from Google Cloud, Firebase, GitHub and the stores. Last sync: ${shortDate(data?.lastSync)}`}
        actions={
          <Button icon={<RefreshCw className="size-4" />} onClick={refresh}>
            Refresh
          </Button>
        }
      />
      {none && (
        <Card className="mb-4 border-amber-500/40 p-4 text-sm">
          No integration is connected yet, so nothing is shown as verified.{" "}
          <button className="font-medium text-accent hover:underline" onClick={() => nav("/registry/integrations")}>
            Connect Google Cloud and GitHub →
          </button>
        </Card>
      )}
      <FullSetupChecklist />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4">
        {cards.map((k, i) => (
          <StatCard key={k.label} index={i} label={k.label} value={k.v ?? 0} icon={k.icon} tone={k.tone} loading={isLoading} onClick={() => nav(k.to)} />
        ))}
      </div>
      {data?.checklist && <SetupChecklist rows={data.checklist} />}
      <Card className="mt-4">
        <CardHeader title="Integrations" />
        <ul className="divide-y divide-border">
          {data?.integrations.map((i) => (
            <li key={i.provider} className="flex flex-wrap items-center gap-3 px-4 py-3 text-sm">
              <span className="min-w-48 font-medium">{PROVIDER_LABEL[i.provider]}</span>
              <IntegrationBadge status={i.status} />
              <span className="text-xs text-muted">Last success {ago(i.lastSuccessAt)}</span>
              {i.lastError && <span className="w-full truncate text-xs text-rose-600 sm:w-auto sm:flex-1" title={i.lastError}>{i.lastError}</span>}
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}
