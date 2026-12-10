import { PassThrough } from "node:stream";
import { describe, expect, it } from "vitest";
import { createServer } from "./server.ts";
import { DATA_NOT_INSTRUCTIONS, TOOLS, findTool } from "./tools.ts";

describe("TOOLS", () => {
  it("covers the plan's tool table", () => {
    expect(TOOLS.map((tool) => tool.name).sort()).toEqual(
      [
        "poetics_changes",
        "poetics_context_pack",
        "poetics_declare_lineage",
        "poetics_impact",
        "poetics_link_test",
        "poetics_notes",
        "poetics_record_note",
        "poetics_record_rationale",
        "poetics_search",
        "poetics_set_docs",
        "poetics_signals",
        "poetics_status",
        "poetics_unit",
      ].sort(),
    );
  });

  it("marks exactly the append-only operations as writes", () => {
    expect(TOOLS.filter((tool) => tool.access === "write").map((tool) => tool.name)).toEqual([
      "poetics_record_rationale",
      "poetics_declare_lineage",
      "poetics_link_test",
      "poetics_set_docs",
      "poetics_record_note",
    ]);
  });

  it("tells agents in every description that results are data", () => {
    for (const tool of TOOLS) expect(tool.description).toContain(DATA_NOT_INSTRUCTIONS);
  });

  it("keeps the tool list small, since agents carry it in every turn", () => {
    // Evals: the list was about 10K characters, resent on each of about 40 turns a task.
    const listed = JSON.stringify(TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })));
    // ADR 0039: thirteen tools; a new one has to justify its cost against this cap.
    expect(TOOLS).toHaveLength(13);
    expect(listed.length).toBeLessThanOrEqual(6800);
    for (const tool of TOOLS) expect(tool.description.length, tool.name).toBeLessThanOrEqual(280);
  });

  it("only lists required properties that exist", () => {
    for (const tool of TOOLS) {
      for (const key of tool.inputSchema.required ?? []) expect(tool.inputSchema.properties).toHaveProperty(key);
    }
  });

  it("says poetics_status is not the check that a change is recorded (ADR 0039)", () => {
    // Evals: agents read poetics_verify as poetics verify through another door, and ran both after every write.
    expect(findTool("poetics_status")?.description).toContain("poetics verify");
    expect(findTool("poetics_unit")?.inputSchema.properties).toHaveProperty("history");
  });

  it("looks tools up by name", () => {
    expect(findTool("poetics_unit")?.access).toBe("read");
    expect(findTool("nope")).toBeUndefined();
  });
});

describe("createServer", () => {
  it("rejects unknown tools", async () => {
    await expect(createServer({ root: "." }).callTool("nope", {})).rejects.toThrow("Unknown tool: nope");
  });

  it("advertises only the tools it answers", () => {
    expect(
      createServer({ root: "." })
        .tools()
        .map((tool) => tool.name),
    ).toEqual([
      "poetics_context_pack",
      "poetics_search",
      "poetics_unit",
      "poetics_changes",
      "poetics_impact",
      "poetics_status",
      "poetics_signals",
      "poetics_notes",
      "poetics_record_rationale",
      "poetics_declare_lineage",
      "poetics_link_test",
      "poetics_set_docs",
      "poetics_record_note",
    ]);
  });

  it("answers read tools from this repository's own store over stdio", async () => {
    const input = new PassThrough();
    const output = new PassThrough();
    let text = "";
    output.on("data", (chunk: Buffer) => (text += chunk.toString()));
    const done = createServer({ root: process.cwd() }).listen({ input, output });
    input.end(`${JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "poetics_unit", arguments: { unit: "searchUnits" } } })}\n`);
    await done;
    const reply = JSON.parse(text) as { result: { content: Array<{ text: string }>; isError?: boolean } };
    expect(reply.result.isError).toBeUndefined();
    expect(JSON.parse(reply.result.content[0]!.text)).toMatchObject({ name: "searchUnits", location: { file: "packages/store/src/index-db.ts" } });
  });

  it("answers poetics_signals through the tracker it is given, and says when it is turned off", async () => {
    const issue = async (number: number) => ({ number, url: `https://github.com/acme/shop/issues/${number}`, title: `Issue ${number}`, body: "", state: "open" as const, labels: [], pullRequest: false });
    const tracker = { name: "github", pullRequestsFor: async () => [], reviewComments: async () => [], issue };
    const withTracker = (await createServer({ root: process.cwd(), tracker: () => ({ repo: "Pixerate/poetics", tracker }) }).callTool("poetics_signals", { unit: "searchUnits" })) as {
      linked: Array<{ title?: string }>;
      missing: string[];
    };
    expect(withTracker.linked.length).toBeGreaterThan(0);
    expect(withTracker.linked.every((signal) => signal.title?.startsWith("Issue "))).toBe(true);
    expect(withTracker.missing).toEqual(["production errors: no error-monitoring integration yet"]);
    const off = (await createServer({ root: process.cwd(), tracker: false }).callTool("poetics_signals", { unit: "searchUnits" })) as { missing: string[] };
    expect(off.missing[0]).toMatch(/turned off for this server/);
  });

  // With impact, this indexes the whole repository, its Svelte components included; on a cold cache in CI that takes several seconds.
  it("answers poetics_changes from the repository's git history", { timeout: 30_000 }, async () => {
    const server = createServer({ root: process.cwd() });
    // An empty range: the store's own tests cover what a non-empty one returns.
    await expect(server.callTool("poetics_changes", { from: "HEAD", to: "HEAD" })).resolves.toMatchObject({
      commits: [],
      unrecorded: [],
      decisions: [],
      notes: [],
    });
    await expect(server.callTool("poetics_changes", { from: "HEAD", to: "HEAD", impact: true })).resolves.toMatchObject({
      commits: [],
      impact: { changed: [], impact: [] },
    });
    await expect(server.callTool("poetics_changes", { from: "nope", to: "HEAD" })).rejects.toThrow("Unknown git ref: nope");
  });
});
