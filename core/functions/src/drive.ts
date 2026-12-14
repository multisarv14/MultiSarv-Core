/**
 * SarvDrive — company document drive (folders + files), Phase 1.
 *
 * One shared drive for everyone who has the `drive` module (Module Access: View / Edit, default none,
 * super admin always full). Firestore rules give clients NO access to `driveItems` / `drive_history`;
 * every read and write goes through these callables, and every open / download / delete is audited.
 *
 * Delete = Trash (archive, `trashed: true`). Permanent delete (`drivePurge`) works only on items that are
 * already in Trash and is confirmed in the UI. Sharing per user is Phase 2.
 */
import { getStorage } from "firebase-admin/storage";
import { logger } from "firebase-functions";

import { callable, canDeleteFile, db, fail, hasModule, loadAdmin, now, STORAGE_PREFIX, type AdminDoc } from "./shared.js";

type Data = Record<string, unknown>;
type By = { uid: string; me: AdminDoc };

const items = db.collection("driveItems");
const history = db.collection("drive_history");

/** Storage rules (`drive/{uid}/{fileId}/{name}`) sobat same. */
const MAX_FILE_MB = 50;
/** One list / search reads at most this many items into memory. */
const LOAD_LIMIT = 5000;

async function requireDrive(req: { auth?: { uid: string } | null }, perm: "view" | "edit"): Promise<By> {
  const uid = req.auth?.uid;
  if (!uid) fail("unauthenticated", "signIn");
  const me = await loadAdmin(uid!);
  if (!me?.active || !hasModule(me, "drive", perm)) fail("permission-denied", "driveDenied");
  return { uid: uid!, me: me! };
}

function cleanName(v: unknown): string {
  const s = typeof v === "string" ? v.replace(/[\\/\u0000-\u001f]+/g, " ").trim() : "";
  if (!s || s.length > 120 || s === "." || s === "..") fail("invalid-argument", "driveBadName");
  return s;
}

/** `null` = root. Any other value must be an existing, non-trashed folder. */
async function folderOf(v: unknown): Promise<string | null> {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v !== "string" || !/^[\w-]{1,64}$/.test(v)) fail("invalid-argument", "driveNotFound");
  const snap = await items.doc(v as string).get();
  if (!snap.exists || snap.get("type") !== "folder" || snap.get("trashed") === true) fail("not-found", "driveNotFound");
  return v as string;
}

async function itemOf(v: unknown) {
  if (typeof v !== "string" || !/^[\w-]{1,64}$/.test(v)) fail("invalid-argument", "driveNotFound");
  const snap = await items.doc(v as string).get();
  if (!snap.exists) fail("not-found", "driveNotFound");
  return snap;
}

const log = (by: By, action: string, itemId: string, name: string, extra: Data = {}) =>
  history.add({ action, itemId, name, by: by.uid, byName: by.me.name, ...extra, at: now() });

const ms = (v: unknown): number => (v && typeof (v as { toMillis?: unknown }).toMillis === "function" ? (v as { toMillis(): number }).toMillis() : 0);

function toRow(id: string, d: Data) {
  return {
    id,
    type: d.type as "folder" | "file",
    name: String(d.name ?? ""),
    parentId: (d.parentId as string | null) ?? null,
    size: Number(d.size ?? 0),
    mime: String(d.mime ?? ""),
    ownerUid: String(d.ownerUid ?? ""),
    ownerName: String(d.ownerName ?? ""),
    trashed: d.trashed === true,
    createdAt: ms(d.createdAt),
    updatedAt: ms(d.updatedAt),
    trashedAt: ms(d.trashedAt),
  };
}

/** Walk up to the root. Capped, and tolerant of a deleted ancestor. */
async function ancestors(parentId: string | null) {
  const out: { id: string; name: string }[] = [];
  let cur = parentId;
  for (let i = 0; cur && i < 30; i++) {
    const s = await items.doc(cur).get();
    if (!s.exists) break;
    out.unshift({ id: cur, name: String(s.get("name") ?? "") });
    cur = (s.get("parentId") as string | null) ?? null;
  }
  return out;
}

