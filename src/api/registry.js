import { useQuery, useQueryClient } from "@tanstack/react-query";
import { callCore } from "@/lib/firebase";
/** Project Registry — core `reg*` callables. Sagle reads `["reg"]` key khali. */
const KEY = "reg";
const READ = { timeout: 30_000 };
const q = (key, name, data = {}) => ({
    queryKey: [KEY, ...key],
    queryFn: () => callCore(name, data, READ),
    retry: 1,
});
export const useRegOverview = () => useQuery(q(["overview"], "regOverview"));
export const useIntegrations = () => useQuery({ ...q(["integrations"], "regIntegrations"), refetchInterval: (query) => (query.state.data?.some((i) => i.lastRun?.status === "queued" || i.lastRun?.status === "running") ? 5000 : false) });
export const useRegProjects = () => useQuery(q(["projects"], "regProjects"));
export const useRegProject = (id) => useQuery({
    ...q(["project", id], "regProject", { id }),
    enabled: !!id,
});
export const useRegResources = () => useQuery(q(["resources"], "regResources"));
export const useRegHistory = (f) => useQuery(q(["history", f], "regHistory", f));
export function useRegRefresh() {
    const qc = useQueryClient();
    return () => qc.invalidateQueries({ queryKey: [KEY] });
}
export const connect = (provider, credentials) => callCore("regConnect", { provider, credentials }, { timeout: 60_000 });
export const testIntegration = (provider) => callCore("regTest", { provider }, { timeout: 60_000 });
export const disconnect = (provider) => callCore("regDisconnect", { provider });
export const syncNow = (provider) => callCore("regSyncNow", { provider });
export const webhookSecret = () => callCore("regGithubWebhookSecret", {});
export const mapResource = (resourceId, action, projectId) => callCore("regMap", { resourceId, action, projectId });
export const PROVIDER_LABEL = { gcp: "Google Cloud & Firebase", github: "GitHub", play: "Google Play Console", asc: "App Store Connect", rdap: "RDAP (domains)" };
export const TYPE_LABEL = {
    gcpProject: "Cloud project",
    firebaseApp: "App",
    hostingSite: "Hosting site",
    database: "Database",
    repo: "GitHub repo",
    playApp: "Play app",
    iosApp: "iOS app",
    domain: "Domain",
};
export const shortDate = (d) => d ? new Date(d).toLocaleString("en-IN", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "—";
export const dayDate = (d) => (d ? new Date(d).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" }) : "—");
