// Copies the store's schemas into packages/store/schemas/, which the package publishes, so a
// repository that installs Poetics can validate its store (ADR 0033). Run by the store's build.
import { copyFile, mkdir, rm } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { SCHEMA_FILES } from "@poetics/store";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** Replaces `target` with a copy of the schema files from `source`. */
export async function bundleSchemas(source: string, target: string): Promise<void> {
  await rm(target, { recursive: true, force: true });
  await mkdir(target, { recursive: true });
  await Promise.all(SCHEMA_FILES.map((name) => copyFile(join(source, name), join(target, name))));
}

if (import.meta.main) {
  await bundleSchemas(join(REPO_ROOT, "schemas"), join(REPO_ROOT, "packages", "store", "schemas"));
}
