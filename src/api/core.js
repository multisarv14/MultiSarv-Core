import { collection, doc, limit, onSnapshot, orderBy, query, updateDoc, writeBatch } from "firebase/firestore";
import { useEffect, useState } from "react";
import { toDate } from "@/context/session";
import { core, errorMessage } from "@/lib/firebase";
/** Roles live — navin role banavla ki Users chya dropdown madhe lagech. */
export function useRoles() {
    const [roles, setRoles] = useState(null);
    const [error, setError] = useState(null);
    useEffect(() => onSnapshot(collection(core().db, "roles"), (snap) => setRoles(snap.docs
        .map((d) => ({ id: d.id, name: String(d.get("name") ?? ""), description: String(d.get("description") ?? "") }))
        .sort((a, b) => a.name.localeCompare(b.name))), (err) => setError(errorMessage(err))), []);
    return { roles, error };
}
/** Pathavlelya notices (fakt super admin la vachta yeta). */
export function useCoreNotices() {
    const [items, setItems] = useState(null);
    useEffect(() => onSnapshot(query(collection(core().db, "coreNotices"), orderBy("createdAt", "desc"), limit(50)), (snap) => setItems(snap.docs.map((d) => {
        const x = d.data();
        return {
            id: d.id,
            title: String(x.title ?? ""),
            body: String(x.body ?? ""),
            audience: x.audience ?? { kind: "all" },
            targeted: Number(x.targeted ?? 0),
            byName: String(x.byName ?? ""),
            createdAt: toDate(x.createdAt),
        };
    })), () => setItems([])), []);
    return items;
}
/** Core User cha inbox (`admins/{uid}/inbox`) — master panel cha bell. */
export function watchCoreInbox(uid, cb) {
    return onSnapshot(query(collection(core().db, "admins", uid, "inbox"), orderBy("createdAt", "desc"), limit(30)), (snap) => cb(snap.docs.map((d) => {
        const x = d.data();
        return {
            id: d.id,
            title: String(x.title ?? ""),
            body: String(x.body ?? ""),
            byName: String(x.byName ?? ""),
            isRead: x.isRead === true,
            createdAt: toDate(x.createdAt),
            type: x.type === "ticket" ? "ticket" : "notice",
            // Fakt panel madhla path.
            link: typeof x.link === "string" && x.link.startsWith("/") && !x.link.startsWith("//") ? x.link : null,
        };
    })), () => cb([]));
}
export const markCoreRead = (uid, id) => updateDoc(doc(core().db, "admins", uid, "inbox", id), { isRead: true });
export async function markAllCoreRead(uid, ids) {
    if (ids.length === 0)
        return;
    const batch = writeBatch(core().db);
    ids.slice(0, 450).forEach((id) => batch.update(doc(core().db, "admins", uid, "inbox", id), { isRead: true }));
    await batch.commit();
}
