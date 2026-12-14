/**
 * SarvDrive — company document drive (folders + files) with per-user sharing.
 *
 * Access model (Google Drive style):
 *  - Module Access `drive` (View / Edit, default none, super admin always full) decides who can use SarvDrive at all.
 *  - Inside it every item is private to its owner until shared. Sharing a folder (Viewer / Editor) covers
 *    everything inside it. Each item stores:
 *      shares  — direct shares on this item          { uid: "viewer" | "editor" }
 *      acl     — effective access = owner (editor) + parent's acl + shares
 *      members — keys of acl (Storage rules read this to allow a file download)
 *      editors — uids with editor access
 *    `propagate` recomputes acl for an item and everything under it (after share / move).
 *  - Firestore rules give clients NO access to `driveItems` / `drive_history`; every read and write goes through
 *    these callables, and every open / download / share / delete is audited.
 *
 * Delete = Trash (archive). Permanent delete (`drivePurge`) works only on items already in Trash, owner / super only.
 */
import { FieldPath, type DocumentReference, type DocumentSnapshot } from "firebase-admin/firestore";
import { getStorage } from "firebase-admin/storage";
import { logger } from "firebase-functions";

import { callable, canDeleteFile, db, fail, FieldValue, hasModule, loadAdmin, now, STORAGE_PREFIX, type AdminDoc } from "./shared.js";

type Data = Record<string, unknown>;
type By = { uid: string; me: AdminDoc };
type Level = "viewer" | "editor";
type Acl = Record<string, Level>;
type Role = "owner" | Level;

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

const validId = (v: unknown): v is string => typeof v === "string" && /^[\w-]{1,64}$/.test(v);

// ── Access ───────────────────────────────────────────────────────────

/** Owner and super admin: full control. Others: their level in the item's effective acl, or null (no access). */
function roleOf(d: Data, by: By): Role | null {
  if (by.me.role === "superAdmin" || d.ownerUid === by.uid) return "owner";
  const r = (d.acl as Acl | undefined)?.[by.uid];
  return r === "editor" || r === "viewer" ? r : null;
}

/** Load an item the caller can at least view; `need` raises the bar (editor / owner). */
async function itemFor(id: unknown, by: By, need: Role = "viewer") {
  if (!validId(id)) fail("invalid-argument", "driveNotFound");
  const snap = await items.doc(id as string).get();
  if (!snap.exists) fail("not-found", "driveNotFound");
  const role = roleOf(snap.data()!, by);
  if (!role) fail("not-found", "driveNotFound");
  const rank = { viewer: 1, editor: 2, owner: 3 };
  if (rank[role!] < rank[need]) fail("permission-denied", need === "owner" ? "driveNotOwner" : "driveReadOnly");
  return { snap, role: role! };
}

/** `null` = root. Any other value must be a non-trashed folder the caller can edit. */
async function parentFor(v: unknown, by: By, need: Role = "editor"): Promise<DocumentSnapshot | null> {
  if (v === null || v === undefined || v === "") return null;
  const { snap } = await itemFor(v, by, need);
  if (snap.get("type") !== "folder" || snap.get("trashed") === true) fail("not-found", "driveNotFound");
  return snap;
}

function mergeAcl(owner: string, parent: Acl, shares: Acl): Acl {
  const out: Acl = {};
  const put = (u: string, r: Level) => {
    if (out[u] !== "editor") out[u] = r;
  };
  put(owner, "editor");
  for (const [u, r] of Object.entries(parent)) put(u, r);
  for (const [u, r] of Object.entries(shares)) put(u, r);
  return out;
}

const aclFields = (acl: Acl) => ({
  acl,
  members: Object.keys(acl),
  editors: Object.keys(acl).filter((u) => acl[u] === "editor"),
});

/** Recompute the effective acl of an item and everything under it (after share / move). */
async function propagate(id: string) {
  const snap = await items.doc(id).get();
  if (!snap.exists) return;
  const pid = (snap.get("parentId") as string | null) ?? null;
  const parentAcl: Acl = pid ? (((await items.doc(pid).get()).get("acl") as Acl | undefined) ?? {}) : {};
  const own = mergeAcl(String(snap.get("ownerUid")), parentAcl, (snap.get("shares") as Acl | undefined) ?? {});
  const writes: [DocumentReference, Data][] = [[snap.ref, aclFields(own)]];

  let level = new Map<string, Acl>();
  if (snap.get("type") === "folder") level.set(id, own);
  for (let depth = 0; level.size && depth < 30; depth++) {
    const next = new Map<string, Acl>();
    const ids = [...level.keys()];
    for (let i = 0; i < ids.length; i += 30) {
      const kids = await items.where("parentId", "in", ids.slice(i, i + 30)).get();
      for (const k of kids.docs) {
        const acl = mergeAcl(String(k.get("ownerUid")), level.get(String(k.get("parentId"))) ?? {}, (k.get("shares") as Acl | undefined) ?? {});
        writes.push([k.ref, aclFields(acl)]);
        if (k.get("type") === "folder") next.set(k.id, acl);
      }
    }
    level = next;
  }
  for (let i = 0; i < writes.length; i += 400) {
    const batch = db.batch();
    for (const [ref, data] of writes.slice(i, i + 400)) batch.update(ref, data);
    await batch.commit();
  }
}

