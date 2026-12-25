import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  assertDownloadBytes,
  looksLikeJsonBytes,
  resolveContentType,
  resolvePreviewStrategy,
  sanitizePreviewError,
  sniffBytes,
} from "./preview-core.ts";

function bytes(values: number[] | string): Uint8Array {
  if (typeof values === "string") return new TextEncoder().encode(values);
  return Uint8Array.from(values);
}

describe("preview-core sniffing", () => {
  it("detects PDF magic even without extension or mime", () => {
    const pdf = bytes("%PDF-1.7\n");
    assert.equal(sniffBytes(pdf), "pdf");
    assert.equal(
      resolvePreviewStrategy({ mimeType: null, title: "RESUME (1)", bytes: pdf }),
      "pdf",
    );
  });

  it("detects PNG and JPEG", () => {
    assert.equal(sniffBytes(bytes([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a])), "png");
    assert.equal(sniffBytes(bytes([0xff, 0xd8, 0xff, 0xe0])), "jpeg");
    assert.equal(
      resolvePreviewStrategy({
        mimeType: "application/octet-stream",
        title: "IMG_20260510_215955",
        bytes: bytes([0xff, 0xd8, 0xff, 0xe0]),
      }),
      "image",
    );
  });

  it("detects GIF WEBP and BMP", () => {
    assert.equal(sniffBytes(bytes("GIF89a........")), "gif");
    const webp = new Uint8Array(12);
    webp.set(bytes("RIFF"), 0);
    webp.set(bytes("WEBP"), 8);
    assert.equal(sniffBytes(webp), "webp");
    assert.equal(sniffBytes(bytes("BM............")), "bmp");
  });

  it("classifies text json and unknown office files", () => {
    assert.equal(resolvePreviewStrategy({ mimeType: "text/plain", title: "notes" }), "text");
    assert.equal(
      resolvePreviewStrategy({ mimeType: null, title: "data", bytes: bytes('{"ok":true}') }),
      "text",
    );
    assert.equal(
      resolvePreviewStrategy({
        mimeType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        title: "Offer",
      }),
      "unsupported",
    );
  });

  it("keeps DOCX mime when bytes are a ZIP container", () => {
    const zip = bytes([0x50, 0x4b, 0x03, 0x04, 0x00]);
    assert.equal(
      resolveContentType({
        declared: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        title: "Offer",
        bytes: zip,
      }),
      "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    );
  });

  it("resolves content type from sniff over octet-stream", () => {
    assert.equal(
      resolveContentType({
        declared: "application/octet-stream",
        title: "Invoice_1355949805",
        bytes: bytes("%PDF-1.4"),
      }),
      "application/pdf",
    );
  });
});

describe("download validation", () => {
  it("rejects empty bodies", () => {
    assert.throws(() => assertDownloadBytes(new Uint8Array(), "application/pdf"), /empty/i);
  });

  it("rejects JSON error payloads disguised as files", () => {
    const body = bytes('{"success":false,"message":"NAS unavailable"}');
    assert.equal(looksLikeJsonBytes(body), true);
    assert.throws(() => assertDownloadBytes(body, "application/json"), /unexpected response/i);
    assert.throws(
      () => assertDownloadBytes(body, "application/octet-stream"),
      /unexpected response/i,
    );
  });

  it("accepts JSON documents that are not API error envelopes", () => {
    const body = bytes('{"ok":true,"items":[1,2]}');
    assert.equal(assertDownloadBytes(body, "application/json").byteLength, body.byteLength);
  });

  it("accepts PDF bytes even if the content-type header is wrong", () => {
    const pdf = bytes("%PDF-1.4 file");
    assert.equal(assertDownloadBytes(pdf, "application/json").byteLength, pdf.byteLength);
  });

  it("accepts real PDF bytes", () => {
    const pdf = bytes("%PDF-1.4 file");
    assert.equal(assertDownloadBytes(pdf, "application/pdf").byteLength, pdf.byteLength);
  });

  it("flags truncated downloads when expected size is known", () => {
    const partial = bytes("%PDF-1.4");
    assert.throws(() => assertDownloadBytes(partial, "application/pdf", 5000), /incomplete/i);
  });

  it("rejects HTML error pages", () => {
    const html = bytes("<!DOCTYPE html><html><body>nope</body></html>");
    assert.throws(() => assertDownloadBytes(html, "text/html"), /unexpected response/i);
  });
});

describe("error sanitization", () => {
  it("hides tokens and storage keys", () => {
    assert.equal(
      sanitizePreviewError(new Error("Bearer abc storageKey=secret"), "Could not open preview"),
      "Could not open preview",
    );
  });

  it("keeps safe user messages", () => {
    assert.equal(
      sanitizePreviewError(new Error("This document is no longer available."), "fallback"),
      "This document is no longer available.",
    );
  });
});
