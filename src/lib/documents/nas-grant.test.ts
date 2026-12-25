import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { isSafeNasGrantUrl } from "./nas-grant.ts";

const SIG = "a".repeat(64);

describe("isSafeNasGrantUrl", () => {
  it("accepts a signed NAS download URL", () => {
    assert.equal(
      isSafeNasGrantUrl(
        `https://nas.example/files/signed/abc123?exp=1893456000&inline=1&sig=${SIG}`,
      ),
      true,
    );
  });

  it("rejects NAS URLs that carry a token", () => {
    assert.equal(
      isSafeNasGrantUrl(
        `https://nas.example/files/download/abc123?access_token=secret&exp=1893456000&sig=${SIG}`,
      ),
      false,
    );
  });

  it("rejects unsigned download paths", () => {
    assert.equal(isSafeNasGrantUrl("https://nas.example/files/download/abc123"), false);
  });
});
