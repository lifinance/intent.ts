# intent.ts

`src` is the domain layer for orders and intents.

It owns:

- Order data models and type guards.
- Intent creation and conversion logic.
- Order id and hashing logic for standard + multichain flows.
- Core validation/parsing used by higher-level libraries/screens.
- Dependency-injected domain behavior (for chain/oracle policy), without importing app config.

It does not own:

- UI behavior from app workspaces (`app/*`).
- External orchestration wrappers that live outside this package (except core parsing helpers in `api/`).

The [README](README.md) is the reference for the order models, creation flow, dependency model and per-chain usage.

Ownership and required reviewers: [`.github/CODEOWNERS`](.github/CODEOWNERS).

## Features by folder

- `src/intent/`: the `Intent` builder, `orderToIntent` and order id derivation for standard,
  multichain and compact orders, per chain (`evm/`, `solana/`, `stellar/`); `compact/` holds the
  Compact conversion, signing and claim helpers.
- `src/types/`: order, mandate, quote, lock, token and signature types.
- `src/validation.ts`, `src/output.ts`, `src/typedMessage.ts`: order validation, output
  encoding and hashing, EIP-712 types and type hashes.
- `src/helpers/`: address conversion between native formats and bytes32 (Solana, Stellar, Tron).
- `src/api/`: `IntentApi` quote client and intent-api payload parsing.
- `src/axelar/`: Axelar message encoding.
- `src/compact/`: Compact resource lock id helpers.
- `relay/axelar/`: caller-operated Axelar relay CLI, a private workspace package with its own README.
- `tests/vectors/`: encoding and order id vectors shared with the contract repos.

## Safe Change Checklist

- Use `isStandardOrder(...)` for order branching, not ad-hoc property checks.
- Keep hashing/encoding behavior stable unless you are intentionally changing protocol semantics.
- Keep core APIs chain-id based. Map app chain names to ids at app boundaries.
- Update/add tests when changing order construction, parsing, or hashing behavior.
- Run `bun run check` and relevant unit tests before merging.

## Releasing `@lifi/intent`

A release is a version bump in `package.json` merged to `main`, then a pushed tag `v<version>`
(`-alpha.N` / `-beta.N` publish under those npm dist-tags). The tag must equal the
`package.json` version; [`release-publish.yml`](.github/workflows/release-publish.yml) rejects a
mismatch, then builds, checks, tests and publishes to npm with provenance. Breaking changes to
order encoding or hashing bump the minor version while the package is `0.x` and are marked `fix!:`
or `feat!:` in the PR title.
