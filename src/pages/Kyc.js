import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { BadgeCheck, Check, Undo2 } from "lucide-react";
import { useState } from "react";
import { KycImages } from "@/components/KycImages";
import { KycReturnDialog } from "@/components/KycReturnDialog";
import { ErrorState, PageHeader } from "@/components/ui/data";
import { Avatar, Button, Card, EmptyState, Segmented, Skeleton } from "@/components/ui/primitives";
import { KycBadge, kycLabel, RoleBadge } from "@/components/ui/status";
import { useProject } from "@/context/project";
import { useKycQueue, useQueueCounts, useReviewKyc } from "@/hooks/queries";
import { useDrawerParam } from "@/hooks/useDrawer";
import { t } from "@/i18n";
import { ago } from "@/lib/format";
function KycCard({ item }) {
    const { project } = useProject();
    const [, openUser] = useDrawerParam("user");
    const review = useReviewKyc();
    const [rejecting, setRejecting] = useState(false);
    const { user, kyc } = item;
    const pending = user.kycStatus === "pending";
    return (_jsxs(Card, { className: "flex flex-col p-4", children: [_jsxs("button", { onClick: () => openUser(user.id), className: "flex items-center gap-3 text-left", children: [_jsx(Avatar, { name: user.businessName || user.name, seed: user.id, src: user.photoUrl }), _jsxs("div", { className: "min-w-0 flex-1", children: [_jsx("p", { className: "truncate text-sm font-semibold hover:text-accent", children: user.businessName || user.name }), _jsxs("p", { className: "text-xs text-muted tabular", children: [project.phonePrefix, " ", user.phone] })] }), _jsx(RoleBadge, { role: user.activeRole })] }), _jsxs("div", { className: "my-4 grid grid-cols-2 gap-x-4 gap-y-2 rounded-xl bg-surface-2/60 p-3 text-xs", children: [_jsxs("div", { children: [_jsx("p", { className: "text-muted", children: t("users.kyc.document") }), _jsx("p", { className: "font-medium", children: kyc?.documentType ?? "—" })] }), _jsxs("div", { children: [_jsx("p", { className: "text-muted", children: t("users.kyc.number") }), _jsx("p", { className: "font-mono font-medium", children: kyc?.documentNumber ?? "—" })] }), kyc?.gstin && (_jsxs("div", { className: "col-span-2", children: [_jsx("p", { className: "text-muted", children: t("users.field.gstin") }), _jsx("p", { className: "font-mono font-medium", children: kyc.gstin })] }))] }), user.kycStatus === "rejected" && (user.kycRejectReason || kyc?.rejectionReason) && (_jsx("p", { className: "mb-3 rounded-lg bg-rose-500/10 px-3 py-2 text-xs text-rose-600 dark:text-rose-400", children: t("users.kyc.returnedWith", { reason: user.kycRejectReason || kyc?.rejectionReason || "" }) })), _jsx(KycImages, { uid: user.id }), _jsxs("div", { className: "mt-4 flex items-center justify-between gap-2 border-t border-border pt-3", children: [_jsx("span", { className: "text-[11px] text-muted", children: t(pending ? "users.kyc.submitted" : "users.kyc.reviewed", {
                            time: ago(pending ? kyc?.submittedAt : (kyc?.reviewedAt ?? kyc?.submittedAt)),
                        }) }), pending ? (_jsxs("div", { className: "flex gap-2", children: [_jsx(Button, { size: "sm", icon: _jsx(Undo2, { className: "size-3.5" }), onClick: () => setRejecting(true), children: t("users.kyc.return") }), _jsx(Button, { size: "sm", variant: "success", icon: _jsx(Check, { className: "size-3.5" }), loading: review.isPending && review.variables?.approve, onClick: () => review.mutate({ userId: user.id, approve: true }), children: t("users.kyc.approve") })] })) : (_jsx(KycBadge, { status: user.kycStatus }))] }), _jsx(KycReturnDialog, { open: rejecting, name: user.name, loading: review.isPending, onClose: () => setRejecting(false), onSend: (reason) => review.mutate({ userId: user.id, approve: false, reason }, { onSuccess: () => setRejecting(false) }) })] }));
}
export function Kyc() {
    const [status, setStatus] = useState("pending");
    const { data, isLoading, error, refetch } = useKycQueue(status);
    const { data: queues } = useQueueCounts();
    return (_jsxs(_Fragment, { children: [_jsx(PageHeader, { title: t("users.kyc.title"), description: t("users.kyc.description"), actions: _jsx(Segmented, { value: status, onChange: setStatus, options: [
                        { value: "pending", label: kycLabel("pending"), count: queues?.kyc },
                        { value: "verified", label: kycLabel("verified") },
                        { value: "rejected", label: kycLabel("rejected") },
                    ] }) }), error ? (_jsx(ErrorState, { error: error, onRetry: refetch })) : isLoading ? (_jsx("div", { className: "grid gap-4 md:grid-cols-2 xl:grid-cols-3", children: Array.from({ length: 3 }).map((_, i) => (_jsx(Skeleton, { className: "h-96 rounded-2xl" }, i))) })) : data && data.length > 0 ? (_jsx("div", { className: "grid gap-4 md:grid-cols-2 xl:grid-cols-3", children: data.map((item) => (_jsx(KycCard, { item: item }, item.user.id))) })) : (_jsx(Card, { children: _jsx(EmptyState, { icon: _jsx(BadgeCheck, { className: "size-5" }), title: status === "pending" ? t("users.kyc.allClear") : t("table.empty"), description: status === "pending" ? t("users.kyc.allClearDesc") : undefined }) }))] }));
}
