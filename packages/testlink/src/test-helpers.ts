import { mkdir, mkdtemp, realpath, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import type { Unit } from "@poetics/core";

export const ROUND = "01JB8K0000000000000000000A";
export const PRICE = "01JB8K0000000000000000000B";

export async function write(root: string, file: string, text: string): Promise<void> {
  await mkdir(dirname(join(root, file)), { recursive: true });
  await writeFile(join(root, file), text);
}

const unit = (uid: string, name: string, tests: Unit["tests"]): Unit => ({
  uid,
  kind: "function",
  framework: "none",
  name,
  location: { file: `src/${name}.ts` },
  versions: [{ contentHash: `b3:${"0".repeat(64)}`, parent: null, change: "created", actor: { kind: "human" }, rationale: name }],
  ...(tests ? { tests } : {}),
});

/** A repository where `price`, linked to `src/price.test.ts`, calls `round`, linked to nothing. */
export async function makeProject(): Promise<string> {
  // Vitest reports real paths, and macOS's temp folder is a link.
  const root = await realpath(await mkdtemp(join(tmpdir(), "poetics-testlink-")));
  await write(root, ".poetics/config.json", JSON.stringify({ version: 1, adapters: ["typescript"], include: ["src/**/*.ts"], exclude: ["**/*.test.ts"] }));
  await write(root, "pnpm-lock.yaml", "lockfileVersion: '9.0'\n");
  await write(root, "src/round.ts", "export function round(n: number): number {\n  return Math.round(n);\n}\n");
  await write(root, "src/price.ts", 'import { round } from "./round.ts";\nexport function price(n: number): string {\n  return `${round(n)} EUR`;\n}\n');
  await write(root, "src/price.test.ts", 'import { price } from "./price.ts";\ntest("rounds", () => expect(price(1.6)).toBe("2 EUR"));\n');
  for (const u of [unit(ROUND, "round", undefined), unit(PRICE, "price", [{ file: "src/price.test.ts", via: "static" }])]) {
    await write(root, `.poetics/units/${u.uid}.json`, JSON.stringify(u));
  }
  return root;
}
