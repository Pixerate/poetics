import { describe, expect, it } from "vitest";
import { formatPrice } from "./format-price.ts";

describe("formatPrice", () => {
  it("formats minor units as pounds by default", () => {
    expect(formatPrice(1299)).toBe("£12.99");
  });

  it("formats in the currency it is given", () => {
    expect(formatPrice(500, "EUR")).toBe("€5.00");
  });
});
