/**
 * Workflow `if: failure()` / `cancelled()` — job madhech mela (timeout, machine, install fail) tar task
 * "working" madhe atkun rahu naye. `CEO_TASK_ID`, `CEO_RUN_URL` workflow deto.
 */
import { db, now } from "./firebase.ts";

const id = process.env.CEO_TASK_ID;
if (!id) throw new Error("CEO_TASK_ID nahi");
const ref = db.collection("ceoTasks").doc(id);
const snap = await ref.get();
const status = snap.get("status");
if (["routing", "working", "deploying", "releasing"].includes(status) || snap.get("needsRunner") === true) {
  await ref.update({ status: status === "releasing" ? "deployed" : "failed", progress: null, pending: null, needsRunner: false, updatedAt: now() });
  await ref.collection("events").add({
    role: "system",
    text: `✘ Cloud job adhurach thambla.${process.env.CEO_FAIL_REASON ? `\n${process.env.CEO_FAIL_REASON}` : ""}${process.env.CEO_RUN_URL ? `\n${process.env.CEO_RUN_URL}` : ""}`,
    error: true,
    at: now(),
  });
}
process.exit(0);
