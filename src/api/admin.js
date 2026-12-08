import { collection, doc, documentId, getAggregateFromServer, getCountFromServer, getDoc, getDocs, limit, orderBy, query, startAfter, sum, Timestamp, where, } from "firebase/firestore";
import { getDownloadURL, ref } from "firebase/storage";
import { callFn, services } from "@/lib/firebase";
import { chunk } from "@/lib/utils";
import { fromDoc, num } from "./convert";
import { LIVE_STATUSES, TASK_STATUSES, } from "./types";
const db = (p) => services(p).db;
const col = (p, name) => collection(db(p), name);
const count = async (q) => (await getCountFromServer(q)).data().count;
const total = async (q, field) => num((await getAggregateFromServer(q, { s: sum(field) })).data().s);
const startOfDay = (d = new Date()) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
// ── Normalizers (juna / adhura data asla tari UI tutnar nahi) ───────────
function toUser(snap) {
    const u = fromDoc(snap);
    return {
        ...u,
        name: u.name || "Unnamed",
        phone: u.phone ?? "",
        activeRole: u.activeRole ?? "customer",
        availableRoles: u.availableRoles ?? [],
        kycStatus: u.kycStatus ?? "notSubmitted",
        isBlocked: u.isBlocked === true,
        rating: num(u.rating),
        ratingCount: num(u.ratingCount),
        completedJobs: num(u.completedJobs),
        skills: u.skills ?? [],
        joinedAt: u.joinedAt ?? null,
    };
}
function toTask(snap) {
    const t = fromDoc(snap);
    return {
        ...t,
        title: t.title ?? "Untitled",
        description: t.description ?? "",
        categoryId: t.categoryId ?? "",
        categoryName: t.categoryName ?? "",
        customerId: t.customerId ?? "",
        customerName: t.customerName ?? "Customer",
        workerId: t.workerId ?? null,
        workerName: t.workerName ?? null,
        businessId: t.businessId ?? null,
        workerIsEmployee: t.workerIsEmployee === true,
        budget: num(t.budget),
        status: t.status ?? "posted",
        isUrgent: t.isUrgent === true,
        location: t.location ?? {},
        createdAt: t.createdAt ?? null,
        scheduledAt: t.scheduledAt ?? null,
        statusHistory: t.statusHistory ?? {},
    };
}
// ── Dashboard ─────────────────────────────────────────────────────────
export async function getDashboard(p, days) {
    const users = col(p, "users");
    const tasks = col(p, "tasks");
    const escrows = col(p, "escrows");
    const txns = col(p, "transactions");
    const payouts = col(p, "payouts");
    const start = startOfDay(new Date(Date.now() - (days - 1) * 86400_000));
    const since = Timestamp.fromDate(start);
    // Sagle aggregation queries ekach veli — 1 read / 1000 index entries, swasta.
    const [[totalUsers, workers, businesses, customers, newUsersInRange, pendingKyc, blockedUsers], [liveTasks, openTasks, completedTasks, openDisputes, pendingPayouts], [escrowHeld, releasedInRange, feesInRange, feesLifetime, pendingPayoutAmount], statusCounts, trendSnap, signupSnap, taskSnap, feeSnap,] = await Promise.all([
        Promise.all([
            count(users),
            count(query(users, where("availableRoles", "array-contains", "worker"))),
            count(query(users, where("availableRoles", "array-contains", "business"))),
            count(query(users, where("availableRoles", "array-contains", "customer"))),
            count(query(users, where("joinedAt", ">=", since))),
            count(query(users, where("kycStatus", "==", "pending"))),
            count(query(users, where("isBlocked", "==", true))),
        ]),
        Promise.all([
            count(query(tasks, where("status", "in", LIVE_STATUSES))),
            count(query(tasks, where("status", "==", "posted"))),
            count(query(tasks, where("status", "==", "paid"))),
            count(query(col(p, "disputes"), where("status", "in", ["open", "underReview"]))),
            count(query(payouts, where("status", "==", "requested"))),
        ]),
        Promise.all([
            total(query(escrows, where("status", "==", "held")), "amount"),
            total(query(escrows, where("status", "==", "released"), where("releasedAt", ">=", since)), "amount"),
            total(query(txns, where("type", "==", "platformFee"), where("createdAt", ">=", since)), "amount"),
            total(query(txns, where("type", "==", "platformFee")), "amount"),
            total(query(payouts, where("status", "==", "requested")), "amount"),
        ]),
        Promise.all(TASK_STATUSES.map((s) => count(query(tasks, where("status", "==", s))))),
        getDocs(query(escrows, where("heldAt", ">=", since), limit(5000))),
        getDocs(query(users, where("joinedAt", ">=", since), limit(5000))),
        getDocs(query(tasks, where("createdAt", ">=", since), limit(5000))),
        getDocs(query(txns, where("type", "==", "platformFee"), where("createdAt", ">=", since), limit(5000))),
    ]);
    const keyOf = (d) => {
        const x = startOfDay(d);
        return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
    };
    const buckets = new Map();
    for (let i = 0; i < days; i++) {
        const key = keyOf(new Date(start.getTime() + i * 86400_000 + 12 * 3600_000));
        buckets.set(key, { day: key, gmv: 0, holds: 0, revenue: 0, tasks: 0, signups: 0 });
    }
    const bucket = (field, snap, add) => {
        for (const d of snap.docs) {
            const at = d.get(field)?.toDate();
            const b = at && buckets.get(keyOf(at));
            if (b)
                add(b, d);
        }
    };
    bucket("heldAt", trendSnap, (b, d) => {
        b.gmv += num(d.get("amount"));
        b.holds += 1;
    });
    bucket("createdAt", feeSnap, (b, d) => (b.revenue += num(d.get("amount"))));
    bucket("createdAt", taskSnap, (b) => (b.tasks += 1));
    bucket("joinedAt", signupSnap, (b) => (b.signups += 1));
    // Categories / cities / funnel — range madhle tasks.
    const cats = new Map();
    const cities = new Map();
    const funnel = { posted: taskSnap.size, accepted: 0, completed: 0, cancelled: 0 };
    for (const d of taskSnap.docs) {
        const name = d.get("categoryName") || "—";
        const c = cats.get(name) ?? { count: 0, budget: 0 };
        c.count += 1;
        c.budget += num(d.get("budget"));
        cats.set(name, c);
        const city = String(d.get("location.city") ?? "").trim();
        if (city) {
            const k = city.toLowerCase();
            const e = cities.get(k) ?? { name: city, count: 0 };
            e.count += 1;
            cities.set(k, e);
        }
        const status = d.get("status");
        const history = (d.get("statusHistory") ?? {});
        if (status === "cancelled")
            funnel.cancelled += 1;
        if (history.accepted || !["posted", "cancelled"].includes(status))
            funnel.accepted += 1;
        if (status === "paid")
            funnel.completed += 1;
    }
    const newUsersByRole = { customer: 0, worker: 0, business: 0 };
    for (const d of signupSnap.docs) {
        const r = d.get("activeRole");
        if (r in newUsersByRole)
            newUsersByRole[r] += 1;
    }
    return {
        totalUsers,
        workers,
        businesses,
        customers,
        newUsersInRange,
        liveTasks,
        openTasks,
        completedTasks,
        pendingKyc,
        openDisputes,
        pendingPayouts,
        pendingPayoutAmount,
        blockedUsers,
        escrowHeld,
        releasedInRange,
        feesInRange,
        feesLifetime,
        statusBreakdown: TASK_STATUSES.map((status, i) => ({ status, count: statusCounts[i] })),
        trend: [...buckets.values()],
        topCategories: [...cats.entries()]
            .map(([name, v]) => ({ name, ...v }))
            .sort((a, b) => b.count - a.count)
            .slice(0, 8),
        topCities: [...cities.values()].sort((a, b) => b.count - a.count).slice(0, 6),
        funnel,
        newUsersByRole,
    };
}
/** Sidebar badges — halke count queries. */
export async function getQueueCounts(p) {
    const [kyc, disputes, payouts] = await Promise.all([
        count(query(col(p, "users"), where("kycStatus", "==", "pending"))),
        count(query(col(p, "disputes"), where("status", "in", ["open", "underReview"]))),
        count(query(col(p, "payouts"), where("status", "==", "requested"))),
    ]);
    return { kyc, disputes, payouts };
}
export async function listUsers(p, filter, cursor, pageSize = 50) {
    const c = [];
    if (filter.role)
        c.push(where("availableRoles", "array-contains", filter.role));
    if (filter.kyc)
        c.push(where("kycStatus", "==", filter.kyc));
    if (filter.blocked !== undefined)
        c.push(where("isBlocked", "==", filter.blocked));
    // Filter asla tar documentId order — composite index lagat nahi (single-field merge).
    c.push(c.length ? orderBy(documentId()) : orderBy("joinedAt", "desc"));
    if (cursor)
        c.push(startAfter(cursor));
    c.push(limit(pageSize));
    const snap = await getDocs(query(col(p, "users"), ...c));
    return {
        items: snap.docs.map(toUser),
        cursor: snap.docs.length === pageSize ? snap.docs[snap.docs.length - 1] : null,
    };
}
/** 10-digit phone kinva exact uid ne server-side shodh. */
export async function findUsers(p, term) {
    const t = term.trim();
    const digits = t.replace(/\D/g, "");
    const found = new Map();
    const jobs = [];
    if (digits.length >= 10) {
        const phone = digits.slice(-10);
        jobs.push(getDocs(query(col(p, "users"), where("phone", "==", phone), limit(5))).then((s) => s.docs.forEach((d) => found.set(d.id, toUser(d)))));
    }
    if (/^[A-Za-z0-9]{20,40}$/.test(t)) {
        jobs.push(getDoc(doc(db(p), "users", t)).then((d) => {
            if (d.exists())
                found.set(d.id, toUser(d));
        }));
    }
    await Promise.all(jobs);
    return [...found.values()];
}
export async function getUser(p, uid) {
    const snap = await getDoc(doc(db(p), "users", uid));
    return snap.exists() ? toUser(snap) : null;
}
export async function getUserDetail(p, uid) {
    const d = db(p);
    const [user, wallet, kyc, txns, asCustomer, asWorker] = await Promise.all([
        getUser(p, uid),
        getDoc(doc(d, "wallets", uid)),
        getDoc(doc(d, "kyc", uid)),
        getDocs(query(col(p, "transactions"), where("userId", "==", uid), orderBy("createdAt", "desc"), limit(20))),
        getDocs(query(col(p, "tasks"), where("customerId", "==", uid), orderBy("createdAt", "desc"), limit(10))),
        getDocs(query(col(p, "tasks"), where("workerId", "==", uid), orderBy("createdAt", "desc"), limit(10))),
    ]);
    const w = wallet.data() ?? {};
    return {
        user,
        wallet: {
            balance: num(w.balance),
            escrowHeld: num(w.escrowHeld),
            pendingPayout: num(w.pendingPayout),
            lifetimeEarned: num(w.lifetimeEarned),
            lifetimeSpent: num(w.lifetimeSpent),
            upiId: w.upiId,
        },
        kyc: kyc.exists() ? fromDoc(kyc) : null,
        transactions: txns.docs.map((x) => fromDoc(x)),
        tasks: [...asCustomer.docs, ...asWorker.docs]
            .map(toTask)
            .sort((a, b) => (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0)),
    };
}
/** Users batch (payouts / tasks sathi) — `in` query 30 ids paryant. */
export async function getUsersByIds(p, ids) {
    const unique = [...new Set(ids.filter(Boolean))];
    const out = new Map();
    await Promise.all(chunk(unique, 30).map(async (ids) => {
        const snap = await getDocs(query(col(p, "users"), where(documentId(), "in", ids)));
        snap.docs.forEach((d) => out.set(d.id, toUser(d)));
    }));
    return out;
}
export const toggleBlock = (p, userId) => callFn(p, "toggleBlockUser", { userId });
/** Profile fields badal — server validate karto ani user la notification pathavto. */
export const updateUser = (p, userId, changes) => callFn(p, "adminUpdateUser", { userId, changes });
/** Kayamcha delete — wallet rikama ani chalu tasks nasel tarach (server tapasto). */
export const deleteUser = (p, userId) => callFn(p, "adminDeleteUser", { userId });
export async function listKyc(p, status) {
    const snap = await getDocs(query(col(p, "users"), where("kycStatus", "==", status), limit(100)));
    const users = snap.docs.map(toUser);
    const docs = await Promise.all(users.map((u) => getDoc(doc(db(p), "kyc", u.id))));
    return users
        .map((user, i) => ({ user, kyc: docs[i].exists() ? fromDoc(docs[i]) : null }))
        .sort((a, b) => (a.kyc?.submittedAt?.getTime() ?? 0) - (b.kyc?.submittedAt?.getTime() ?? 0));
}
export async function getKycImages(p, uid) {
    const url = (name) => getDownloadURL(ref(services(p).storage, `kyc/${uid}/${name}`)).catch(() => null);
    const [front, back] = await Promise.all([url("front.jpg"), url("back.jpg")]);
    return { front, back };
}
/** Approve, kinva `reason` sobat user la "return for correction". */
export const reviewKyc = (p, userId, approve, reason = "") => callFn(p, "reviewKyc", { userId, approve, ...(approve ? {} : { reason }) });
// ── Tasks ─────────────────────────────────────────────────────────────
export async function listTasks(p, status, cursor, pageSize = 50) {
    const c = [];
    if (status === "live")
        c.push(where("status", "in", LIVE_STATUSES));
    else if (status)
        c.push(where("status", "==", status));
    c.push(orderBy("createdAt", "desc"));
    if (cursor)
        c.push(startAfter(cursor));
    c.push(limit(pageSize));
    const snap = await getDocs(query(col(p, "tasks"), ...c));
    return {
        items: snap.docs.map(toTask),
        cursor: snap.docs.length === pageSize ? snap.docs[snap.docs.length - 1] : null,
    };
}
export async function getTask(p, id) {
    const snap = await getDoc(doc(db(p), "tasks", id));
    return snap.exists() ? toTask(snap) : null;
}
export async function getTaskDetail(p, id) {
    const d = db(p);
    const [task, escrow, messages, disputes] = await Promise.all([
        getTask(p, id),
        getDoc(doc(d, "escrows", id)),
        getDocs(query(collection(d, "tasks", id, "messages"), orderBy("sentAt", "asc"), limit(300))),
        getDocs(query(col(p, "disputes"), where("taskId", "==", id), limit(5))),
    ]);
    return {
        task,
        escrow: escrow.exists() ? fromDoc(escrow) : null,
        messages: messages.docs.map((m) => fromDoc(m)),
        disputes: disputes.docs.map((x) => fromDoc(x)),
    };
}
export const cancelTask = (p, taskId, reason) => callFn(p, "cancelTask", { taskId, reason });
// ── Disputes ──────────────────────────────────────────────────────────
export async function listDisputes(p) {
    const snap = await getDocs(query(col(p, "disputes"), orderBy("createdAt", "desc"), limit(300)));
    return snap.docs.map((x) => fromDoc(x));
}
export const resolveDispute = (p, disputeId, resolution, note) => callFn(p, "resolveDispute", { disputeId, resolution, note });
// ── Payouts ───────────────────────────────────────────────────────────
export async function listPayouts(p, status) {
    // Single-field filter — composite index nako; sort client var.
    const snap = await getDocs(query(col(p, "payouts"), where("status", "==", status), limit(300)));
    const payouts = snap.docs.map((x) => fromDoc(x));
    const users = await getUsersByIds(p, payouts.map((x) => x.uid));
    return payouts
        .map((x) => ({ ...x, amount: num(x.amount), user: users.get(x.uid) ?? null }))
        .sort((a, b) => status === "requested"
        ? (a.requestedAt?.getTime() ?? 0) - (b.requestedAt?.getTime() ?? 0)
        : (b.settledAt?.getTime() ?? 0) - (a.settledAt?.getTime() ?? 0));
}
export const settlePayout = (p, payoutId, success, utr) => callFn(p, "settlePayout", { payoutId, success, utr });
// ── Ledger ────────────────────────────────────────────────────────────
export async function listTransactions(p, filter, cursor, pageSize = 50) {
    const c = [];
    // userId + type donhi index madhe nahit — userId asel tar type client var.
    if (filter.userId)
        c.push(where("userId", "==", filter.userId));
    else if (filter.type)
        c.push(where("type", "==", filter.type));
    c.push(orderBy("createdAt", "desc"));
    if (cursor)
        c.push(startAfter(cursor));
    c.push(limit(pageSize));
    const snap = await getDocs(query(col(p, "transactions"), ...c));
    let items = snap.docs.map((x) => {
        const t = fromDoc(x);
        return { ...t, amount: num(t.amount) };
    });
    if (filter.userId && filter.type)
        items = items.filter((t) => t.type === filter.type);
    return { items, cursor: snap.docs.length === pageSize ? snap.docs[snap.docs.length - 1] : null };
}
// ── Catalog ───────────────────────────────────────────────────────────
export async function listCategories(p) {
    const snap = await getDocs(col(p, "categories"));
    return snap.docs
        .map((x) => fromDoc(x))
        .sort((a, b) => (a.sortOrder ?? 999) - (b.sortOrder ?? 999) || a.name.localeCompare(b.name));
}
