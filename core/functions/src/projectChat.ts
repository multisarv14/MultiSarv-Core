/**
 * DEV-000245: an existing chat group linked to a project (Projects → project → Edit → "Chat group").
 *
 * The link is `projects/{id}.chatGroupId` + `chats/{chatId}.projectId`, written together. It counts only while both
 * point at each other, so a removed project never keeps its group taken. Removing the link changes those two fields
 * only: the group, its members and its messages stay.
 */
import { createProjectGroup, writeProjectChatGroup } from "./chat.js";
import { getProject, isBuiltIn } from "./projects.js";
import { audit, callable, db, FieldValue, fail, isSuperRole, loadAdmin, projectAllowed, requireSuperForProject, str } from "./shared.js";

const projectRef = (id: string) => db.collection("projects").doc(id);
const chatRef = (id: string) => db.collection("chats").doc(id);

/**
 * The "chat group" item of the Project Registry checklist, per project id: `true` = a group is linked, `false` = not
 * yet, `null` = the project is not in Projects, so none can be linked (`setProjectChatGroup` refuses it).
 */
export async function chatGroupChecks(ids: string[]): Promise<Map<string, boolean | null>> {
  const docs = new Map((await db.collection("projects").get()).docs.map((d) => [d.id, d.data()]));
  const chatIds = ids.map((id) => docs.get(id)?.chatGroupId as string | undefined).filter((c): c is string => !!c);
  const chats = chatIds.length ? await db.getAll(...chatIds.map(chatRef)) : [];
  const owner = new Map(chats.map((c) => [c.id, c.get("projectId") as string | undefined]));
  return new Map(
    ids.map((id) => {
      const d = docs.get(id);
      if (!isBuiltIn(id) && (!d || d.builtIn === true)) return [id, null];
      return [id, !!d?.chatGroupId && owner.get(d.chatGroupId as string) === id];
    }),
  );
}

/**
 * The project page and the edit form. `linked` — anyone who may open the project. `options` (super admin only) — the
 * groups the caller is a member of; `taken` ones belong to another project (`takenBy` only if the caller may see it).
 */
export const projectChatGroup = callable<{ id?: string }>(async (req) => {
  const uid = req.auth?.uid;
  if (!uid) fail("unauthenticated", "signIn");
  const me = await loadAdmin(uid!);
  const id = str(req.data.id, "unknownProject", 2, 30);
  const sup = req.auth!.token.superAdmin === true && isSuperRole(me);
  if (!projectAllowed(me, id) || !(sup || me!.projects?.[id]?.length)) fail("permission-denied", "projectDenied");

  const chatId = (await projectRef(id).get()).get("chatGroupId") as string | undefined;
  const chat = chatId ? await chatRef(chatId).get() : null;
  const linked =
    chat && chat.get("projectId") === id
      ? { chatId: chat.id, name: String(chat.get("name") ?? ""), member: (chat.get("members") as string[]).includes(uid!) }
      : null;
  if (!sup) return { linked };

  const [mine, projects] = await Promise.all([db.collection("chats").where("members", "array-contains", uid).get(), db.collection("projects").get()]);
  const byId = new Map(projects.docs.map((d) => [d.id, d]));
  const options = mine.docs
    .filter((d) => d.get("type") === "group")
    .map((d) => {
      const other = d.get("projectId") as string | undefined;
      const owner = other && other !== id ? byId.get(other) : undefined;
      const taken = owner?.get("chatGroupId") === d.id;
      return {
        chatId: d.id,
        name: String(d.get("name") ?? ""),
        taken,
        takenBy: taken && projectAllowed(me, owner!.id) ? String(owner!.get("name") || owner!.id) : null,
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name));
  return { linked, options };
});

/** Link / change (`chatId`), remove (`chatId: null`) or make and link a new group (`create: true`). */
export const setProjectChatGroup = callable<{ id?: string; chatId?: string | null; create?: boolean }>(async (req) => {
  const id = str(req.data.id, "unknownProject", 2, 30);
  const by = await requireSuperForProject(req, id);
  const data = (await projectRef(id).get()).data();
  if (!isBuiltIn(id) && (!data || data.builtIn === true)) fail("not-found", "unknownProject");
  const name = String(data?.name || (await getProject(id))!.name);
  const done = (change: string) => audit(by, "projectUpdate", { uid: id, email: name }, { fields: ["chatGroupId"], change });

  if (req.data.create === true) {
    const ids = [(data?.manager as { uid: string } | null)?.uid, ...((data?.team ?? []) as { uid: string }[]).map((p) => p.uid)];
    const people = (await Promise.all([...new Set(ids.filter((u): u is string => !!u))].map(async (u) => ({ uid: u, a: await loadAdmin(u) }))))
      .filter((p) => p.a?.active)
      .map((p) => ({ uid: p.uid, name: p.a!.name }));
    const result = await createProjectGroup({ uid: by.uid, name: by.me.name }, name, (data?.logo as string | null) ?? null, people, id);
    if (result === "linked") fail("failed-precondition", "chatGroupAlready");
    if (result !== "exists") await done("create");
    return { chatGroup: result };
  }

  // `null` removes; anything else must be a group id (a missing field is not a removal).
  const chatId = req.data.chatId === null ? null : str(req.data.chatId, "chatDenied", 3, 300);
  const changed = await db.runTransaction(async (tx) => {
    const old = (await tx.get(projectRef(id))).get("chatGroupId") as string | undefined;
    const next = chatId ? await tx.get(chatRef(chatId)) : null;
    if (next) {
      // Only a group the caller is in: nobody links (and so names on a project page) a group they cannot see.
      if (next.get("type") !== "group" || !(next.get("members") as string[]).includes(by.uid)) fail("permission-denied", "chatDenied");
      const other = next.get("projectId") as string | undefined;
      if (other && other !== id && (await tx.get(projectRef(other))).get("chatGroupId") === chatId) fail("failed-precondition", "chatGroupTaken");
    }
    const prev = old && old !== chatId ? await tx.get(chatRef(old)) : null;
    if (!old && !chatId) return null;

    if (prev && prev.get("projectId") === id) tx.update(prev.ref, { projectId: FieldValue.delete() });
    if (next) tx.update(next.ref, { projectId: id });
    writeProjectChatGroup(tx, id, chatId, by.uid);
    return old === chatId ? null : !chatId ? "remove" : old ? "change" : "link";
  });
  if (changed) await done(changed);
  return { ok: true };
});
