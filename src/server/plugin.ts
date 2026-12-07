import { define } from "@opencode/plugin/effect/plugin"
import { Effect, Schema } from "effect"
import { UsageRpc, type ProviderId, type Usage } from "../rpc.js"
import { readAntigravityUsage } from "./antigravity.js"
import { readCodexUsage } from "./codex.js"
import { readOpenAIUsage } from "./openai.js"

const optionsSchema = Schema.Struct({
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
    const codexPath = options.codexPath?.trim() || process.env.CODEX_BIN
    const agyPath = options.agyPath?.trim() || process.env.AGY_BIN
    const allowed = {
      openai: options.openaiEnabled !== false,
      "antigravity-acp": options.antigravityEnabled !== false,
    }
    const paths = { openai: codexPath, "antigravity-acp": agyPath }
    const key = (provider: ProviderId) => `enabled:${provider}`
    const codex = yield* Effect.cachedWithTTL(
      readCodexUsage(ctx.location.directory, codexPath),
      "30 seconds",
    )
    const agy = yield* Effect.cachedWithTTL(
      readAntigravityUsage(ctx.location.directory, agyPath),
      "30 seconds",
    )

    const readUsage = (provider: ProviderId, picker: boolean): Effect.Effect<Usage> => {
      if (provider === "antigravity-acp") {
        const method = process.env.ANTIGRAVITY_ACP_AUTH_METHOD?.trim()
        const apiUsage =
          method === "agent-platform" ||
          method === "gemini-api-key" ||
          (!method && Boolean(process.env.GEMINI_API_KEY?.trim()))
        if (picker && apiUsage) return Effect.succeed({ windows: [] })
        return agy.pipe(Effect.map((usage) => ({ ...usage, source: "agy" })))
      }
      const cli = picker ? Effect.succeed({ windows: [] }) : codex
      if (codexPath) return cli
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
            return (yield* enabled("openai")) ? yield* readUsage("openai", true) : { windows: [] }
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
                  const usage = active
                    ? yield* readUsage(provider, input.picker === true)
                    : { windows: [] }
                  const executable = paths[provider]
                  return {
                    ...usage,
                    provider,
                    enabled: active,
                    configurable,
                    ...(executable ? { executable } : {}),
                  }
                }),
              { concurrency: "unbounded" },
            )
            return { reports }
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