/**
 * list: `folder` (a folder, or root when parentId is empty), `recent` (latest files), `trash`.
 * `q` searches names across all non-trashed items. Folders first, then name, unless `recent` / `trash`.
 */
export const driveList = callable<{ view?: string; parentId?: string | null; q?: string }>(async (req) => {
  await requireDrive(req, "view");
  const view = req.data.view === "recent" || req.data.view === "trash" ? req.data.view : "folder";
  const q = typeof req.data.q === "string" ? req.data.q.trim().toLowerCase().slice(0, 80) : "";

  let parentId: string | null = null;
  let snap;
  if (view === "trash") {
    snap = await items.where("trashed", "==", true).limit(LOAD_LIMIT).get();
  } else if (view === "recent" || q) {
    snap = await items.where("trashed", "==", false).limit(LOAD_LIMIT).get();
  } else {
    if (req.data.parentId) {
      const p = await itemOf(req.data.parentId);
      if (p.get("type") !== "folder" || p.get("trashed") === true) fail("not-found", "driveNotFound");
      parentId = p.id;
    }
    snap = await items.where("parentId", "==", parentId).limit(LOAD_LIMIT).get();
  }

  let rows = snap.docs.map((d) => toRow(d.id, d.data()));
  if (view === "folder" && !q) rows = rows.filter((r) => !r.trashed);
  // Trash shows only what was trashed directly: a trashed folder's children stay inside it.
  if (view === "trash") {
    const trashedIds = new Set(rows.map((r) => r.id));
    rows = rows.filter((r) => !r.parentId || !trashedIds.has(r.parentId));
  }
  if (q) rows = rows.filter((r) => r.name.toLowerCase().includes(q));

  if (view === "recent") rows = rows.filter((r) => r.type === "file").sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 50);
  else if (view === "trash") rows.sort((a, b) => b.trashedAt - a.trashedAt);
  else rows.sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === "folder" ? -1 : 1));

  return { rows, path: view === "folder" && !q ? await ancestors(parentId) : [], truncated: snap.size >= LOAD_LIMIT };
});

export const driveCreateFolder = callable<{ parentId?: string | null; name?: string }>(async (req) => {
  const by = await requireDrive(req, "edit");
  const name = cleanName(req.data.name);
  const parentId = await folderOf(req.data.parentId);
  const ref = items.doc();
  await ref.set({
    type: "folder",
    name,
    parentId,
    ownerUid: by.uid,
    ownerName: by.me.name,
    trashed: false,
    createdAt: now(),
    updatedAt: now(),
  });
  await log(by, "folderCreate", ref.id, name);
  return { id: ref.id };
});

/** After the browser uploaded to Storage: verify the object (path, size, type) and create the file item. */
export const driveRegisterFile = callable<{ parentId?: string | null; path?: string; name?: string }>(async (req) => {
  const by = await requireDrive(req, "edit");
  const name = cleanName(req.data.name);
  const parentId = await folderOf(req.data.parentId);
  const path = typeof req.data.path === "string" ? req.data.path : "";
  // Only the caller's own upload folder: drive/{uid}/{fileId}/{file}.
  const prefix = `${STORAGE_PREFIX}drive/${by.uid}/`;
  if (!path.startsWith(prefix) || path.includes("..") || path.split("/").length !== prefix.split("/").length + 1) fail("invalid-argument", "driveBadFile");
  const file = getStorage().bucket().file(path);
  const [exists] = await file.exists();
  if (!exists) fail("not-found", "driveBadFile");
  const [meta] = await file.getMetadata();
  const size = Number(meta.size ?? 0);
  if (size <= 0 || size > MAX_FILE_MB * 1024 * 1024) {
    await file.delete().catch(() => undefined);
    fail("invalid-argument", "driveTooBig");
  }
  const ref = items.doc();
  await ref.set({
    type: "file",
    name,
    parentId,
    size,
    mime: String(meta.contentType ?? "application/octet-stream"),
    path,
    ownerUid: by.uid,
    ownerName: by.me.name,
    trashed: false,
    createdAt: now(),
    updatedAt: now(),
  });
  await log(by, "fileUpload", ref.id, name, { size });
  return { id: ref.id };
});

