import { Provider } from "@opencode/plugin/effect"
import type { Context } from "@opencode/plugin/effect/plugin"
import { Effect, Schema } from "effect"

const codexOrigin = "https://chatgpt.com/backend-api"
const window = Schema.Struct({
  used_percent: Schema.Finite,
  limit_window_seconds: Schema.optional(Schema.Finite),
  reset_at: Schema.optional(Schema.Finite),
})
const usage = Schema.Struct({
  plan_type: Schema.optional(Schema.String),
  rate_limit: Schema.optional(
    Schema.NullOr(
      Schema.Struct({
        primary_window: Schema.optional(Schema.NullOr(window)),
        secondary_window: Schema.optional(Schema.NullOr(window)),
      }),
    ),
  ),
  spend_control: Schema.optional(
    Schema.NullOr(
      Schema.Struct({
        individual_limit: Schema.optional(
          Schema.NullOr(
            Schema.Struct({
              remaining_percent: Schema.Finite,
              reset_at: Schema.optional(Schema.Finite),
            }),
          ),
        ),
      }),
    ),
  ),
})
const decodeUsage = Schema.decodeUnknownEffect(usage)

function quotaWindow(label: string, percent: number, resetAt?: number) {
  return {
    label,
    usedPercent: Math.min(100, Math.max(0, percent)),
    ...(resetAt && resetAt > 0 ? { resetsAt: resetAt * 1000 } : {}),
  }
}

export function openAIWindows(data: typeof usage.Type) {
  const monthlyPlan = data.plan_type === "free" || data.plan_type === "go"
  const primary = data.rate_limit?.primary_window
  const secondary = data.rate_limit?.secondary_window
  const individual = data.spend_control?.individual_limit
  function allowance(entry: typeof window.Type, defaultSeconds: number) {
    const seconds = entry.limit_window_seconds || defaultSeconds
    const label =
      seconds >= 2592000
        ? "Monthly"
        : seconds >= 604800
          ? "Weekly"
          : seconds === 18000
            ? "5-hour"
            : `${Math.round(seconds / 60)}-minute`
    return quotaWindow(label, entry.used_percent, entry.reset_at)
  }
  return [
    ...(primary ? [allowance(primary, monthlyPlan ? 2592000 : 18000)] : []),
    ...(secondary ? [allowance(secondary, 604800)] : []),
    ...(individual
      ? [
          quotaWindow(
            "Monthly individual limit",
            100 - individual.remaining_percent,
            individual.reset_at,
          ),
        ]
      : []),
  ]
}

export const readOpenAIUsage = Effect.fn("ProviderUsage.openAI")(
  function* (ctx: Context) {
    const unsupported = {
      windows: [],
      message:
        "Connect OpenAI using a Codex browser or device-code login to view its subscription quota.",
    }
    const connection = yield* ctx.integration.connection.active("openai")
    if (connection?.type !== "credential") return unsupported
    const credential = yield* ctx.integration.connection.resolve(connection)
    if (credential?.type !== "oauth") return unsupported
    if (credential.methodID === "chatgpt-token-sharing") {
      return {
        windows: [],
        message: "Sign in with ChatGPT uses a separate quota. See ChatGPT Settings → Usage.",
      }
    }
    if (credential.methodID !== "chatgpt-browser" && credential.methodID !== "chatgpt-headless")
      return unsupported

    const provider = yield* ctx.provider.get({
      providerID: Provider.ID.make("openai"),
    })
    const baseURL = provider?.data.settings?.baseURL
    if (baseURL !== `${codexOrigin}/codex` && baseURL !== `${codexOrigin}/codex/`) {
      return {
        windows: [],
        message: "The active OpenAI provider does not use the native Codex endpoint.",
      }
    }

    const account = credential.metadata?.accountID
    const payload = yield* Effect.tryPromise(async (signal) => {
      const headers = new Headers({
        Authorization: `Bearer ${credential.access}`,
        Accept: "application/json",
      })
      if (typeof account === "string" && account) headers.set("ChatGPT-Account-ID", account)
      const response = await fetch(`${codexOrigin}/wham/usage`, {
        headers,
        signal,
        redirect: "error",
      })
      if (!response.ok) throw new Error("Quota request failed")
      return response.json() as Promise<unknown>
    })
    const windows = openAIWindows(yield* decodeUsage(payload))
    return windows.length
      ? { windows }
      : {
          windows,
          message: "OpenAI did not report quota windows for this account.",
        }
  },
  (effect) =>
    effect.pipe(
      Effect.timeout("15 seconds"),
      Effect.orElseSucceed(() => ({
        windows: [],
        message: "Could not read OpenAI quota. Try again.",
      })),
    ),
)
