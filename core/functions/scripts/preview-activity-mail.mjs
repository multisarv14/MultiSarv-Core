// Renders a sample 3-hourly digest email (no sending). Usage: npm run build && node scripts/preview-activity-mail.mjs [outDir]
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { renderDigest } from "../lib/activityMail.js";

const out = process.argv[2] ?? "scripts/out";
mkdirSync(out, { recursive: true });
const base = { project: "NOAI", kind: "Dev ticket", subject: "" };
const at = (m) => new Date(Date.UTC(2026, 11, 11, 9, m));
const items = [
  { ...base, head: "Ticket status changed", name: "DEV-000123 — Login page crashes on iOS", who: "Amit Patil", link: "https://core.multisarv.com/dev-tickets/DEV-000123", at: at(12), changes: [{ field: "Status", from: "Open", to: "In Process" }] },
  { ...base, head: "Ticket reassigned", name: "DEV-000123 — Login page crashes on iOS", who: "Amit Patil", link: "https://core.multisarv.com/dev-tickets/DEV-000123", at: at(40), changes: [{ field: "Assigned to", from: "Amit Patil", to: "Sarvi" }] },
  { ...base, project: "MultiSarv Core", kind: "Client ticket", head: "Comment added", name: "CLT-000045 — Invoice PDF missing logo", who: "Neha Rao", link: "https://core.multisarv.com/client-tickets/CLT-000045", at: at(95), changes: [{ field: "Comment", from: "—", to: "Logo is still missing on the PDF." }] },
];
const v = renderDigest(items, items[0].at, at(180));
writeFileSync(`${out}/digest.html`, v.html);
writeFileSync(`${out}/digest.txt`, `Subject: ${v.subject}\nFrom: noreply@multisarv.com\nTo: ceomultisarv@gmail.com\nCC: r@multisarv.com, m@multisarv.com\n\n${v.text}\n`);
console.log(readFileSync(`${out}/digest.txt`, "utf8"));
