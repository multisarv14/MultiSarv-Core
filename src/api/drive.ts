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

const LOAD_MS = 25_000;

/**
 * Any file / version → Blob. The server is asked first (access check, no audit row); the Storage read has a
 * short time limit, so a blocked or slow read ends with a plain message in seconds instead of the SDK's 1-2 min retry.
 * The audit row is written only after the file really loaded (`log`), so Activity never records a failed open.
 */
export async function fetchDriveBlob(
  item: DriveItem,
  version?: number,
  opts: { download?: boolean; log?: boolean } = {},
): Promise<{ blob: Blob; name: string; type: string }> {
  const { download = true, log = true } = opts;
  const meta = await callCore<{ path: string; name: string; type: string }>("driveFileOpen", { id: item.id, download, version, noLog: true });
  const { storage, ref, getBlob } = await storageFor();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const blob = await Promise.race([
    getBlob(ref(storage, meta.path)),
    new Promise<never>((_, rej) => {
      timer = setTimeout(() => rej(new Error(t("drive.openFailed"))), LOAD_MS);
    }),
  ]).finally(() => clearTimeout(timer));
  if (log) void callCore("driveFileLog", { id: item.id, download, version }).catch(() => undefined);
  return { blob: new Blob([blob], { type: meta.type }), name: meta.name, type: meta.type };
}

/** Save a loaded file to the PC. */
export function saveBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  Object.assign(document.createElement("a"), { href: url, download: name }).click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

/** Download (a version of) a file. Previews go through `fetchDriveBlob` + the in-app viewer instead. */
export async function openDriveFile(item: DriveItem, download = true, version?: number): Promise<void> {
  const { blob, name } = await fetchDriveBlob(item, version, { download });
  saveBlob(blob, name);
}

/** Thumbnail bytes: no audit row (a grid of thumbnails is not "opened"). */
export const fetchThumb = async (item: DriveItem): Promise<Blob> => (await fetchDriveBlob(item, undefined, { download: false, log: false })).blob;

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
