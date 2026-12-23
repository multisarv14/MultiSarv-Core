// DEV-000231: predeploy gate (core/firebase.json). Reads the live `admins` collection and stops the whole deploy unless
// Ramshree's account is an active Master — otherwise nobody could approve Sarvi's work. Read only.
import { applicationDefault, initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

import { MASTER_EMAIL, masterProblem } from "../lib/masterCheck.js";

const stop = (why) => {
  console.error(`✘ Master check failed — nothing was deployed: ${why}`);
  process.exit(1);
};

try {
  initializeApp({ credential: applicationDefault(), projectId: "multisarv-core" });
  const snap = await getFirestore().collection("admins").where("email", "==", MASTER_EMAIL).get();
  const problem = masterProblem(snap.docs.map((d) => d.data()));
  if (problem) stop(problem);
  console.log("✔ Master check passed: Ramshree's account is an active Master.");
} catch (err) {
  stop(`could not read \`admins\` (needs GOOGLE_APPLICATION_CREDENTIALS): ${err?.message ?? err}`);
}
