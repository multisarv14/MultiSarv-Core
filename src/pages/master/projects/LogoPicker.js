import { jsx as _jsx, jsxs as _jsxs } from "react/jsx-runtime";
import { Camera, ImagePlus, Loader2, RotateCcw, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { ProjectMark } from "@/components/layout/ProjectSwitcher";
import { Button } from "@/components/ui/primitives";
import { t } from "@/i18n";
import { ImageError, shrinkImage } from "@/lib/image";
import { cn } from "@/lib/utils";
/** Mobile / touch var camera paryay (`capture`) — desktop var fakt file. */
const touch = () => typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches;
/**
 * Project logo — sadhyacha logo, Upload / Change, mobile var Camera, Remove,
 * ani save aadhi preview. `value` = data URL kinva null; `original` = saved logo.
 */
export function LogoPicker({ project, value, original, onChange, disabled, }) {
    const file = useRef(null);
    const camera = useRef(null);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState(null);
    const changed = value !== original;
    const pick = async (f) => {
        setError(null);
        if (!f)
            return;
        setBusy(true);
        try {
            onChange(await shrinkImage(f));
        }
        catch (err) {
            const reason = err instanceof ImageError ? err.reason : "read";
            setError(t(`projects.logo.err.${reason}`));
        }
        finally {
            setBusy(false);
            if (file.current)
                file.current.value = "";
            if (camera.current)
                camera.current.value = "";
        }
    };
    return (_jsxs("div", { className: "flex flex-col items-center gap-4 sm:flex-row sm:items-start", children: [_jsxs("button", { type: "button", disabled: disabled || busy, onClick: () => file.current?.click(), className: "group relative flex size-28 shrink-0 items-center justify-center overflow-hidden rounded-2xl border-2 border-dashed border-border bg-surface-2/50 transition hover:border-accent/50", style: { ["--accent"]: project.accent }, children: [busy ? (_jsx(Loader2, { className: "size-6 animate-spin text-muted" })) : value ? (_jsx("img", { src: value, alt: "", className: "size-full bg-white object-contain p-2" })) : (_jsx(ProjectMark, { project: { ...project, logo: null }, size: "xl" })), _jsx("span", { className: "absolute inset-x-0 bottom-0 bg-black/55 py-1 text-[11px] text-white opacity-0 transition group-hover:opacity-100", children: value ? t("projects.logo.change") : t("projects.logo.upload") }), changed && _jsx("span", { className: "absolute top-1.5 right-1.5 rounded-full bg-amber-500 px-1.5 py-px text-[9px] font-semibold text-white", children: t("projects.logo.preview") })] }), _jsxs("div", { className: "min-w-0 flex-1 text-center sm:text-left", children: [_jsx("p", { className: "text-sm font-semibold", children: t("projects.logo.title") }), _jsx("p", { className: "mt-0.5 text-xs text-muted", children: t("projects.logo.hint") }), _jsxs("div", { className: "mt-3 flex flex-wrap justify-center gap-2 sm:justify-start", children: [_jsx(Button, { size: "sm", icon: _jsx(ImagePlus, { className: "size-3.5" }), disabled: disabled || busy, onClick: () => file.current?.click(), children: value ? t("projects.logo.change") : t("projects.logo.upload") }), touch() && (_jsx(Button, { size: "sm", icon: _jsx(Camera, { className: "size-3.5" }), disabled: disabled || busy, onClick: () => camera.current?.click(), children: t("projects.logo.camera") })), changed && (_jsx(Button, { size: "sm", variant: "ghost", icon: _jsx(RotateCcw, { className: "size-3.5" }), disabled: disabled || busy, onClick: () => onChange(original), children: t("projects.logo.undo") })), value && (_jsx(Button, { size: "sm", variant: "ghost", className: "text-rose-500", icon: _jsx(Trash2, { className: "size-3.5" }), disabled: disabled || busy, onClick: () => onChange(null), children: t("projects.logo.remove") }))] }), error && _jsx("p", { className: cn("mt-2 text-xs text-rose-500"), children: error })] }), _jsx("input", { ref: file, type: "file", accept: "image/png,image/jpeg,image/webp,image/svg+xml", hidden: true, onChange: (e) => pick(e.target.files?.[0]) }), _jsx("input", { ref: camera, type: "file", accept: "image/*", capture: "environment", hidden: true, onChange: (e) => pick(e.target.files?.[0]) })] }));
}
