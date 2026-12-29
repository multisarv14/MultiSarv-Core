/**
 * DEV-000244: per-project setup checklist (Project Registry, first tab). Pure — the callables are in
 * `registry.ts`. Rule: "done" only with data; "missing" only when the source was really read and the
 * thing is not there; otherwise "notChecked". What Core cannot read is entered by hand.
 */
import { apexOf } from "./registryProviders.js";

export const CHECKLIST_KEYS = ["chat", "repo", "cloud", "billing", "database", "web", "domain", "android", "ios", "panel", "mapping", "firebaseApps", "gcpConnection", "facebook"] as const;
export type ChecklistKey = (typeof CHECKLIST_KEYS)[number];
export type ChecklistStatus = "done" | "missing" | "na" | "notChecked";

const LABEL: Record<ChecklistKey, string> = {
  chat: "Chat group",
  repo: "GitHub repo",
  cloud: "Google Cloud / Firebase project",
  billing: "Billing account linked",
  database: "Database",
  web: "Web app and last deploy",
  domain: "Domain and expiry",
  android: "Android app (Play Store)",
  ios: "iOS app (App Store)",
  panel: "Admin panel connected to Core",
  mapping: "Project Registry mapping",
  firebaseApps: "Firebase apps in one project",
  gcpConnection: "Google Cloud connection",
  facebook: "Facebook page",
};

export interface CheckResource {
  provider: string;
  type: string;
  name: string;
  parent: string | null;
  metadata: Record<string, unknown>;
  dataStatus: string;
  mapping: { status: string; projectId: string | null; suggested: string | null };
}

export interface ManualEntry {
  status: "done" | "missing" | "na";
  note: string;
  byName: string;
  at: string | null;
}

export interface ChecklistInput {
  project: { id: string; name: string; firebaseProjectId: string | null };
  /** All registry resources (every project): store apps and domain expiry are matched by id, not by mapping. */
  resources: CheckResource[];
  /** Integration is connected and has synced at least once. */
  read: { gcp: boolean; github: boolean; play: boolean; asc: boolean };
  /** `linked`: the group linked to this project (`gone` = it no longer exists). `sameName`: an unlinked group named like the project. */
  chat: { linked: { name: string; members: string[] } | "gone" | null; sameName: string | null };
  panel: { builtIn: boolean; connected: boolean };
  mismatches: string[];
  manual: Partial<Record<ChecklistKey, ManualEntry>>;
  now: Date;
}

export interface ChecklistItem {
  key: ChecklistKey;
  label: string;
  status: ChecklistStatus;
  detail: string;
  manual: ManualEntry | null;
}

type Auto = [ChecklistStatus, string];

const str = (v: unknown) => (typeof v === "string" && v ? v : null);
const day = (v: string) => new Date(v).toLocaleDateString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", year: "numeric" });
const ok = (r: CheckResource) => r.dataStatus === "verified";

