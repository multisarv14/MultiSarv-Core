import { useQuery, useQueryClient } from "@tanstack/react-query";

import { callCore } from "@/lib/firebase";

/** Project Registry — core `reg*` callables. Sagle reads `["reg"]` key khali. */
const KEY = "reg";
const READ = { timeout: 30_000 };
const q = <T>(key: unknown[], name: string, data: Record<string, unknown> = {}) => ({
  queryKey: [KEY, ...key],
  queryFn: () => callCore<T>(name, data, READ),
  retry: 1,
});

export type Provider = "gcp" | "github" | "play" | "asc";
export type DataStatus = "verified" | "notConnected" | "permissionDenied" | "syncFailed" | "notAvailable" | "notPublished";
export type IntegrationStatus = "notConnected" | "connected" | "permissionDenied" | "error";
export type ResourceType = "gcpProject" | "firebaseApp" | "hostingSite" | "database" | "repo" | "playApp" | "iosApp" | "domain";

export interface Integration {
  provider: Provider;
  status: IntegrationStatus;
  summary: Record<string, unknown> | null;
  secretRef: { name: string; version: string } | null;
  connectedBy: string | null;
  connectedAt: string | null;
  lastTestAt: string | null;
  lastSyncAt: string | null;
  lastSuccessAt: string | null;
  lastError: string | null;
  webhook: { url: string; secretSet: boolean } | null;
  lastRun: { id: string; status: string; trigger: string; fetched: number; changed: number; errors: string[]; startedAt: string | null; endedAt: string | null } | null;
}

export interface Mapping {
  status: "mapped" | "suggested" | "pending" | "ignored";
  projectId: string | null;
  suggested: string | null;
  mappedBy: "auto" | "admin";
  reason: string;
}

export interface Resource {
  id: string;
  provider: string;
  type: ResourceType;
  externalId: string;
  name: string;
  parent: string | null;
  metadata: Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
  dataStatus: DataStatus;
  statusDetail: string | null;
  lastFetchedAt: string | null;
  lastSuccessAt: string | null;
  mapping: Mapping;
}

export interface ProjectRow {
  id: string;
  name: string;
  firebaseProjectId: string | null;
  platforms: { web: boolean; android: boolean; ios: boolean };
  appsStatus: DataStatus | null;
  play: { status: DataStatus | null; live: boolean; version: string | null } | null;
  appStore: { status: DataStatus | null; stage: string | null } | null;
  lastCommit: { sha?: string; message?: string; author?: string; date?: string; url?: string; repo: string; status: DataStatus } | null;
  lastDeploy: { time?: string; actor?: string; type?: string; status?: string; site: string } | null;
  databases: { kind: string; name: string; status: DataStatus }[];
  counts: { repos: number; cloud: number; apps: number; sites: number };
  syncStatus: DataStatus | null;
  lastSync: string | null;
  warnings: string[];
}

export interface Activity {
  id: string;
  type: string;
  title: string;
  actor: string;
  source: "provider" | "system";
  provider?: string | null;
  at: string | null;
  url: string | null;
  projectId?: string | null;
}

export interface Overview {
  counts: Record<
    "coreProjects" | "cloudProjects" | "repos" | "webApps" | "androidApps" | "iosApps" | "liveStoreApps" | "pendingMappings" | "namingMismatches" | "inactiveRepos" | "failedSyncs" | "integrationErrors" | "expiringDomains",
    number
  >;
  integrations: { provider: Provider; status: IntegrationStatus; lastSuccessAt: string | null; lastError: string | null }[];
  lastSync: string | null;
  /** DEV-000245: setup checklist per project. `chatGroup`: null = not in Projects, nothing to link. Missing until Core functions are deployed. */
  checklist?: { id: string; name: string; chatGroup: boolean | null }[];
}

