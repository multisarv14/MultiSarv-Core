/**
 * Voice layer for Sarvi. Sarvi's own code only talks to `VoiceInput` / `VoiceOutput`, so the free browser
 * Web Speech API below can later be swapped for a cloud STT/TTS or a realtime voice provider.
 */

export type VoiceLang = "en-IN" | "hi-IN" | "mr-IN";
export const VOICE_LANGS: { id: VoiceLang; short: string; label: string }[] = [
  { id: "en-IN", short: "EN", label: "English" },
  { id: "hi-IN", short: "हि", label: "Hindi" },
  { id: "mr-IN", short: "मर", label: "Marathi" },
];

export type VoiceErrorKind = "denied" | "unsupported" | "failed";

export interface VoiceInputHandlers {
  /** Live (not final) text while the user speaks. First call of a turn = the user started talking (barge-in). */
  onInterim: (text: string) => void;
  /** The user stopped talking (about 1 s of silence): the whole utterance. */
  onFinal: (text: string) => void;
  onError: (kind: VoiceErrorKind) => void;
}

export interface VoiceInput {
  readonly supported: boolean;
  start(lang: VoiceLang, h: VoiceInputHandlers): void;
  stop(): void;
}

export interface VoiceOutput {
  readonly supported: boolean;
  /** Queue one sentence. */
  speak(text: string, lang: VoiceLang): void;
  /** Stop now and drop the queue (barge-in). */
  cancel(): void;
  /** Call from a tap handler: mobile browsers only allow speech after a user gesture. */
  unlock(): void;
  /** Fires when the queue starts / finishes speaking. */
  onSpeaking(cb: (speaking: boolean) => void): void;
}

// ── Browser implementation (Web Speech API) ──

