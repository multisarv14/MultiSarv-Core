import { Timestamp } from "firebase/firestore";
/** Firestore Timestamp → Date (nested objects madhe pan). */
function revive(value) {
    if (value instanceof Timestamp)
        return value.toDate();
    if (Array.isArray(value))
        return value.map(revive);
    if (value && typeof value === "object" && value.constructor === Object) {
        const out = {};
        for (const [k, v] of Object.entries(value))
            out[k] = revive(v);
        return out;
    }
    return value;
}
export function fromDoc(snap) {
    return { ...revive(snap.data() ?? {}), id: snap.id };
}
export const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
