import { jsx as _jsx } from "react/jsx-runtime";
import { tMaybe } from "@/i18n";
import { humanize } from "@/lib/format";
import { Badge } from "./primitives";
const taskTone = {
    posted: "blue",
    accepted: "violet",
    navigating: "violet",
    arrived: "violet",
    inProgress: "amber",
    proofUploaded: "cyan",
    submitted: "cyan",
    paid: "green",
    cancelled: "neutral",
    disputed: "red",
};
/** Status / role label current bhashet (navin unknown value asel tar humanize). */
export const taskLabel = (s) => tMaybe(`status.task.${s}`, humanize(s));
export const kycLabel = (s) => tMaybe(`status.kyc.${s}`, humanize(s));
export const roleLabel = (s) => tMaybe(`role.${s}`, humanize(s));
export const disputeLabel = (s) => tMaybe(`status.dispute.${s}`, humanize(s));
export const payoutLabel = (s) => tMaybe(`status.payout.${s}`, humanize(s));
export const txnLabel = (s) => tMaybe(`txn.${s}`, humanize(s));
export const TaskBadge = ({ status }) => (_jsx(Badge, { tone: taskTone[status] ?? "neutral", dot: true, children: taskLabel(status) }));
const kycTone = {
    notSubmitted: "neutral",
    pending: "amber",
    verified: "green",
    rejected: "red",
};
export const KycBadge = ({ status }) => (_jsx(Badge, { tone: kycTone[status] ?? "neutral", children: kycLabel(status) }));
const roleTone = {
    customer: "blue",
    worker: "violet",
    business: "cyan",
    admin: "accent",
};
export const RoleBadge = ({ role }) => _jsx(Badge, { tone: roleTone[role] ?? "neutral", children: roleLabel(role) });
const disputeTone = {
    open: "red",
    underReview: "amber",
    resolvedCustomer: "green",
    resolvedWorker: "green",
    closed: "neutral",
};
export const DisputeBadge = ({ status }) => (_jsx(Badge, { tone: disputeTone[status] ?? "neutral", dot: true, children: disputeLabel(status) }));
const payoutTone = { requested: "amber", paid: "green", failed: "red" };
export const PayoutBadge = ({ status }) => (_jsx(Badge, { tone: payoutTone[status] ?? "neutral", dot: true, children: payoutLabel(status) }));
export const TXN_META = {
    topUp: { tone: "green", credit: true },
    escrowHold: { tone: "amber", credit: false },
    escrowRelease: { tone: "violet", credit: true },
    platformFee: { tone: "accent", credit: false },
    refund: { tone: "blue", credit: true },
    payout: { tone: "cyan", credit: false },
};
export const TxnBadge = ({ type }) => (_jsx(Badge, { tone: TXN_META[type]?.tone ?? "neutral", children: txnLabel(type) }));
