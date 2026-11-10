# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## 0.2.0 - 2026-11-10

### Added

- OpenTelemetry middleware (`laihui/middleware/otel`) that creates client spans, injects trace context, and records retry/auth/timeout/dedupe state.
- Standard Schema validation for `.json(schema)`, with inferred return types and a `ValidationError` that exposes the reported issues.
- Standalone Standard Schema example under `examples/standardSchema`.

### Changed

- Renamed the factory from `createFetch` to `laihui` (also available as the default export).
- Unified `.json()` handling and made `JSON.stringify` / `JSON.parse` configurable.
- Moved middleware-specific errors into their respective middleware modules.
- Migrated instance and response type definitions to method syntax.
- Simplified README to focus on middleware, patches, and extending instances.

## 0.0.1 - 2026-07-13

### Added

- Initial release: composable middleware pipeline, patch system, typed request/response helpers, and built-in retry, timeout, dedupe, auth-refresh, pagination, resource, poll, download, and upload features.
