import { describe, expect, it } from "vitest";
import { firstNameInEmail, nameInEmail, unlinked } from "./nameInEmail";

describe("a name in an email", () => {
  it.each([
    ["Free prize at evil.com", "Free prize at evil. com"],
    ["www.evil.co.uk/win", "www. evil. co. uk/win"],
    ["https://evil.com", "https: /evil. com"],
    ["mail me@evil.com", "mail me @ evil. com"],
    ["mailto:me tel:5551234", "mailto: me tel: 5551234"],
    ["evil.рф", "evil. рф"],
    ["evil.xn--p1ai", "evil. xn--p1ai"],
    ["10.0.0.1", "10. 0. 0. 1"],
    ["\\\\evil\\share", "evil share"],
    ["Call 1 (800) 555-1234 now", "Call … now"],
  ])("takes %o apart", (name, shown) => expect(nameInEmail(name)).toBe(shown));

  it.each([
    ["full-width letters and dot", "ｅｖｉｌ．ｃｏｍ"],
    ["a one-dot leader", "evil\u2024com"],
    ["an ideographic full stop", "evil\u3002com"],
    ["a zero-width space after the dot", "evil.\u200Bcom"],
    ["a joiner before the dot", "evil\u200D.com"],
    ["a soft hyphen", "evil.c\u00ADom"],
    ["a right-to-left override", "evil.\u202Ecom"],
    ["a word joiner on both sides", "evil\u2060.\u2060com"],
  ])("isn't fooled by %s", (_, name) => expect(nameInEmail(name)).toMatch(/^evil[.\u3002] com$/));

  it.each(["Mom, Dad & me", "J.R. Smith", "St. Louis", "O'Brien", "Golf 2026-2027", "The 3:1 crew", "9.5 or better", "Zoë", "👨‍👩‍👧 Family", "🏳️‍🌈 Crew"])(
    "leaves %o alone",
    (name) => expect(nameInEmail(name)).toBe(name),
  );

  it("is one line, with no room for another header", () =>
    expect(nameInEmail("Crew\r\nBcc: x\u2028y")).toBe("Crew Bcc: x y"));

  it("is shortened by letters as they are read, and never left empty", () => {
    expect(nameInEmail("a".repeat(80))).toBe(`${"a".repeat(39)}…`);
    expect(nameInEmail("a".repeat(40))).toBe("a".repeat(40));
    expect(nameInEmail("👨‍👩‍👧".repeat(50))).toBe(`${"👨‍👩‍👧".repeat(39)}…`);
    expect(nameInEmail(`Z${"\u0301".repeat(500)}ach`).length).toBeLessThan(10);
    expect(nameInEmail("\u200B")).toBe("…");
  });

  it("has a first name that fits under a face", () => {
    expect(firstNameInEmail("Linda Russo")).toBe("Linda");
    expect(firstNameInEmail("evil.com")).toBe("evil.");
    expect(firstNameInEmail("Bartholomew-James Russo")).toBe("Bartholomew…");
  });

  it("keeps a note's lines", () => expect(unlinked("Come play!\n\nSee you.At evil.com")).toBe("Come play!\n\nSee you. At evil. com"));
});
