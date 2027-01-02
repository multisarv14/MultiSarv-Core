/**
 * DEV-000268: Master only — one-time removal of the Directors / Shareholders entries made while testing Founder Hub
 * (asked by Ramshree on 2 Jan 2027). "Check" lists them; "Remove" backs each up (corp_purged) and deletes it.
 */
import { Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { useCorpRefresh } from "@/api/corporate";
import { ConfirmDialog } from "@/components/ui/overlay";
import { Button, Card } from "@/components/ui/primitives";
import { isMaster, useAdmin } from "@/context/session";
import { callCore, errorMessage } from "@/lib/firebase";
import { dateTime } from "@/lib/format";

interface Found {
  records: { kind: string; id: string; name: string }[];
  history: { id: string; kind: string; title: string; action: string; at: number | null }[];
  removed: boolean;
}

const KIND = (k: string) => (k === "directors" ? "Director" : "Shareholder");

export function PurgeTestEntries() {
  const me = useAdmin();
  const refresh = useCorpRefresh();
  const [found, setFound] = useState<Found | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);
  if (!isMaster(me)) return null;

  const run = async (doIt: boolean) => {
    setBusy(true);
    try {
      const r = await callCore<Found>("corpPurgeTestEntries", { confirm: doIt });
      setFound(r);
      if (doIt) {
        toast.success(`Removed ${r.records.length + r.history.length} test entries (backup kept)`);
        setConfirm(false);
        await refresh();
      }
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  const count = found ? found.records.length + found.history.length : 0;
  return (
    <Card className="p-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold">Old test entries</p>
          <p className="text-[11px] text-muted">Directors and shareholders made while testing (smita, ram, shyam, pooja, nikhil, sumit). Real records stay.</p>
        </div>
        {found?.removed ? (
          <p className="text-xs text-muted">Removed, backup kept</p>
        ) : found ? (
          <Button size="sm" variant="danger" icon={<Trash2 className="size-3.5" />} disabled={!count} onClick={() => setConfirm(true)}>
            Remove {count}
          </Button>
        ) : (
          <Button size="sm" loading={busy} onClick={() => run(false)}>
            Check
          </Button>
        )}
      </div>
      {found && !found.removed && (
        <ul className="mt-3 space-y-1 text-xs">
          {!count && <li className="text-muted">No test entries left.</li>}
          {found.records.map((r) => (
            <li key={r.id}>
              {KIND(r.kind)} record <b>{r.name}</b> (archived)
            </li>
          ))}
          {found.history.map((h) => (
            <li key={h.id} className="text-muted">
              {KIND(h.kind)} history: {h.action} · {h.title}
              {h.at ? ` · ${dateTime(new Date(h.at))}` : ""}
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={confirm}
        onClose={() => setConfirm(false)}
        onConfirm={() => run(true)}
        tone="danger"
        loading={busy}
        title={`Remove ${count} test entries?`}
        description="Each one is copied to a backup first, then removed from Founder Hub and its history. Real directors and shareholders are not touched."
        confirmLabel="Remove"
      />
    </Card>
  );
}
