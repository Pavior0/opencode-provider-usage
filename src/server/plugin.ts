import { define } from "@opencode/plugin/effect/plugin"
import { Cache, Effect, Schema } from "effect"
import { UsageRpc, type ProviderId, type Usage } from "../rpc.js"
import { readAntigravityUsage } from "./antigravity.js"
import { readCodexUsage } from "./codex.js"
import { readOpenAIUsage } from "./openai.js"
import { pathDirectory, readPathOverride } from "./path-preferences.js"

const cliOptions = Schema.Struct({
  path: Schema.optionalKey(Schema.String),
  enabled: Schema.optionalKey(Schema.Boolean),
})
const optionsSchema = Schema.Struct({
  codex: Schema.optionalKey(cliOptions),
  antigravity: Schema.optionalKey(cliOptions),
  codexPath: Schema.optionalKey(Schema.String),
  agyPath: Schema.optionalKey(Schema.String),
  openaiEnabled: Schema.optionalKey(Schema.Boolean),
  antigravityEnabled: Schema.optionalKey(Schema.Boolean),
})
const providers: readonly ProviderId[] = ["openai", "antigravity-acp"]

export const Plugin = define({
  id: "opencode-provider-usage",
  effect: Effect.fn("ProviderUsagePlugin")(function* (ctx) {
    const options = Schema.decodeUnknownSync(optionsSchema)(ctx.options)
    const paths = {
      openai: options.codex?.path?.trim() || options.codexPath?.trim() || process.env.CODEX_BIN,
      "antigravity-acp":
        options.antigravity?.path?.trim() || options.agyPath?.trim() || process.env.AGY_BIN,
    }
    const allowed = {
      openai: (options.codex?.enabled ?? options.openaiEnabled) !== false,
      "antigravity-acp": (options.antigravity?.enabled ?? options.antigravityEnabled) !== false,
    }
    const key = (provider: ProviderId) => `enabled:${provider}`
    const codex = yield* Cache.make({
      capacity: 4,
      timeToLive: "30 seconds",
      lookup: (path: string) => readCodexUsage(ctx.location.directory, path || undefined),
    })
    const agy = yield* Cache.make({
      capacity: 4,
      timeToLive: "30 seconds",
      lookup: (path: string) => readAntigravityUsage(ctx.location.directory, path || undefined),
    })

    const readUsage = (
      provider: ProviderId,
      picker: boolean,
      executable?: string,
    ): Effect.Effect<Usage> => {
      if (provider === "antigravity-acp") {
        const method = process.env.ANTIGRAVITY_ACP_AUTH_METHOD?.trim()
        const apiUsage =
          method === "agent-platform" ||
          method === "gemini-api-key" ||
          (!method && Boolean(process.env.GEMINI_API_KEY?.trim()))
        if (picker && apiUsage) return Effect.succeed({ windows: [] })
        return Cache.get(agy, executable || "").pipe(
          Effect.map((usage) => ({ ...usage, source: "agy" })),
        )
      }
      const cli = picker ? Effect.succeed({ windows: [] }) : Cache.get(codex, executable || "")
      if (executable) return cli
      return readOpenAIUsage(ctx).pipe(
        Effect.flatMap((usage) => (usage ? Effect.succeed(usage) : cli)),
      )
    }

    const enabled = (provider: ProviderId) =>
      Effect.map(ctx.storage.get(key(provider)), (value) => allowed[provider] && value !== false)

    yield* ctx.rpc
      .register(UsageRpc, {
        openai: () =>
          Effect.gen(function* () {
            if (!(yield* enabled("openai"))) return { windows: [] }
            const override = yield* readPathOverride("openai")
            return yield* readUsage("openai", true, override ?? paths.openai)
          }),
        read: (input) =>
          Effect.gen(function* () {
            const selection = providers.filter(
              (provider) => !input.providers || input.providers.includes(provider),
            )
            const reports = yield* Effect.forEach(
              selection,
              (provider) =>
                Effect.gen(function* () {
                  const configurable = allowed[provider]
                  const active = yield* enabled(provider)
                  const pathOverride = yield* readPathOverride(provider)
                  const executable = pathOverride ?? paths[provider]
                  const usage = active
                    ? yield* readUsage(provider, input.picker === true, executable)
                    : { windows: [] }
                  return {
                    ...usage,
                    provider,
                    enabled: active,
                    configurable,
                    ...(executable ? { executable } : {}),
                    ...(pathOverride ? { pathOverride } : {}),
                  }
                }),
              { concurrency: "unbounded" },
            )
            return { reports, ...(input.picker ? {} : { pathDirectory }) }
          }),
        setEnabled: ({ provider, enabled }) =>
          Effect.gen(function* () {
            if (!allowed[provider]) return { enabled: false }
            yield* ctx.storage.set(key(provider), enabled)
            return { enabled }
          }),
      })
      .pipe(Effect.orDie)
  }),
})
