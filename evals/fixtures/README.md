# Eval fixtures

Sample apps that benchmark tasks run against, and that adapter tests index.
They are workspace packages so `pnpm check` type-checks them.

| Fixture | Contents |
| --- | --- |
| [`svelte-app`](svelte-app) | Svelte 5 + Vite: `PriceTag.svelte`, a `.svelte.ts` cart rune module, `formatPrice`. Tests for `PriceTag` and the cart. `pnpm --filter @poetics-fixtures/svelte-app dev` serves it. |
| [`react-app`](react-app) | React 19: `PriceTag` (memo), `useCart`, `CheckoutPage`, `formatPrice`. A test for `formatPrice`. Type-checked, and indexed by the React adapter's tests. |
| [`mixed-app`](mixed-app) | Placeholder for React and Svelte sharing a utilities package. |

Each app runs its tests with Vitest (`pnpm test`), and every eval task checks
that they pass. Some units have tests and some do not, so a task can ask an
agent to update a test or to add one: `formatPrice` in the Svelte app has none,
so the fix for `regression-cart-total` has to add it.

Both apps mirror the plan's running example: changing `formatPrice` should bump
the closure versions of `PriceTag`, the cart and the checkout page, and nothing
else.

The phase 1 gate runs on real repositories instead; see [`../gate`](../gate/README.md).
