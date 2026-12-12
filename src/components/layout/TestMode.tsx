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
  status: "empty" | "seeding" | "ready" | "failed" | "cleared";
  lastSeedAt: string | null;
  lastSeed: { records: number; counts: Record<string, number>; errors: string[]; seconds: number } | null;
  error: string | null;
  hasProfile: boolean;
  outbox: { id: string; kind: string; payload: Record<string, unknown>; at: string | null }[];
}

const when = (d: string | null) => (d ? `${new Date(d).toLocaleString("en-IN", { timeZone: "Asia/Kolkata", day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" })} IST` : "—");

function useTestStatus(enabled: boolean) {
  return useQuery({
    queryKey: ["testStatus"],
    queryFn: () => callCore<TestStatus>("testStatus", {}, { timeout: 30_000 }),
    enabled: enabled && TEST_MODE,
    refetchInterval: (q) => (q.state.data?.status === "seeding" ? 3000 : false),
  });
}

/** Test database punha: live cha paya (admins, roles, projects, settings) + dummy data. Live la haat nahi. */
async function runSeed() {
  const r = await callCore<{ records: number; errors: string[]; seconds: number }>("testSeed", {}, { timeout: 540_000 });
  if (r.errors.length) toast.warning(`Added ${r.records} dummy records in ${r.seconds}s · ${r.errors.length} skipped`);
  else toast.success(`Added ${r.records} dummy records in ${r.seconds}s`);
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
  const [busy, setBusy] = useState<"seed" | "clear" | null>(null);
  const [confirm, setConfirm] = useState<"seed" | "clear" | null>(null);
  const go = async (what: "seed" | "clear") => {
    setConfirm(null);
    setBusy(what);
    try {
      if (what === "seed") await runSeed();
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
              <Badge tone={data.status === "ready" ? "green" : data.status === "failed" ? "red" : data.status === "seeding" ? "blue" : "neutral"}>{data.status}</Badge>
            </span>
            <span className="text-muted">Dummy data loaded</span>
            <span>
              {when(data.lastSeedAt)}
              {data.lastSeed ? ` · ${data.lastSeed.records} records` : ""}
            </span>
          </div>
          {data.error && <p className="rounded-lg bg-rose-500/10 p-2.5 text-xs text-rose-700">{data.error}</p>}
          {!!data.lastSeed?.errors.length && (
            <details className="text-xs">
              <summary className="cursor-pointer text-muted">Skipped items ({data.lastSeed.errors.length})</summary>
              <ul className="mt-1.5 max-h-40 space-y-1 overflow-y-auto rounded-lg border border-border p-2 font-mono text-[11px]">
                {data.lastSeed.errors.map((e, i) => (
                  <li key={i}>{e}</li>
                ))}
              </ul>
            </details>
          )}
          <div className="flex flex-wrap gap-2">
            <Button variant="primary" icon={<RefreshCw className="size-4" />} loading={busy === "seed" || data.status === "seeding"} onClick={() => setConfirm("seed")}>
              Reset dummy data
            </Button>
            <Button icon={<Trash2 className="size-4" />} loading={busy === "clear"} onClick={() => setConfirm("clear")}>
              Clear test data
            </Button>
          </div>
          <p className="text-xs text-muted">
            Dummy data: tickets, chats, finance and corporate records made up for testing. Only users, roles, projects and company settings are read from live, so you can log in as usual. Logins, other project panels, Sarvi and integration keys work only in Live mode.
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
        open={confirm === "seed"}
        onClose={() => setConfirm(null)}
        onConfirm={() => go("seed")}
        title="Reset test data to dummy data?"
        description="Everything in the test database is replaced with fresh dummy data. Live data is not touched."
        confirmLabel="Reset dummy data"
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

/** Test database madhe ajun profile nahi — pahila dummy data. */
export function TestEmpty() {
  const [busy, setBusy] = useState(false);
  return (
    <div className="flex min-h-full items-center justify-center p-6">
      <Card className="max-w-md p-6 text-center">
        <div className="mx-auto mb-3 flex size-12 items-center justify-center rounded-2xl bg-orange-500/10 text-orange-600">
          <DatabaseZap className="size-6" />
        </div>
        <h1 className="text-lg font-semibold">Test database is empty</h1>
        <p className="mt-1 text-sm text-muted">Load dummy tickets, chats, finance and corporate records to start testing. Nothing in live changes.</p>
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
                await runSeed();
              } catch (e) {
                toast.error(errorMessage(e));
                setBusy(false);
              }
            }}
          >
            Load dummy data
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
