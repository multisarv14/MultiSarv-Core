import { Check, ChevronDown, Gauge, Mic, SlidersHorizontal, Sparkles } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { CEO_EFFORTS, CEO_MODELS, prettyModel, useModelVersions, type CeoPick } from "@/api/ceo";
import { t } from "@/i18n";
import { cn } from "@/lib/utils";

// ── Model + effort choice (remembered on this device; `null` = Claude Code's own default) ──

const KEY = "sarvi.pick";

const load = (): CeoPick => {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "{}");
    return {
      model: CEO_MODELS.some((m) => m.id === v.model) ? v.model : null,
      effort: CEO_EFFORTS.some((e) => e.id === v.effort) ? v.effort : null,
    };
  } catch {
    return { model: null, effort: null };
  }
};

export function usePick() {
  const [pick, setPick] = useState<CeoPick>(load);
  const set = useCallback((next: Partial<CeoPick>) => {
    setPick((p) => {
      const n = { ...p, ...next };
      localStorage.setItem(KEY, JSON.stringify(n));
      return n;
    });
  }, []);
  return [pick, set] as const;
}

/** "Opus · High", "Opus", "High" — or the "Model" word when both are the default. */
export const pickChipLabel = (model: string | null, effort: string | null) => [model, effort].filter(Boolean).join(" · ") || t("ceo.pick.model");

/**
 * DEV-000263: ONE small chip for model and effort, so the message box keeps a single row of controls. Its drop-up has
 * both lists (opens above the box, closes on outside click / Esc); "Default" clears a choice. `usedModel` = the model
 * Claude reported for this chat (shown when "Default" is picked).
 */
export function PickChips({ pick, onChange, usedModel }: { pick: CeoPick; onChange: (n: Partial<CeoPick>) => void; usedModel?: string | null }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);
  // Family + the version Sarvi really ran for that alias (from the tasks' reported model); family only until it has run once.
  const versions = useModelVersions();
  const modelName = (m: (typeof CEO_MODELS)[number]) => versions[m.id] ?? m.label;
  const picked = CEO_MODELS.find((m) => m.id === pick.model);
  const model = picked ? modelName(picked) : usedModel ? prettyModel(usedModel) : null;
  const effort = CEO_EFFORTS.find((e) => e.id === pick.effort)?.label ?? null;
  const groups = [
    { title: t("ceo.pick.model"), value: pick.model, set: (id: string | null) => onChange({ model: id }), options: [{ id: null, label: t("ceo.pick.default") }, ...CEO_MODELS.map((m) => ({ id: m.id as string | null, label: modelName(m) }))] },
    { title: t("ceo.pick.effort"), value: pick.effort, set: (id: string | null) => onChange({ effort: id }), options: [{ id: null, label: t("ceo.pick.default") }, ...CEO_EFFORTS.map((e) => ({ id: e.id as string | null, label: e.label }))] },
  ];
  const title = t("ceo.pick.title");
  return (
    <div ref={box} className="relative min-w-0 max-w-44 shrink">
      <button
        type="button"
        title={title}
        aria-label={title}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="inline-flex h-8 max-w-full min-w-0 items-center gap-1.5 rounded-full border border-border bg-surface-2/60 px-2.5 text-xs font-medium text-muted transition hover:text-text"
      >
        <SlidersHorizontal className="size-3.5 shrink-0" />
        <span className="truncate">{pickChipLabel(model, effort)}</span>
        <ChevronDown className="size-3 shrink-0" />
      </button>
      {open && (
        <div className="animate-pop absolute right-0 bottom-full z-30 mb-1.5 min-w-44 rounded-xl border border-border bg-surface p-1 shadow-pop">
          {groups.map((g, gi) => (
            <ul key={g.title} role="listbox" aria-label={g.title} className={cn(gi > 0 && "mt-1 border-t border-border pt-1")}>
              <li className="flex items-center gap-1.5 px-2.5 pt-1 pb-0.5 text-[10px] font-semibold tracking-wide text-muted uppercase">
                {gi === 0 ? <Sparkles className="size-3" /> : <Gauge className="size-3" />}
                {g.title}
              </li>
              {g.options.map((o) => (
                <li key={o.id ?? "default"}>
                  <button
                    type="button"
                    role="option"
                    aria-selected={o.id === g.value}
                    onClick={() => {
                      g.set(o.id);
                      setOpen(false);
                    }}
                    className={cn("flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition hover:bg-surface-2", o.id === g.value && "font-semibold text-accent")}
                  >
                    <span className="flex-1 truncate">{o.label}</span>
                    {o.id === g.value && <Check className="size-3.5" />}
                  </button>
                </li>
              ))}
            </ul>
          ))}
        </div>
      )}
    </div>
  );
}

