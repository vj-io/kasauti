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

/** Speaks `text`; false when the browser has no voice for the locale, so the UI can say so. */
export function speak(text: string, locale: Locale): boolean {
  const synth = engine();
  const voice = synth && pickVoice(synth.getVoices(), locale);
  if (!synth || !voice) return false;
  synth.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.voice = voice;
  u.lang = voice.lang;
  u.rate = 0.95;
  synth.speak(u);
  return true;
}

/** Like speak()'s check, but waits briefly for voices: Chrome loads them after page start. */
export async function canSpeak(locale: Locale): Promise<boolean> {
  const synth = engine();
  if (!synth) return false;
  if (!synth.getVoices().length) {
    await new Promise<void>((resolve) => {
      synth.addEventListener("voiceschanged", () => resolve(), { once: true });
      setTimeout(resolve, 1500);
    });
  }
  return !!pickVoice(synth.getVoices(), locale);
}

export function stopSpeaking(): void {
  engine()?.cancel();
}
