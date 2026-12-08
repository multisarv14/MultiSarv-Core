import { ArrowRight, FlaskConical, Radio } from "lucide-react";
import { useEffect, useLayoutEffect, useRef, useState } from "react";

import { ARRIVE_KEY, commitTestMode, ENV_SWITCH_EVENT, type EnvSwitchDetail } from "@/lib/env";

/**
 * Live ⇄ Test switch cha animation (puurna screen).
 *  1. click chya jagetun rang pasarto (Test = naranji, Live = hirva) ani "Live → Test" dakhavto
 *  2. nivad save karun reload
 *  3. reload nantar ha padda halu halu ughadto — navin mode cha panel khali disto
 */
type Phase = { to: "test" | "live"; x: number; y: number; step: "leave" | "arrive" };

const reduced = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Puurna screen zakayla lagnari tryjya (click pasun sarvat laamb kopra). */
const radiusFrom = (x: number, y: number) => Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)) + 8;

export function EnvTransition() {
  const [phase, setPhase] = useState<Phase | null>(() => {
    const a = sessionStorage.getItem(ARRIVE_KEY);
    if (a !== "test" && a !== "live") return null;
    sessionStorage.removeItem(ARRIVE_KEY);
    return { to: a, x: innerWidth / 2, y: innerHeight / 2, step: "arrive" };
  });
  const layer = useRef<HTMLDivElement>(null);
  const content = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onSwitch = (e: Event) => {
      const d = (e as CustomEvent<EnvSwitchDetail>).detail;
      e.preventDefault();
      setPhase({ to: d.on ? "test" : "live", x: d.x, y: d.y, step: "leave" });
    };
    window.addEventListener(ENV_SWITCH_EVENT, onSwitch);
    return () => window.removeEventListener(ENV_SWITCH_EVENT, onSwitch);
  }, []);

  useLayoutEffect(() => {
    const el = layer.current;
    const inner = content.current;
    if (!phase || !el || !inner) return;
    const calm = reduced();
    const r = radiusFrom(phase.x, phase.y);
    const at = `at ${phase.x}px ${phase.y}px`;

    if (phase.step === "leave") {
      const cover = el.animate(
        calm ? [{ opacity: 0 }, { opacity: 1 }] : [{ clipPath: `circle(0px ${at})` }, { clipPath: `circle(${r}px ${at})` }],
        { duration: calm ? 200 : 650, easing: "cubic-bezier(.7,0,.25,1)", fill: "forwards" },
      );
      inner.animate(
        [
          { opacity: 0, transform: "translateY(14px) scale(.96)" },
          { opacity: 1, transform: "none" },
        ],
        { duration: 420, delay: calm ? 0 : 260, easing: "cubic-bezier(.2,.8,.2,1)", fill: "backwards" },
      );
      // Puurna zakla ki thoda vel vachayla, mag save + reload.
      cover.finished.then(() => setTimeout(() => commitTestMode(phase.to === "test", true), calm ? 250 : 550)).catch(() => {});
      return;
    }

    // Arrive: navin mode cha panel load hoil tevdha vel padda, mag varti uchalun ughada.
    const t = setTimeout(() => {
      inner.animate([{ opacity: 1, transform: "none" }, { opacity: 0, transform: "translateY(-10px) scale(1.03)" }], {
        duration: 300,
        easing: "ease-in",
        fill: "forwards",
      });
      const open = el.animate(
        calm ? [{ opacity: 1 }, { opacity: 0 }] : [{ clipPath: `circle(${r}px ${at})` }, { clipPath: `circle(0px ${at})` }],
        { duration: calm ? 200 : 600, delay: calm ? 0 : 180, easing: "cubic-bezier(.7,0,.25,1)", fill: "forwards" },
      );
      open.finished.then(() => setPhase(null)).catch(() => setPhase(null));
    }, 650);
    return () => clearTimeout(t);
  }, [phase]);

  if (!phase) return null;
  const test = phase.to === "test";
  const From = test ? Radio : FlaskConical;
  const To = test ? FlaskConical : Radio;
  return (
    <div
      ref={layer}
      role="status"
      aria-live="assertive"
      className={
        "fixed inset-0 z-[200] flex items-center justify-center text-white " +
        (test ? "bg-gradient-to-br from-orange-500 via-orange-600 to-amber-600" : "bg-gradient-to-br from-emerald-500 via-emerald-600 to-teal-600")
      }
      style={phase.step === "leave" && !reduced() ? { clipPath: `circle(0px at ${phase.x}px ${phase.y}px)` } : undefined}
    >
      {/* Halke patte — test madhe "work zone" sarkhe, live madhe nahi. */}
      {test && <div className="env-stripes pointer-events-none absolute inset-0 opacity-[.08]" />}
      <div ref={content} className="relative flex flex-col items-center px-6 text-center">
        <div className="relative mb-5 flex size-20 items-center justify-center">
          <span className="env-pulse absolute inset-0 rounded-3xl bg-white/25" />
          <span className="relative flex size-20 items-center justify-center rounded-3xl bg-white/20 shadow-lg ring-1 ring-white/40 backdrop-blur">
            <To className="env-icon size-9" />
          </span>
        </div>
        <div className="mb-3 flex items-center gap-2 rounded-full bg-black/15 px-3 py-1 text-xs font-semibold tracking-wider uppercase">
          <span className="flex items-center gap-1 opacity-70">
            <From className="size-3.5" /> {test ? "Live" : "Test"}
          </span>
          <ArrowRight className="env-arrow size-3.5" />
          <span className="flex items-center gap-1">
            <To className="size-3.5" /> {test ? "Test" : "Live"}
          </span>
        </div>
        <h2 className="text-3xl font-semibold tracking-tight sm:text-4xl">{test ? "Test mode" : "Live mode"}</h2>
        <p className="mt-2 max-w-sm text-sm text-white/85">
          {test ? "Separate test database. Live data, real e-mails and push stay untouched." : "Back on live data."}
        </p>
      </div>
    </div>
  );
}
