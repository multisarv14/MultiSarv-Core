import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { ImageOff, ZoomIn } from "lucide-react";
import { useState } from "react";
import { useKycImages } from "@/hooks/queries";
import { t } from "@/i18n";
import { Lightbox } from "./ui/overlay";
import { Skeleton } from "./ui/primitives";
/** KYC front / back — admin la storage.rules madhe read access aahe. */
export function KycImages({ uid }) {
    const { data, isLoading } = useKycImages(uid);
    const [zoom, setZoom] = useState(null);
    return (_jsxs("div", { className: "grid grid-cols-2 gap-3", children: [["front", "back"].map((side) => {
                const src = data?.[side];
                const label = side === "front" ? t("users.kyc.front") : t("users.kyc.back");
                return (_jsxs("div", { children: [_jsx("p", { className: "mb-1.5 text-[11px] font-medium tracking-wide text-muted uppercase", children: label }), isLoading ? (_jsx(Skeleton, { className: "aspect-[4/3] w-full rounded-xl" })) : src ? (_jsxs("button", { onClick: () => setZoom(src), className: "group relative block aspect-[4/3] w-full overflow-hidden rounded-xl border border-border bg-surface-2", children: [_jsx("img", { src: src, alt: t("users.kyc.imageAlt", { side: label }), loading: "lazy", className: "size-full object-cover transition group-hover:scale-105" }), _jsx("span", { className: "absolute inset-0 flex items-center justify-center bg-black/0 text-white opacity-0 transition group-hover:bg-black/30 group-hover:opacity-100", children: _jsx(ZoomIn, { className: "size-5" }) })] })) : (_jsxs("div", { className: "flex aspect-[4/3] w-full flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-border text-xs text-muted", children: [_jsx(ImageOff, { className: "size-4" }), t("users.kyc.notUploaded")] }))] }, side));
            }), _jsx(Lightbox, { src: zoom, onClose: () => setZoom(null), alt: t("users.kyc.documentAlt") })] }));
}
