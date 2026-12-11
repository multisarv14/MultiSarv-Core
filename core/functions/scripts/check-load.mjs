// Loads the built functions (lib/index.js) the way `firebase deploy` does during analysis,
// so load-time errors (bad exports, params, secrets) show up before a deploy.
// Run: npm run build && node scripts/check-load.mjs
process.env.GCLOUD_PROJECT ??= "multisarv-core";
const m = await import("../lib/index.js");
console.log(`LOAD OK — ${Object.keys(m).length} exports`);
process.exit(0);
