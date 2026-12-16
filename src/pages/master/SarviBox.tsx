import { Check, ChevronDown, Gauge, Mic, Sparkles } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { CEO_EFFORTS, CEO_MODEL_FALLBACK, CEO_MODELS, useCeoTasks, type CeoPick } from "@/api/ceo";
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

/** "claude-sonnet-5-5" → "Sonnet 5.5" (display only). */
const prettyModel = (id: string) => {
  const m = /^claude-([a-z]+)-(\d+)(?:-(\d+))?/.exec(id);
  return m ? `${m[1][0].toUpperCase()}${m[1].slice(1)} ${m[2]}${m[3] ? `.${m[3]}` : ""}` : id;
};

/**
 * Version each model name really runs: the newest chat that reported a model id ("claude-sonnet-5-5") decides
 * "sonnet" → "Sonnet 5.5". A model no chat has used yet shows its plain name — no version is guessed.
 */
function useModelLabels(): Record<string, string> {
  const tasks = useCeoTasks(300);
  const out: Record<string, string> = {};
  for (const m of CEO_MODELS) {
    const used = tasks?.find((x) => x.modelUsed?.toLowerCase().startsWith(`claude-${m.id}-`))?.modelUsed;
    out[m.id] = used ? prettyModel(used) : (CEO_MODEL_FALLBACK[m.id] ?? m.label);
  }
  return out;
}

/** Small drop-up list (opens above the box, closes on outside click / Esc). */
function Chip({ icon, label, title, options, value, onPick }: { icon: React.ReactNode; label: string; title: string; options: { id: string | null; label: string }[]; value: string | null; onPick: (id: string | null) => void }) {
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
  return (
    <div ref={box} className="relative min-w-0">
      <button
        type="button"
        title={title}
        aria-label={title}
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="inline-flex h-8 max-w-full min-w-0 items-center gap-1.5 rounded-full border border-border bg-surface px-2.5 text-xs font-medium whitespace-nowrap text-muted transition hover:text-text"
      >
        {icon}
        <span className="truncate">{label}</span>
        <ChevronDown className="size-3 shrink-0" />
      </button>
      {open && (
        <ul role="listbox" className="animate-pop absolute bottom-full left-0 z-30 mb-1.5 min-w-40 rounded-xl border border-border bg-surface p-1 shadow-pop">
          {options.map((o) => (
            <li key={o.id ?? "default"}>
              <button
                type="button"
                role="option"
                aria-selected={o.id === value}
                onClick={() => {
                  onPick(o.id);
                  setOpen(false);
                }}
                className={cn("flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left text-xs transition hover:bg-surface-2", o.id === value && "font-semibold text-accent")}
              >
                <span className="flex-1 truncate">{o.label}</span>
                {o.id === value && <Check className="size-3.5" />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** Model chip + effort chip. `usedModel` = the model name Claude reported for this chat (shown when "Default" is picked). */
export function PickChips({ pick, onChange, usedModel }: { pick: CeoPick; onChange: (n: Partial<CeoPick>) => void; usedModel?: string | null }) {
  const names = useModelLabels();
  const modelLabel = (pick.model && names[pick.model]) || (usedModel ? prettyModel(usedModel) : t("ceo.pick.default"));
  const effortLabel = CEO_EFFORTS.find((e) => e.id === pick.effort)?.label ?? t("ceo.pick.default");
  return (
    <div className="flex min-w-0 shrink items-center gap-1.5">
      <Chip
        icon={<Sparkles className="size-3.5 shrink-0" />}
        label={modelLabel}
        title={t("ceo.pick.model")}
        value={pick.model}
        onPick={(id) => onChange({ model: id })}
        options={[{ id: null, label: t("ceo.pick.default") }, ...CEO_MODELS.map((m) => ({ id: m.id, label: names[m.id] }))]}
      />
      <Chip
        icon={<Gauge className="size-3.5 shrink-0" />}
        label={effortLabel}
        title={t("ceo.pick.effort")}
        value={pick.effort}
        onPick={(id) => onChange({ effort: id })}
        options={[{ id: null, label: t("ceo.pick.default") }, ...CEO_EFFORTS.map((e) => ({ id: e.id, label: e.label }))]}
      />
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
        className={cn("relative flex size-8 shrink-0 items-center justify-center rounded-full transition hover:bg-surface-2 disabled:opacity-40", on ? "bg-rose-500/10 text-rose-500" : "text-muted hover:text-text")}
      >
        <Mic className="size-4" />
        {on && <span className="absolute inset-0 animate-ping rounded-full bg-rose-500/20" />}
      </button>
    </div>
  );
}
