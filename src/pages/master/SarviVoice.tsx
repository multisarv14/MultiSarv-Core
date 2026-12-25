import { Loader2, Mic, PhoneCall, PhoneOff, Volume2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";

import type { CeoEvent } from "@/api/ceo";
import { t } from "@/i18n";
import {
  parseIntent,
  speakable,
  takeSentences,
  VOICE_LANGS,
  WebSpeechInput,
  WebSpeechOutput,
  type VoiceErrorKind,
  type VoiceInput,
  type VoiceInputHandlers,
  type VoiceIntent,
  type VoiceLang,
  type VoiceOutput,
} from "@/lib/voice";
import { cn } from "@/lib/utils";

export type VoiceStatus = "idle" | "listening" | "thinking" | "speaking" | "error";

const ON_KEY = "sarvi.voiceOn";
const LANG_KEY = "sarvi.voiceLang";

const DETAILS: Record<VoiceLang, string> = {
  "en-IN": "I have put the details on screen.",
  "hi-IN": "मैंने विवरण स्क्रीन पर रख दिया है।",
  "mr-IN": "मी तपशील स्क्रीनवर ठेवला आहे.",
};
const FAILED: Record<VoiceLang, string> = {
  "en-IN": "That did not work. Details are on screen.",
  "hi-IN": "यह नहीं हो पाया। विवरण स्क्रीन पर है।",
  "mr-IN": "हे झाले नाही. तपशील स्क्रीनवर आहे.",
};

/** Call right before a voice-started new chat opens its task chat, so the call continues there. */
export const markVoiceHandoff = () => sessionStorage.setItem(ON_KEY, "1");

const loadLang =(): VoiceLang => {
  const v = localStorage.getItem(LANG_KEY);
  return VOICE_LANGS.some((l) => l.id === v) ? (v as VoiceLang) : "en-IN";
};

/**
 * Hands-free conversation with Sarvi: listens, hands each finished utterance to `onText` / `onIntent`,
 * reads new Sarvi replies aloud sentence by sentence, and stops talking the moment the user speaks.
 * Browser voice for now (Web Speech); swap `makeInput` / `makeOutput` for another provider later.
 */
export function useSarviVoice({
  events,
  busy,
  onText,
  onIntent,
}: {
  /** Chat events of this task (undefined = still loading). Pass `[]` for a new chat. */
  events: CeoEvent[] | undefined;
  /** Sarvi is working on a reply. */
  busy: boolean;
  /** A normal spoken message → send it to Sarvi. */
  onText: (text: string) => void;
  /** A short spoken command ("approve", "cancel"…). Returns the sentence to say back, or null to say nothing. */
  onIntent: (intent: VoiceIntent, text: string) => string | null;
}) {
  const [on, setOn] = useState(false);
  const [lang, setLangState] = useState<VoiceLang>(loadLang);
  const [speaking, setSpeaking] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState<VoiceErrorKind | null>(null);
  const [interim, setInterim] = useState("");
  const input = useRef<VoiceInput | null>(null);
  const output = useRef<VoiceOutput | null>(null);
  const seen = useRef<Set<string>>(new Set());
  const wake = useRef<{ release: () => Promise<void> } | null>(null);
  const cb = useRef({ onText, onIntent, lang });
  cb.current = { onText, onIntent, lang };
  const [supported] = useState(() => new WebSpeechInput().supported && new WebSpeechOutput().supported);
  const handlers = useRef<VoiceInputHandlers | null>(null);
  const primed = useRef(false);

  const say = useCallback((text: string) => {
    const l = cb.current.lang;
    // Devanagari text needs a Hindi / Marathi voice even when the mic language is English.
    const voice: VoiceLang = /[ऀ-ॿ]/.test(text) ? (l === "en-IN" ? "hi-IN" : l) : "en-IN";
    for (const s of takeSentences(`${text}\n`).sentences) output.current?.speak(s, voice);
  }, []);

  const start = useCallback(() => {
    const out = new WebSpeechOutput();
    const inp = new WebSpeechInput();
    if (!out.supported || !inp.supported) return setError("unsupported");
    out.unlock(); // inside the tap, so mobile browsers allow speech later
    out.onSpeaking(setSpeaking);
    output.current = out;
    input.current = inp;
    setError(null);
    setOn(true);
    handlers.current = {
      onInterim: (text) => {
        // Barge-in: the user started talking → stop Sarvi's voice right now.
        output.current?.cancel();
        setInterim(text);
      },
      onFinal: (text) => {
        setInterim("");
        output.current?.cancel();
        const intent = parseIntent(text);
        if (intent) {
          const reply = cb.current.onIntent(intent, text);
          if (reply) say(reply);
          return;
        }
        setWaiting(true);
        cb.current.onText(text);
      },
      onError: (kind) => {
        setError(kind);
        setOn(false);
        setInterim("");
      },
    };
    inp.start(cb.current.lang, handlers.current);
    // Keep the screen awake so the conversation does not drop on a locked phone (not every browser has this).
    const nav = navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } };
    nav.wakeLock?.request("screen").then((l) => (wake.current = l)).catch(() => {});
  }, [say]);

  const stop = useCallback(() => {
    input.current?.stop();
    output.current?.cancel();
    input.current = null;
    output.current = null;
    wake.current?.release().catch(() => {});
    wake.current = null;
    sessionStorage.removeItem(ON_KEY);
    setOn(false);
    setSpeaking(false);
    setWaiting(false);
    setInterim("");
  }, []);

  const toggle = useCallback(() => (on ? stop() : start()), [on, start, stop]);

  const setLang = useCallback(
    (l: VoiceLang) => {
      localStorage.setItem(LANG_KEY, l);
      setLangState(l);
      cb.current.lang = l;
      if (input.current && handlers.current) input.current.start(l, handlers.current);
    },
    [],
  );

  // Tab hidden → the browser stops the mic; come back → listen again.
  useEffect(() => {
    if (!on) return;
    const vis = () => {
      if (document.visibilityState !== "visible") return;
      const nav = navigator as Navigator & { wakeLock?: { request: (t: "screen") => Promise<{ release: () => Promise<void> }> } };
      nav.wakeLock?.request("screen").then((l) => (wake.current = l)).catch(() => {});
    };
    document.addEventListener("visibilitychange", vis);
    return () => document.removeEventListener("visibilitychange", vis);
  }, [on]);

  // Leaving the screen releases the mic and speaker (the hand-off flag is kept for the next screen).
  useEffect(
    () => () => {
      input.current?.stop();
      output.current?.cancel();
      wake.current?.release().catch(() => {});
    },
    [],
  );

  // New chat → its task chat: the conversation carries on there (flag set by `markVoiceHandoff`, used once).
  useEffect(() => {
    const carry = sessionStorage.getItem(ON_KEY) === "1";
    sessionStorage.removeItem(ON_KEY);
    if (carry && supported) start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // New Sarvi replies → into the speech queue. History present when voice turns on is never read out.
  useEffect(() => {
    if (!events) return;
    if (!on || !primed.current) {
      primed.current = true;
      for (const e of events) seen.current.add(e.id);
      return;
    }
    for (const e of events) {
      if (seen.current.has(e.id)) continue;
      seen.current.add(e.id);
      if (e.role === "ceo" && e.text) {
        const { speech, hidden } = speakable(e.text);
        if (speech) say(speech);
        if (hidden) say(DETAILS[cb.current.lang]);
        setWaiting(false);
      } else if (e.role === "system" && e.error) {
        say(FAILED[cb.current.lang]);
        setWaiting(false);
      }
    }
  }, [events, on, say]);

  // Run ended without a reply: stop showing "Thinking".
  const wasBusy = useRef(false);
  useEffect(() => {
    if (wasBusy.current && !busy) setWaiting(false);
    wasBusy.current = busy;
  }, [busy]);

  const status: VoiceStatus = error ? "error" : !on ? "idle" : speaking ? "speaking" : busy || waiting ? "thinking" : "listening";

  return { supported, on, status, error, interim, lang, setLang, toggle, say };
}

const STATUS_STYLE: Record<VoiceStatus, string> = {
  idle: "bg-surface-2 text-muted",
  listening: "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
  thinking: "bg-amber-500/10 text-amber-700 dark:text-amber-300",
  speaking: "bg-accent/10 text-accent",
  error: "bg-rose-500/10 text-rose-600 dark:text-rose-400",
};
const STATUS_ICON: Record<VoiceStatus, React.ReactNode> = {
  idle: <PhoneCall className="size-3.5" />,
  listening: <Mic className="size-3.5" />,
  thinking: <Loader2 className="size-3.5 animate-spin" />,
  speaking: <Volume2 className="size-3.5" />,
  error: <PhoneOff className="size-3.5" />,
};

/** Call button + live status. Not rendered when the browser has no speech support (no dead button). */
export function VoiceControl({ voice, disabled }: { voice: ReturnType<typeof useSarviVoice>; disabled?: boolean }) {
  const { supported, on, status, error, interim, lang, setLang, toggle } = voice;
  if (!supported) return null;
  const label = error ? t(`ceo.voice.err.${error}` as never) : t(`ceo.voice.${status}` as never);
  return (
    <div className="flex min-w-0 items-center gap-1">
      {on && (
        <button
          type="button"
          onClick={() => setLang(VOICE_LANGS[(VOICE_LANGS.findIndex((l) => l.id === lang) + 1) % VOICE_LANGS.length].id)}
          title={t("ceo.voice.lang")}
          aria-label={t("ceo.voice.lang")}
          className="h-6 rounded-full px-1.5 text-[10px] font-semibold text-muted transition hover:bg-surface-2 hover:text-text"
        >
          {VOICE_LANGS.find((l) => l.id === lang)?.short}
        </button>
      )}
      {(on || error) && (
        <span role="status" aria-live="polite" className={cn("inline-flex h-7 max-w-44 items-center gap-1.5 rounded-full px-2.5 text-[11px] font-medium", STATUS_STYLE[status])} title={interim || label}>
          {STATUS_ICON[status]}
          <span className="truncate">{status === "listening" && interim ? interim : label}</span>
        </span>
      )}
      <button
        type="button"
        disabled={disabled && !on}
        onClick={toggle}
        aria-pressed={on}
        title={on ? t("ceo.voice.end") : t("ceo.voice.start")}
        aria-label={on ? t("ceo.voice.end") : t("ceo.voice.start")}
        className={cn(
          "flex size-9 shrink-0 items-center justify-center rounded-full transition hover:bg-surface-2 disabled:opacity-40",
          on ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" : "text-muted hover:text-text",
        )}
      >
        {on ? <PhoneOff className="size-4" /> : <PhoneCall className="size-4" />}
      </button>
    </div>
  );
}
