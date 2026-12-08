import { collection, doc, getCountFromServer, getDoc, getDocs, limit, onSnapshot, orderBy, query, updateDoc, where, writeBatch, } from "firebase/firestore";
import { callFn, services } from "@/lib/firebase";
import { fromDoc, num } from "./convert";
const DEFAULT_SETTINGS = {
    newTaskAudience: "skilled",
    adminOnNewUser: true,
    adminOnNewTask: false,
};
const db = (p) => services(p).db;
function toBroadcast(b) {
    const s = (b.stats ?? {});
    return {
        ...b,
        type: b.type ?? "announcement",
        title: b.title ?? "",
        body: b.body ?? "",
        audience: b.audience ?? {},
        createdBy: b.createdBy ?? "",
        status: b.status ?? "queued",
        createdAt: b.createdAt ?? null,
        finishedAt: b.finishedAt ?? null,
        stats: {
            targeted: num(s.targeted),
            sent: num(s.sent),
            partial: num(s.partial),
            failed: num(s.failed),
            noToken: num(s.noToken),
            error: num(s.error),
            devices: num(s.devices),
        },
    };
}
// ── Settings ─────────────────────────────────────────────────────────
export async function getNotificationSettings(p) {
    const snap = await getDoc(doc(db(p), "config", "notifications"));
    return { ...DEFAULT_SETTINGS, ...snap.data() };
}
export const updateNotificationSettings = (p, patch) => callFn(p, "updateNotificationSettings", patch);
// ── Broadcasts ───────────────────────────────────────────────────────
export const sendBroadcast = (p, text, audience, test = false) => callFn(p, "sendBroadcast", { text, audience, test });
export async function listBroadcasts(p, type) {
    const c = collection(db(p), "broadcasts");
    const q = type
        ? query(c, where("type", "==", type), limit(100))
        : query(c, orderBy("createdAt", "desc"), limit(100));
    const snap = await getDocs(q);
    const items = snap.docs.map((d) => toBroadcast(fromDoc(d)));
    // Type filter sobat orderBy = composite index; 100 items client var sort.
    return items.sort((a, b) => (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0));
}
/** Pathavtana live progress (queued → sending → done). */
export function watchBroadcast(p, id, cb) {
    return onSnapshot(doc(db(p), "broadcasts", id), (s) => s.exists() && cb(toBroadcast(fromDoc(s))));
}
export async function listRecipients(p, id, status) {
    const c = collection(db(p), "broadcasts", id, "recipients");
    const snap = await getDocs(status ? query(c, where("status", "==", status), limit(1000)) : query(c, limit(1000)));
    return snap.docs
        .map((d) => {
        const r = fromDoc(d);
        return {
            id: r.id,
            name: r.name ?? "",
            phone: r.phone ?? "",
            roles: r.roles ?? [],
            language: r.language ?? "en",
            status: r.status ?? "error",
            devices: num(r.devices),
            delivered: num(r.delivered),
            error: r.error ?? null,
        };
    })
        .sort((a, b) => a.name.localeCompare(b.name));
}
/**
 * Audience kiti users — role filter sathi count query (swasta).
 * Skill / city / phones sathi server var ch kalel → null.
 */
export async function estimateAudience(p, a) {
    if (a.phones?.length)
        return a.phones.length;
    if (a.skill || a.city)
        return null;
    // Blocked users server vagalto — ha andaz (≈), composite index nako mhanun.
    const users = collection(db(p), "users");
    let q = users;
    if (a.roles?.length === 1)
        q = query(users, where("availableRoles", "array-contains", a.roles[0]));
    else if (a.roles?.length)
        q = query(users, where("availableRoles", "array-contains-any", a.roles));
    return (await getCountFromServer(q)).data().count;
}
// ── Admin inbox (bell) ───────────────────────────────────────────────
export function watchInbox(p, uid, cb, onError) {
    const q = query(collection(db(p), "users", uid, "notifications"), orderBy("createdAt", "desc"), limit(30));
    return onSnapshot(q, (snap) => cb(snap.docs.map((d) => {
        const n = fromDoc(d);
        return {
            id: n.id,
            title: n.title ?? "",
            body: n.body ?? "",
            kind: n.kind ?? "system",
            taskId: n.taskId ?? null,
            isRead: n.isRead === true,
            createdAt: n.createdAt ?? null,
        };
    })), onError);
}
export const markRead = (p, uid, id) => updateDoc(doc(db(p), "users", uid, "notifications", id), { isRead: true });
export async function markAllRead(p, uid, ids) {
    if (ids.length === 0)
        return;
    const batch = writeBatch(db(p));
    ids.slice(0, 450).forEach((id) => batch.update(doc(db(p), "users", uid, "notifications", id), { isRead: true }));
    await batch.commit();
}
export const registerAdminDevice = (p, data) => callFn(p, "registerAdminDevice", data);
