import { describe, expect, it } from "vitest";
import { googleProblem, signInProblem } from "./signInProblem";

describe("why signing in didn't work", () => {
  it("tells no emails left from asked again too soon, which share a code", () => {
    const code = "over_email_send_rate_limit";
    expect(signInProblem({ code, message: "email rate limit exceeded", status: 429 })).toBe("noMoreCodes");
    expect(signInProblem({ code, message: "For security purposes, you can only request this after 41 seconds.", status: 429 })).toEqual({ waitSeconds: 41 });
  });
  it("knows our own refusal by its words, and sign-ups that are off by Supabase's codes", () => {
    expect(signInProblem({ message: "sign_ups_closed", status: 403 })).toBe("closed");
    for (const code of ["otp_disabled", "signup_disabled"]) expect(signInProblem({ code })).toBe("closed");
  });
  it("tells a leaked password from a short one", () => {
    const weak = (...reasons: string[]) => signInProblem({ code: "weak_password", status: 422, reasons });
    expect(weak("pwned")).toBe("leakedPassword");
    expect(weak("length")).toBe("weakPassword");
    expect(weak("length", "pwned"), "short is what to fix first").toBe("weakPassword");
  });
  it("says try again to anything it doesn't know, a lost connection included", () => {
    for (const e of [new TypeError("Failed to fetch"), { code: "something_new", status: 500 }, null, undefined]) expect(signInProblem(e)).toBe("failed");
    expect(signInProblem({ status: 429 })).toBe("tooManyTries");
  });
  it("reads what Google's trip came back with", () => {
    expect(googleProblem("The user denied the request", null)).toBe("google");
    expect(googleProblem("sign_ups_closed", null)).toBe("closed");
    expect(googleProblem("Signups not allowed for this instance", "signup_disabled")).toBe("closed");
  });
});
