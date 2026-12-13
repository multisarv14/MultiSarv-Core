import { AlertTriangle, CheckCircle2, CircleSlash, CloudOff, Globe, Lock, PackageX, Smartphone, Tablet } from "lucide-react";
import type { ReactNode } from "react";

import { shortDate, type DataStatus, type IntegrationStatus } from "@/api/registry";
import { Badge, type Tone } from "@/components/ui/primitives";
import { useProjects } from "@/context/projects";

/**
 * Firebase project of a Core project. The Registry copy can be empty for built-in projects (e.g. NOAI),
 * so fall back to the panel's own connection config — the same source the Projects page uses.
 */
export function useFirebaseProjectId() {
  const projects = useProjects();
  return (id: string, registryValue: string | null | undefined) => registryValue || projects.find((x) => x.id === id)?.firebase?.projectId || null;
}

/**
 * Data status (PR-06) — pratyek akdya sobat to kitpat vishwasarh ahe. Tooltip madhe kadhi milala /
 * chuk kay. Verified fakt provider kadun aalelya data la; rikama kinva andaj kadhich nahi.
 */
const STATUS: Record<DataStatus, { label: string; tone: Tone; icon: typeof CheckCircle2 }> = {
  verified: { label: "Verified", tone: "green", icon: CheckCircle2 },
  notConnected: { label: "Not Connected", tone: "neutral", icon: CircleSlash },
  permissionDenied: { label: "Permission Denied", tone: "amber", icon: Lock },
  syncFailed: { label: "Sync Failed", tone: "red", icon: AlertTriangle },
  notAvailable: { label: "Not Available", tone: "neutral", icon: CloudOff },
  notPublished: { label: "Not Published", tone: "blue", icon: PackageX },
};

export function DataBadge({ status, at, detail, compact }: { status: DataStatus | null | undefined; at?: string | null; detail?: string | null; compact?: boolean }) {
  const s = STATUS[status ?? "notConnected"];
  const Icon = s.icon;
  const tip = [s.label, at ? `last synced ${shortDate(at)}` : null, detail].filter(Boolean).join(" · ");
  return (
    <span title={tip} className="inline-flex">
      <Badge tone={s.tone}>
        <Icon className="size-3" />
        {!compact && s.label}
      </Badge>
    </span>
  );
}

const INT: Record<IntegrationStatus, { label: string; tone: Tone }> = {
  notConnected: { label: "Not Connected", tone: "neutral" },
  connected: { label: "Connected", tone: "green" },
  permissionDenied: { label: "Permission Denied", tone: "amber" },
  error: { label: "Error", tone: "red" },
};

export function IntegrationBadge({ status }: { status: IntegrationStatus }) {
  return (
    <Badge tone={INT[status].tone} dot>
      {INT[status].label}
    </Badge>
  );
}

/** Value + tyacha status (value nasel tar "—", kadhich andaj nahi). */
export function Val({ children, status, at, detail }: { children: ReactNode; status: DataStatus | null | undefined; at?: string | null; detail?: string | null }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      {status === "verified" ? children : <span className="text-muted">—</span>}
      <DataBadge status={status} at={at} detail={detail} compact />
    </span>
  );
}

export function Platforms({ p }: { p: { web: boolean; android: boolean; ios: boolean } }) {
  const item = (on: boolean, Icon: typeof Globe, label: string) => (
    <span title={on ? label : `No ${label} app`} className={on ? "text-text" : "text-muted/30"}>
      <Icon className="size-4" />
    </span>
  );
  return (
    <span className="inline-flex items-center gap-1.5">
      {item(p.web, Globe, "Web")}
      {item(p.android, Smartphone, "Android")}
      {item(p.ios, Tablet, "iOS")}
    </span>
  );
}

export function ago(d: string | null | undefined) {
  if (!d) return "—";
  const s = (Date.now() - new Date(d).getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  if (s < 86400 * 30) return `${Math.floor(s / 86400)} d ago`;
  return new Date(d).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric" });
}
