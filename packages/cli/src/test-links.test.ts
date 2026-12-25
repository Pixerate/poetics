import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { describe, expect, it } from "vitest";
import { adaptersFor } from "./adapters.ts";
import { findTests } from "./test-links.ts";
import type { TestedUnit } from "./test-links.ts";

const CONFIG = { adapters: ["typescript", "svelte"], include: ["packages/*/src/**/*.{ts,svelte}"], exclude: ["**/*.test.ts"] };
const SOURCES = {
  "package.json": `{ "type": "module" }`,
  "packages/core/package.json": `{ "name": "@shop/core", "type": "module", "main": "dist/index.js" }`,
  "packages/core/src/index.ts": `export * from "./price";\nexport { default as Tag } from "./Tag.svelte";`,
  "packages/core/src/price.ts": `export function price(n: number) { return n.toFixed(2); }\nexport function tax(n: number) { return n / 5; }`,
  "packages/core/src/Tag.svelte": `<script lang="ts">\n  let { label }: { label: string } = $props();\n</script>\n\n<b>{label}</b>\n`,
  "packages/ui/package.json": `{ "name": "@shop/ui", "type": "module" }`,
};
const PRICE: TestedUnit = { key: "packages/core/src/price.ts#price", file: "packages/core/src/price.ts", name: "price" };
const TAX: TestedUnit = { ...PRICE, key: "packages/core/src/price.ts#tax", name: "tax" };

/** The tests found for `units` in the shop with `files` added. */
async function find(files: Record<string, string>, units: TestedUnit[] = [PRICE, TAX]) {
  const root = await mkdtemp(join(tmpdir(), "poetics-test-links-"));
  const all: Record<string, string> = { ...SOURCES, ...files };
  for (const [file, text] of Object.entries(all)) {
    await mkdir(dirname(join(root, file)), { recursive: true });
    await writeFile(join(root, file), text);
  }
  const scope = Object.keys(all).filter((file) => /^packages\/\w+\/src\/.*\.(ts|svelte)$/.test(file) && !file.endsWith(".test.ts"));
  return Object.fromEntries(await findTests(root, CONFIG, adaptersFor(root, CONFIG), scope, units));
}

describe("findTests", { timeout: 30_000 }, () => {
  it("finds the tests in the package's test folder that use a unit, through its entry, and no others", async () => {
    expect(
      await find({
        "packages/core/test/money.test.ts": `import { price } from "../src/index";\nprice(1);`,
        "packages/core/test/all.spec.ts": `import * as core from "../src/index";\ncore.price(1);\ncore.tax(1);`,
        "packages/core/test/words.test.ts": `// price and tax are only words here\nconst price = 1;\nexport { price };`,
        "packages/core/test/unused.test.ts": `import { price } from "../src/index";`,
        "packages/core/test/helper.ts": `import { price } from "../src/index";\nprice(1);`,
      }),
    ).toEqual({ [PRICE.key]: ["packages/core/test/all.spec.ts", "packages/core/test/money.test.ts"], [TAX.key]: ["packages/core/test/all.spec.ts"] });
  });

  it("sees what a dynamic import takes", async () => {
    const load = `async function load() {\n  return import("../src/index");\n}\n`;
    expect(
      await find({
        "packages/core/test/a.test.ts": `${load}const { price: format } = await load();\nformat(1);`,
        "packages/core/test/b.test.ts": `${load}const core = await load();\ncore.tax(1);`,
      }),
    ).toEqual({ [PRICE.key]: ["packages/core/test/a.test.ts"], [TAX.key]: ["packages/core/test/b.test.ts"] });
  });

  it("keeps to the test beside the unit when it names it", async () => {
    const elsewhere = { "packages/core/test/all.test.ts": `import { price, tax } from "../src/index";\nprice(tax(1));` };
    expect(await find({ ...elsewhere, "packages/core/src/price.test.ts": `import { price } from "./price";` })).toEqual({
      [PRICE.key]: ["packages/core/src/price.test.ts"],
      [TAX.key]: ["packages/core/test/all.test.ts"],
    });
  });

  it("leaves out another package's tests, which use the unit on the way to their own", async () => {
    expect(await find({ "packages/ui/test/ui.test.ts": `import { price } from "@shop/core";\nprice(1);` })).toEqual({});
  });

  it("finds a component's test, whatever name a default export is imported by", async () => {
    const tag: TestedUnit = { key: "packages/core/src/Tag.svelte#Tag", file: "packages/core/src/Tag.svelte", name: "Tag" };
    expect(await find({ "packages/core/test/tag.test.ts": `import { Tag } from "../src/index";\nconsole.log(Tag);` }, [tag])).toEqual({ [tag.key]: ["packages/core/test/tag.test.ts"] });
    const total: TestedUnit = { key: "packages/core/src/total.ts#total", file: "packages/core/src/total.ts", name: "total", exportedAs: "default" };
    const files = { "packages/core/src/total.ts": `export default function total() { return 1; }`, "packages/core/test/sum.test.ts": `import sum from "../src/total";\nsum();` };
    expect(await find(files, [total])).toEqual({ [total.key]: ["packages/core/test/sum.test.ts"] });
  });

  it("asks only about the tests a unit accepts", async () => {
    const files = { "packages/core/test/a.test.ts": `import { price } from "../src/index";\nprice(1);`, "packages/core/test/b.test.ts": `import { price } from "../src/index";\nprice(2);` };
    expect(await find(files, [{ ...PRICE, accepts: (test) => test.endsWith("b.test.ts") }])).toEqual({ [PRICE.key]: ["packages/core/test/b.test.ts"] });
  });
});
