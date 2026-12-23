import { Check, Rocket, RotateCcw, Smartphone } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { APK_CHOICES, buildTicketApk, isSarviTicket, isSarviWork, nextDeployNumber, makeTicketLive, sendTicketBack, setTicketStatus, type ApkChoice, type Ticket } from "@/api/tickets";
import { ConfirmDialog } from "@/components/ui/overlay";
import { hasSarvi, isMaster, isSuper, useAdmin } from "@/context/session";
import { t } from "@/i18n";
import { errorMessage } from "@/lib/firebase";
import { cn } from "@/lib/utils";

const small = "inline-flex h-7 items-center gap-1 rounded-md border px-2 text-[11px] font-semibold whitespace-nowrap transition disabled:opacity-50";

/** The tickets this bar acts on: Pending = Ready for Approval + Approved (the same two statuses as the Pending button). */
export const isPendingTicket = (tk: Pick<Ticket, "status">) => tk.status === "readyForApproval" || tk.status === "approved";

/**
 * The owner's two buttons on a Pending ticket — Make Live (after "Are you sure?") and Back to work — with the small APK
 * choice next to Make Live (default "Next APK"), and Approve first on Ready for Approval. On a Live ticket: a small Build APK when an APK is still to build.
 * One component for the Sarvi page, the Tickets list and the ticket page. The server checks who may do it.
 */
