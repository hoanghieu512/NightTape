import { describe, expect, it } from "vitest";
import { EXIT_CANCELLED_MESSAGE, isAbortError } from "../exitView.ts";
import { tokenTableCaption } from "../rows.ts";

describe("isAbortError", () => {
  it("recognises the error a fetch throws on abort", () => {
    const controller = new AbortController();
    controller.abort();
    expect(isAbortError(controller.signal.reason)).toBe(true);
    expect(isAbortError(new DOMException("aborted", "AbortError"))).toBe(true);
  });

  it("rejects other errors and values", () => {
    expect(isAbortError(new TypeError("Failed to fetch"))).toBe(false);
    expect(isAbortError(null)).toBe(false);
    expect(isAbortError("AbortError")).toBe(false);
  });

  it("has the status text", () => {
    expect(EXIT_CANCELLED_MESSAGE).toBe("Check cancelled.");
  });
});

describe("tokenTableCaption with a filter", () => {
  it("counts matches out of the total", () => {
    expect(tokenTableCaption(3, 90, true).startsWith("3 of 90 tokens match,")).toBe(true);
    expect(tokenTableCaption(15, 90).startsWith("15 of 90 tokens,")).toBe(true);
  });
});
