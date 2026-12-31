import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { addressHash, addressHashes, addressKeyPrint, hasAddressKey } from "./addressHash";

const KEY = "0123456789abcdef".repeat(4);
beforeEach(() => vi.stubEnv("EMAIL_HASH_KEY", KEY));
afterEach(() => vi.unstubAllEnvs());

describe("the hash of an address", () => {
  // A stop is found only by the same hash, so a change here emails everyone who asked us not to. Never update these.
  it("never changes", () => {
    expect(addressHash("dad@home.test")).toBe("07c28d4c1f0c72d5ea6abfb6dd8506c6968d7ef5622e619bcee196c36a917781");
    expect(addressKeyPrint()).toBe("40fc51fb272f4a681f2a42317c5df9a433eaac36841bcf5df4b5025d816e8218");
  });

  it("is one for an address however it was typed, and different for another address or key", () => {
    const hash = addressHash("dad@home.test");
    expect(addressHash("  Dad@Home.TEST ")).toBe(hash);
    expect(addressHashes(["Dad@home.test"])).toEqual({ "Dad@home.test": hash });
    expect(addressHash("mom@home.test")).not.toBe(hash);
    vi.stubEnv("EMAIL_HASH_KEY", ` ${KEY.toUpperCase()}\n`); // as it might be pasted
    expect(addressHash("dad@home.test")).toBe(hash);
    vi.stubEnv("EMAIL_HASH_KEY", "f".repeat(64));
    expect(addressHash("dad@home.test")).not.toBe(hash);
  });

  it.each(["", "abc", "z".repeat(64), KEY.slice(1)])("throws with %o for a key, and doesn't quote it", (key) => {
    vi.stubEnv("EMAIL_HASH_KEY", key);
    expect(() => addressHash("dad@home.test")).toThrow(/^EMAIL_HASH_KEY is not (set|64 hex characters)$/);
    expect(() => addressKeyPrint()).toThrow(/^EMAIL_HASH_KEY/);
    expect(hasAddressKey()).toBe(key !== "");
  });
});
