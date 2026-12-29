/**
 * Usage probe job (DEV-000178) — runs from `.github/workflows/ceo-usage.yml`, started by the scheduler
 * (`ceoUsageTick`), the Refresh button (`ceoUsageRefresh`) or — with `CEO_LIMIT_PROBE=true` — by the limit-wait
 * probe (`ceoResumeWaiting`, every 30 min while a task waits for the limit). Reads the current Claude limits into
 * `ceoSettings/usage` and records how the probe ended, so the panel never claims a fresh reading it did not get.
 */
import { FieldValue } from "firebase-admin/firestore";

import { probeUsage } from "./claude.ts";
import { db, now } from "./firebase.ts";
import { guardJobLog, logError } from "./joblog.ts";

guardJobLog();

const ref = db.collection("ceoSettings").doc("usage");
const limitRef = db.collection("ceoSettings").doc("limitProbe");
const LIMIT_MODE = process.env.CEO_LIMIT_PROBE === "true";
try {
  const started = Date.now();
  const { saved, code, why, works, limited, detail } = await probeUsage({ real: LIMIT_MODE });
  // The real reason is shown in the panel (never a silent "fresh").
  const error = saved > 0 ? null : code !== 0 ? `Claude exited with code ${code}. ${why ?? ""}`.trim() : `No usage number received. ${why ?? "Claude sent no usage reading."}`;
  // A window whose reset time has passed and that Claude did not report again is finished: drop its old numbers
  // instead of showing them (the panel then says "not reported yet", not a 99% from before the reset).
  const d = (await ref.get()).data() ?? {};
  const gone: Record<string, unknown> = {};
  for (const k of ["fiveHour", "sevenDay"]) {
    const at = (d[k]?.resetsAt as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
    const seen = (d[k]?.seenAt as { toMillis?: () => number } | undefined)?.toMillis?.() ?? 0;
    if (at && at < started && seen < started - 60_000) gone[k] = FieldValue.delete();
  }
  // Limit-wait probe: the result decides whether waiting tickets resume (`resumePending`, read by ceoResumeWaiting).
  if (LIMIT_MODE) {
    const result = works ? "ok" : limited ? "limit" : "error";
    const message = works ? "Claude answered — waiting tickets resume." : limited ? "Claude limit still reached — keep waiting." : `Claude did not answer (exit ${code}). ${detail}`.trim();
    await limitRef.set({ running: false, lastTryAt: now(), lastResult: result, lastMessage: message.slice(0, 200), resumePending: works }, { merge: true });
    console.log(`ℹ limit probe: ${result}`);
  }
  await ref.set({ ...gone, refreshing: false, probeAt: now(), probeError: error }, { merge: true });
  console.log(error ? `✘ ${error}` : `✔ ${saved} usage reading(s) saved`);
} catch (e) {
  if (LIMIT_MODE) await limitRef.set({ running: false, lastTryAt: now(), lastResult: "error", lastMessage: (e as Error).message.slice(0, 200), resumePending: false }, { merge: true }).catch(() => {});
  await ref.set({ refreshing: false, probeAt: now(), probeError: (e as Error).message.slice(0, 200) }, { merge: true }).catch(() => {});
  logError("usage probe", e);
}
process.exit(0);
