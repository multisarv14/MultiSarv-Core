/**
 * Test mode — fakt super admin. ON asel tar core Firestore `test` database ani sagle core calls
 * `testApi` madhun (server var test database). Live data la haat lagat nahi.
 * Nivad pratyek build sathi vegli (`/` ani `/test`) — localStorage madhe.
 */
const KEY = `coreEnv:${import.meta.env.BASE_URL}`;

/** Reload nantar `EnvTransition` la kalava ki switch zala — animation purna karayla. */
export const ARRIVE_KEY = `coreEnvArrive:${import.meta.env.BASE_URL}`;

/** `EnvTransition` cha event: animation, mag `commitTestMode`. */
export const ENV_SWITCH_EVENT = "core-env-switch";
export interface EnvSwitchDetail {
  on: boolean;
  x: number;
  y: number;
}

/** `/test/` var chalnara build (prod `/`). Test mode fakt ithech — URL madhe nehami `/test`. */
export const IS_TEST_BUILD = import.meta.env.BASE_URL !== "/";
const TEST_BASE = "/test/";

/** Prod madhun test mode → tech page `/test/...` var (test build cha test mode ON). */
function goToTestBuild(animate: boolean) {
  localStorage.setItem(`coreEnv:${TEST_BASE}`, "test");
  if (animate) sessionStorage.setItem(`coreEnvArrive:${TEST_BASE}`, "test");
  location.assign(TEST_BASE.replace(/\/$/, "") + location.pathname + location.search + location.hash);
}

// Juna nivad: prod build madhe test mode save asel tar `/test/...` var halva.
if (!IS_TEST_BUILD && typeof localStorage !== "undefined" && localStorage.getItem(KEY) === "test") {
  localStorage.removeItem(KEY);
  goToTestBuild(false);
}

export const TEST_MODE = IS_TEST_BUILD && typeof localStorage !== "undefined" && localStorage.getItem(KEY) === "test";

/** Nivad save → reload (juna cache / listeners rahat nahit). Prod var Test → `/test/...`. */
export function commitTestMode(on: boolean, animate = false) {
  if (on && !IS_TEST_BUILD) return goToTestBuild(animate);
  if (on) localStorage.setItem(KEY, "test");
  else localStorage.removeItem(KEY);
  if (animate) sessionStorage.setItem(ARRIVE_KEY, on ? "test" : "live");
  location.reload();
}

/**
 * Live ⇄ Test. `from` = click chi jaga (animation tithun pasarto).
 * `EnvTransition` mount asel tar to animation karun commit karto; nahi tar thet reload.
 */
export function setTestMode(on: boolean, from?: { clientX: number; clientY: number }) {
  const detail: EnvSwitchDetail = { on, x: from?.clientX ?? innerWidth / 2, y: from?.clientY ?? innerHeight / 2 };
  const handled = !window.dispatchEvent(new CustomEvent(ENV_SWITCH_EVENT, { detail, cancelable: true }));
  if (!handled) commitTestMode(on);
}

/** Test madhe Storage uploads `test/` khali. */
export const STORAGE_PREFIX = TEST_MODE ? "test/" : "";
