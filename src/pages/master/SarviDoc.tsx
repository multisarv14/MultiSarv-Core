import { Copy, Download, FileText, Globe } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";

import { getSarviDoc, type SarviDoc } from "@/api/ceo";
import { Modal } from "@/components/ui/overlay";
import { Button, Spinner } from "@/components/ui/primitives";
import { t } from "@/i18n";
import { errorMessage } from "@/lib/firebase";

import { SarviMarkdown } from "./SarviMarkdown";

/** DEV-000265 (gap 6): the id in a Sarvi document link ("/ceo?doc=<id>"), or null. */
export function docIdOf(path: string): string | null {
  return /^\/ceo\?doc=([A-Za-z0-9]{1,64})$/.exec(path)?.[1] ?? null;
}

function download(doc: SarviDoc) {
  const page = doc.kind === "page";
  const blob = new Blob([doc.body], { type: page ? "text/html;charset=utf-8" : "text/markdown;charset=utf-8" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${doc.title.replace(/[^\w.\- ()]+/g, "_").trim() || "document"}.${page ? "html" : "md"}`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5_000);
}

/**
 * DEV-000265 (gap 6): a document or page Sarvi made, as Claude shows a Doc or a page: the document drawn as it reads,
 * a page drawn in a closed frame (its scripts can't reach Core), with Copy and Download.
 */
export function SarviDocDialog({ id, onClose }: { id: string; onClose: () => void }) {
  const [doc, setDoc] = useState<SarviDoc | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    getSarviDoc(id).then(
      (d) => live && setDoc(d),
      (e) => live && setError(errorMessage(e)),
    );
    return () => {
      live = false;
    };
  }, [id]);
  const copy = async () => {
    if (!doc) return;
    await navigator.clipboard.writeText(doc.body);
    toast.success(t("ceo.doc.copied"));
  };
  return (
    <Modal
      open
      onClose={onClose}
      size="xl"
      title={
        <span className="flex items-center gap-2">
          {doc?.kind === "page" ? <Globe className="size-4 text-accent" /> : <FileText className="size-4 text-accent" />}
          {doc?.title ?? t("ceo.doc.title")}
        </span>
      }
      footer={
        doc && (
          <div className="flex flex-wrap justify-end gap-2">
            <Button variant="secondary" onClick={() => void copy()}>
              <Copy className="size-4" />
              {t("act.copy")}
            </Button>
            <Button variant="secondary" onClick={() => download(doc)}>
              <Download className="size-4" />
              {t("ceo.doc.download")}
            </Button>
          </div>
        )
      }
    >
      {error ? (
        <p className="text-sm text-danger">{error}</p>
      ) : !doc ? (
        <div className="flex justify-center py-10">
          <Spinner />
        </div>
      ) : doc.kind === "page" ? (
        <iframe title={doc.title} sandbox="allow-scripts" srcDoc={doc.body} className="h-[70dvh] w-full rounded-lg border border-border bg-white" />
      ) : (
        <div className="max-h-[70dvh] overflow-y-auto pr-1">
          <SarviMarkdown text={doc.body} />
        </div>
      )}
    </Modal>
  );
}

/** DEV-000265 (gap 6): a document link in a Sarvi message; a tap opens the document over the chat. */
export function SarviDocLink({ id, children }: { id: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <a
        href={`/ceo?doc=${id}`}
        onClick={(e) => {
          if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
          e.preventDefault();
          setOpen(true);
        }}
        className="font-medium text-accent underline underline-offset-2 hover:opacity-80"
      >
        {children}
      </a>
      {open && <SarviDocDialog id={id} onClose={() => setOpen(false)} />}
    </>
  );
}
