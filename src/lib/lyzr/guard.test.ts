import { describe, expect, it } from "vitest";
import { extractNumbers, introducedNumbers, parseJsonObject } from "./guard";

describe("extractNumbers", () => {
  it("finds integers, decimals and grouped numbers", () => {
    expect(extractNumbers("density 17.82 g/cm3, 22K, 1,250 grams")).toEqual(["17.82", "22", "1250"]);
  });
  it("reads Devanagari and Kannada digits as Latin", () => {
    expect(extractNumbers("घनत्व १७.८२ है")).toEqual(["17.82"]);
    expect(extractNumbers("ಸಾಂದ್ರತೆ ೧೭.೮೨")).toEqual(["17.82"]);
  });
  it("returns nothing for text without digits", () => {
    expect(extractNumbers("no numbers here")).toEqual([]);
  });
});

describe("introducedNumbers (the number guard)", () => {
  const input = '{"density":"17.8234","range":"17.52–18.15","declared":22}';
  it("accepts numbers that appear in the input", () => {
    expect(introducedNumbers("Density 17.52 to 18.15, declared 22.", input)).toEqual([]);
  });
  it("accepts a decimal rounded from an input number to the same places", () => {
    expect(introducedNumbers("about 17.82 or 17.8", input)).toEqual([]);
  });
  it("rejects an integer that is only a rounding of an input decimal (no '18 karat')", () => {
    expect(introducedNumbers("this is 18 karat", input)).toEqual(["18"]);
  });
  it("rejects any new number, including percentages and native digits", () => {
    expect(introducedNumbers("93% sure", input)).toEqual(["93"]);
    expect(introducedNumbers("२४ कैरेट", input)).toEqual(["24"]);
  });
});

describe("parseJsonObject", () => {
  it("parses a bare object and one inside a code fence", () => {
    expect(parseJsonObject('{"a":1}')).toEqual({ a: 1 });
    expect(parseJsonObject('Here:\n```json\n{"a": "x"}\n```')).toEqual({ a: "x" });
  });
  it("returns null for non-objects and junk", () => {
    expect(parseJsonObject("[1,2]")).toBeNull();
    // Seen live (Gemini 2.5 Flash, appraisal memo): the object repeated inside an array; the first is taken.
    expect(parseJsonObject('[\n {"a": 1, "b": {"c": 2}},\n {"a": 3}\n]')).toEqual({ a: 1, b: { c: 2 } });
    expect(parseJsonObject("not json")).toBeNull();
  });
});