const log = (by: By, action: string, itemId: string, name: string, extra: Data = {}) =>
  history.add({ action, itemId, name, by: by.uid, byName: by.me.name, ...extra, at: now() });

const ms = (v: unknown): number => (v && typeof (v as { toMillis?: unknown }).toMillis === "function" ? (v as { toMillis(): number }).toMillis() : 0);

function toRow(id: string, d: Data, by: By) {
  return {
    id,
    type: d.type as "folder" | "file",
    name: String(d.name ?? ""),
    parentId: (d.parentId as string | null) ?? null,
    size: Number(d.size ?? 0),
    mime: String(d.mime ?? ""),
    ownerUid: String(d.ownerUid ?? ""),
    ownerName: String(d.ownerName ?? ""),
    role: roleOf(d, by) ?? "viewer",
    shared: Object.keys((d.acl as Acl | undefined) ?? {}).length > 1,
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

// ── Reads ────────────────────────────────────────────────────────────

/**
 * view: `folder` (My Drive root / a folder), `shared` (shared with me), `recent` (latest files), `trash`.
 * `q` searches names across everything the caller can see (not trash).
 */
export const driveList = callable<{ view?: string; parentId?: string | null; q?: string }>(async (req) => {
  const by = await requireDrive(req, "view");
  const view = (["recent", "trash", "shared"] as const).find((v) => v === req.data.view) ?? "folder";
  const q = typeof req.data.q === "string" ? req.data.q.trim().toLowerCase().slice(0, 80) : "";

  let rows;
  let path: { id: string; name: string }[] = [];
  let truncated = false;

  if (view === "folder" && !q) {
    let parentId: string | null = null;
    let snap;
    if (req.data.parentId) {
      const { snap: p } = await itemFor(req.data.parentId, by);
      if (p.get("type") !== "folder" || p.get("trashed") === true) fail("not-found", "driveNotFound");
      parentId = p.id;
      snap = await items.where("parentId", "==", parentId).limit(LOAD_LIMIT).get();
    } else {
      snap = await items.where("parentId", "==", null).where("ownerUid", "==", by.uid).limit(LOAD_LIMIT).get();
    }
    truncated = snap.size >= LOAD_LIMIT;
    rows = snap.docs.filter((d) => roleOf(d.data(), by) && d.get("trashed") !== true).map((d) => toRow(d.id, d.data(), by));
    path = await ancestors(parentId);
  } else {
    const snap = await items.where("members", "array-contains", by.uid).limit(LOAD_LIMIT).get();
    truncated = snap.size >= LOAD_LIMIT;
    const all = snap.docs.map((d) => toRow(d.id, d.data(), by));
    const ids = new Set(all.map((r) => r.id));
    if (view === "trash") {
      // Only what was trashed directly: a trashed folder's children stay inside it.
      rows = all.filter((r) => r.trashed && !(r.parentId && ids.has(r.parentId) && all.find((x) => x.id === r.parentId)?.trashed));
    } else {
      rows = all.filter((r) => !r.trashed);
      if (view === "shared") rows = rows.filter((r) => r.ownerUid !== by.uid && !(r.parentId && ids.has(r.parentId)));
      if (view === "recent") rows = rows.filter((r) => r.type === "file");
    }
  }

  if (q) rows = rows.filter((r) => r.name.toLowerCase().includes(q));
  if (view === "recent") rows = rows.sort((a, b) => b.updatedAt - a.updatedAt).slice(0, 50);
  else if (view === "trash") rows.sort((a, b) => b.trashedAt - a.trashedAt);
  else rows.sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === "folder" ? -1 : 1));

  return { rows, path, truncated };
});

