import { DatabaseZap, FlaskConical, Mail, Radio, RefreshCw, Trash2, Undo2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { ConfirmDialog, Modal } from "@/components/ui/overlay";
import { Badge, Button, Card, Spinner } from "@/components/ui/primitives";
import { setTestMode, TEST_MODE } from "@/lib/env";
import { callCore, errorMessage } from "@/lib/firebase";
import { cn } from "@/lib/utils";
import { useQuery, useQueryClient } from "@tanstack/react-query";

interface TestStatus {
  status: "empty" | "syncing" | "ready" | "failed" | "cleared";
  lastSyncAt: string | null;
  lastSync: { docs: number; collections: string[]; seconds: number } | null;
  error: string | null;
  hasProfile: boolean;
  outbox: { id: string; kind: string; payload: Record<string, unknown>; at: string | null }[];
}

const when = (d: string | null) => (d ? new Date(d).toLocaleString("en-IN", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "—");

function useTestStatus(enabled: boolean) {
  return useQuery({
    queryKey: ["testStatus"],
    queryFn: () => callCore<TestStatus>("testStatus", {}, { timeout: 30_000 }),
    enabled: enabled && TEST_MODE,
    refetchInterval: (q) => (q.state.data?.status === "syncing" ? 3000 : false),
  });
}

/** Live → test copy. Live fakt vachla jato; test cha juna data badalto. */
async function runSync() {
  const r = await callCore<{ docs: number; seconds: number }>("testSyncFromLive", {}, { timeout: 540_000 });
  toast.success(`Copied ${r.docs} records from live in ${r.seconds}s`);
  // Navin profile / projects — reload sopa ani khatrina.
  setTimeout(() => location.reload(), 800);
}

/** Varti nehami disnari patti — test mode madhe kadhich gondhal hou naye. */
export function EnvBanner() {
  const [open, setOpen] = useState(false);
  const testBuild = import.meta.env.BASE_URL !== "/";
  if (!TEST_MODE && !testBuild) return null;
  if (!TEST_MODE)
    return (
      <div className="pointer-events-none fixed top-0 left-1/2 z-[100] -translate-x-1/2 rounded-b-md bg-amber-500 px-3 py-0.5 text-[11px] font-semibold tracking-wide text-white shadow">
        TEST BUILD · live data
      </div>
    );
  return (
    <>
      <div className="fixed top-0 left-1/2 z-[100] flex -translate-x-1/2 items-center gap-2 rounded-b-lg bg-orange-600 py-1 pr-1.5 pl-3 text-[11px] font-semibold tracking-wide text-white shadow-lg">
        <FlaskConical className="size-3.5" />
        TEST MODE · test database
        <button className="rounded bg-white/20 px-2 py-0.5 hover:bg-white/30" onClick={() => setOpen(true)}>
          Test data
        </button>
        <button className="rounded bg-white px-2 py-0.5 text-orange-700 hover:bg-orange-50" onClick={(e) => setTestMode(false, e)}>
          Go live
        </button>
      </div>
      {open && <TestDataModal onClose={() => setOpen(false)} />}
    </>
  );
}

export function TestDataModal({ onClose }: { onClose: () => void }) {
  const { data, isLoading, refetch } = useTestStatus(true);
  const qc = useQueryClient();
  const [busy, setBusy] = useState<"sync" | "clear" | null>(null);
  const [confirm, setConfirm] = useState<"sync" | "clear" | null>(null);
  const go = async (what: "sync" | "clear") => {
    setConfirm(null);
    setBusy(what);
    try {
      if (what === "sync") await runSync();
      else {
        await callCore("testClear", {});
        toast.success("Test data cleared");
        qc.invalidateQueries();
      }
      refetch();
    } catch (e) {
      toast.error(errorMessage(e));
      refetch();
    } finally {
      setBusy(null);
    }
  };
  return (
    <Modal open onClose={onClose} title="Test data" description="The test database is separate from live. Changes here never reach live data, real phones or real e-mail inboxes." size="lg">
      {isLoading || !data ? (
        <Spinner />
      ) : (
        <div className="space-y-4 text-sm">
          <div className="grid grid-cols-2 gap-x-4 gap-y-1.5 text-xs">
            <span className="text-muted">Status</span>
            <span>
              <Badge tone={data.status === "ready" ? "green" : data.status === "failed" ? "red" : data.status === "syncing" ? "blue" : "neutral"}>{data.status}</Badge>
            </span>
            <span className="text-muted">Last copy from live</span>
            <span>
              {when(data.lastSyncAt)}
              {data.lastSync ? ` · ${data.lastSync.docs} records` : ""}
            </span>
          </div>
          {data.error && <p className="rounded-lg bg-rose-500/10 p-2.5 text-xs text-rose-700">{data.error}</p>}
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" icon={<RefreshCw className="size-4" />} loading={busy === "sync" || data.status === "syncing"} onClick={() => setConfirm("sync")}>
              Sync from live
            </Button>
            <Button icon={<Trash2 className="size-4" />} loading={busy === "clear"} onClick={() => setConfirm("clear")}>
              Clear test data
            </Button>
          </div>
          <p className="text-xs text-muted">
            Sync copies live data into test (live is only read). Push tokens are removed from the copy. Logins, other project panels, CEO agent and integration keys work only in Live mode.
          </p>
          <div>
            <p className="mb-1.5 flex items-center gap-1.5 text-xs font-semibold">
              <Mail className="size-3.5" /> Held messages (not sent)
            </p>
            {data.outbox.length ? (
              <ul className="max-h-48 divide-y divide-border overflow-y-auto rounded-lg border border-border text-xs">
                {data.outbox.map((o) => (
                  <li key={o.id} className="flex gap-2 px-3 py-1.5">
                    <Badge>{o.kind}</Badge>
                    <span className="min-w-0 flex-1 truncate">{String(o.payload.title ?? o.payload.subject ?? "")} → {String(o.payload.to ?? "")}</span>
                    <span className="text-muted">{when(o.at)}</span>
                  </li>
                ))}
              </ul>
            ) : (
              <p className="text-xs text-muted">Nothing yet. E-mails and push notifications made in test mode are listed here instead of being sent.</p>
            )}
          </div>
        </div>
      )}
      <ConfirmDialog
        open={confirm === "sync"}
        onClose={() => setConfirm(null)}
        onConfirm={() => go("sync")}
        title="Copy live data into test?"
        description="Current test data in the copied collections is replaced. Live data is only read, never changed."
        confirmLabel="Sync from live"
      />
      <ConfirmDialog
        open={confirm === "clear"}
        onClose={() => setConfirm(null)}
        onConfirm={() => go("clear")}
        title="Clear test data?"
        description="Removes test records. Admins, roles, projects and settings are kept so the panel keeps working. Live is not touched."
        confirmLabel="Clear"
        tone="danger"
      />
    </Modal>
  );
}

/** Test database madhe ajun profile nahi — pahila sync. */
export function TestEmpty() {
  const [busy, setBusy] = useState(false);
  return (
    <div className="flex min-h-full items-center justify-center p-6">
      <Card className="max-w-md p-6 text-center">
        <div className="mx-auto mb-3 flex size-12 items-center justify-center rounded-2xl bg-orange-500/10 text-orange-600">
          <DatabaseZap className="size-6" />
        </div>
        <h1 className="text-lg font-semibold">Test database is empty</h1>
        <p className="mt-1 text-sm text-muted">Copy live data into the test database to start. Live data is only read — nothing in live changes.</p>
        <div className="mt-5 flex justify-center gap-2">
          <Button icon={<Undo2 className="size-4" />} onClick={(e) => setTestMode(false, e)}>
            Back to live
          </Button>
          <Button
            variant="primary"
            icon={<RefreshCw className="size-4" />}
            loading={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await runSync();
              } catch (e) {
                toast.error(errorMessage(e));
                setBusy(false);
              }
            }}
          >
            Sync from live
          </Button>
        </div>
      </Card>
    </div>
  );
}