export function buildChecklist(x: ChecklistInput): ChecklistItem[] {
  const { project: p, resources, read } = x;
  const mine = resources.filter((r) => r.mapping.status === "mapped" && r.mapping.projectId === p.id);
  const suggested = resources.filter((r) => r.mapping.status === "suggested" && r.mapping.suggested === p.id);
  const of = (t: string) => mine.filter((r) => r.type === t);
  const clouds = of("gcpProject");
  const cloudIds = clouds.map((c) => String(c.metadata.projectId));
  const apps = of("firebaseApp");
  const platform = (k: string) => apps.filter((a) => a.metadata.platform === k);

  /** Nothing found: "missing" only if the source was read; a waiting suggestion is not "missing". */
  const absent = (type: string, readOk: boolean, missing: string, source: string, kind?: string): Auto => {
    if (suggested.some((r) => r.type === type && (!kind || r.metadata.platform === kind)))return ["notChecked", "Found, but waiting for you to accept it in Pending Mappings"];
    return readOk ? ["missing", missing] : ["notChecked", source];
  };
  /** A part of the last Google Cloud sync (`reads` on the cloud project) succeeded for every cloud project of this project. */
  const partRead = (...parts: string[]) =>
    read.gcp &&
    clouds.length > 0 &&
    clouds.every((c) => {
      const reads = (c.metadata.reads ?? {}) as Record<string, string>;
      return ok(c) && parts.every((k) => reads[k] === "verified" || reads[k] === "notAvailable");
    });
  const NO_GCP = "Google Cloud has not been read for this (connect / sync it in Integrations)";

  const chat = (): Auto => {
    const { linked, sameName } = x.chat;
    if (linked === "gone") return ["missing", "The linked chat group no longer exists"];
    if (!linked) return sameName ? ["notChecked", `A group named “${sameName}” exists but is not linked to this project`] : ["missing", "No chat group linked (link it in Projects → Edit)"];
    const n = linked.members.length;
    if (n < 2) return ["missing", `Group “${linked.name}” has no other members`];
    return ["done", `“${linked.name}” · ${n} members: ${linked.members.join(", ")}`];
  };

  const repo = (): Auto => {
    const repos = of("repo");
    const good = repos.filter((r) => ok(r) && str(r.metadata.visibility));
    if (good.length) return ["done", good.map((r) => `${str(r.metadata.fullName) ?? r.name} (${r.metadata.visibility})`).join(", ")];
    if (repos.length) return ["notChecked", `${repos.map((r) => r.name).join(", ")}: GitHub could not be read`];
    return absent("repo", read.github, "No GitHub repo mapped", "GitHub has not been read (connect / sync it in Integrations)");
  };

  const cloud = (): Auto => {
    const good = clouds.filter(ok);
    if (good.length) return ["done", `${good.map((c) => c.metadata.projectId).join(", ")} · Registry key can read it`];
    if (clouds.length) return ["notChecked", `${cloudIds.join(", ")}: Google Cloud could not be read`];
    const missing = p.firebaseProjectId ? `${p.firebaseProjectId}: the Registry key does not see this project (no access)` : "No Google Cloud / Firebase project";
    return absent("gcpProject", read.gcp, missing, NO_GCP);
  };

  const billing = (): Auto => {
    if (!clouds.length) return ["notChecked", "No cloud project to read billing from"];
    const readable = clouds.filter((c) => read.gcp && ok(c) && c.metadata.billingStatus === "verified");
    const off = readable.filter((c) => c.metadata.billingEnabled === false);
    if (off.length) return ["missing", `No billing on ${off.map((c) => c.metadata.projectId).join(", ")}`];
    if (readable.length < clouds.length) return ["notChecked", "Billing could not be read (API off or no permission)"];
    return ["done", `Billing on for ${cloudIds.join(", ")}`];
  };

  const database = (): Auto => {
    const all = of("database");
    const good = all.filter(ok);
    if (good.length) return ["done", good.map((d) => `${d.metadata.kind} ${d.name}`).join(", ")];
    if (all.length) return ["notChecked", "Database could not be read"];
    return absent("database", partRead("firestore", "sql", "rtdb"), "No Firestore, Cloud SQL or Realtime Database", NO_GCP);
  };

  const web = (): Auto => {
    const sites = of("hostingSite");
    const released = sites
      .filter((s) => ok(s) && s.metadata.releasesStatus === "verified")
      .map((s) => ({ name: s.name, time: str((s.metadata.lastRelease as { time?: string } | null)?.time) }))
      .filter((s): s is { name: string; time: string } => !!s.time)
      .sort((a, b) => b.time.localeCompare(a.time));
    if (released.length) return ["done", `${released[0].name} · last deploy ${day(released[0].time)}`];
    if (sites.length) {
      return sites.every((s) => ok(s) && s.metadata.releasesStatus === "verified")
        ? ["missing", `${sites.map((s) => s.name).join(", ")}: no deploy yet`]
        : ["notChecked", "Releases could not be read"];
    }
    return absent("hostingSite", partRead("hosting"), platform("web").length ? "Web app registered, but no hosting site or deploy" : "No web app or hosting site", NO_GCP);
  };

  const domain = (): Auto => {
    const domains = of("domain");
    if (!domains.length) {
      const sitesRead = of("hostingSite").every((s) => s.metadata.domainsStatus === "verified");
      return absent("domain", partRead("hosting") && sitesRead, "No custom domain on Firebase Hosting", "Domains could not be read");
    }
    const rows = domains.map((d) => {
      const rdap = resources.find((r) => r.provider === "rdap" && r.name === apexOf(d.name));
      return { name: d.name, expiry: rdap && ok(rdap) ? str(rdap.metadata.expiry) : null };
    });
    const text = rows.map((r) => `${r.name} · ${r.expiry ? `expires ${day(r.expiry)}` : "expiry not known"}`).join(", ");
    if (rows.some((r) => r.expiry && new Date(r.expiry) < x.now)) return ["missing", `Expired: ${text}`];
    return [rows.every((r) => r.expiry) ? "done" : "notChecked", text];
  };

  /** Android and iOS: the Firebase registration names the app; the store (matched by package / bundle id) says if it is live. */
  const storeApp = (kind: "android" | "ios"): Auto => {
    const [storeType, idField, store, readOk] = kind === "android" ? (["playApp", "packageName", "Play Store", read.play] as const) : (["iosApp", "bundleId", "App Store", read.asc] as const);
    const registered = platform(kind).map((a) => str(a.metadata[idField])).filter((v): v is string => !!v);
    const listed = resources.filter((r) => r.type === storeType && (registered.includes(String(r.metadata[idField])) || mine.includes(r)));
    const live = listed.filter((r) => ok(r) && (kind === "android" ? r.metadata.live === true : r.metadata.stage === "Live"));
    if (live.length) return ["done", live.map((r) => `${r.metadata[idField]} · live on ${store}${str(r.metadata.liveVersion ?? r.metadata.version) ? ` (${r.metadata.liveVersion ?? r.metadata.version})` : ""}`).join(", ")];
    const ids = [...new Set([...registered, ...listed.map((r) => String(r.metadata[idField]))])].join(", ");
    // Store apps only suggested for this project (no Firebase registration needed to be found).
    const waiting = suggested.filter((r) => r.type === storeType && !listed.includes(r));
    const waitingNote = (): Auto => ["notChecked", `${waiting.map((r) => r.metadata[idField] ?? r.name).join(", ")} found on ${store}, waiting for you to accept it in Pending Mappings`];
    if (!ids) {
      if (waiting.length) return waitingNote();
      const unowned = resources.filter((r) => r.type === storeType && r.mapping.status === "pending");
      if (unowned.length) return ["notChecked", `${unowned.length} ${store} app(s) are not linked to any project — check Pending Mappings`];
      const missing = kind === "android" ? "No Android app registered in Firebase" : "No iOS app in Firebase or App Store Connect";
      return absent("firebaseApp", partRead(kind) && readOk, missing, readOk ? NO_GCP : `${store} has not been read`, kind);
    }
    if (!readOk) return ["notChecked", `${ids} · ${store} has not been read`];
    if (listed.some((r) => !ok(r) && r.dataStatus !== "notPublished")) return ["notChecked", `${ids} · ${store} could not be read`];
    if (waiting.length) return waitingNote();
    const stage = listed.map((r) => str(r.metadata.stage)).find(Boolean);
    return ["missing", `${ids} · not live on ${store}${stage ? ` (${stage})` : ""}`];
  };

  const panel = (): Auto => {
    if (p.id === "multisarv") return ["na", "This is Core itself"];
    if (x.panel.builtIn) return ["done", "Built into the Core panel"];
    return x.panel.connected ? ["done", "Connected on the Projects page"] : ["missing", "Not connected on the Projects page"];
  };

  const mapping = (): Auto => {
    if (suggested.length) return ["missing", `${suggested.length} suggested link(s) to accept: ${suggested.map((r) => r.name).join(", ")}`];
    if (x.mismatches.length) return ["missing", x.mismatches.join("; ")];
    if (!read.gcp || !read.github) return ["notChecked", "Google Cloud and GitHub must both be read first"];
    return mine.length ? ["done", `${mine.length} resources mapped, no pending link or mismatch`] : ["missing", "Nothing is mapped to this project"];
  };

  const firebaseApps = (): Auto => {
    const elsewhere = suggested.filter((r) => r.type === "firebaseApp");
    const projectIds = [...new Set(apps.map((a) => String(a.metadata.projectId ?? a.parent)))];
    if (!apps.length) return absent("firebaseApp", partRead("web", "android", "ios"), "No Firebase apps registered", NO_GCP);
    if (projectIds.length > 1 || (p.firebaseProjectId && projectIds[0] !== p.firebaseProjectId)) {
      return ["missing", `Apps are in ${projectIds.join(", ")}${p.firebaseProjectId ? `; this project's Firebase ID is ${p.firebaseProjectId}` : ""}`];
    }
    if (elsewhere.length) return ["notChecked", "Some apps are waiting in Pending Mappings"];
    if (!read.gcp || !apps.every(ok)) return ["notChecked", NO_GCP];
    const have = ["web", "android", "ios"].filter((k) => platform(k).length);
    const not = ["web", "android", "ios"].filter((k) => !platform(k).length);
    if (not.length) {
      const text = `Not registered: ${not.join(", ")} · ${have.join(", ")} in ${projectIds[0]}`;
      return [partRead(...not) ? "missing" : "notChecked", text];
    }
    return ["done", `web, android, ios in ${projectIds[0]}`];
  };

  const gcpConnection = (): Auto => {
    if (!clouds.length) return absent("gcpProject", read.gcp, "No cloud project connected", NO_GCP);
    if (!read.gcp || !clouds.every(ok)) return ["notChecked", NO_GCP];
    const id = p.firebaseProjectId ?? (cloudIds.length === 1 ? cloudIds[0] : null);
    const c = clouds.find((r) => r.metadata.projectId === id);
    if (!c) return ["missing", `Cloud project ${cloudIds.join(", ")} does not match Firebase ID ${p.firebaseProjectId ?? "(not set)"}`];
    const reads = (c.metadata.reads ?? {}) as Record<string, string>;
    const apis: [string, unknown][] = [
      ["Firebase", c.metadata.firebase === false ? "notAvailable" : c.metadata.firebaseStatus],
      ["Hosting", reads.hosting],
      ["Cloud Functions", c.metadata.functionsStatus],
      ["Firestore", reads.firestore],
    ];
    const off = apis.filter(([, s]) => s === "notAvailable").map(([n]) => n);
    const problems = [off.length ? `API not enabled: ${off.join(", ")}` : null, c.metadata.billingStatus === "verified" && c.metadata.billingEnabled === false ? "no billing" : null].filter(Boolean);
    if (problems.length) return ["missing", `${id}: ${problems.join("; ")}`];
    const unread = apis.filter(([, s]) => s !== "verified").map(([n]) => n);
    if (c.metadata.billingStatus !== "verified") unread.push("billing");
    if (unread.length) return ["notChecked", `${id}: could not check ${unread.join(", ")} (sync Google Cloud again)`];
    return ["done", `${id} · project ID matches, APIs on, billing on`];
  };

  const auto: Record<ChecklistKey, () => Auto> = {
    chat,
    repo,
    cloud,
    billing,
    database,
    web,
    domain,
    android: () => storeApp("android"),
    ios: () => storeApp("ios"),
    panel,
    mapping,
    firebaseApps,
    gcpConnection,
    facebook: () => ["notChecked", "Cannot be read automatically — enter it by hand"],
  };

  return CHECKLIST_KEYS.map((key) => {
    let [status, detail] = auto[key]();
    const manual = x.manual[key] ?? null;
    // A hand entry says "not applicable", or fills what Core could not find; it never replaces data Core has.
    // The chat group is linked, not typed in: only "not applicable" counts for it.
    if (manual && (manual.status === "na" || (status !== "done" && key !== "chat"))) {
      detail = [manual.note, manual.status === "na" ? null : `Automatic check: ${detail}`].filter(Boolean).join(" · ");
      status = manual.status;
    }
    return { key, label: LABEL[key], status, detail, manual };
  });
}
