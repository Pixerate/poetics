import { describe, expect, it } from "vitest";
import { createCart } from "./cart.svelte.ts";

describe("createCart", () => {
  it("totals each line at its sale price when it has one", () => {
    const cart = createCart([
      { sku: "mug", name: "Mug", priceMinor: 800, quantity: 2 },
      { sku: "tee", name: "T-shirt", priceMinor: 2000, salePriceMinor: 1500, quantity: 1 },
    ]);
    expect(cart.totalMinor).toBe(3100);
  });

  it("adds a line and updates the total", () => {
    const cart = createCart();
    expect(cart.totalMinor).toBe(0);
    cart.add({ sku: "mug", name: "Mug", priceMinor: 800, quantity: 1 });
    expect(cart.lines).toHaveLength(1);
    expect(cart.totalMinor).toBe(800);
  });
});
