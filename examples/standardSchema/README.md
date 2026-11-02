# Standard Schema example (zod)

A **standalone example project** for `laihui`'s `.json(schema)` integration
with [Standard Schema](https://standardschema.dev), using [zod](https://zod.dev).

This folder has its own `package.json` and dependencies. It is not part of the
library's package and adds nothing to the root `package.json`. `laihui` itself
remains dependency-free; zod is only installed here, for the demo.

## Files

| File | Purpose |
|------|---------|
| `index.mjs` | The example itself: `laihui` usage and assertions |
| `schema.mjs` | zod schema passed to `.json(schema)` |
| `server.mjs` | Minimal local HTTP server and mock routes |

The example starts a small local HTTP server and asserts four behaviours:

1. valid payloads are validated and transformed by a zod schema;
2. invalid payloads throw `ValidationError` with zod `issues`;
3. non-schema objects throw a clear `TypeError`;
4. `.json()` without a schema keeps its original behaviour.

## Run

```bash
# 1. build the library at the repository root
pnpm build

# 2. install and run this standalone example
cd examples/standardSchema
pnpm install
pnpm start
```

Since `laihui` is referenced via `file:../..`, rebuild the library at the root
after changing its source. If your package manager snapshots the local
dependency, rerun `pnpm install` here afterwards.

## Type inference

In TypeScript the payload type is inferred from the schema:

```ts
import { z } from 'zod'

const User = z.object({ id: z.number(), name: z.string() })

const user = await api.get('/users/1').json(User)
//    ^? { id: number; name: string }
```

Any other Standard Schema implementation (valibot, arktype, ...) works the
same way — just pass the schema directly.
