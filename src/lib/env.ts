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

export const TEST_MODE = typeof localStorage !== "undefined" && localStorage.getItem(KEY) === "test";

/** Nivad save → reload (juna cache / listeners rahat nahit). */
export function commitTestMode(on: boolean, animate = false) {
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
