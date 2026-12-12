import { collection, doc, limit, onSnapshot, orderBy, query } from "firebase/firestore";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { toDate } from "@/context/session";
import { callCore, core, errorMessage, storageFor } from "@/lib/firebase";

/** Core `ceoTasks` — CEO agent la dilele commands. Writes `ceoCommand` / `ceoAction` ani cloud job (GitHub Actions). */
export type CeoStatus =
  | "routing"
  | "needsProject"
  | "working"
  | "preview"
  | "deploying"
  | "deployed"
  | "releasing"
  | "rejected"
  | "failed"
  | "done";

export type CeoAction = "pick" | "changes" | "approve" | "reject" | "apk" | "live";

/** Runner kaam karat aahe — buttons band. */
export const CEO_BUSY: CeoStatus[] = ["routing", "working", "deploying", "releasing"];

export interface CeoProject {
  id: string;
  name: string;
  type: "web" | "mobile" | "webMobile" | "backend";
  context: string;
  branch: string;
  github: string | null;
  web: boolean;
  mobile: boolean;
}

export interface CeoTask {
  id: string;
  command: string;
  projectId: string | null;
  /** `command` · `addProject` (juna repo) · `newProject`. */
  kind: "command" | "addProject" | "newProject";
  status: CeoStatus;
  /** Cloud job ne ajun uchalli nahi. */
  waiting: boolean;
  match: { confidence: number; reason: string; candidates: string[] } | null;
  previewUrl: string | null;
  apkUrl: string | null;
  /** Production web / APK release time (set by the runner). */
  liveAt: Date | null;
  apkAt: Date | null;
  /** Merged but not released yet. `null` = old task, unknown. */
  webPending: boolean | null;
  apkPending: boolean | null;
  progress: string | null;
  cost: number;
  createdAt: Date | null;
  updatedAt: Date | null;
}

/** Command sobat jodleli file (Storage `ceo/{uid}/{batch}/{naav}`). */
export interface CeoFile {
  path: string;
  name: string;
  type: string;
  size: number;
}

export interface CeoEvent {
  id: string;
  role: "you" | "ceo" | "system";
  files: CeoFile[];
  text: string | null;
  action: CeoAction | null;
  projectId: string | null;
  link: string | null;
  error: boolean;
  at: Date | null;
}

const str = (v: unknown) => (typeof v === "string" && v ? v : null);

const toTask = (id: string, d: Record<string, unknown>): CeoTask => ({
  id,
  command: String(d.command ?? ""),
  projectId: str(d.projectId),
  status: (d.status as CeoStatus) ?? "routing",
  kind: d.kind === "addProject" || d.kind === "newProject" ? d.kind : "command",
  waiting: d.needsRunner === true,
  match: (d.match as CeoTask["match"]) ?? null,
  previewUrl: str(d.previewUrl),
  apkUrl: str(d.apkUrl),
  liveAt: toDate(d.liveAt),
  apkAt: toDate(d.apkAt),
  webPending: typeof d.webPending === "boolean" ? d.webPending : null,
  apkPending: typeof d.apkPending === "boolean" ? d.apkPending : null,
  progress: str(d.progress),
  cost: Number(d.cost ?? 0),
  createdAt: toDate(d.createdAt),
  updatedAt: toDate(d.updatedAt),
});

/** Rules deploy nastil tar permission-denied — chupchap rikama nako, toast dakhva. */
const showError = (err: unknown) => toast.error(errorMessage(err), { id: "ceo-live" });

