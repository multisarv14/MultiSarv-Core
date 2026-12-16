import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";

import { t } from "@/i18n";
import { callCore, core, storageFor } from "@/lib/firebase";
import { STORAGE_PREFIX } from "@/lib/env";

/** SarvDrive — all reads / writes go through the core `drive*` callables (Firestore rules give clients no access). */

export type DriveView = "folder" | "shared" | "starred" | "recent" | "trash";

export interface DriveItem {
  id: string;
  type: "folder" | "file";
  name: string;
  parentId: string | null;
  size: number;
  mime: string;
  ownerUid: string;
  ownerName: string;
  /** Your access: owner, or the level someone shared with you. */
  role: "owner" | "editor" | "viewer";
  /** Shared with at least one other person. */
  shared: boolean;
  /** Starred by you (personal). */
  starred: boolean;
  labels: string[];
  /** Older versions kept. */
  versions: number;
  trashed: boolean;
  createdAt: number;
  updatedAt: number;
  trashedAt: number;
}

export interface DriveList {
  rows: DriveItem[];
  path: { id: string; name: string }[];
  truncated: boolean;
}

/** Storage rules + functions `drive.ts` MAX_FILE_MB sobat same. */
export const DRIVE_MAX_FILE = 50 * 1024 * 1024;

const KEY = "drive";

export function useDriveList(view: DriveView, parentId: string | null, q: string) {
  return useQuery({
    queryKey: [KEY, view, parentId, q],
    queryFn: () => callCore<DriveList>("driveList", { view, parentId, q }, { timeout: 20_000 }),
    placeholderData: keepPreviousData,
    retry: 1,
  });
}

export function useDriveRefresh() {
  const qc = useQueryClient();
  return () => qc.invalidateQueries({ queryKey: [KEY] });
}

export const createDriveFolder = (parentId: string | null, name: string) => callCore("driveCreateFolder", { parentId, name });
export const renameDriveItem = (id: string, name: string) => callCore("driveRename", { id, name });
export const moveDriveItem = (id: string, parentId: string | null) => callCore("driveMove", { id, parentId });
export const trashDriveItem = (id: string, trashed: boolean) => callCore("driveTrash", { id, trashed });
export const purgeDriveItem = (id: string) => callCore("drivePurge", { id });

// ── Sharing (Phase 2) ────────────────────────────────────────────────

export type DriveLevel = "viewer" | "editor";

export interface DrivePerson {
  uid: string;
  name: string;
  email: string;
  role: DriveLevel;
  /** Comes from a shared parent folder, so it can't be removed here. */
  inherited: boolean;
}

export interface DriveShareInfo {
  role: "owner" | DriveLevel;
  owner: { uid: string; name: string };
  people: DrivePerson[];
}

export interface DriveActivityRow {
  id: string;
  action: string;
  byName: string;
  at: number;
  to: string | null;
  from: string | null;
}

export const useDriveUsers = (enabled: boolean) =>
  useQuery({
    queryKey: [KEY, "users"],
    queryFn: () => callCore<{ users: { uid: string; name: string; email: string }[] }>("driveUsers", {}),
    enabled,
    staleTime: 60_000,
  });

export const useDriveShareInfo = (id: string) =>
  useQuery({ queryKey: [KEY, "share", id], queryFn: () => callCore<DriveShareInfo>("driveShareInfo", { id }) });

export const useDriveActivity = (id: string) =>
  useQuery({ queryKey: [KEY, "activity", id], queryFn: () => callCore<{ rows: DriveActivityRow[] }>("driveActivity", { id }) });

// ── Phase 3: star, labels, versions, quota, bulk, save-to-drive ──────

export interface DriveVersion {
  index: number;
  size: number;
  at: number;
  byName: string;
}

export const starDriveItem = (id: string, starred: boolean) => callCore("driveStar", { id, starred });
export const setDriveLabels = (id: string, labels: string[]) => callCore("driveLabels", { id, labels });
export const restoreDriveVersion = (id: string, index: number) => callCore("driveRestoreVersion", { id, index });
export const setDriveQuota = (quotaMb: number) => callCore("driveSetQuota", { quotaMb });

export const useDriveVersions = (id: string, enabled: boolean) =>
  useQuery({
    queryKey: [KEY, "versions", id],
    queryFn: () =>
      callCore<{ current: { size: number; at: number; byName: string }; versions: DriveVersion[] }>("driveVersions", { id }),
    enabled,
  });

export const useDriveUsage = () =>
  useQuery({ queryKey: [KEY, "usage"], queryFn: () => callCore<{ used: number; quota: number }>("driveUsage", {}), staleTime: 30_000 });

/** Upload a new version of an existing file (same Storage folder as the file, so its members also gate the version). */
export async function uploadDriveVersion(item: DriveItem, file: File) {
  if (file.size > DRIVE_MAX_FILE) throw new Error(t("drive.tooBig"));
  const uid = core().auth.currentUser?.uid;
  if (!uid) throw new Error(t("core.err.signIn"));
  const safe = file.name.replace(/[^\w.\-() ]+/g, "_").slice(-100) || "file";
  const path = `${STORAGE_PREFIX}drive/${uid}/${item.id}/v${Date.now()}-${safe}`;
  const { storage, ref, uploadBytes } = await storageFor();
  await uploadBytes(ref(storage, path), file, { contentType: file.type || "application/octet-stream" });
  return callCore("driveAddVersion", { id: item.id, path });
}

