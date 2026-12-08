import { callCore } from "@/lib/firebase";
/**
 * Garage Guru data — core `garageAdmin.ts` callables (Admin SDK ne `multisarv-mobileapps` madhun).
 * Panel Garage Guru cha Firestore thet vachat nahi. Access core Module Access madhla menu.
 */
const ms = (v) => (typeof v === "number" ? new Date(v) : null);
const call = (p, name, data = {}) => callCore(name, { projectId: p.id, ...data });
const garage = (g) => ({ ...g, createdAt: ms(g.createdAt), lastLoginAt: ms(g.lastLoginAt) });
const user = (u) => ({ ...u, createdAt: ms(u.createdAt), lastLoginAt: ms(u.lastLoginAt) });
/** `user_9876543210@garageguru.local` → `9876543210`; khari email tashich. */
export const loginLabel = (login) => login.replace(/^user_(\d+)@garageguru\.local$/, "$1");
export const getOverview = async (p) => {
    const o = await call(p, "ggOverview");
    return { ...o, latest: o.latest.map(garage) };
};
// ── Garages ──────────────────────────────────────────────────────────
export const listGarages = async (p) => (await call(p, "ggGarages")).map(garage);
export const getGarage = async (p, garageId) => {
    const d = await call(p, "ggGarage", {
        garageId,
    });
    return { garage: { ...d.garage, createdAt: ms(d.garage.createdAt), lastLoginAt: null }, users: d.users.map(user), stats: d.stats };
};
export const setGarageActive = (p, garageId, active) => call(p, "ggSetGarageActive", { garageId, active });
export const setContactEmail = (p, garageId, email) => call(p, "ggSetContactEmail", { garageId, email });
// ── Users ────────────────────────────────────────────────────────────
export const listUsers = async (p) => (await call(p, "ggUsers")).map(user);
/** Mobile number kinva login email — konacha, konte garage, reset mail kuthe jail. */
export const findLogin = async (p, login) => {
    const r = await call(p, "ggFindLogin", {
        login,
    });
    if (!r.found || !r.user)
        return { found: false };
    return { found: true, user: user(r.user), authDisabled: !!r.authDisabled, garage: r.garage ?? null, resetEmail: r.resetEmail ?? "" };
};
/** Reset link garage chya email var — `email` = jithe gela (masked). */
export const sendReset = (p, uid) => call(p, "ggSendReset", { uid });
export const setUserActive = (p, uid, active) => call(p, "ggSetUserActive", { uid, active });