export function MakeLiveBar({ ticket: tk, className }: { ticket: Ticket; className?: string }) {
  const me = useAdmin();
  const [apk, setApk] = useState<ApkChoice>("later");
  const [confirm, setConfirm] = useState(false);
  const [steps, setSteps] = useState<string[] | null>(null);
  const [back, setBack] = useState(false);
  const [noPreview, setNoPreview] = useState(false);
  const [busy, setBusy] = useState(false);
  // DEV-000231: Sarvi's work goes live (Approve, Make Live, APK) only by Master; Back to work needs Sarvi access.
  const sarvi = isSarviWork(tk);
  const canLive = sarvi ? isMaster(me) : isSuper(me);
  const canBack = sarvi ? hasSarvi(me) : isSuper(me);
  if (!canLive && !canBack) return null;

  const run = async (fn: () => Promise<unknown>, done?: () => void) => {
    setBusy(true);
    try {
      await fn();
      done?.();
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const makeLive = (confirmSteps: boolean) =>
    run(async () => {
      const r = await makeTicketLive(tk.id, apk, confirmSteps);
      // Sarvi listed manual steps: nothing started yet — show them and ask again.
      if (!r.ok && r.steps?.length) {
        setConfirm(false);
        setSteps(r.steps);
        return;
      }
      setConfirm(false);
      setSteps(null);
    });

  if (tk.status === "live") {
    if (!canLive || tk.release.apk !== "pending" || !tk.ceoTaskId) return null;
    // DEV-000225: while a build is queued or running there is no Build APK button, only "APK building...".
    const inBuild = tk.apkBuild?.state === "queued" || tk.apkBuild?.state === "building";
    return inBuild ? (
      <div className={cn("flex flex-wrap items-center gap-1.5", className)} onClick={(e) => e.stopPropagation()}>
        <span className="inline-flex h-7 items-center gap-1 text-[11px] font-semibold text-[#F59E0B]">
          <Smartphone className="size-3.5" />
          {t("tickets.apk.building")}
        </span>
      </div>
    ) : (
      <div className={cn("flex flex-wrap items-center gap-1.5", className)} onClick={(e) => e.stopPropagation()}>
        <button type="button" disabled={busy} className={cn(small, "border-[#16A34A] text-[#16A34A] hover:bg-[#16A34A]/10")} onClick={() => run(() => buildTicketApk(tk.ceoTaskId!))}>
          <Smartphone className="size-3.5" />
          {t("tickets.buildApk")}
        </button>
      </div>
    );
  }
  if (!isPendingTicket(tk)) return null;
  const running = tk.makeLiveRunning && tk.status === "approved";
  const approved = tk.status === "approved";
  // Queue order: only the lowest deploy number may go live now (no number known = no gate).
  const low = nextDeployNumber(tk.projectId);
  const turn = !tk.deployQueue || low === null || tk.deployQueue.pos <= low;

  return (
    <div className={cn("space-y-1", className)} onClick={(e) => e.stopPropagation()}>
      {/* DEV-000227: always one row; in a very narrow column it scrolls sideways instead of wrapping. */}
      <div className="flex items-center gap-1.5 overflow-x-auto">
        {canLive && tk.status === "readyForApproval" && (
          <button type="button" disabled={busy} className={cn(small, "border-[#F59E0B] bg-[#F59E0B] text-white hover:opacity-90")} onClick={() => (isSarviTicket(tk) && !tk.uat ? setNoPreview(true) : run(() => setTicketStatus(tk.id, "approved")))}>
            <Check className="size-3.5" />
            {t("tickets.approve")}
          </button>
        )}
        {canLive && (
          <>
        <button
          type="button"
          disabled={busy || running || !approved || !turn}
          title={!approved ? t("tickets.approve.first") : !turn ? `Deploy #${low} goes first` : undefined}
          className={cn(small, approved && turn ?"border-[#16A34A] bg-[#16A34A] text-white hover:opacity-90" : "border-border bg-surface-2 text-muted")}
          onClick={() => setConfirm(true)}
        >
          <Rocket className="size-3.5" />
          {running ? `${t("tickets.makeLive")}…` : t("tickets.makeLive")}
        </button>
        <select
          aria-label={t("tickets.apk.label")}
          title={t("tickets.apk.label")}
          value={apk}
          disabled={busy || running}
          onChange={(e) => setApk(e.target.value as ApkChoice)}
          className="h-7 rounded-md border border-border bg-surface px-1.5 text-[11px] text-fg"
        >
          {APK_CHOICES.map((c) => (
            <option key={c} value={c}>
              {c === "later" ? "" : `${t("tickets.apk.label")}: `}
              {t(`tickets.apk.${c}` as "tickets.apk.none")}
            </option>
          ))}
        </select>
          </>
        )}
        {canBack && (
          <button
            type="button"
            disabled={busy || running}
            className={cn(small, "border-border bg-surface-2 text-fg hover:bg-border")}
            onClick={() => setBack(true)}
          >
            <RotateCcw className="size-3.5" />
            {t("tickets.sendBack")}
          </button>
        )}
      </div>
      {tk.makeLiveError && !running && <p className="line-clamp-3 text-[11px] leading-snug whitespace-pre-line text-rose-600">{t("tickets.makeLive.failed", { why: tk.makeLiveError })}</p>}

      {/* DEV-000221: Approve with no preview / no code change yet asks first (same warning as moving to Review). */}
      <ConfirmDialog
        open={noPreview}
        onClose={() => setNoPreview(false)}
        onConfirm={() => run(() => setTicketStatus(tk.id, "approved", { confirmNoChanges: true }), () => setNoPreview(false))}
        loading={busy}
        tone="danger"
        title={t("tickets.noChanges.title")}
        description={t("tickets.noChanges.approveBody", { id: tk.id })}
        confirmLabel={t("tickets.noChanges.approveConfirm")}
      />
      <ConfirmDialog
        open={confirm}
        onClose={() => setConfirm(false)}
        onConfirm={() => makeLive(false)}
        loading={busy}
        tone="success"
        title={t("tickets.makeLive.title", { id: tk.id })}
        description={`${t("tickets.makeLive.body")} ${t("tickets.apk.label")}: ${t(`tickets.apk.${apk}` as "tickets.apk.none")}.`}
        confirmLabel={t("tickets.makeLive")}
      />
      <ConfirmDialog
        open={!!steps}
        onClose={() => setSteps(null)}
        onConfirm={() => makeLive(true)}
        loading={busy}
        tone="danger"
        title={t("tickets.makeLive.title", { id: tk.id })}
        description={
          <span className="block space-y-1">
            <span className="block font-semibold">{t("tickets.makeLive.steps")}</span>
            {(steps ?? []).map((s, i) => (
              <span key={i} className="block">
                • {s}
              </span>
            ))}
          </span>
        }
        confirmLabel={t("tickets.makeLive.confirmSteps")}
      />
      <ConfirmDialog
        open={back}
        onClose={() => setBack(false)}
        onConfirm={(text) => {
          if (text.length < 3) {
            toast.error(t("tickets.sendBack.ph"));
            return;
          }
          void run(() => sendTicketBack(tk.id, text), () => setBack(false));
        }}
        loading={busy}
        withReason
        reasonPlaceholder={t("tickets.sendBack.ph")}
        title={t("tickets.sendBack.title", { id: tk.id })}
        confirmLabel={t("tickets.sendBack")}
      />
    </div>
  );
}
