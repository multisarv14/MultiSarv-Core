import { t } from "@/i18n";
import { services } from "@/lib/firebase";
async function call(p, path, method = "GET", body) {
    if (!p.apiUrl)
        throw new Error(t("em.err.noApiUrl", { name: p.name }));
    const user = services(p).auth.currentUser;
    if (!user)
        throw new Error(t("em.err.signedOut"));
    const token = await user.getIdToken();
    let res;
    try {
        res = await fetch(`${p.apiUrl}/api/admin/${path}`, {
            method,
            headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
            body: body ? JSON.stringify(body) : undefined,
        });
    }
    catch {
        // Network / CORS — EverMind chya PANEL_ORIGINS madhe ha site nasel tar pan ithech.
        throw new Error(t("em.err.unreachable", { url: p.apiUrl }));
    }
    const data = (await res.json().catch(() => ({})));
    if (!res.ok) {
        if (res.status === 403)
            throw new Error(t("em.err.noSection"));
        throw new Error(data.error || t("em.err.status", { status: res.status }));
    }
    return data;
}
const toDate = (v) => (typeof v === "string" || typeof v === "number" ? new Date(v) : null);
// ── Plans (EverMind `src/lib/plans.ts` sobat same) ───────────────────
export const PLANS = ["free", "pro", "business"];
export const getOverview = (p) => call(p, "overview");
/** AI cost vs revenue per company for one month (`YYYY-MM`). */
export const getReport = (p, month) => call(p, `report?month=${encodeURIComponent(month)}`);
export async function listCompanies(p) {
    const res = await call(p, "companies");
    return { rows: res.companies.map((c) => ({ ...c, createdAt: toDate(c.createdAt) })), truncated: res.truncated };
}
/** Plan by hand (no payment) — also closes the company's upgrade request. Returns EverMind's warning, if any. */
export const setCompanyPlan = (p, companyId, plan) => call(p, `companies/${encodeURIComponent(companyId)}`, "PATCH", { plan });
/** Free credits, valid 12 months, used after the monthly allowance. */
export const grantCredits = (p, companyId, credits, note) => call(p, `companies/${encodeURIComponent(companyId)}/credits`, "POST", { credits, note });
export async function listUsers(p) {
    const res = await call(p, "users");
    return {
        rows: res.users.map((u) => ({ ...u, createdAt: toDate(u.createdAt), passwordChangedAt: toDate(u.passwordChangedAt) })),
        truncated: res.truncated,
    };
}
/** One-hour reset link, emailed to the user and returned (to pass on when email isn't working). */
export const sendResetLink = (p, userId) => call(p, `users/${encodeURIComponent(userId)}/reset`, "POST");
export async function listUpgradeRequests(p) {
    const res = await call(p, "upgrade-requests");
    return res.requests.map((r) => ({ ...r, createdAt: toDate(r.createdAt) }));
}
/** Approve = plan change (also closes the request). */
export const approveUpgrade = (p, r) => setCompanyPlan(p, r.companyId, r.plan);
export const dismissUpgrade = (p, id) => call(p, `upgrade-requests/${encodeURIComponent(id)}`, "DELETE");
