import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";

import { t } from "@/i18n";
import { callCore, core, storageFor } from "@/lib/firebase";
import { STORAGE_PREFIX } from "@/lib/env";

/** SarvDrive — all reads / writes go through the core `drive*` callables (Firestore rules give clients no access). */

export type DriveView = "folder" | "recent" | "trash";

export interface DriveItem {
  id: string;
  type: "folder" | "file";
  name: string;
  parentId: string | null;
  size: number;
  mime: string;
  ownerUid: string;
  ownerName: string;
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

/** Upload to Storage (rules: Drive Edit, own uid folder), then the server verifies and records the file. */
export async function uploadDriveFile(parentId: string | null, file: File) {
  if (file.size > DRIVE_MAX_FILE) throw new Error(t("drive.tooBig"));
  const uid = core().auth.currentUser?.uid;
  if (!uid) throw new Error(t("core.err.signIn"));
  const safe = file.name.replace(/[^\w.\-() ]+/g, "_").slice(-120) || "file";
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
export async function openDriveFile(item: DriveItem, download = false): Promise<boolean> {
  const meta = await callCore<{ path: string; name: string; type: string }>("driveFileOpen", { id: item.id, download });
  const { storage, ref, getBlob } = await storageFor();
  const blob = await getBlob(ref(storage, meta.path));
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
