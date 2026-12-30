# Bundled ACP startup configuration

`@agentclientprotocol/codex-acp@2.18.0.patch` forwards five analytics/OTel
settings from `CODEX_CONFIG` as Codex `app-server -c` arguments when using the
bundled executable. Upstream applies `CODEX_CONFIG` to sessions, after the
process-wide analytics and OTel clients have already initialized. The managed
wrapper supplies the values from `packages/agent-runtime/reference-policy.json`.
ACP 2.18.0 forwards hooks and projects at startup. The patch uses the same
`configOverride` helper in `prepareCodexStartupConfig` to append the five
managed overrides for both initial startup and app-server restarts.

The patch also skips creation of the automatic session title generator.
Otherwise ACP sends the first prompt to a separate `gpt-5.6-luna` turn with
different tool settings. Tanzakoo owns its conversation titles. Keep the
model and request count assertions in `test:review` when upgrading ACP.

No provider headers, tokens, model config or arbitrary JSON objects are put on
the command line. The selected settings have primitive TOML-compatible values.
The pinned dependency's license remains in the deployment.

On ACP upgrades, recheck whether upstream applies these settings before process
initialization. Remove the patch only after `test:review` passes with its invalid
inherited telemetry config fixture. That fixture fails at startup if an override
is missing; session-only configuration is insufficient. Also run the board routes
against a `pnpm deploy --prod --config.node-linker=hoisted` runtime to check that
packaging includes the patch. This does not test OpenAI server-side processing or
all possible network traffic.

The relay Docker build context also includes `patches/*.patch`, since it reads
the shared workspace and frozen lockfile. Its minimal build inputs were checked
with `pnpm deploy` on Windows; a Docker image build was not run locally.
