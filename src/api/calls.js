import { addDoc, collection, doc, onSnapshot, query, serverTimestamp, where, } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { toDate } from "@/context/session";
import { callCore, core } from "@/lib/firebase";
/**
 * Calls signalling — core Firestore (`calls/{id}` + `candidates`) ani core functions
 * (`core/functions/src/calls.ts`). `db` / `functions` parameter — emulator test sathi pan.
 */
const recordOf = (id, x) => ({
    id,
    caller: String(x.caller ?? ""),
    callee: String(x.callee ?? ""),
    names: x.names ?? {},
    type: x.type === "video" ? "video" : "audio",
    status: x.status ?? "ended",
    outcome: x.outcome ?? null,
    offer: x.offer ?? null,
    answer: x.answer ?? null,
    createdAt: toDate(x.createdAt),
    duration: Number(x.duration ?? 0),
});
export function firestoreSignal(db, functions) {
    // Core calls (test mode madhe `testApi`) — itar functions thet.
    const call = (name, data) => functions === core().functions ? callCore(name, data) : httpsCallable(functions, name)(data).then((r) => r.data);
    let cfg = null;
    return {
        // TURN credentials thoda vel chaltat — call la ekda (cache 10 min).
        config: () => {
            if (!cfg) {
                cfg = call("getCallConfig", {}).catch((e) => ((cfg = null), Promise.reject(e)));
                setTimeout(() => (cfg = null), 10 * 60_000);
            }
            return cfg;
        },
        start: (to, type, offer) => call("startCall", { to, type, offer }),
        answer: (callId, answer) => call("answerCall", { callId, answer }).then(() => { }),
        decline: (callId) => call("declineCall", { callId }).then(() => { }),
        end: (callId, reason, diag) => call("endCall", { callId, reason, ...(diag && { diag }) }).then(() => { }),
        connected: (callId) => call("markCallConnected", { callId }).then(() => { }),
        heartbeat: (callId) => call("callHeartbeat", { callId }).then(() => { }),
        watchCall: (callId, cb) => onSnapshot(doc(db, "calls", callId), (s) => cb(s.exists() ? recordOf(s.id, s.data()) : null), () => cb(null)),
        sendCandidate: (callId, from, c) => addDoc(collection(db, "calls", callId, "candidates"), { from, c, at: serverTimestamp() }).then(() => { }),
        watchCandidates: (callId, from, cb) => onSnapshot(query(collection(db, "calls", callId, "candidates"), where("from", "==", from)), (s) => {
            for (const ch of s.docChanges())
                if (ch.type === "added")
                    cb(ch.doc.get("c"));
        }),
    };
}
/** Mala yenare (ringing) calls live — incoming screen. */
export function watchIncoming(db, me, cb) {
    return onSnapshot(query(collection(db, "calls"), where("callee", "==", me), where("status", "==", "ringing")), (s) => cb(s.docs.map((d) => recordOf(d.id, d.data()))), () => cb([]));
}
let live = null;
/** Panel che (live core). */
export const coreSignal = () => (live ??= firestoreSignal(core().db, core().functions));
