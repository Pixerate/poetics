import { describe, expect, it } from "vitest";
import { parseAgentConfig, parseArgs } from "./eval-tasks.ts";

describe("parseArgs", () => {
  it("defaults to both arms, one run, and evals/tasks/agent.json", () => {
    const args = parseArgs([]);
    expect(args).toMatchObject({ arms: ["with", "without"], runs: 1, keep: false, echo: false });
    expect(args.agent).toMatch(/evals\/tasks\/agent\.json$/);
    expect(args).not.toHaveProperty("only");
  });

  it("reads every flag", () => {
    expect(parseArgs(["--agent", "a.json", "--only", "t", "--arms", "with", "--runs", "3", "--keep", "--echo"])).toMatchObject({
      only: "t",
      arms: ["with"],
      runs: 3,
      keep: true,
      echo: true,
    });
  });

  it("refuses an unknown arm, a bad run count and a flag with no value", () => {
    expect(() => parseArgs(["--arms", "with,both"])).toThrow("unknown arm both");
    expect(() => parseArgs(["--runs", "0"])).toThrow("--runs must be a positive integer");
    expect(() => parseArgs(["--runs", "1.5"])).toThrow("--runs must be a positive integer");
    expect(() => parseArgs(["--only", "--keep"])).toThrow("--only needs a value");
    expect(() => parseArgs(["--agent"])).toThrow("--agent needs a value");
  });
});

describe("parseAgentConfig", () => {
  it("accepts a label, a command and a timeout", () => {
    expect(parseAgentConfig({ label: "mine", command: ["run-agent", "--quiet"], timeoutSeconds: 60 })).toEqual({ label: "mine", command: ["run-agent", "--quiet"], timeoutSeconds: 60 });
    expect(parseAgentConfig({ label: "mine", command: ["run-agent"] })).toEqual({ label: "mine", command: ["run-agent"] });
  });

  it("refuses a config with no label, no command or a bad timeout", () => {
    expect(() => parseAgentConfig(null)).toThrow("not a JSON object");
    expect(() => parseAgentConfig({ command: ["a"] })).toThrow("needs a label");
    expect(() => parseAgentConfig({ label: " ", command: ["a"] })).toThrow("needs a label");
    expect(() => parseAgentConfig({ label: "x", command: [] })).toThrow("needs a command");
    expect(() => parseAgentConfig({ label: "x", command: "run agent" })).toThrow("needs a command");
    expect(() => parseAgentConfig({ label: "x", command: ["a", 1] })).toThrow("needs a command");
    expect(() => parseAgentConfig({ label: "x", command: ["a"], timeoutSeconds: 0 })).toThrow("timeoutSeconds");
  });
});
