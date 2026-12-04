import { render } from "svelte/server";
import { describe, expect, it } from "vitest";
import PriceTag from "./PriceTag.svelte";
import { formatPrice } from "./format-price.ts";

describe("PriceTag", () => {
  it("shows the price", () => {
    const { body } = render(PriceTag, { props: { amountMinor: 1299, currency: "GBP" } });
    expect(body).toContain(formatPrice(1299, "GBP"));
    expect(body).not.toContain("<s>");
  });

  it("strikes through the price and shows the sale price when there is one", () => {
    const { body } = render(PriceTag, { props: { amountMinor: 1299, saleAmountMinor: 999, currency: "GBP" } });
    expect(body).toContain(`<s>${formatPrice(1299, "GBP")}</s>`);
    expect(body).toContain(`<strong>${formatPrice(999, "GBP")}</strong>`);
  });
});
