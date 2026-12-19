import { Download, X } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";

import { loadDrivePreview, type DriveItem } from "@/api/drive";
import { Button, Spinner } from "@/components/ui/primitives";
import { t } from "@/i18n";
import { errorMessage } from "@/lib/firebase";

import { FileBadge } from "./fileKind";

/**
 * In-app file preview (image / PDF / text). The header has Download and a "⋯" menu (`menu`), so a file can be
 * downloaded without leaving the preview. Files that cannot be previewed are downloaded instead.
 */
export function FilePreview({ item, menu, onDownload, onClose }: { item: DriveItem; menu: ReactNode; onDownload: () => void; onClose: () => void }) {
  const [file, setFile] = useState<{ url: string; type: string } | null>(null);

  useEffect(() => {
    let url = "";
    let gone = false;
    loadDrivePreview(item)
      .then((f) => {
        url = f.url;
        if (gone) return URL.revokeObjectURL(url);
        if (f.previewable) return setFile({ url: f.url, type: f.type });
        Object.assign(document.createElement("a"), { href: f.url, download: f.name }).click();
        toast.info(t("drive.noPreview"));
        onClose();
      })
      .catch((e) => {
        toast.error(errorMessage(e));
        onClose();
      });
    return () => {
      gone = true;
      if (url) URL.revokeObjectURL(url);
    };
    // Load once per opened file.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item.id]);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [onClose]);

  return createPortal(
    <div className="fixed inset-0 z-50 flex flex-col bg-slate-950/80 backdrop-blur-[3px]" role="dialog" aria-modal="true">
      <div className="flex h-14 shrink-0 items-center gap-3 border-b border-border bg-surface px-4">
        <FileBadge item={item} small />
        <p className="min-w-0 flex-1 truncate text-sm font-semibold">{item.name}</p>
        <Button size="sm" icon={<Download className="size-3.5" />} onClick={onDownload}>
          {t("drive.act.download")}
        </Button>
        {menu}
        <Button variant="ghost" size="icon" aria-label={t("act.close")} title={t("act.close")} onClick={onClose}>
          <X className="size-4" />
        </Button>
      </div>
      <div className="flex min-h-0 flex-1 items-center justify-center p-3 sm:p-6" onClick={onClose}>
        {!file ? (
          <Spinner />
        ) : file.type.startsWith("image/") ? (
          <img src={file.url} alt={item.name} className="max-h-full max-w-full rounded-lg bg-surface object-contain" onClick={(e) => e.stopPropagation()} />
        ) : (
          <iframe src={file.url} title={item.name} className="size-full max-w-5xl rounded-lg bg-white" onClick={(e) => e.stopPropagation()} />
        )}
      </div>
    </div>,
    document.body,
  );
}
