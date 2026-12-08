import { collection, doc, limit, onSnapshot, orderBy, query, where } from "firebase/firestore";
import { useEffect, useState } from "react";
import { toDate } from "@/context/session";
import { callCore, core, errorMessage } from "@/lib/firebase";
/** Client ani Dev donhi sathi hach kram — tabs, dropdowns, listing sagle ithun. */
export const TICKET_STATUSES = ["open", "inProcess", "uat", "closed", "hold"];
/**
 * Open → In Process → UAT → Closed; UAT fail zala tar parat In Process;
 * In Process / UAT ⇄ Hold (server pan hech tapasto).
 */
export const NEXT_STATUS = {
    open: ["inProcess"],
    inProcess: ["uat", "hold"],
    uat: ["inProcess", "closed", "hold"],
    closed: [],
    hold: ["inProcess"],
};
export const TICKET_PRIORITIES = ["medium", "low", "high", "critical", "showstopper"];
/** Sort sathi gambhirta (low → showstopper). */
export const PRIORITY_RANK = { low: 0, medium: 1, high: 2, critical: 3, showstopper: 4 };
export const KIND_META = {
    client: { module: "clientTickets", path: "/client-tickets" },
    dev: { module: "devTickets", path: "/dev-tickets" },
};
const toTicket = (id, d) => ({
    id,
    kind: d.kind,
    number: Number(d.number ?? 0),
    title: String(d.title ?? ""),
    description: String(d.description ?? ""),
    projectId: String(d.projectId ?? ""),
    priority: TICKET_PRIORITIES.find((p) => p === d.priority) ?? "medium",
    module: typeof d.module === "string" && d.module ? d.module : null,
    status: d.status ?? "open",
    raisedBy: d.raisedBy,
    assignedTo: d.assignedTo ?? null,
    createdAt: when(d.createdAt),
    updatedAt: when(d.updatedAt),
});
/** Firestore Timestamp kinva `listDevTickets` che millis. */
const when = (v) => (typeof v === "number" ? new Date(v) : toDate(v));
// Ticket badalla (raise / edit / assign / status / comment) — server list taji kara.
const changed = new Set();
const bump = () => changed.forEach((f) => f());
/**
 * Ya prakarache tickets (navin pahile). Client Tickets ani super admin: live.
 * Dev Tickets (non-super): `listDevTickets` — server fakt allowed tickets deto
 * (project + assigned / raised / assign permission); badal / focus / 20s la taje.
 */
export function useTickets(kind, scoped = false) {
    const [state, setState] = useState({ data: null, error: null });
    useEffect(() => {
        setState({ data: null, error: null });
        if (kind === "dev" && scoped) {
            let alive = true;
            const load = () => callCore("listDevTickets", {})
                .then((rows) => alive && setState({ data: rows.map((r) => toTicket(String(r.id), r)), error: null }))
                .catch((err) => alive && setState({ data: null, error: errorMessage(err) }));
            load();
            const timer = setInterval(load, 20_000);
            window.addEventListener("focus", load);
            changed.add(load);
            return () => {
                alive = false;
                clearInterval(timer);
                window.removeEventListener("focus", load);
                changed.delete(load);
            };
        }
        return onSnapshot(query(collection(core().db, "tickets"), where("kind", "==", kind), orderBy("createdAt", "desc"), limit(1000)), (snap) => setState({ data: snap.docs.map((d) => toTicket(d.id, d.data())), error: null }), (err) => setState({ data: null, error: errorMessage(err) }));
    }, [kind, scoped]);
    return state;
}
export function useTicket(id) {
    const [state, setState] = useState({ data: null, error: null, missing: false });
    useEffect(() => {
        if (!id)
            return;
        return onSnapshot(doc(core().db, "tickets", id), (snap) => setState(snap.exists()
            ? { data: toTicket(snap.id, snap.data()), error: null, missing: false }
            : { data: null, error: null, missing: true }), (err) => setState({ data: null, error: errorMessage(err), missing: false }));
    }, [id]);
    return state;
}
export function useTicketComments(id) {
    const [rows, setRows] = useState(null);
    useEffect(() => {
        if (!id)
            return;
        return onSnapshot(query(collection(core().db, "tickets", id, "comments"), orderBy("at", "asc"), limit(500)), (snap) => setRows(snap.docs.map((d) => {
            const x = d.data();
            return {
                id: d.id,
                type: x.type,
                text: x.text,
                from: x.from,
                to: x.to,
                mentions: Array.isArray(x.mentions) ? x.mentions : [],
                by: x.by,
                at: toDate(x.at),
            };
        })), () => setRows([]));
    }, [id]);
    return rows;
}
/** Assign karta yenare users (tya module cha View asnare active admins). */
/** Dev: `projectId` dila tar fakt tya project cha access asnare. */
export function useAssignees(kind, enabled, projectId = "") {
    const [list, setList] = useState(null);
    useEffect(() => {
        if (!enabled)
            return;
        let alive = true;
        setList(null);
        callCore("listTicketAssignees", { kind, projectId })
            .then((r) => alive && setList(r))
            .catch(() => alive && setList([]));
        return () => {
            alive = false;
        };
    }, [kind, enabled, projectId]);
    return list;
}
const andBump = (p) => p.then((r) => (bump(), r));
export const raiseTicket = (kind, input) => andBump(callCore("raiseTicket", { kind, ...input }));
export const updateTicket = (id, input) => andBump(callCore("updateTicket", { id, ...input }));
export const assignTicket = (id, assignee) => andBump(callCore("assignTicket", { id, assignee }));
export const setTicketStatus = (id, status) => andBump(callCore("setTicketStatus", { id, status }));
/** `status` = assignee cha comment ticket Open → In Process kela tar. */
export const addTicketComment = (id, text, mentions = []) => andBump(callCore("addTicketComment", { id, text, mentions }));
/** `@mention` sathi — ha ticket pahu shaknare users (server scope lavto). */
export function useTicketPeople(id) {
    const [list, setList] = useState([]);
    useEffect(() => {
        if (!id)
            return;
        let alive = true;
        callCore("listTicketPeople", { id })
            .then((r) => alive && setList(r))
            .catch(() => alive && setList([]));
        return () => {
            alive = false;
        };
    }, [id]);
    return list;
}
