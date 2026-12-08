import { Fragment as _Fragment, jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { Undo2 } from "lucide-react";
import { useEffect, useState } from "react";
import { t } from "@/i18n";
import { Modal } from "./ui/overlay";
import { Button, Label, Textarea } from "./ui/primitives";
const QUICK = [
    "users.kyc.reason.blurry",
    "users.kyc.reason.sides",
    "users.kyc.reason.number",
    "users.kyc.reason.name",
    "users.kyc.reason.gstin",
];
/**
 * KYC "return for correction" — karan user la app madhe ani notification
 * madhe disto (server ≥ 5 akshare magto). Approve hoiparyant app lock.
 */
export function KycReturnDialog({ open, name, loading, onClose, onSend, }) {
    const [reason, setReason] = useState("");
    useEffect(() => {
        if (open)
            setReason("");
    }, [open]);
    const valid = reason.trim().length >= 5;
    return (_jsxs(Modal, { open: open, onClose: loading ? () => { } : onClose, title: t("users.kyc.returnTitle"), description: t("users.kyc.returnDesc", { name }), footer: _jsxs(_Fragment, { children: [_jsx(Button, { onClick: onClose, disabled: loading, children: t("act.cancel") }), _jsx(Button, { variant: "danger", icon: _jsx(Undo2, { className: "size-4" }), loading: loading, disabled: !valid, onClick: () => onSend(reason.trim()), children: t("users.kyc.returnSend") })] }), children: [_jsx("div", { className: "mb-3 flex flex-wrap gap-1.5", children: QUICK.map((k) => (_jsxs("button", { type: "button", onClick: () => setReason((r) => (r.trim() ? `${r.trim()}. ${t(k)}` : t(k))), className: "rounded-full border border-border px-2.5 py-1 text-xs text-muted transition hover:border-accent/50 hover:text-text", children: ["+ ", t(k)] }, k))) }), _jsx(Label, { hint: `${reason.trim().length}/300`, children: t("users.kyc.returnReason") }), _jsx(Textarea, { autoFocus: true, value: reason, maxLength: 300, placeholder: t("users.kyc.returnPlaceholder"), onChange: (e) => setReason(e.target.value) })] }));
}
