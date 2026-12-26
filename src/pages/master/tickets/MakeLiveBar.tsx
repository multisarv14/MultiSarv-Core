import { Check, MoreVertical, Play, Rocket } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";

import {
  addTicketComment,
  buildTicketApk,
  discardTicketWork,
  HOLD_REASONS,
  isReadOnlyTicket,
  isSarviTicket,
  isSarviWork,
  KIND_META,
  makeTicketLive,
  NEXT_STATUS,
  nextDeployNumber,
  sendTicketBack,
  setTicketStatus,
  type HoldReason,
  type Ticket,
  type TicketStatus,
} from "@/api/tickets";
import { ConfirmDialog } from "@/components/ui/overlay";
import { Button } from "@/components/ui/primitives";
import { hasSarvi, isMaster, isSuper, useAdmin } from "@/context/session";
import { t, type MsgKey } from "@/i18n";
import { errorMessage } from "@/lib/firebase";
import { cn } from "@/lib/utils";

import { AssignModal, sarviRights, statusLabel, TicketFormModal, useTicketPerms } from "./shared";

/** The tickets the pick buttons count as Pending: Ready for Approval + Approved. */
export const isPendingTicket = (tk: Pick<Ticket, "status">) => tk.status === "readyForApproval" || tk.status === "approved";

/** One row of the ⋮ menu. `reasons` = Hold: the reason is picked inside the row. */
export type TicketMenuItem = {
  key: string;
  label: string;
  hint?: string;
  danger?: boolean;
  disabled?: boolean;
  reasons?: boolean;
  run?: () => void;
};

const MENU_WIDTH = 240;

/**
 * DEV-000252: every action of a ticket — ONE main button for its status (Review = Approve, Approved = Make Live,
 * Hold = Resume, others = none) and a ⋮ menu for the rest (Back to work, Discard, Reassign, Edit, status moves).
 * Make Live is never shown disabled; the APK is decided and released by the server with it.
 * One component for the Sarvi page, the Tickets list and the ticket page. The server checks who may do it.
 */
