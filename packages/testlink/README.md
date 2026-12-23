# @poetics/testlink

A Vitest reporter that records which tests passed against which code, as
[Poetics evidence](../../docs/data-model.md#evidence).

```bash
vitest run --reporter=default --reporter=@poetics/testlink
```

It writes one file per run to `.poetics/evidence/`. Set `POETICS_AGENT` (and
optionally `POETICS_MODEL`) when an agent runs the tests, so the run is
attributed to it. See [docs/testing.md](../../docs/testing.md#recording-evidence).

Part of [Poetics](../../README.md). Pre-alpha: see [architecture](../../docs/architecture.md) for what is built and what is stubbed.