/** Active Core users who can use SarvDrive — the "share with" picker. */
export const driveUsers = callable(async (req) => {
  const by = await requireDrive(req, "view");
  const snap = await db.collection("admins").where("active", "==", true).get();
  return {
    users: snap.docs
      .filter((d) => d.id !== by.uid && hasModule(d.data() as AdminDoc, "drive", "view"))
      .map((d) => ({ uid: d.id, name: String(d.get("name") ?? ""), email: String(d.get("email") ?? "") }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  };
});

/** Who has access to an item (direct shares and inherited), and whether the caller can change it. */
export const driveShareInfo = callable<{ id?: string }>(async (req) => {
  const by = await requireDrive(req, "view");
  const { snap, role } = await itemFor(req.data.id, by);
  const shares = (snap.get("shares") as Acl | undefined) ?? {};
  const acl = (snap.get("acl") as Acl | undefined) ?? {};
  const owner = String(snap.get("ownerUid"));
  const uids = Object.keys(acl).filter((u) => u !== owner);
  const admins = await Promise.all(uids.map((u) => loadAdmin(u)));
  return {
    role,
    owner: { uid: owner, name: String(snap.get("ownerName") ?? "") },
    people: uids.map((u, i) => ({
      uid: u,
      name: admins[i]?.name ?? "",
      email: admins[i]?.email ?? "",
      role: acl[u],
      inherited: !shares[u],
    })),
  };
});

/** Activity of one item (newest first). */
export const driveActivity = callable<{ id?: string }>(async (req) => {
  const by = await requireDrive(req, "view");
  const { snap } = await itemFor(req.data.id, by);
  const h = await history.where("itemId", "==", snap.id).limit(200).get();
  return {
    rows: h.docs
      .map((d) => ({ id: d.id, action: String(d.get("action")), byName: String(d.get("byName") ?? ""), at: ms(d.get("at")), to: d.get("to") ?? null, from: d.get("from") ?? null }))
      .sort((a, b) => b.at - a.at)
      .slice(0, 50),
  };
});

// ── Writes ───────────────────────────────────────────────────────────

export const driveCreateFolder = callable<{ parentId?: string | null; name?: string }>(async (req) => {
  const by = await requireDrive(req, "edit");
  const name = cleanName(req.data.name);
  const parent = await parentFor(req.data.parentId, by);
  const ref = items.doc();
  await ref.set({
    type: "folder",
    name,
    parentId: parent?.id ?? null,
    ownerUid: by.uid,
    ownerName: by.me.name,
    shares: {},
    ...aclFields(mergeAcl(by.uid, (parent?.get("acl") as Acl | undefined) ?? {}, {})),
    trashed: false,
    createdAt: now(),
    updatedAt: now(),
  });
  await log(by, "folderCreate", ref.id, name);
  return { id: ref.id };
});

/** After the browser uploaded to Storage: verify the object (path, size, type) and create the file item (doc id = fileId in the path). */
export const driveRegisterFile = callable<{ parentId?: string | null; path?: string; name?: string }>(async (req) => {
  const by = await requireDrive(req, "edit");
  const name = cleanName(req.data.name);
  const path = typeof req.data.path === "string" ? req.data.path : "";
  // Only the caller's own upload folder: drive/{uid}/{fileId}/{file}.
  const prefix = `${STORAGE_PREFIX}drive/${by.uid}/`;
  const parts = path.split("/");
  if (!path.startsWith(prefix) || path.includes("..") || parts.length !== prefix.split("/").length + 1) fail("invalid-argument", "driveBadFile");
  const fileId = parts[parts.length - 2];
  if (!validId(fileId)) fail("invalid-argument", "driveBadFile");
  const file = getStorage().bucket().file(path);
  const discard = () => file.delete().catch(() => undefined);

  let parent: DocumentSnapshot | null;
  try {
    parent = await parentFor(req.data.parentId, by);
  } catch (e) {
    await discard();
    throw e;
  }
  const [exists] = await file.exists();
  if (!exists) fail("not-found", "driveBadFile");
  const [meta] = await file.getMetadata();
  const size = Number(meta.size ?? 0);
  if (size <= 0 || size > MAX_FILE_MB * 1024 * 1024) {
    await discard();
    fail("invalid-argument", "driveTooBig");
  }
  const ref = items.doc(fileId);
  if ((await ref.get()).exists) fail("already-exists", "driveBadFile");
  await ref.set({
    type: "file",
    name,
    parentId: parent?.id ?? null,
    size,
    mime: String(meta.contentType ?? "application/octet-stream"),
    path,
    ownerUid: by.uid,
    ownerName: by.me.name,
    shares: {},
    ...aclFields(mergeAcl(by.uid, (parent?.get("acl") as Acl | undefined) ?? {}, {})),
    trashed: false,
    createdAt: now(),
    updatedAt: now(),
  });
  await log(by, "fileUpload", ref.id, name, { size });
  return { id: ref.id };
});

export const driveRename = callable<{ id?: string; name?: string }>(async (req) => {
  const by = await requireDrive(req, "edit");
  const { snap } = await itemFor(req.data.id, by, "editor");
  if (snap.get("trashed") === true) fail("failed-precondition", "driveTrashed");
  const name = cleanName(req.data.name);
  await snap.ref.update({ name, updatedAt: now() });
  await log(by, "rename", snap.id, name, { from: snap.get("name") });
  return { ok: true };
});

export const driveMove = callable<{ id?: string; parentId?: string | null }>(async (req) => {
  const by = await requireDrive(req, "edit");
  const { snap } = await itemFor(req.data.id, by, "editor");
  if (snap.get("trashed") === true) fail("failed-precondition", "driveTrashed");
  const parent = await parentFor(req.data.parentId, by);
  const parentId = parent?.id ?? null;
  if (snap.get("type") === "folder") {
    // A folder can't move into itself or any of its own sub-folders.
    if (parentId === snap.id) fail("failed-precondition", "driveMoveInto");
    for (const a of await ancestors(parentId)) if (a.id === snap.id) fail("failed-precondition", "driveMoveInto");
  }
  await snap.ref.update({ parentId, updatedAt: now() });
  await propagate(snap.id);
  await log(by, "move", snap.id, String(snap.get("name")), { to: parentId });
  return { ok: true };
});

/** Trash (archive) / restore. A restored item goes back to its folder, or to the root when that folder is gone or trashed. */
export const driveTrash = callable<{ id?: string; trashed?: boolean }>(async (req) => {
  const by = await requireDrive(req, "edit");
  const { snap } = await itemFor(req.data.id, by, "editor");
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
    if (parentId !== pid) await propagate(snap.id);
  }
  await log(by, trashed ? "trash" : "restore", snap.id, String(snap.get("name")));
  return { ok: true };
});

/** Permanent delete — only from Trash, owner / super admin only. A folder removes everything inside it, Storage files included. */
export const drivePurge = callable<{ id?: string }>(async (req) => {
  const by = await requireDrive(req, "edit");
  const { snap } = await itemFor(req.data.id, by, "owner");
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

/** Share an item with one Core user (Viewer / Editor), or remove them (`role: null`). Owner / super admin only. */
export const driveShare = callable<{ id?: string; uid?: string; role?: string | null }>(async (req) => {
  const by = await requireDrive(req, "edit");
  const { snap } = await itemFor(req.data.id, by, "owner");
  if (snap.get("trashed") === true) fail("failed-precondition", "driveTrashed");
  const target = req.data.uid;
  if (!validId(target) || target === snap.get("ownerUid")) fail("invalid-argument", "driveShareBad");
  const role = req.data.role === "viewer" || req.data.role === "editor" ? req.data.role : null;

  if (role) {
    const admin = await loadAdmin(target as string);
    if (!admin?.active || !hasModule(admin, "drive", "view")) fail("failed-precondition", "driveShareNoAccess");
    // An editor needs the module's Edit permission too, or the Storage upload rule and `drive*` writes would refuse them.
    if (role === "editor" && !hasModule(admin, "drive", "edit")) fail("failed-precondition", "driveShareNoEdit");
  }
  await snap.ref.update(new FieldPath("shares", target as string), role ?? FieldValue.delete(), "updatedAt", now());
  await propagate(snap.id);
  await log(by, role ? "share" : "unshare", snap.id, String(snap.get("name")), { to: target, level: role });

  if (role) {
    await db.collection("admins").doc(target as string).collection("inbox").add({
      title: "SarvDrive",
      body: `${by.me.name} shared "${snap.get("name")}" with you (${role}).`,
      byName: by.me.name,
      isRead: false,
      createdAt: now(),
    });
  }
  return { ok: true };
});

/** Audit first (who opened what, when); the browser then reads Storage (rules: Drive View + member of the file). */
export const driveFileOpen = callable<{ id?: string; download?: boolean }>(async (req) => {
  const by = await requireDrive(req, "view");
  const { snap } = await itemFor(req.data.id, by);
  if (snap.get("type") !== "file") fail("invalid-argument", "driveBadFile");
  await log(by, req.data.download ? "fileDownload" : "fileView", snap.id, String(snap.get("name")));
  return { path: snap.get("path"), name: snap.get("name"), type: snap.get("mime"), size: snap.get("size") };
});