export function MakeLiveBar({ ticket: tk, className, extra = [] }: { ticket: Ticket; className?: string; extra?: TicketMenuItem[] }) {
  const me = useAdmin();
  const perms = useTicketPerms(tk.kind);
  const navigate = useNavigate();
  const [dialog, setDialog] = useState<"makeLive" | "back" | "noPreview" | "close" | "cancel" | "discard" | "resume" | null>(null);
  // The target of the "No code changes yet" warning (DEV-000220 / 221).
  const [noPreviewTo, setNoPreviewTo] = useState<TicketStatus>("approved");
  const [steps, setSteps] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  // DEV-000252: a refused Make Live says why inside the open dialog, not only in a toast.
  const [liveError, setLiveError] = useState<string | null>(null);
  const [assigning, setAssigning] = useState(false);
  const [editing, setEditing] = useState(false);
  const [followUp, setFollowUp] = useState(false);
  // DEV-000231: Sarvi's work goes live (Approve, Make Live, APK) only by Master; the rest needs Sarvi access.
  const sarvi = isSarviWork(tk);
  const canLive = sarvi ? isMaster(me) : isSuper(me);
  const canBack = sarvi ? hasSarvi(me) : isSuper(me);
  const rights = sarviRights(me, tk);
  const canMove = perms.status && rights.work;

  const run = async (fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
      setDialog(null);
    } catch (err) {
      toast.error(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const move = (status: TicketStatus, note = "", opts: { holdReason?: HoldReason; cancel?: boolean; confirmNoChanges?: boolean } = {}) =>
    run(async () => {
      if (note) await addTicketComment(tk.id, `Test note: ${note}`);
      await setTicketStatus(tk.id, status, opts);
      toast.success(t("tickets.toast.status", { id: tk.id, status: statusLabel(status, opts.holdReason) }));
      if (status === "hold" && isSarviTicket(tk)) toast.info(t("tickets.holdKept"));
    });
  /** Review / Approve with no preview / code change yet asks first. */
  const moveChecked = (status: TicketStatus) => {
    if ((status === "readyForApproval" || status === "approved") && isSarviTicket(tk) && !tk.uat) {
      setNoPreviewTo(status);
      setDialog("noPreview");
    } else void move(status);
  };
  const makeLive = (confirmSteps: boolean) =>
    run(async () => {
      setLiveError(null);
      const r = await makeTicketLive(tk.id, confirmSteps).catch((err) => {
        setLiveError(errorMessage(err));
        throw err;
      });
      // Sarvi listed manual steps: nothing started yet — show them and ask again.
      setSteps(!r.ok && r.steps?.length ? r.steps : null);
    });
  const liveErrorLine = liveError && (
    <span role="alert" className="mt-2 block font-semibold text-rose-600">
      {liveError}
    </span>
  );

  // ── The one main button ──
  const approved = tk.status === "approved";
  const running = approved && tk.makeLiveRunning;
  // Queue order: only the lowest deploy number may go live now (no number known = no gate).
  const low = nextDeployNumber(tk.projectId);
  const turn = !tk.deployQueue || low === null || tk.deployQueue.pos <= low;
  const note = (text: string) => <span className="text-[11px] font-semibold text-muted">{text}</span>;
  const main =
    tk.status === "readyForApproval" && canLive ? (
      <Button size="sm" variant="success" loading={busy} icon={<Check className="size-3.5" />} onClick={() => moveChecked("approved")}>
        {t("tickets.approve")}
      </Button>
    ) : approved && canLive ? (
      running ? (
        note(`${t("tickets.makeLive")}…`)
      ) : !turn ? (
        note(`Deploy #${low} goes first`)
      ) : (
        <Button
          size="sm"
          variant="success"
          loading={busy}
          icon={<Rocket className="size-3.5" />}
          onClick={() => {
            setLiveError(null);
            setDialog("makeLive");
          }}
        >
          {t("tickets.makeLive")}
        </Button>
      )
    ) : tk.status === "hold" && canMove ? (
      // Resume does not answer Sarvi's yes / no question, so a waiting ticket asks first.
      <Button size="sm" variant="primary" loading={busy} icon={<Play className="size-3.5" />} onClick={() => (tk.holdReason === "waitingYou" && tk.sarviAsk ? setDialog("resume") : void move("inProcess"))}>
        {t("tickets.resume")}
      </Button>
    ) : null;

  // ── ⋮ menu ──
  const inBuild = tk.apkBuild?.state === "queued" || tk.apkBuild?.state === "building";
  const backToWork = canBack && !running && (tk.status === "readyForApproval" || approved);
  const items: TicketMenuItem[] = [...extra];
  if (backToWork) items.push({ key: "back", label: t("tickets.sendBack"), run: () => setDialog("back") });
  if (perms.assign && (!isSarviTicket(tk) || hasSarvi(me)))
    items.push({ key: "assign", label: tk.assignedTo ? t("tickets.reassign") : t("tickets.assign"), run: () => setAssigning(true) });
  // Discard deletes Sarvi's branch — only where Sarvi has work to delete (review or Hold).
  if (canMove && isSarviTicket(tk) && ["uat", "readyForApproval", "approved", "hold"].includes(tk.status) && !running)
    items.push({ key: "discard", label: t("tickets.d.discard"), danger: true, run: () => setDialog("discard") });
  if (perms.edit && rights.work) items.push({ key: "edit", label: t("tickets.edit"), run: () => setEditing(true) });
  if (perms.raise && isReadOnlyTicket(tk)) items.push({ key: "followUp", label: t("tickets.followUp"), run: () => setFollowUp(true) });
  // DEV-000225: while a build is queued or running there is no Build APK entry, only "APK building...".
  if (canLive && isReadOnlyTicket(tk) && tk.release.apk === "pending" && tk.ceoTaskId)
    items.push({ key: "apk", label: t(inBuild ? "tickets.apk.building" : "tickets.buildApk"), disabled: inBuild, run: () => void run(() => buildTicketApk(tk.ceoTaskId!)) });
  if (canMove) {
    for (const s of NEXT_STATUS[tk.status]) {
      // Not repeated: the main button (Approve, Resume) and Back to work do these.
      if ((s === "approved" && tk.status === "readyForApproval") || (s === "inProcess" && (tk.status === "hold" || backToWork))) continue;
      if (!rights.approve && ["approved", "live", "closed"].includes(s)) continue;
      items.push({
        key: s,
        label: `${t("tickets.moveTo")}: ${statusLabel(s)}`,
        hint: t(`tickets.hint.${s}` as MsgKey),
        reasons: s === "hold",
        run: s === "hold" ? undefined : s === "closed" ? () => setDialog("close") : () => moveChecked(s),
      });
    }
    // Closed without Live — the owner's own choice, kept apart from the normal flow.
    if ((me?.role === "master" || me?.role === "superAdmin") && tk.status !== "closed" && tk.status !== "live")
      items.push({ key: "cancel", label: t("tickets.status.cancelled"), hint: t("tickets.hint.cancelled"), danger: true, run: () => setDialog("cancel") });
  }

  if (!main && !items.length) return null;

  const close = () => setDialog(null);
  return (
    <div className={cn("space-y-1", className)} onClick={(e) => e.stopPropagation()}>
      <div className="flex flex-wrap items-center gap-1.5">
        {main}
        {items.length > 0 && <TicketMenu items={items} busy={busy} onHold={(r) => void move("hold", "", { holdReason: r })} />}
      </div>
      {tk.makeLiveError && approved && !running && (
        <p className="line-clamp-3 text-[11px] leading-snug whitespace-pre-line text-rose-600">{t("tickets.makeLive.failed", { why: tk.makeLiveError })}</p>
      )}

      <ConfirmDialog
        open={dialog === "noPreview"}
        onClose={close}
        onConfirm={() => void move(noPreviewTo, "", { confirmNoChanges: true })}
        loading={busy}
        tone="danger"
        title={t("tickets.noChanges.title")}
        description={t(noPreviewTo === "approved" ? "tickets.noChanges.approveBody" : "tickets.noChanges.body", { id: tk.id })}
        confirmLabel={t(noPreviewTo === "approved" ? "tickets.noChanges.approveConfirm" : "tickets.noChanges.confirm")}
      />
      <ConfirmDialog
        open={dialog === "makeLive"}
        onClose={close}
        onConfirm={() => void makeLive(false)}
        loading={busy}
        tone="success"
        title={t("tickets.makeLive.title", { id: tk.id })}
        description={
          <>
            {t("tickets.makeLive.body")}
            {liveErrorLine}
          </>
        }
        confirmLabel={t("tickets.makeLive")}
      />
      <ConfirmDialog
        open={!!steps}
        onClose={() => setSteps(null)}
        onConfirm={() => void makeLive(true)}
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
            {liveErrorLine}
          </span>
        }
        confirmLabel={t("tickets.makeLive.confirmSteps")}
      />
      <ConfirmDialog
        open={dialog === "back"}
        onClose={close}
        onConfirm={(text) => {
          if (text.length < 3) {
            toast.error(t("tickets.sendBack.ph"));
            return;
          }
          void run(() => sendTicketBack(tk.id, text));
        }}
        loading={busy}
        withReason
        reasonPlaceholder={t("tickets.sendBack.ph")}
        title={t("tickets.sendBack.title", { id: tk.id })}
        confirmLabel={t("tickets.sendBack")}
      />
      {/* Closing is final — always confirm, with an optional test note. */}
      <ConfirmDialog
        open={dialog === "close"}
        onClose={close}
        onConfirm={(text) => void move("closed", text)}
        loading={busy}
        withReason
        reasonPlaceholder={t("tickets.d.testNote")}
        tone="success"
        title={t("tickets.d.closeTitle", { id: tk.id })}
        description={t("tickets.d.closeBody")}
        confirmLabel={t("tickets.d.close")}
      />
      <ConfirmDialog
        open={dialog === "cancel"}
        onClose={close}
        onConfirm={() => void move("closed", "", { cancel: true })}
        loading={busy}
        tone="danger"
        title={t("tickets.cancelTitle", { id: tk.id })}
        description={t("tickets.cancelBody")}
        confirmLabel={t("tickets.cancel")}
      />
      <ConfirmDialog
        open={dialog === "discard"}
        onClose={close}
        onConfirm={() =>
          void run(async () => {
            await discardTicketWork(tk.id);
            toast.success(t("tickets.d.discardTitle", { id: tk.id }));
          })
        }
        loading={busy}
        tone="danger"
        title={t("tickets.d.discardTitle", { id: tk.id })}
        description={t("tickets.d.discardBody")}
        confirmLabel={t("tickets.d.discard")}
      />
      <ConfirmDialog
        open={dialog === "resume"}
        onClose={close}
        onConfirm={() => void move("inProcess")}
        loading={busy}
        title={t("tickets.resume.title", { id: tk.id })}
        description={t("tickets.resume.body")}
        confirmLabel={t("tickets.resume")}
      />
      {assigning && <AssignModal ticket={tk} onClose={() => setAssigning(false)} />}
      {editing && <TicketFormModal kind={tk.kind} ticket={tk} open onClose={() => setEditing(false)} />}
      {followUp && <TicketFormModal kind={tk.kind} followUpOf={tk} open onClose={() => setFollowUp(false)} onRaised={(id) => navigate(`${KIND_META[tk.kind].path}/${id}`)} />}
    </div>
  );
}

/** The ⋮ button and its menu — solid, scrolls when long, opens upward near the bottom of the screen. */
function TicketMenu({ items, busy, onHold }: { items: TicketMenuItem[]; busy: boolean; onHold: (r: HoldReason) => void }) {
  const [open, setOpen] = useState(false);
  const [holdOpen, setHoldOpen] = useState(false);
  const btn = useRef<HTMLButtonElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  const [pos, setPos] = useState<{ top?: number; bottom?: number; left: number; maxHeight: number } | null>(null);

  useEffect(() => {
    if (!open) return;
    const r = btn.current!.getBoundingClientRect();
    const below = window.innerHeight - r.bottom - 14;
    const above = r.top - 14;
    const up = below < 260 && above > below;
    setPos({
      ...(up ? { bottom: window.innerHeight - r.top + 6 } : { top: r.bottom + 6 }),
      left: Math.min(Math.max(8, r.right - MENU_WIDTH), window.innerWidth - MENU_WIDTH - 8),
      maxHeight: up ? above : below,
    });
    const close = (e: Event) => {
      if (!(e.target instanceof Node && menu.current?.contains(e.target))) setOpen(false);
    };
    window.addEventListener("scroll", close, true);
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("scroll", close, true);
      window.removeEventListener("resize", close);
    };
  }, [open]);

  return (
    <>
      <Button
        ref={btn}
        size="sm"
        loading={busy}
        title={t("tickets.moreActions")}
        aria-label={t("tickets.moreActions")}
        aria-expanded={open}
        onClick={() => {
          setHoldOpen(false);
          setOpen((o) => !o);
        }}
      >
        <MoreVertical className="size-3.5" />
      </Button>
      {open &&
        pos &&
        createPortal(
          <div className="fixed inset-0 z-50" onClick={() => setOpen(false)}>
            <div
              ref={menu}
              className="animate-pop absolute overflow-y-auto rounded-xl border border-border bg-surface p-1 text-left shadow-pop"
              style={{ ...pos, width: MENU_WIDTH }}
              onClick={(e) => e.stopPropagation()}
            >
              {items.map((it) => (
                <div key={it.key}>
                  <button
                    type="button"
                    disabled={it.disabled}
                    onClick={() => {
                      if (it.reasons) {
                        setHoldOpen((o) => !o);
                        return;
                      }
                      setOpen(false);
                      it.run?.();
                    }}
                    className="block w-full rounded-lg px-2.5 py-2 text-left transition hover:bg-surface-2 disabled:opacity-50"
                  >
                    <span className={cn("block text-sm font-medium", it.danger && "text-red-600 dark:text-red-400")}>{it.label}</span>
                    {it.hint && <span className="block text-[11px] leading-snug text-muted">{it.hint}</span>}
                  </button>
                  {it.reasons && holdOpen && (
                    <div className="flex flex-wrap gap-1 px-2.5 pb-2">
                      {HOLD_REASONS.map((r) => (
                        <button
                          key={r}
                          type="button"
                          onClick={() => {
                            setOpen(false);
                            onHold(r);
                          }}
                          className="rounded-md border border-border px-2 py-1 text-[11px] font-medium transition hover:bg-surface-2"
                        >
                          {t(`tickets.hold.${r}` as MsgKey)}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>,
          document.body,
        )}
    </>
  );
}
