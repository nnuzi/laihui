# laihui

> **⚠️ Unstable** — API may change without notice until 1.0.0.

A composable, patchable HTTP client built on the Fetch API.

## Features

- **Middleware** — Async composable onion pipeline
- **Patch design** — Tree-shakable sub-path imports for optional features
- **Standard Schema** — Bring-your-own response validation with type inference
- **Transfers** — Download and upload with progress events
- **Observability** — Optional OpenTelemetry tracing
- **Zero dependencies** — Core has no runtime deps
- **TypeScript** — Full type defined with generics
- **Customizable** — With custom middleware, patches, and derived instances

## Install

```bash
pnpm add laihui
```

## Usage

### Basic Usage

```ts
import laihui from 'laihui'
import { timeout } from 'laihui/middleware/timeout'

const api = laihui('https://api.example.com')

api.use(timeout({ timeout: 5000 }))
api.use(async (ctx, next) => {
  ctx.request.headers.set('Authorization', 'Bearer token')
  await next()
})

const res = api.get('/users', {
  params: { page: 1 },
  headers: { 'X-Request-ID': 'abc' },
})
const data = await res.json<User[]>()

const post = await api.post('/posts', {
  body: { title: 'Hello', content: 'World' },
}).json()
```

### Extend

```ts
const api = laihui('https://api.example.com')
const admin = api.extend({
  headers: { Authorization: 'Bearer admin' },
})
```

### Middleware

Use `.use(fn)` where `fn` is `(ctx, next) => Promise<void>`.

```ts
// Custom middleware — timing with ctx.state
api.use(async (ctx, next) => {
  ctx.state.start = Date.now()
  await next()
  console.log(`${ctx.request.url} — ${Date.now() - ctx.state.start}ms`)
})

// Built-in — deduplicate concurrent requests
import { dedupe } from 'laihui/middleware/dedupe'
api.use(dedupe())
```

Built-in middleware:

| Import | Description |
|--------|-------------|
| `laihui/middleware/retry` | Retry failed requests with backoff |
| `laihui/middleware/timeout` | Abort requests after a deadline |
| `laihui/middleware/dedupe` | Deduplicate concurrent identical requests |
| `laihui/middleware/auth-refresh` | Attach a token and refresh on `401` |
| `laihui/middleware/otel` | OpenTelemetry spans and context propagation |

```ts
import { auth } from 'laihui/middleware/auth-refresh'
import { otel } from 'laihui/middleware/otel'

api.use(auth({
  getToken: () => localStorage.getItem('token'),
  refreshToken: async () => {
    const { token } = await fetch('/auth/refresh', { method: 'POST' }).then((r) => r.json())
    localStorage.setItem('token', token)
    return token
  },
}))

// Requires @opentelemetry/api (optional peer dependency)
api.use(otel({ tracerName: 'my-service' }))
```

### Patches

Optional features augmenting the instance via side-effect imports. You can follow the same pattern to attach your own methods:

```ts
import 'laihui/patch/pagination'  // defines api.pagination()
import 'laihui/patch/resource'     // defines api.resource()

const pages = api.pagination<{ id: number; title: string }>('/api/pages', {
  mode: 'page',
  size: 20,
})

const p1 = await pages.next()
// { items: { id, title }[], total: 100, next: true, prev: false }

const users = api.resource('/users')
const list = await users.list().json()
const user = await users.get(1).json()
const created = await users.create({ name: 'Alice' }).json()
```

Polling, downloads, and uploads are available as patches too:

```ts
import 'laihui/patch/poll'
import 'laihui/patch/download'
import 'laihui/patch/upload'

const job = api.poll<{ status: string }>('/jobs/42', {
  interval: 1000,
  condition: (data) => (data as { status: string }).status === 'done',
})
job.on('data', console.log).start()

const file = await api.download('/files/report.pdf', {
  onProgress: ({ percent }) => console.log(`${percent}%`),
})

const res = await api.upload('/files', new Blob(['hello']), {
  onProgress: ({ percent }) => console.log(`${percent}%`),
})
```

