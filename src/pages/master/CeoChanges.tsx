import { Check, ChevronDown, ChevronRight, FileDiff, Undo2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { ceoAction, useCeoChanges, type CeoChange } from "@/api/ceo";
import { ConfirmDialog } from "@/components/ui/overlay";
import { Badge, Button, type Tone } from "@/components/ui/primitives";
import { errorMessage } from "@/lib/firebase";
import { t, type MsgKey } from "@/i18n";

const TONE: Record<CeoChange["status"], Tone> = { added: "green", modified: "accent", deleted: "red" };

/** Colored unified diff: green = added, red = removed, blue = `@@` hunk header. */
function Patch({ patch }: { patch: string }) {
  if (!patch.trim()) return <p className="px-3 py-2 text-xs text-muted">{t("ceo.changes.noDiff")}</p>;
  return (
    <pre className="max-h-80 overflow-auto bg-surface-2/50 py-2 font-mono text-[11px] leading-relaxed">
      {patch.split("\n").map((l, i) => (
        <span
          key={i}
          className={`block min-w-max px-3 whitespace-pre ${
            l.startsWith("+") ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" : l.startsWith("-") ? "bg-red-500/15 text-red-700 dark:text-red-300" : l.startsWith("@@") ? "text-sky-600 dark:text-sky-300" : "text-muted"
          }`}
        >
          {l || " "}
        </span>
      ))}
    </pre>
  );
}

/** Which parts changed, when the run wrote no summary (older tasks). */
function areas(rows: CeoChange[]) {
  const count = new Map<MsgKey, number>();
  for (const { path } of rows) {
    const key: MsgKey = path.startsWith("mobile/") ? "ceo.changes.area.mobile" : /(^|\/)functions\//.test(path) ? "ceo.changes.area.server" : /^(src|web)\//.test(path) ? "ceo.changes.area.web" : "ceo.changes.area.other";
    count.set(key, (count.get(key) ?? 0) + 1);
  }
  return [...count].map(([key, n]) => t(key, { n })).join(", ");
}

/**
 * Changed files of a task, in the chat.
 *  - `live`   (Sarvi is working): file + lines added / removed, last edit — updates by itself.
 *  - `review` (preview ready): real diff per file; "Keep" marks it checked, "Discard file" puts it back to the live version.
 * DEV-000252: the file list starts collapsed; a finished run shows a plain-language "What changed" (`summary`, or the areas).
 */
export function ChangesPanel({ taskId, live, canDiscard, summary }: { taskId: string; live: boolean; canDiscard: boolean; summary?: string | null }) {
  const changes = useCeoChanges(taskId);
  const [show, setShow] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const [kept, setKept] = useState<Set<string>>(new Set());
  const [discard, setDiscard] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Live: rows come from the agent's edits. Review: only the real diff (an old live row never lingers).
  const rows = (changes ?? []).filter((c) => (live ? true : c.state === "final"));
  if (!rows.length) return null;
  const add = rows.reduce((n, c) => n + c.add, 0);
  const del = rows.reduce((n, c) => n + c.del, 0);

  const doDiscard = async () => {
    if (!discard) return;
    setBusy(true);
    try {
      await ceoAction(taskId, "discardFile", { text: discard });
      setDiscard(null);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="overflow-hidden rounded-2xl border border-border bg-surface">
      {!live && (
        <div className="border-b border-border px-3 py-2">
          <p className="text-sm font-semibold">{t("ceo.changes.what")}</p>
          <p className="mt-0.5 text-sm break-words whitespace-pre-line">{summary || areas(rows)}</p>
        </div>
      )}
      <button type="button" onClick={() => setShow((s) => !s)} aria-expanded={show} className="flex w-full flex-wrap items-center gap-2 px-3 py-2 text-left hover:bg-surface-2/60">
        {show ? <ChevronDown className="size-4 text-muted" /> : <ChevronRight className="size-4 text-muted" />}
        <FileDiff className="size-4 text-accent" />
        <span className="text-sm font-semibold">{live ? t("ceo.changes.liveTitle") : t("ceo.changes.title")}</span>
        <span className="ml-auto text-xs text-muted">{t("ceo.changes.count", { n: rows.length, add, del })}</span>
      </button>
      {show && live && <p className="px-3 pt-2 text-xs text-muted">{t("ceo.changes.liveHint")}</p>}
      <ul className="divide-y divide-border border-t border-border empty:hidden">
        {show && rows.map((c) => {
          const isOpen = open === c.path;
          const isKept = kept.has(c.path);
          return (
            <li key={c.path}>
              <button
                type="button"
                onClick={() => setOpen(isOpen ? null : c.path)}
                className="flex w-full items-center gap-2 px-3 py-2 text-left hover:bg-surface-2/60"
                aria-expanded={isOpen}
              >
                {isOpen ? <ChevronDown className="size-4 shrink-0 text-muted" /> : <ChevronRight className="size-4 shrink-0 text-muted" />}
                <span className="min-w-0 flex-1 truncate font-mono text-xs" title={c.path}>
                  {c.path}
                </span>
                <Badge tone={TONE[c.status]}>{t(`ceo.changes.${c.status}` as const)}</Badge>
                <span className="shrink-0 font-mono text-xs">
                  <span className="text-emerald-600 dark:text-emerald-400">+{c.add}</span> <span className="text-red-600 dark:text-red-400">−{c.del}</span>
                </span>
              </button>
              {isOpen && (
                <>
                  <Patch patch={c.patch} />
                  {!live && (
                    <div className="flex flex-wrap items-center gap-2 border-t border-border px-3 py-2">
                      <Button size="sm" variant={isKept ? "success" : "ghost"} icon={<Check className="size-4" />} onClick={() => setKept((s) => (s.has(c.path) ? new Set([...s].filter((x) => x !== c.path)) : new Set(s).add(c.path)))}>
                        {isKept ? t("ceo.changes.kept") : t("ceo.changes.keep")}
                      </Button>
                      {canDiscard && (
                        <Button size="sm" variant="ghost" icon={<Undo2 className="size-4" />} onClick={() => setDiscard(c.path)}>
                          {t("ceo.changes.discard")}
                        </Button>
                      )}
                    </div>
                  )}
                </>
              )}
            </li>
          );
        })}
      </ul>
      <ConfirmDialog
        open={!!discard}
        onClose={() => setDiscard(null)}
        onConfirm={doDiscard}
        title={t("ceo.changes.discard")}
        description={t("ceo.changes.discardBody", { file: discard ?? "" })}
        confirmLabel={t("ceo.changes.discard")}
        tone="danger"
        loading={busy}
      />
    </div>
  );
}
