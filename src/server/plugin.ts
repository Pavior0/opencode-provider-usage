import { Provider } from "@opencode/plugin/effect"
import { define } from "@opencode/plugin/effect/plugin"
import { Cache, Effect, Schema } from "effect"
import { UsageRpc, type OpenAISource, type ProviderId, type Usage } from "../rpc.js"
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
  qoder: Schema.optionalKey(
    Schema.Struct({ ...cliOptions.fields, providerId: Schema.optionalKey(Schema.String) }),
  ),
  codexPath: Schema.optionalKey(Schema.String),
  agyPath: Schema.optionalKey(Schema.String),
  openaiEnabled: Schema.optionalKey(Schema.Boolean),
  antigravityEnabled: Schema.optionalKey(Schema.Boolean),
})
const providers: readonly ProviderId[] = ["openai", "antigravity-acp", "qoder"]

export const Plugin = define({
  id: "opencode-provider-usage",
  effect: Effect.fn("ProviderUsagePlugin")(function* (ctx) {
    const options = Schema.decodeUnknownSync(optionsSchema)(ctx.options)
    const qoderProviderId = Provider.ID.make(options.qoder?.providerId?.trim() || "qoder")
    const paths = {
      openai: options.codex?.path?.trim() || options.codexPath?.trim() || process.env.CODEX_BIN,
      "antigravity-acp":
        options.antigravity?.path?.trim() || options.agyPath?.trim() || process.env.AGY_BIN,
      qoder: options.qoder?.path?.trim() || process.env.QODER_BIN,
    }
    const allowed = {
      openai: (options.codex?.enabled ?? options.openaiEnabled) !== false,
      "antigravity-acp": (options.antigravity?.enabled ?? options.antigravityEnabled) !== false,
      qoder: options.qoder?.enabled !== false,
    }
    const key = (provider: ProviderId) => `enabled:${provider}`
    const openaiSourceKey = "openai:source"
    const getOpenAISource = Effect.map(ctx.storage.get(openaiSourceKey), (source): OpenAISource =>
      source === "chatgpt" || source === "codex" ? source : "auto",
    )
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
    const qoder = yield* Cache.make({
      capacity: 4,
      timeToLive: "30 seconds",
      lookup: (path: string) =>
        Effect.tryPromise(() => import("./qoder.js")).pipe(
          Effect.flatMap(({ readQoderUsage }) => readQoderUsage(path || undefined)),
          Effect.orElseSucceed(() => ({
            windows: [],
            message: "Could not load the Qoder usage reader.",
          })),
        ),
    })
    const hasQoderProvider = ctx.provider.get({ providerID: qoderProviderId }).pipe(
      Effect.map(({ data }) => data.activation !== "disabled"),
      Effect.orElseSucceed(() => false),
    )
    const configuredProviders = (selection: readonly ProviderId[]) =>
      selection.includes("qoder")
        ? Effect.map(hasQoderProvider, (configured) =>
            configured ? selection : selection.filter((provider) => provider !== "qoder"),
          )
        : Effect.succeed(selection)

    const readUsage = (
      provider: ProviderId,
      picker: boolean,
      executable?: string,
      fresh = false,
      source: OpenAISource = "auto",
    ): Effect.Effect<Usage> => {
      const read = fresh ? Cache.refresh : Cache.get
      if (provider === "qoder") return read(qoder, executable || "")
      if (provider === "antigravity-acp") {
        const method = process.env.ANTIGRAVITY_ACP_AUTH_METHOD?.trim()
        const apiUsage =
          method === "agent-platform" ||
          method === "gemini-api-key" ||
          (!method && Boolean(process.env.GEMINI_API_KEY?.trim()))
        if (picker && apiUsage) return Effect.succeed({ windows: [] })
        return read(agy, executable || "").pipe(
          Effect.map((usage) => ({ ...usage, source: "agy" })),
        )
      }
      const cli = picker ? Effect.succeed({ windows: [] }) : read(codex, executable || "")
      if (source === "codex") return cli
      return readOpenAIUsage(ctx).pipe(
        Effect.flatMap((usage) => {
          if (usage) return Effect.succeed(usage)
          if (source === "auto") return cli
          return Effect.succeed({
            source: "opencode",
            windows: [],
            message: "Sign in to ChatGPT in OpenCode to read this account’s usage.",
          } satisfies Usage)
        }),
      )
    }

    const enabled = (provider: ProviderId) =>
      Effect.map(ctx.storage.get(key(provider)), (value) => allowed[provider] && value !== false)

    yield* ctx.rpc
      .register(UsageRpc, {
        list: () => Effect.map(configuredProviders(providers), (providers) => ({ providers })),
        openai: () =>
          Effect.gen(function* () {
            if (!(yield* enabled("openai"))) return { windows: [] }
            const source = yield* getOpenAISource
            return yield* readUsage("openai", true, undefined, false, source)
          }),
        read: (input) =>
          Effect.gen(function* () {
            const selection = yield* configuredProviders(
              providers.filter((provider) => {
                const modelProvider = provider === "qoder" ? qoderProviderId : provider
                return (
                  (!input.providers || input.providers.includes(provider)) &&
                  (!input.modelProviders || input.modelProviders.includes(modelProvider))
                )
              }),
            )
            const reports = yield* Effect.forEach(
              selection,
              (provider) =>
                Effect.gen(function* () {
                  const configurable = allowed[provider]
                  const active = yield* enabled(provider)
                  const pathOverride = yield* readPathOverride(provider)
                  const executable = pathOverride ?? paths[provider]
                  const source = provider === "openai" ? yield* getOpenAISource : undefined
                  const usage = active
                    ? yield* readUsage(
                        provider,
                        input.picker === true,
                        executable,
                        input.fresh,
                        source,
                      )
                    : { windows: [] }
                  return {
                    ...usage,
                    provider,
                    ...(provider === "qoder" ? { modelProviderId: qoderProviderId } : {}),
                    enabled: active,
                    configurable,
                    ...(executable ? { executable } : {}),
                    ...(pathOverride ? { pathOverride } : {}),
                    ...(source ? { openaiSource: source } : {}),
                  }
                }),
              { concurrency: "unbounded" },
            )
            return { reports, ...(input.picker ? {} : { pathDirectory }) }
          }),
        setEnabled: ({ provider, enabled }) =>
          Effect.gen(function* () {
            if (!allowed[provider]) return { enabled: false }
            if (provider === "qoder" && !(yield* hasQoderProvider)) return { enabled: false }
            yield* ctx.storage.set(key(provider), enabled)
            return { enabled }
          }),
        setOpenAISource: ({ source }) =>
          Effect.as(ctx.storage.set(openaiSourceKey, source), { source }),
      })
      .pipe(Effect.orDie)
  }),
})
