import { access, readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { Ajv2020 } from "ajv/dist/2020.js";
import type { ErrorObject, ValidateFunction } from "ajv";

export interface SchemaSet {
  unit: object;
  note: object;
  evidence: object;
  config: object;
  lock: object;
  adapterRequest: object;
  adapterResponse: object;
}

export interface ValidationResult {
  valid: boolean;
  errors: string[];
}

export interface StoreValidator {
  unit(value: unknown): ValidationResult;
  config(value: unknown): ValidationResult;
  lock(value: unknown): ValidationResult;
  note(value: unknown): ValidationResult;
  /** A recorded test run (ADR 0040). */
  evidence(value: unknown): ValidationResult;
  /** What the core sends an out-of-process adapter (ADR 0025). */
  adapterRequest(value: unknown): ValidationResult;
  /** What an out-of-process adapter answers. */
  adapterResponse(value: unknown): ValidationResult;
}

/** The schema files a store is validated against, shipped in this package's `schemas/` (ADR 0033). */
export const SCHEMA_FILES = [
  "unit.schema.json",
  "note.schema.json",
  "config.schema.json",
  "lock.schema.json",
  "adapter-request.schema.json",
  "adapter-response.schema.json",
  "evidence.schema.json",
] as const;

/** Reads the unit, note, config, lock, adapter protocol and evidence schemas from a directory. */
export async function loadSchemaSet(dir: string): Promise<SchemaSet> {
  const read = async (name: string): Promise<object> => JSON.parse(await readFile(join(dir, name), "utf8")) as object;
  const [unit, note, config, lock, adapterRequest, adapterResponse, evidence] = await Promise.all(SCHEMA_FILES.map(read));
  return { unit: unit!, note: note!, config: config!, lock: lock!, adapterRequest: adapterRequest!, adapterResponse: adapterResponse!, evidence: evidence! };
}

/**
 * The schemas this package ships, so a repository that installs Poetics can validate its store.
 * The build copies them to `schemas/` beside `dist/`; run from source in this repository, they
 * are read from the repository's own `schemas/` instead.
 */
export async function bundledSchemaDir(): Promise<string> {
  // src/ and dist/ both sit one level below package.json.
  const packaged = fileURLToPath(new URL("../schemas/", import.meta.url));
  const repository = fileURLToPath(new URL("../../../schemas/", import.meta.url));
  for (const dir of [packaged, repository]) {
    try {
      await access(join(dir, SCHEMA_FILES[0]));
      return dir;
    } catch {
      // Not here; try the next place.
    }
  }
  throw new Error(`@poetics/store has no schemas: looked in ${packaged} and ${repository}`);
}

/** The schemas this package ships, loaded. */
export async function loadBundledSchemaSet(): Promise<SchemaSet> {
  return loadSchemaSet(await bundledSchemaDir());
}

export function createValidator(schemas: SchemaSet): StoreValidator {
  const ajv = new Ajv2020({ allErrors: true, strict: true });
  const wrap =
    (validate: ValidateFunction) =>
    (value: unknown): ValidationResult => {
      const valid = validate(value);
      return { valid, errors: valid ? [] : formatErrors(validate.errors ?? []) };
    };
  // The note and evidence schemas refer to definitions in the unit schema, so the unit schema is compiled first.
  // The adapter response refers to the unit schema's kinds and the request's path rule, so both come first.
  const unit = wrap(ajv.compile(schemas.unit));
  const adapterRequest = wrap(ajv.compile(schemas.adapterRequest));
  return {
    unit,
    note: wrap(ajv.compile(schemas.note)),
    evidence: wrap(ajv.compile(schemas.evidence)),
    config: wrap(ajv.compile(schemas.config)),
    lock: wrap(ajv.compile(schemas.lock)),
    adapterRequest,
    adapterResponse: wrap(ajv.compile(schemas.adapterResponse)),
  };
}

function formatErrors(errors: readonly ErrorObject[]): string[] {
  return errors.map((error) => `${error.instancePath || "/"} ${error.message ?? "is invalid"}`);
}