export const driveRename = callable<{ id?: string; name?: string }>(async (req) => {
  const by = await requireDrive(req, "edit");
  const snap = await itemOf(req.data.id);
  if (snap.get("trashed") === true) fail("failed-precondition", "driveTrashed");
  const name = cleanName(req.data.name);
  await snap.ref.update({ name, updatedAt: now() });
  await log(by, "rename", snap.id, name, { from: snap.get("name") });
  return { ok: true };
});

export const driveMove = callable<{ id?: string; parentId?: string | null }>(async (req) => {
  const by = await requireDrive(req, "edit");
  const snap = await itemOf(req.data.id);
  if (snap.get("trashed") === true) fail("failed-precondition", "driveTrashed");
  const parentId = await folderOf(req.data.parentId);
  if (snap.get("type") === "folder") {
    // A folder can't move into itself or any of its own sub-folders.
    if (parentId === snap.id) fail("failed-precondition", "driveMoveInto");
    for (const a of await ancestors(parentId)) if (a.id === snap.id) fail("failed-precondition", "driveMoveInto");
  }
  await snap.ref.update({ parentId, updatedAt: now() });
  await log(by, "move", snap.id, String(snap.get("name")), { to: parentId });
  return { ok: true };
});

/** Trash (archive) / restore. A restored item goes back to its folder, or to the root when that folder is gone or trashed. */
export const driveTrash = callable<{ id?: string; trashed?: boolean }>(async (req) => {
  const by = await requireDrive(req, "edit");
  const snap = await itemOf(req.data.id);
  const trashed = req.data.trashed !== false;
  if (trashed) {
    await snap.ref.update({ trashed: true, trashedAt: now(), trashedBy: by.uid, updatedAt: now() });
  } else {
    const pid = (snap.get("parentId") as string | null) ?? null;
    let parentId: string | null = null;
    if (pid) {
      const p = await items.doc(pid).get();
      if (p.exists && p.get("trashed") !== true) parentId = pid;
    }
    await snap.ref.update({ trashed: false, trashedAt: null, parentId, updatedAt: now() });
  }
  await log(by, trashed ? "trash" : "restore", snap.id, String(snap.get("name")));
  return { ok: true };
});

/** Permanent delete — only from Trash. A folder removes everything inside it, Storage files included. */
export const drivePurge = callable<{ id?: string }>(async (req) => {
  const by = await requireDrive(req, "edit");
  const snap = await itemOf(req.data.id);
  if (snap.get("trashed") !== true) fail("failed-precondition", "driveNotTrashed");

  const toDelete = [snap];
  if (snap.get("type") === "folder") {
    let level = [snap.id];
    for (let depth = 0; level.length && depth < 30; depth++) {
      const next: string[] = [];
      for (let i = 0; i < level.length; i += 30) {
        const kids = await items.where("parentId", "in", level.slice(i, i + 30)).get();
        for (const k of kids.docs) {
          toDelete.push(k);
          if (k.get("type") === "folder") next.push(k.id);
        }
      }
      level = next;
    }
  }
  for (const d of toDelete) {
    const path = d.get("path");
    if (typeof path === "string" && canDeleteFile(path))
      await getStorage().bucket().file(path).delete().catch((err) => logger.warn("drive file delete failed", { path, err }));
  }
  for (let i = 0; i < toDelete.length; i += 400) {
    const batch = db.batch();
    for (const d of toDelete.slice(i, i + 400)) batch.delete(d.ref);
    await batch.commit();
  }
  await log(by, "purge", snap.id, String(snap.get("name")), { count: toDelete.length });
  return { ok: true, count: toDelete.length };
});

/** Audit first (who opened what, when); the browser then reads Storage (rules: drive View). */
export const driveFileOpen = callable<{ id?: string; download?: boolean }>(async (req) => {
  const by = await requireDrive(req, "view");
  const snap = await itemOf(req.data.id);
  if (snap.get("type") !== "file") fail("invalid-argument", "driveBadFile");
  await log(by, req.data.download ? "fileDownload" : "fileView", snap.id, String(snap.get("name")));
  return { path: snap.get("path"), name: snap.get("name"), type: snap.get("mime"), size: snap.get("size") };
});
