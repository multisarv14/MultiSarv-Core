import { Download } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { fetchDriveBlob, fetchThumb, saveBlob, type DriveItem } from "@/api/drive";
import { Modal } from "@/components/ui/overlay";
import { Button, Spinner } from "@/components/ui/primitives";
import { t } from "@/i18n";
import { errorMessage } from "@/lib/firebase";

import { FileBadge, kindOf } from "./fileKind";

/** Text files above this are not shown inline (the browser would freeze); Download still works. */
const TEXT_MAX = 2 * 1024 * 1024;

type Loaded = { blob: Blob; name: string; type: string; url: string };

/**
 * In-app viewer (DEV-000197): image, PDF, video, audio and text open in a dialog, not a new tab, so the
 * popup blocker never gets in the way. A spinner shows while loading, and a plain message if it fails.
 * Other types show their icon and a Download button.
 */
export function PreviewDialog({ item, onClose }: { item: DriveItem; onClose: () => void }) {
  const [file, setFile] = useState<Loaded | null>(null);
  const [text, setText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let dead = false;
    let url = "";
    setFile(null);
    setText(null);
    setError(null);
    fetchDriveBlob(item, undefined, { download: false })
      .then(async (r) => {
        if (dead) return;
        const type = r.type || r.blob.type;
        const isText = /^text\//.test(type) && r.blob.size <= TEXT_MAX;
        if (isText) setText(await r.blob.text());
        url = URL.createObjectURL(r.blob);
        if (!dead) setFile({ ...r, type, url });
      })
      .catch((e) => !dead && setError(errorMessage(e)));
    return () => {
      dead = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [item.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const kind = kindOf(item);
  const type = file?.type ?? "";
  const body = (() => {
    if (error) return <p className="py-10 text-center text-sm text-rose-600">{error}</p>;
    if (!file)
      return (
        <div className="flex flex-col items-center gap-2 py-16 text-sm text-muted">
          <Spinner className="size-6" />
          {t("drive.opening")}
        </div>
      );
    if (kind === "image" || type.startsWith("image/")) return <img src={file.url} alt={item.name} className="mx-auto max-h-[70dvh] max-w-full object-contain" />;
    if (kind === "pdf" || type === "application/pdf") return <iframe src={file.url} title={item.name} className="h-[70dvh] w-full rounded-lg border border-border" />;
    if (kind === "video") return <video src={file.url} controls className="mx-auto max-h-[70dvh] max-w-full" />;
    if (type.startsWith("audio/")) return <audio src={file.url} controls className="mx-auto w-full" />;
    if (text !== null) return <pre className="max-h-[70dvh] overflow-auto whitespace-pre-wrap rounded-lg bg-surface-2 p-3 text-xs">{text}</pre>;
    return (
      <div className="flex flex-col items-center gap-3 py-12 text-center text-sm text-muted">
        <FileBadge item={item} large />
        {t("drive.noPreviewFile")}
      </div>
    );
  })();

  return (
    <Modal
      open
      onClose={onClose}
      title={item.name}
      size="xl"
      footer={
        <>
          <Button onClick={onClose}>{t("act.close")}</Button>
          <Button variant="primary" icon={<Download className="size-4" />} disabled={!file} onClick={() => file && saveBlob(file.blob, file.name)}>
            {t("drive.act.download")}
          </Button>
        </>
      }
    >
      {body}
    </Modal>
  );
}

/** Thumbnail cache: one fetch per file for the whole page lifetime (small images only). */
const thumbs = new Map<string, Promise<string | null>>();
const THUMB_MAX = 8 * 1024 * 1024;

/** Real thumbnail for an image (loaded when it scrolls into view); every other type keeps its type icon. */
export function Thumb({ item }: { item: DriveItem }) {
  const box = useRef<HTMLDivElement>(null);
  const [src, setSrc] = useState<string | null>(null);
  const canShow = item.type === "file" && kindOf(item) === "image" && item.size > 0 && item.size <= THUMB_MAX && !/svg|heic/i.test(item.name);

  useEffect(() => {
    if (!canShow || !box.current) return;
    let dead = false;
    const key = `${item.id}:${item.updatedAt}`;
    const io = new IntersectionObserver(([e]) => {
      if (!e?.isIntersecting) return;
      io.disconnect();
      let p = thumbs.get(key);
      if (!p) {
        p = fetchThumb(item).then((b) => URL.createObjectURL(b), () => null);
        thumbs.set(key, p);
      }
      void p.then((u) => !dead && setSrc(u));
    });
    io.observe(box.current);
    return () => {
      dead = true;
      io.disconnect();
    };
  }, [item.id, item.updatedAt]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div ref={box} className="flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-t-lg bg-surface-2">
      {src ? <img src={src} alt="" loading="lazy" className="size-full object-cover" /> : <FileBadge item={item} large />}
    </div>
  );
}
