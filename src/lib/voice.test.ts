import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { pickVoice, speak } from "./voice";

const v = (lang: string, name = lang) => ({ lang, name }) as SpeechSynthesisVoice;

describe("pickVoice", () => {
  const voices = [v("en-US"), v("en_IN", "Indian English"), v("hi-IN"), v("ta-IN")];
  it("prefers the exact Indian locale, tolerating underscores", () => {
    expect(pickVoice(voices, "en")?.name).toBe("Indian English");
    expect(pickVoice(voices, "hi")?.lang).toBe("hi-IN");
  });
  it("falls back within the language, never to another language", () => {
    expect(pickVoice([v("en-GB")], "en")?.lang).toBe("en-GB");
    expect(pickVoice(voices, "kn")).toBeUndefined();
  });
  it("speak() returns false when there is no speech engine (server, old browsers)", () => {
    expect(speak("नमस्ते", "hi")).toBe(false);
  });
});

// A browser speech engine whose voice list fills in late, the way Chrome's does.
function fakeEngine(initial: SpeechSynthesisVoice[] = []) {
  const target = new EventTarget();
  let voices = initial;
  const spoken: { text: string; lang: string }[] = [];
  const synth = Object.assign(target, {
    getVoices: () => voices,
    cancel: () => {},
    speak: (u: { text: string; voice: SpeechSynthesisVoice }) => spoken.push({ text: u.text, lang: u.voice.lang }),
  });
  const load = (list: SpeechSynthesisVoice[]) => {
    voices = list;
    target.dispatchEvent(new Event("voiceschanged"));
  };
  return { synth, spoken, load };
}

describe("speak() with a voice list that loads late", () => {
  let eng: ReturnType<typeof fakeEngine>;
  let voice: typeof import("./voice");
  beforeEach(async () => {
    vi.useFakeTimers();
    vi.resetModules();
    eng = fakeEngine();
    vi.stubGlobal("window", { speechSynthesis: eng.synth });
    vi.stubGlobal("SpeechSynthesisUtterance", class { voice?: SpeechSynthesisVoice; lang = ""; rate = 1; constructor(public text: string) {} });
    voice = await import("./voice");
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("does not claim 'no voice' while the list is still empty; speaks once the voices arrive", async () => {
    expect(voice.speak("नमस्ते", "hi")).toBe(true);
    expect(eng.spoken).toEqual([]);
    await vi.advanceTimersByTimeAsync(300);
    eng.load([v("en-IN"), v("hi-IN")]);
    await vi.advanceTimersByTimeAsync(0);
    expect(eng.spoken).toEqual([{ text: "नमस्ते", lang: "hi-IN" }]);
  });

  it("waits at most about 1.5 s; if no voices ever come, the next call says so", async () => {
    expect(voice.speak("hello", "en")).toBe(true);
    await vi.advanceTimersByTimeAsync(1600);
    expect(eng.spoken).toEqual([]);
    expect(voice.speak("hello", "en")).toBe(false);
  });

  it("decides at once when the voices are already loaded", () => {
    eng.load([v("en-IN")]);
    expect(voice.speak("ನಮಸ್ಕಾರ", "kn")).toBe(false);
    expect(voice.speak("hello", "en")).toBe(true);
    expect(eng.spoken).toEqual([{ text: "hello", lang: "en-IN" }]);
  });

  it("voices arrive without the locale's language: nothing is spoken, and the next call says so", async () => {
    expect(voice.speak("ನಮಸ್ಕಾರ", "kn")).toBe(true);
    eng.load([v("en-IN")]);
    await vi.advanceTimersByTimeAsync(0);
    expect(eng.spoken).toEqual([]);
    expect(voice.speak("ನಮಸ್ಕಾರ", "kn")).toBe(false);
  });
});
