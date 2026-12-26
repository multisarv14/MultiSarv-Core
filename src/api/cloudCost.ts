/** Cloud cost control — core `cloudCost*` / `cloudPause` / `cloudResume` / `cloudBilling*` (super admin only). */
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { callCore } from "@/lib/firebase";

export type CloudAction = "pause" | "resume" | "billingDisable" | "billingEnable";

export interface CloudCostStatus {
  gcpProjectId: string;
  /** Other Core projects in the same Google Cloud project: they are affected too. */
  shared: string[];
  hostsCoreWeb: boolean;
  /** Saved resources waiting for Resume. */
  paused: string[];
  billing: { enabled: boolean | null; error: string | null };
  canEnableBilling: boolean;
  busy: boolean;
  log: { id: string; who: string; project: string; action: CloudAction; result: string; detail: string[]; at: number | null }[];
}

export interface CloudScan {
  resources: string[];
  skipped: string[];
  error?: string;
}

const CALL: Record<CloudAction, string> = { pause: "cloudPause", resume: "cloudResume", billingDisable: "cloudBillingDisable", billingEnable: "cloudBillingEnable" };
/** Server functions may run for 9 minutes; the SDK gives up after 70 s unless told. */
const TIMEOUT = 540_000;

export const useCloudCost = (id: string) =>
  useQuery({ queryKey: ["cloudCost", id], queryFn: () => callCore<CloudCostStatus>("cloudCostStatus", { id }), staleTime: 0, retry: false });

/** What Pause would stop. Changes nothing. */
export const useCloudScan = (id: string, enabled: boolean) =>
  useQuery({
    queryKey: ["cloudScan", id],
    queryFn: async () => (await callCore<{ scan: CloudScan }>("cloudCostStatus", { id, scan: true }, { timeout: TIMEOUT })).scan,
    enabled,
    gcTime: 0,
    retry: false,
  });

export const runCloudAction = (action: CloudAction, id: string, confirm: string) =>
  callCore<{ result: "success" | "partial" | "failed"; detail: string[] }>(CALL[action], { id, confirm }, { timeout: TIMEOUT });

export function useRefreshCloudCost() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: ["cloudCost"] });
}
