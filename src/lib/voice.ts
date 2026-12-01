// Read text aloud with the phone's own Web Speech voices (offline on most Android phones once the
// language's voice data is installed). Client only.
import type { Locale } from "@/lib/types";

const LANG: Record<Locale, string> = { en: "en-IN", hi: "hi-IN", kn: "kn-IN" };
const norm = (lang: string) => lang.toLowerCase().replace("_", "-");

/** The locale's Indian voice, else any voice of the same language, else undefined. */
export function pickVoice(voices: SpeechSynthesisVoice[], locale: Locale): SpeechSynthesisVoice | undefined {
  const want = LANG[locale].toLowerCase();
  const lang = want.slice(0, 2);
  return voices.find((v) => norm(v.lang) === want) ?? voices.find((v) => norm(v.lang).split("-")[0] === lang);
}

const engine = () => (typeof window !== "undefined" && "speechSynthesis" in window ? window.speechSynthesis : null);

// Chrome fills the voice list a moment after it is first asked for, and announces it with
// `voiceschanged`. Ask once at load, so the list is usually there by the first tap.
const VOICE_WAIT_MS = 1500;
let settled = false; // the engine has reported its voices, or a bounded wait ended without any
let waiting: Promise<void> | null = null;
engine()?.getVoices();

function voicesReady(synth: SpeechSynthesis): Promise<void> {
  if (settled || synth.getVoices().length) {
    settled = true;
    return Promise.resolve();
  }
  waiting ??= new Promise<void>((resolve) => {
    const done = () => {
      settled = true;
      waiting = null;
      clearTimeout(timer);
      synth.removeEventListener("voiceschanged", done);
      resolve();
    };
    const timer = setTimeout(done, VOICE_WAIT_MS);
    synth.addEventListener("voiceschanged", done);
  });
  return waiting;
}

function say(synth: SpeechSynthesis, voice: SpeechSynthesisVoice, text: string) {
  synth.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.voice = voice;
  u.lang = voice.lang;
  u.rate = 0.95;
  synth.speak(u);
}

/** Speaks `text`; false when the browser has no voice for the locale, so the UI can say so.
 *  While the voice list is still loading it waits (≤ 1.5 s) before deciding, and returns true
 *  meanwhile: callers stay synchronous. If the wait ends with no voice for the locale, nothing is
 *  spoken and the next call returns false.
 *  ponytail: that first tap is silent without a "no voice" note; a callback would fix it at the
 *  cost of changing every caller. */
export function speak(text: string, locale: Locale): boolean {
  const synth = engine();
  if (!synth) return false;
  if (settled || synth.getVoices().length) {
    settled = true;
    const voice = pickVoice(synth.getVoices(), locale);
    if (!voice) return false;
    say(synth, voice, text);
    return true;
  }
  voicesReady(synth).then(() => {
    const voice = pickVoice(synth.getVoices(), locale);
    if (voice) say(synth, voice, text);
  });
  return true;
}

/** Like speak()'s check, but waits briefly for voices: Chrome loads them after page start. */
export async function canSpeak(locale: Locale): Promise<boolean> {
  const synth = engine();
  if (!synth) return false;
  await voicesReady(synth);
  return !!pickVoice(synth.getVoices(), locale);
}

export function stopSpeaking(): void {
  engine()?.cancel();
}