export const useRegOverview = () => useQuery(q<Overview>(["overview"], "regOverview"));
export const useIntegrations = () => useQuery({ ...q<Integration[]>(["integrations"], "regIntegrations"), refetchInterval: (query) => (query.state.data?.some((i) => i.lastRun?.status === "queued" || i.lastRun?.status === "running") ? 5000 : false) });
export const useRegProjects = () => useQuery(q<{ integrations: Record<string, string>; projects: ProjectRow[] }>(["projects"], "regProjects"));
export const useRegProject = (id: string | undefined) =>
  useQuery({
    ...q<{
      integrations: Record<string, string>;
      project: ProjectRow & { tagline: string; connected: boolean; type: string | null };
      resources: Resource[];
      deployments: { id: string; version: string | null; status: string | null; type: string | null; actor: string; at: string | null; url: string | null; resourceId: string }[];
      domains: { domain: string; expiry: string | null; status: DataStatus; detail: string | null }[];
      activities: Activity[];
    }>(["project", id], "regProject", { id }),
    enabled: !!id,
  });
export const useRegResources = () =>
  useQuery(q<{ integrations: Record<string, string>; projects: { id: string; name: string }[]; resources: Resource[]; mismatches: { projectId: string; name: string; issues: string[] }[] }>(["resources"], "regResources"));
export const useRegHistory = (f: Record<string, string>) => useQuery(q<{ rows: Activity[]; more: boolean; last: string | null }>(["history", f], "regHistory", f));

export type ChecklistStatus = "done" | "missing" | "na" | "notChecked";
export interface ChecklistItem {
  key: string;
  label: string;
  status: ChecklistStatus;
  detail: string;
  manual: { status: "done" | "missing" | "na"; note: string; byName: string; at: string | null } | null;
}
export interface ChecklistProject {
  id: string;
  name: string;
  /** Linked chat group, and the groups a super admin may link (empty for others). */
  chatId: string | null;
  linkable: { id: string; name: string; members: number }[];
  items: ChecklistItem[];
}
export const useRegChecklist = () => useQuery(q<{ projects: ChecklistProject[] }>(["checklist"], "regChecklist"));
/** Super admin. `chatId: ""` removes the link. */
export const linkChatGroup = (projectId: string, chatId: string) => callCore<{ ok: boolean }>("regChatLink", { projectId, chatId });
/** Hand entry (super admin). `status: ""` clears it. */
export const setChecklistItem = (projectId: string, key: string, status: "done" | "missing" | "na" | "", note: string) => callCore<{ ok: boolean }>("regChecklistSet", { projectId, key, status, note });

export function useRegRefresh() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: [KEY] });
}

type Result = { ok: boolean; status?: IntegrationStatus; error?: string; summary?: Record<string, unknown> };
export const connect = (provider: Provider, credentials: Record<string, unknown>) => callCore<Result>("regConnect", { provider, credentials }, { timeout: 60_000 });
export const testIntegration = (provider: Provider) => callCore<Result>("regTest", { provider }, { timeout: 60_000 });
export const disconnect = (provider: Provider) => callCore<{ ok: boolean }>("regDisconnect", { provider });
export const syncNow = (provider: Provider) => callCore<{ runId: string }>("regSyncNow", { provider });
export const webhookSecret = () => callCore<{ secret: string; url: string }>("regGithubWebhookSecret", {});
export const mapResource = (resourceId: string, action: "link" | "accept" | "ignore" | "unlink", projectId?: string) => callCore<{ ok: boolean }>("regMap", { resourceId, action, projectId });

export const PROVIDER_LABEL: Record<string, string> = { gcp: "Google Cloud & Firebase", github: "GitHub", play: "Google Play Console", asc: "App Store Connect", rdap: "RDAP (domains)" };
export const TYPE_LABEL: Record<ResourceType, string> = {
  gcpProject: "Cloud project",
  firebaseApp: "App",
  hostingSite: "Hosting site",
  database: "Database",
  repo: "GitHub repo",
  playApp: "Play app",
  iosApp: "iOS app",
  domain: "Domain",
};

export const shortDate = (d: string | null | undefined) =>
  d ? `${new Date(d).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" })} IST` : "—";
export const dayDate = (d: string | null | undefined) => (d ? new Date(d).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric" }) : "—");
