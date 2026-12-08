/**
 * Test mode — fakt super admin. ON asel tar core Firestore `test` database ani sagle core calls
 * `testApi` madhun (server var test database). Live data la haat lagat nahi.
 * Nivad pratyek build sathi vegli (`/` ani `/test`) — localStorage madhe.
 */
const KEY = `coreEnv:${import.meta.env.BASE_URL}`;

export const TEST_MODE = typeof localStorage !== "undefined" && localStorage.getItem(KEY) === "test";

/** Switch → reload (juna cache / listeners rahat nahit). */
export function setTestMode(on: boolean) {
  if (on) localStorage.setItem(KEY, "test");
  else localStorage.removeItem(KEY);
  location.reload();
}

/** Test madhe Storage uploads `test/` khali. */
export const STORAGE_PREFIX = TEST_MODE ? "test/" : "";