// ── Voice to text (browser speech recognition: Marathi + English) ──

interface Recognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((e: { resultIndex: number; results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}
type RecognitionCtor = new () => Recognition;
const recognitionCtor = (): RecognitionCtor | null => {
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};

const LANG_KEY = "sarvi.micLang";
type MicLang = "en-IN" | "mr-IN";

/**
 * Mic button. Not rendered at all if this browser has no speech recognition (e.g. Firefox) — no dead button.
 * Works through the browser's own service (Chrome / Edge / Safari); the language chip switches English ⇄ Marathi.
 */
export function MicButton({ value, onChange, disabled }: { value: string; onChange: (v: string) => void; disabled?: boolean }) {
  const Ctor = recognitionCtor();
  const [lang, setLang] = useState<MicLang>(() => (localStorage.getItem(LANG_KEY) === "mr-IN" ? "mr-IN" : "en-IN"));
  const [on, setOn] = useState(false);
  const rec = useRef<Recognition | null>(null);
  const base = useRef("");
  const latest = useRef(value);
  latest.current = value;
  useEffect(() => () => rec.current?.stop(), []);
  if (!Ctor) return null;

  const toggle = () => {
    if (on) return rec.current?.stop();
    const r = new Ctor();
    r.lang = lang;
    r.interimResults = true;
    r.continuous = true;
    base.current = latest.current.trim();
    r.onresult = (e) => {
      let text = "";
      for (let i = 0; i < e.results.length; i++) text += e.results[i][0].transcript;
      onChange(`${base.current}${base.current && text ? " " : ""}${text}`.slice(0, 4000));
    };
    r.onerror = (e) => {
      if (e.error === "not-allowed" || e.error === "service-not-allowed") toast.error(t("ceo.mic.denied"));
      else if (e.error !== "no-speech" && e.error !== "aborted") toast.error(t("ceo.mic.failed"));
    };
    r.onend = () => setOn(false);
    rec.current = r;
    try {
      r.start();
      setOn(true);
    } catch {
      setOn(false);
    }
  };

  return (
    <div className="flex shrink-0 items-center">
      <button
        type="button"
        disabled={disabled}
        onClick={() => {
          if (on) rec.current?.stop();
          const next = lang === "en-IN" ? "mr-IN" : "en-IN";
          setLang(next);
          localStorage.setItem(LANG_KEY, next);
        }}
        title={t("ceo.mic.lang")}
        aria-label={t("ceo.mic.lang")}
        className="h-6 rounded-full px-1.5 text-[10px] font-semibold text-muted transition hover:bg-surface-2 hover:text-text disabled:opacity-40"
      >
        {lang === "mr-IN" ? "मर" : "EN"}
      </button>
      <button
        type="button"
        disabled={disabled}
        onClick={toggle}
        aria-pressed={on}
        title={on ? t("ceo.mic.stop") : t("ceo.mic.start")}
        aria-label={on ? t("ceo.mic.stop") : t("ceo.mic.start")}
        className={cn("relative flex size-9 shrink-0 items-center justify-center rounded-full transition hover:bg-surface-2 disabled:opacity-40", on ? "bg-rose-500/10 text-rose-500" : "text-muted hover:text-text")}
      >
        <Mic className="size-4" />
        {on && <span className="absolute inset-0 animate-ping rounded-full bg-rose-500/20" />}
      </button>
    </div>
  );
}
