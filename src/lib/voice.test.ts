import { describe, expect, it } from "vitest";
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
