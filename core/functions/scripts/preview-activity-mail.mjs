// Renders sample activity emails (no sending). Usage: npm run build && node scripts/preview-activity-mail.mjs [outDir]
import { mkdirSync, writeFileSync } from "node:fs";
import { render } from "../lib/activityMail.js";

const out = process.argv[2] ?? "scripts/out";
mkdirSync(out, { recursive: true });
const base = { name: "DEV-000123 — Login page crashes on iOS", project: "NOAI", kind: "Dev ticket", who: "Amit Patil", link: "https://core.multisarv.com/dev-tickets/DEV-000123" };
const samples = {
  "status-changed": render({ ...base, subject: "[Core] Ticket status changed: DEV-000123 — Login page crashes on iOS", head: "Ticket status changed", changes: [{ field: "Status", from: "Open", to: "In Process" }] }),
  "reassigned": render({ ...base, subject: "[Core] Ticket reassigned: DEV-000123", head: "Ticket reassigned", changes: [{ field: "Assigned to", from: "Amit Patil", to: "Sarvi" }, { field: "Priority", from: "Medium", to: "High" }] }),
};
for (const [k, v] of Object.entries(samples)) {
  writeFileSync(`${out}/${k}.html`, v.html);
  writeFileSync(`${out}/${k}.txt`, `Subject: ${v.subject}\nFrom: noreply@multisarv.com\nTo: ceomultisarv@gmail.com\nCC: r@multisarv.com, m@multisarv.com\n\n${v.text}\n`);
}
console.log(`written to ${out}`);
console.log(`\n${(await import("node:fs")).readFileSync(`${out}/status-changed.txt`, "utf8")}`);