function useLive<T>(subscribe: (set: (v: T) => void) => () => void, deps: unknown[]): T | null {
  const [value, setValue] = useState<T | null>(null);
  useEffect(() => {
    setValue(null);
    return subscribe(setValue);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, deps);
  return value;
}

export const useCeoProjects = () =>
  useLive<CeoProject[]>(
    (set) =>
      onSnapshot(collection(core().db, "ceoProjects"), (snap) =>
        set(
          snap.docs
            .map((d) => {
              const x = d.data();
              return { id: d.id, name: String(x.name ?? d.id), type: x.type, context: String(x.context ?? ""), branch: String(x.branch ?? "main"), github: str(x.github), web: x.web === true, mobile: x.mobile === true };
            })
            .sort((a, b) => a.name.localeCompare(b.name)),
        ),
        showError,
      ),
    [],
  );

/** Newest `max` chats; the chat list raises `max` to load older ones. */
export const useCeoTasks = (max = 200) =>
  useLive<CeoTask[]>(
    (set) =>
      onSnapshot(query(collection(core().db, "ceoTasks"), orderBy("createdAt", "desc"), limit(max)), (snap) =>
        set(snap.docs.map((d) => toTask(d.id, d.data()))),
        showError,
      ),
    [max],
  );

export const useCeoEvents = (taskId: string) =>
  useLive<CeoEvent[]>(
    (set) =>
      onSnapshot(query(collection(core().db, "ceoTasks", taskId, "events"), orderBy("at", "asc")), (snap) =>
        set(
          snap.docs.map((d) => {
            const e = d.data();
            return {
              id: d.id,
              role: e.role,
              text: str(e.text),
              action: (e.action as CeoAction) ?? null,
              projectId: str(e.projectId),
              link: str(e.link),
              files: Array.isArray(e.files) ? (e.files as CeoFile[]) : [],
              error: e.error === true,
              at: toDate(e.at),
            };
          }),
        ),
        showError,
      ),
    [taskId],
  );

export const sendCeoCommand = (command: string, projectId: string | null, files: CeoFile[] = []) =>
  callCore<{ id: string }>("ceoCommand", { command, projectId, ...(files.length && { files }) });

/** Storage rules sobat same. */
export const CEO_MAX_FILE = 25 * 1024 * 1024;
export const CEO_MAX_FILES = 10;

/** Files Storage var (`ceo/{uid}/{batch}/…`) — command / reply sobat path pathavto. */
export async function uploadCeoFiles(files: File[]): Promise<CeoFile[]> {
  const uid = core().auth.currentUser?.uid;
  if (!uid) throw new Error("Not signed in");
  const batch = crypto.randomUUID().replace(/-/g, "").slice(0, 20);
  const { storage, ref, uploadBytes } = await storageFor();
  return Promise.all(
    files.map(async (f, i) => {
      const safe = `${i}-${f.name.replace(/[^\w.\-() ]+/g, "_").slice(-120) || "file"}`;
      const path = `ceo/${uid}/${batch}/${safe}`;
      const type = f.type || "application/octet-stream";
      await uploadBytes(ref(storage, path), f, { contentType: type });
      return { path, name: f.name, type, size: f.size };
    }),
  );
}

/** Jodleli file ughadnyasathi link. */
export async function ceoFileUrl(path: string) {
  const { storage, ref, getDownloadURL } = await storageFor();
  return getDownloadURL(ref(storage, path));
}

export const ceoAction = (taskId: string, action: CeoAction, extra: { text?: string; projectId?: string; files?: CeoFile[] } = {}) =>
  callCore("ceoAction", { taskId, action, ...extra, ...(extra.files && !extra.files.length && { files: undefined }) });

/** CEO agent cha Claude API key (`ceoSettings/claude`). Key swatah Secret Manager madhe — ithe fakt shevatche 4 akshar. */
export interface CeoClaude {
  hasKey: boolean;
  /** `apiKey` — per-token kharch; `subscription` — Claude plan chya limit madhe (`claude setup-token`). */
  kind: "apiKey" | "subscription";
  last4: string | null;
  setByName: string | null;
  setAt: Date | null;
}

export const useCeoClaude = () =>
  useLive<CeoClaude>(
    (set) =>
      onSnapshot(doc(core().db, "ceoSettings", "claude"), (snap) => {
        const d = snap.data() ?? {};
        set({ hasKey: d.hasKey === true, kind: d.mode === "subscription" ? "subscription" : "apiKey", last4: str(d.last4), setByName: str(d.setByName), setAt: toDate(d.setAt) });
      }, showError),
    [],
  );

export const setCeoClaudeKey = (key: string) => callCore<{ last4: string; kind: "apiKey" | "subscription" }>("ceoSetClaudeKey", { key });
export const removeCeoClaudeKey = () => callCore("ceoRemoveClaudeKey", {});

// ── Projects jodne / banvne ──────────────────────────────────────────

export interface CeoRepo {
  github: string;
  branch: string;
  empty: boolean;
  private: boolean;
  pushedAt: string;
  description: string | null;
}

/** GitHub var asle pan CEO madhe nasleli repos. */
export const listCeoRepos = () => callCore<{ repos: CeoRepo[] }>("ceoRepos", {}).then((r) => r.repos);

export const addCeoProject = (github: string, branch: string | null) => callCore<{ id: string }>("ceoAddProject", { github, branch });

export type CeoNewKind = "website" | "webapp" | "mobile" | "webMobile";

export const newCeoProject = (name: string, kind: CeoNewKind, idea: string) => callCore<{ id: string }>("ceoNewProject", { name, kind, idea });

// ── Shiklele niyam ───────────────────────────────────────────────────

export interface CeoLesson {
  id: string;
  text: string;
  /** `manual` = tumhi lihilela; nahitar konta task. */
  source: string | null;
  createdAt: Date | null;
}

/** `projectId` null = sagalya projects che (`ceoLessons`). */
export const useCeoLessons = (projectId: string | null) =>
  useLive<CeoLesson[]>(
    (set) =>
      onSnapshot(
        query(projectId ? collection(core().db, "ceoProjects", projectId, "lessons") : collection(core().db, "ceoLessons"), orderBy("createdAt", "desc"), limit(100)),
        (snap) => set(snap.docs.map((d) => ({ id: d.id, text: String(d.get("text") ?? ""), source: str(d.get("source")), createdAt: toDate(d.get("createdAt")) }))),
        showError,
      ),
    [projectId],
  );

export const addCeoLesson = (projectId: string | null, text: string) => callCore("ceoLesson", { action: "add", projectId, text });
export const deleteCeoLesson = (projectId: string | null, id: string) => callCore("ceoLesson", { action: "delete", projectId, id });
