/**
 * Shared schema — NOAI (ani same-structure projects) che Firestore documents.
 * Field names `noai/functions/src/*.ts` shi match aahet.
 */
export const ROLES = ["customer", "worker", "business", "admin"];
export const KYC_STATUSES = ["notSubmitted", "pending", "verified", "rejected"];
export const TASK_STATUSES = [
    "posted",
    "accepted",
    "navigating",
    "arrived",
    "inProgress",
    "proofUploaded",
    "submitted",
    "paid",
    "cancelled",
    "disputed",
];
/** App madhla `JobStatus.isActiveJob`. */
export const LIVE_STATUSES = [
    "accepted",
    "navigating",
    "arrived",
    "inProgress",
    "proofUploaded",
    "submitted",
    "disputed",
];
export const TXN_TYPES = [
    "topUp",
    "escrowHold",
    "escrowRelease",
    "platformFee",
    "refund",
    "payout",
];
