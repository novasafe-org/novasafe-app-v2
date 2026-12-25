import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { decodeBase64 } from "./preview-bytes.ts";

describe("preview-bytes", () => {
  it("decodes a valid payload", () => {
    const encoded = Buffer.from("hello").toString("base64");
    assert.equal(new TextDecoder().decode(decodeBase64(encoded)), "hello");
  });

  it("rejects empty payloads", () => {
    assert.throws(() => decodeBase64(""), /empty/i);
  });

  it("rejects invalid base64", () => {
    assert.throws(() => decodeBase64("%%%"), /not valid/i);
  });
});