/** Sidebar madhe (fakt super admin): Live ⇄ Test. */
export function TestModeSwitch() {
  return (
    <button
      type="button"
      onClick={(e) => setTestMode(!TEST_MODE, e)}
      className={
        TEST_MODE
          ? "flex w-full items-center justify-center gap-1.5 rounded-lg bg-orange-600 px-2 py-1.5 text-xs font-semibold text-white hover:bg-orange-500"
          : "flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-border px-2 py-1.5 text-xs font-medium text-muted hover:border-orange-400 hover:text-orange-600"
      }
      title={TEST_MODE ? "Switch back to live data" : "Work on a separate test database"}
    >
      <FlaskConical className="size-3.5" />
      {TEST_MODE ? "Test mode ON · go live" : "Switch to Test mode"}
    </button>
  );
}

/** Dashboard var (fakt super admin): Live | Test toggle — sarakta thumb sadhya mode var. */
export function TestModeToggle({ className }: { className?: string }) {
  const side = (test: boolean) =>
    cn(
      "relative z-10 flex items-center justify-center gap-1.5 rounded-full px-4 py-1.5 transition-colors duration-300",
      test === TEST_MODE ? "text-white" : test ? "text-muted hover:text-orange-600" : "text-muted hover:text-emerald-600",
    );
  return (
    <div role="group" aria-label="Data mode" className={cn("relative grid shrink-0 grid-cols-2 rounded-full border border-border bg-surface p-1 text-sm font-medium shadow-sm", className)}>
      <span
        aria-hidden
        className={cn(
          "absolute top-1 bottom-1 left-1 w-[calc(50%-4px)] rounded-full shadow transition-all duration-300",
          TEST_MODE ? "translate-x-full bg-orange-600" : "bg-emerald-600",
        )}
      />
      <button type="button" aria-pressed={!TEST_MODE} className={side(false)} onClick={(e) => TEST_MODE && setTestMode(false, e)} title="Live data">
        <Radio className="size-4" />
        Live
      </button>
      <button type="button" aria-pressed={TEST_MODE} className={side(true)} onClick={(e) => !TEST_MODE && setTestMode(true, e)} title="Separate test database — live data is not touched">
        <FlaskConical className="size-4" />
        Test
      </button>
    </div>
  );
}
