import { describe, expect, it } from "vitest";
import { isSameOriginMutation } from "./same-origin";

describe("identity mutation origin", () => {
  it("accepts the actual browser host when the framework uses an internal URL", () => {
    const request = new Request("http://localhost:3868/api/identity", {
      headers: { host: "127.0.0.1:3868", origin: "http://127.0.0.1:3868", "sec-fetch-site": "same-origin" },
    });
    expect(isSameOriginMutation(request)).toBe(true);
  });
  it("rejects a sibling domain, a mismatched protocol, and a missing origin", () => {
    for (const origin of ["https://example.test", "http://app.example.test", null]) {
      const headers = new Headers({ host: "app.example.test", "x-forwarded-proto": "https" });
      if (origin) headers.set("origin", origin);
      expect(isSameOriginMutation(new Request("http://internal/api/identity", { headers }))).toBe(false);
    }
  });
});