### Schema Validation

`.json(schema)` accepts any [Standard Schema](https://standardschema.dev) compatible validator and infers the return type. No validation library is bundled — bring your own.

```ts
import { z } from 'zod'

const User = z.object({ id: z.number(), name: z.string() })

const user = await api.get('/users/1').json(User)
//    ^? { id: number; name: string }
```

Validation failures throw a `ValidationError` containing the Standard Schema issues:

```ts
import { ValidationError } from 'laihui'

try {
  await api.get('/users/1').json(User)
} catch (error) {
  if (error instanceof ValidationError) {
    console.error(error.issues)
  }
}
```

### Error Handling

```ts
import { HTTPError, FetchError, AbortError, NetworkError } from 'laihui'

try {
  await api.get('/users').json()
} catch (error) {
  if (error instanceof HTTPError) {
    console.error(error.response.status, error.response.statusText)
  } else if (error instanceof NetworkError) {
    console.error('Network failure', error.code)
  } else if (error instanceof AbortError) {
    console.error('Request aborted')
  }
}
```

## API

### `laihui(baseURL?: string)`

Returns a `FetchInstance`.

### `FetchInstance`

| Member | Description |
|--------|-------------|
| `.get(url, options?)` | GET request |
| `.post(url, options?)` | POST request |
| `.put(url, options?)` | PUT request |
| `.patch(url, options?)` | PATCH request |
| `.delete(url, options?)` | DELETE request |
| `.head(url, options?)` | HEAD request |
| `.options(url, options?)` | OPTIONS request |
| `.trace(url, options?)` | TRACE request |
| `.use(middleware)` | Register a middleware function |
| `.extend(options)` | Create a new immutable instance |

### `FetchOptions`

Extends `RequestInit`.

| Option | Type | Description |
|--------|------|-------------|
| `baseURL` | `string` | Base URL for relative URL resolution |
| `headers` | `HeadersInit` | Default request headers |
| `json` | `boolean` | Default `true`. When `true`, `body` is treated as a `JsonValue`, automatically `JSON.stringify`-ed and sets `Content-Type: application/json`. When `false`, `body` is treated as raw `BodyInit \| null` |
| `body` | `JsonValue \| BodyInit \| null` | Request body. Type is narrowed based on `json`: when `json` is `true` (default), expected as `JsonValue`; when `json: false`, expected as `BodyInit \| null` |
| `signal` | `AbortSignal \| AbortSignal[]` | Single or multiple abort signals (merged automatically) |
| `params` | `URLSearchParamsInit` (`string \| URLSearchParams \| Iterable<[string, string \| number \| boolean]> \| Record<string, string \| number \| boolean>`) | Query parameters appended to URL (serialized via `URLSearchParams`; a raw `string` is used as-is). For complex serialization, pass the final value yourself, e.g. `params: qs.stringify(obj)` / `new URLSearchParams(obj)` / `new Map([...])` |

### `FetchResponse`

Thenable (awaitable to `Response` directly) with typed helpers:

```ts
interface FetchResponse extends PromiseLike<Response> {
  json: <T = unknown>() => Promise<T>
  json: <S extends StandardSchemaV1>(schema: S) => Promise<StandardSchemaV1.InferOutput<S>>
  text: () => Promise<string>
  blob: () => Promise<Blob>
  stream: () => Promise<ReadableStream<Uint8Array>>
  bytes: () => Promise<Uint8Array>
  clone: () => Promise<Response>
}
```

### Error Classes

| Class | Extends | Description |
|-------|---------|-------------|
| `FetchError` | `Error` | Base error with `.request` and `.cause` |
| `HTTPError` | `FetchError` | Non-ok response, has `.response` |
| `AbortError` | `FetchError` | Request was aborted |
| `NetworkError` | `FetchError` | Network failure, has optional `.code` |
| `ValidationError` | `FetchError` | Response payload failed schema validation, has `.issues` |
| `...` | `...` | Errors from built-in middleware (e.g. `TimeoutError`, `RetryError`) |
