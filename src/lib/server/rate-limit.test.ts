import { describe, expect, it } from "vitest";
import { allow, clientIp } from "./rate-limit";

const req = (headers: Record<string, string>) => new Request("http://localhost/api/x", { headers });

describe("clientIp", () => {
  it("uses the last X-Forwarded-For entry (the one the proxy appended), not a client-sent one", () => {
    expect(clientIp(req({ "x-forwarded-for": "1.2.3.4, 203.0.113.9" }))).toBe("203.0.113.9");
    expect(clientIp(req({ "x-forwarded-for": "203.0.113.9" }))).toBe("203.0.113.9");
    expect(clientIp(req({ "x-forwarded-for": "spoof-a, spoof-b,  198.51.100.7 " }))).toBe("198.51.100.7");
  });
  it("falls back to x-real-ip, then to 'local'", () => {
    expect(clientIp(req({ "x-real-ip": "198.51.100.8" }))).toBe("198.51.100.8");
    expect(clientIp(req({ "x-forwarded-for": " , ", "x-real-ip": "198.51.100.8" }))).toBe("198.51.100.8");
    expect(clientIp(req({}))).toBe("local");
  });
  it("a client cannot dodge the limit by changing what it sends in front", () => {
    const keyFor = (forged: string) => `explain:${clientIp(req({ "x-forwarded-for": `${forged}, 203.0.113.50` }))}`;
    for (let i = 0; i < 30; i++) expect(allow(keyFor(`10.0.0.${i}`), 30, 60_000, 1000)).toBe(true);
    expect(allow(keyFor("10.0.0.99"), 30, 60_000, 1000)).toBe(false);
  });
});
