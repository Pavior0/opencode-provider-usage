import { Provider } from "@opencode/plugin/effect"
import { define } from "@opencode/plugin/effect/plugin"
import { Cache, Effect, Schema } from "effect"
import { UsageRpc, type OpenAISource, type ProviderId, type Usage } from "../rpc.js"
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
const goProvider = Provider.ID.make("opencode-go")

function loadUsage<A extends Usage | undefined>(
  load: () => Promise<Effect.Effect<A>>,
): Effect.Effect<A | Usage> {
  return Effect.tryPromise(load).pipe(
    Effect.flatten,
    Effect.orElseSucceed(() => ({ windows: [], message: "Could not load the usage reader." })),
  )
}

export const Plugin = define({
  id: "opencode-provider-usage",
  effect: Effect.fn("ProviderUsagePlugin")(function* (ctx) {
    const options = Schema.decodeUnknownSync(optionsSchema)(ctx.options)
    const qoderProviderId = Provider.ID.make(options.qoder?.providerId?.trim() || "qoder")
    const modelProviders = {
      openai: Provider.ID.make("openai"),
      "antigravity-acp": Provider.ID.make("antigravity-acp"),
      qoder: qoderProviderId,
    }
    const availableProviders = ctx.provider.list().pipe(
      Effect.map(({ data }) => new Set(data.map((provider) => provider.id))),
      Effect.orElseSucceed(() => new Set<Provider.ID>()),
    )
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
      lookup: (path: string) =>
        loadUsage(async () =>
          (await import("./codex.js")).readCodexUsage(ctx.location.directory, path || undefined),
        ),
    })
    const agy = yield* Cache.make({
      capacity: 4,
      timeToLive: "30 seconds",
      lookup: (path: string) =>
        loadUsage(async () =>
          (await import("./antigravity.js")).readAntigravityUsage(
            ctx.location.directory,
            path || undefined,
          ),
        ),
    })
    const qoder = yield* Cache.make({
      capacity: 4,
      timeToLive: "30 seconds",
      lookup: (path: string) =>
        loadUsage(async () => (await import("./qoder.js")).readQoderUsage(path || undefined)),
    })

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
      return loadUsage(async () => (await import("./openai.js")).readOpenAIUsage(ctx)).pipe(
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
        list: () =>
          Effect.map(availableProviders, (available) => ({
            providers: providers.filter((provider) => available.has(modelProviders[provider])),
            go: available.has(goProvider),
          })),
        openai: () =>
          Effect.gen(function* () {
            if (!(yield* availableProviders).has(modelProviders.openai)) return { windows: [] }
            if (!(yield* enabled("openai"))) return { windows: [] }
            const source = yield* getOpenAISource
            return yield* readUsage("openai", true, undefined, false, source)
          }),
        read: (input) =>
          Effect.gen(function* () {
            const available = yield* availableProviders
            const selection = providers.filter(
              (provider) =>
                available.has(modelProviders[provider]) &&
                (!input.providers || input.providers.includes(provider)) &&
                (!input.modelProviders || input.modelProviders.includes(modelProviders[provider])),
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
            if (!(yield* availableProviders).has(modelProviders[provider]))
              return { enabled: false }
            yield* ctx.storage.set(key(provider), enabled)
            return { enabled }
          }),
        setOpenAISource: ({ source }) =>
          Effect.as(ctx.storage.set(openaiSourceKey, source), { source }),
      })
      .pipe(Effect.orDie)
  }),
})