interface Recognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  onresult: ((e: { results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}
type RecognitionCtor = new () => Recognition;
const recognitionCtor = (): RecognitionCtor | null => {
  const w = window as unknown as { SpeechRecognition?: RecognitionCtor; webkitSpeechRecognition?: RecognitionCtor };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
};

/** End of speech = this long without any new words. */
const SILENCE_MS = 1000;

export class WebSpeechInput implements VoiceInput {
  readonly supported = !!recognitionCtor();
  private rec: Recognition | null = null;
  private active = false;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private heard = "";

  start(lang: VoiceLang, h: VoiceInputHandlers) {
    const Ctor = recognitionCtor();
    if (!Ctor) return h.onError("unsupported");
    this.stop();
    this.active = true;
    const run = () => {
      if (!this.active) return;
      const r = new Ctor();
      r.lang = lang;
      r.interimResults = true;
      r.continuous = true;
      this.heard = "";
      const flush = () => {
        clearTimeout(this.timer);
        const text = this.heard.trim();
        this.heard = "";
        if (text) h.onFinal(text);
      };
      r.onresult = (e) => {
        let text = "";
        for (let i = 0; i < e.results.length; i++) text += e.results[i][0].transcript;
        this.heard = text;
        if (!text.trim()) return;
        h.onInterim(text.trim());
        clearTimeout(this.timer);
        // Silence timer: after ~1 s of no new words, hand over the utterance and start a fresh session.
        this.timer = setTimeout(() => {
          flush();
          r.onend = null;
          try {
            r.abort();
          } catch {
            /* already stopped */
          }
          setTimeout(run, 50);
        }, SILENCE_MS);
      };
      r.onerror = (e) => {
        if (e.error === "not-allowed" || e.error === "service-not-allowed") {
          this.active = false;
          h.onError("denied");
        } else if (e.error !== "no-speech" && e.error !== "aborted") {
          this.active = false;
          h.onError("failed");
        }
      };
      // Chrome ends a session by itself after a while: keep listening while voice mode is on.
      r.onend = () => {
        flush();
        if (this.active) setTimeout(run, 150);
      };
      this.rec = r;
      try {
        r.start();
      } catch {
        this.active = false;
        h.onError("failed");
      }
    };
    run();
  }

  stop() {
    this.active = false;
    clearTimeout(this.timer);
    const r = this.rec;
    this.rec = null;
    if (!r) return;
    r.onend = null;
    r.onresult = null;
    try {
      r.abort();
    } catch {
      /* already stopped */
    }
  }
}

export class WebSpeechOutput implements VoiceOutput {
  readonly supported = typeof window !== "undefined" && "speechSynthesis" in window;
  private pending = 0;
  private cb: ((s: boolean) => void) | null = null;
  private voices: SpeechSynthesisVoice[] = [];

  onSpeaking(cb: (speaking: boolean) => void) {
    this.cb = cb;
  }

  unlock() {
    if (!this.supported) return;
    // A silent utterance inside the tap unlocks speech on Android / iOS.
    const u = new SpeechSynthesisUtterance(" ");
    u.volume = 0;
    speechSynthesis.speak(u);
  }

  private voiceFor(lang: VoiceLang) {
    if (!this.voices.length) this.voices = speechSynthesis.getVoices();
    const base = lang.slice(0, 2);
    return this.voices.find((v) => v.lang.replace("_", "-") === lang) ?? this.voices.find((v) => v.lang.toLowerCase().startsWith(base));
  }

  speak(text: string, lang: VoiceLang) {
    if (!this.supported || !text.trim()) return;
    const u = new SpeechSynthesisUtterance(text);
    u.lang = lang;
    const v = this.voiceFor(lang);
    if (v) u.voice = v;
    const done = () => {
      this.pending = Math.max(0, this.pending - 1);
      if (!this.pending) this.cb?.(false);
    };
    u.onend = done;
    u.onerror = done;
    if (!this.pending) this.cb?.(true);
    this.pending++;
    speechSynthesis.speak(u);
  }

  cancel() {
    if (!this.supported) return;
    this.pending = 0;
    speechSynthesis.cancel();
    this.cb?.(false);
  }
}

// ── Text helpers (pure) ──

/** Pull whole sentences off the front of `text`; `rest` is the unfinished tail. */
export function takeSentences(text: string): { sentences: string[]; rest: string } {
  const sentences: string[] = [];
  const re = /[^.!?।\n]+[.!?।]+(?=\s|$)|[^\n]+\n/g;
  let last = 0;
  for (const m of text.matchAll(re)) {
    const s = m[0].trim();
    if (s) sentences.push(s);
    last = (m.index ?? 0) + m[0].length;
  }
  return { sentences, rest: text.slice(last) };
}

const PATH = /(?:^|[\s(])(?:[\w.-]+\/)+[\w.-]*(?:\.\w+)?|\b[\w-]+\.(?:tsx?|jsx?|json|dart|rules|css|md|ya?ml|html|mjs|kt|swift)\b/g;

/**
 * What may be read aloud. Code blocks, inline code, diffs, URLs, file paths and long lists stay on screen only.
 * `hidden` = something was left out, so Sarvi says it put the details on screen.
 */
export function speakable(text: string): { speech: string; hidden: boolean } {
  let hidden = false;
  let s = text.replace(/```[\s\S]*?(```|$)/g, () => ((hidden = true), "\n"));
  s = s.replace(/`[^`\n]+`/g, () => ((hidden = true), ""));
  const lines: string[] = [];
  let listRun = 0;
  for (const raw of s.split("\n")) {
    const line = raw.trim();
    if (!line) continue;
    if (/^(diff --git|index [0-9a-f]+|@@ |[+-]{3} |[+-][^+-].*\|)/.test(line) || /^\d+ files? changed/.test(line)) {
      hidden = true;
      continue;
    }
    if (/^([-*•]|\d+[.)])\s/.test(line)) {
      listRun++;
      // Short lists are read; from the 4th item on the list is screen-only.
      if (listRun > 3) {
        hidden = true;
        continue;
      }
    } else listRun = 0;
    lines.push(line.replace(/^([-*•]|\d+[.)])\s+/, ""));
  }
  s = lines.join(". ");
  s = s.replace(/https?:\/\/\S+/g, () => ((hidden = true), "link"));
  s = s.replace(PATH, (m) => {
    hidden = true;
    return m.startsWith(" ") || m.startsWith("(") ? m[0] : "";
  });
  s = s.replace(/[*_#>~]+/g, "").replace(/\s{2,}/g, " ").replace(/\.\s*\./g, ".").trim();
  return { speech: s, hidden };
}

export type VoiceIntent = "approve" | "reject" | "run" | "cancel" | "stop" | "diff" | "yes" | "no";

const INTENTS: [VoiceIntent, RegExp][] = [
  ["approve", /^(approve|approve it|deploy|deploy it|मंजूर|मंजूर करा|अप्रूव)$/],
  ["reject", /^(reject|reject it|discard|delete it|नामंजूर|रिजेक्ट)$/],
  ["run", /^(run it|run|send it|send|go ahead|do it|चालव|चला|भेजो)$/],
  ["stop", /^(stop|stop it|stop working|थांब|रुको|रुक जाओ)$/],
  ["cancel", /^(cancel|cancel it|never mind|रद्द|रद्द करा|कैंसल)$/],
  ["diff", /^(show (me )?(the )?(diff|changes)|show (me )?what changed|दाखवा|बदल दाखवा|बदलाव दिखाओ)$/],
  ["yes", /^(yes|yeah|yep|confirm|confirmed|sure|ok|okay|हो|होय|हां|हाँ|ठीक आहे)$/],
  ["no", /^(no|nope|don'?t|नाही|नको|नहीं|नही)$/],
];

/**
 * Only a short, whole-sentence command counts ("approve", "show the diff"). Longer speech is a normal message,
 * so "approve the new login page design" is sent to Sarvi, not treated as the Approve button.
 */
export function parseIntent(text: string): VoiceIntent | null {
  const s = text.toLowerCase().replace(/[.,!?।]+/g, " ").replace(/\s+/g, " ").trim();
  if (!s || s.split(" ").length > 4) return null;
  return INTENTS.find(([, re]) => re.test(s))?.[0] ?? null;
}
