/**
 * `npm run rename-core` — production madhla stored naav "Multisarv Admin" → "MultiSarv Core".
 * Fakt `name` field, ani fakt jar value exact "Multisarv Admin" asel tar:
 *   - ceoProjects/multisarv .name
 *   - settings/company .name   (legal / company naav asel tar tasach rahto — skip)
 * Default dry-run (kahi lihit nahi). Lihayla: `npm run rename-core -- --apply`.
 * seed-projects chalvat nahi — te dusre fields pan lihite.
 */
import { db } from "./firebase.ts";

const APPLY = process.argv.includes("--apply");
const NEW = "MultiSarv Core";
const targets = [
  { path: "ceoProjects/multisarv", field: "name" },
  { path: "settings/company", field: "name" },
];

for (const t of targets) {
  const ref = db.doc(t.path);
  const old = (await ref.get()).get(t.field);
  if (typeof old !== "string" || old.trim().toLowerCase() !== "multisarv admin") {
    console.log(`– ${t.path}.${t.field}: ${JSON.stringify(old ?? null)} — badalat nahi (exact "Multisarv Admin" nahi)`);
    continue;
  }
  if (APPLY) await ref.update({ [t.field]: NEW });
  console.log(`${APPLY ? "✔" : "(dry-run)"} ${t.path}.${t.field}: ${JSON.stringify(old)} → ${JSON.stringify(NEW)}`);
}
process.exit(0);