/** "Save to SarvDrive" for a Storage attachment (Corporate / Ticket / Chat). Lands in the "From Core" folder. */
export const saveToDrive = (path: string, name?: string) => callCore<{ id: string; folderId: string }>("driveImport", { path, name });

const LOAD_LIMIT_MS = 10_000;
const RETRY_LIMIT_MS = 6_000;

/**
 * Storage object → Blob, with a hard time limit (DEV-000166).
 * The file bytes come straight from the Storage bucket, so the bucket must allow this web address (CORS). When it
 * does not, the browser blocks every answer and the Storage SDK keeps retrying for minutes, which looked like a
 * spinner that never stops. Now retries stop after 6 seconds and the user sees a clear error after 10 at most.
 * The real fix is the bucket CORS setting in `core/storage.cors.json` (applied by hand, see that file's notes in the PR).
 */
async function loadStorageBlob(path: string): Promise<Blob> {
  const { storage, ref, getBlob } = await storageFor();
  const s = storage as unknown as { maxOperationRetryTime: number; maxDownloadRetryTime?: number };
  s.maxOperationRetryTime = RETRY_LIMIT_MS;
  s.maxDownloadRetryTime = RETRY_LIMIT_MS;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(t("drive.loadFailed"))), LOAD_LIMIT_MS);
  });
  try {
    return await Promise.race([
      getBlob(ref(storage, path)).catch((e: { code?: string }) => {
        // A blocked (CORS) or dropped answer reaches the SDK as "retry limit exceeded" / "unknown": say what to do.
        if (e?.code === "storage/retry-limit-exceeded" || e?.code === "storage/unknown") throw new Error(t("drive.loadFailed"));
        throw e;
      }),
      limit,
    ]);
  } finally {
    clearTimeout(timer);
  }
}

/** File → object URL for the in-app preview (audited as "open", not as a download). Caller revokes the URL. */
export async function loadDrivePreview(item: DriveItem): Promise<{ url: string; name: string; type: string; previewable: boolean }> {
  const meta = await callCore<{ path: string; name: string; type: string }>("driveFileOpen", { id: item.id, download: false });
  const blob = await loadStorageBlob(meta.path);
  const url = URL.createObjectURL(new Blob([blob], { type: meta.type }));
  return { url, name: meta.name, type: meta.type, previewable: /^(application\/pdf|image\/|text\/)/.test(meta.type) };
}

/** Version / any file → Blob (audited like a download). */
export async function fetchDriveBlob(item: DriveItem, version?: number): Promise<{ blob: Blob; name: string }> {
  const meta = await callCore<{ path: string; name: string; type: string }>("driveFileOpen", { id: item.id, download: true, version });
  const blob = await loadStorageBlob(meta.path);
  return { blob: new Blob([blob], { type: meta.type }), name: meta.name };
}

export const shareDriveItem =(id: string, uid: string, role: DriveLevel | null) => callCore("driveShare", { id, uid, role });

/** Upload to Storage (rules: Drive Edit, own uid folder), then the server verifies and records the file. */
export async function uploadDriveFile(parentId: string | null, file: File) {
  if (file.size > DRIVE_MAX_FILE) throw new Error(t("drive.tooBig"));
  const uid = core().auth.currentUser?.uid;
  if (!uid) throw new Error(t("core.err.signIn"));
  const safe = file.name.replace(/[^\w.\-() ]+/g, "_").slice(-120) || "file";
  // The server uses this id as the Firestore doc id too, so Storage rules can look the file's members up by it.
  const fileId = crypto.randomUUID();
  const path = `${STORAGE_PREFIX}drive/${uid}/${fileId}/${safe}`;
  const { storage, ref, uploadBytes } = await storageFor();
  await uploadBytes(ref(storage, path), file, { contentType: file.type || "application/octet-stream" });
  return callCore("driveRegisterFile", { parentId, path, name: file.name });
}

/**
 * Open / download — `driveFileOpen` first (audit), then Storage (rules: Drive View).
 * No public download URL, so a link that leaks does not work. Returns false when it fell back to download.
 */
export async function openDriveFile(item: DriveItem, download = false, version?: number): Promise<boolean> {
  const meta = await callCore<{ path: string; name: string; type: string }>("driveFileOpen", { id: item.id, download, version });
  const blob = await loadStorageBlob(meta.path);
  const url = URL.createObjectURL(new Blob([blob], { type: meta.type }));
  const previewable = /^(application\/pdf|image\/|text\/)/.test(meta.type);
  if (download || !previewable) {
    Object.assign(document.createElement("a"), { href: url, download: meta.name }).click();
  } else {
    window.open(url, "_blank", "noopener");
  }
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
  return !download && previewable;
}
