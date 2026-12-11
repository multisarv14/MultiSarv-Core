/**
 * Test mode — fakt super admin. ON asel tar core Firestore `test` database ani sagle core calls
 * `testApi` madhun (server var test database). Live data la haat lagat nahi.
 * `/test/` URL var nehami Test, `/` var nehami Live.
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

/**
 * URL hach mode: `/test/...` = Test (test database), `/...` = Live. Switch kela ki tech page
 * dusrya URL var ughadte (`/chat` ⇄ `/test/chat`).
 */
export const IS_TEST_BUILD = import.meta.env.BASE_URL !== "/";
const TEST_BASE = "/test/";

// Juna localStorage nivad ata lagat nahi.
if (typeof localStorage !== "undefined") localStorage.removeItem(KEY);

export const TEST_MODE = IS_TEST_BUILD;

/** Live ⇄ Test: tech page dusrya build var (`/test` lavun kiva kadhun). */
export function commitTestMode(on: boolean, animate = false) {
  const base = on ? TEST_BASE : "/";
  if (animate) sessionStorage.setItem(`coreEnvArrive:${base}`, on ? "test" : "live");
  // Sadhya build cha base kadhun route kadha (`/test/chat` → `/chat`).
  const route = "/" + location.pathname.slice(import.meta.env.BASE_URL.length).replace(/^\/+/, "");
  const target = (base === "/" ? "" : base.replace(/\/$/, "")) + route + location.search + location.hash;
  if (on === TEST_MODE) location.reload();
  else location.assign(target);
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
