import { spawn } from "node:child_process"
import { createInterface } from "node:readline"
import { Effect, Schema } from "effect"
import type { Usage } from "../rpc.js"
import { findExecutable } from "./executable.js"

const account = Schema.Struct({
  account: Schema.NullOr(Schema.Struct({ type: Schema.String })),
  requiresOpenaiAuth: Schema.Boolean,
})
const config = Schema.Struct({
  config: Schema.Struct({
    model_provider: Schema.optional(Schema.NullOr(Schema.String)),
    openai_base_url: Schema.optional(Schema.NullOr(Schema.String)),
  }),
})
const window = Schema.Struct({
  usedPercent: Schema.Finite,
  windowDurationMins: Schema.optional(Schema.NullOr(Schema.Finite)),
  resetsAt: Schema.optional(Schema.NullOr(Schema.Finite)),
})
const limit = Schema.Struct({
  limitId: Schema.optional(Schema.NullOr(Schema.String)),
  planType: Schema.optional(Schema.NullOr(Schema.String)),
  primary: Schema.optional(Schema.NullOr(window)),
  secondary: Schema.optional(Schema.NullOr(window)),
  individualLimit: Schema.optional(
    Schema.NullOr(
      Schema.Struct({
        remainingPercent: Schema.Finite,
        resetsAt: Schema.Finite,
      }),
    ),
  ),
})
const rateLimits = Schema.Struct({
  rateLimits: limit,
  rateLimitsByLimitId: Schema.optional(
    Schema.NullOr(Schema.Struct({ codex: Schema.optional(limit) })),
  ),
})
const reply = Schema.Struct({
  id: Schema.optional(Schema.Number),
  result: Schema.optional(Schema.Unknown),
})
const decodeReply = Schema.decodeUnknownOption(Schema.fromJsonString(reply))
const decodeAccount = Schema.decodeUnknownSync(account)
const decodeConfig = Schema.decodeUnknownSync(config)
const decodeLimits = Schema.decodeUnknownSync(rateLimits)

function windows(response: typeof rateLimits.Type): Usage["windows"] {
  const main = response.rateLimitsByLimitId?.codex ?? response.rateLimits
  if (main.limitId && main.limitId !== "codex") return []
  const monthly = main.planType === "free" || main.planType === "go"
  const items = [
    [main.primary, monthly ? 43200 : 300],
    [main.secondary, 10080],
  ] as const
  const result = items.flatMap(([window, fallback]) => {
    if (!window) return []
    const minutes = window.windowDurationMins || fallback
    const label =
      minutes >= 43200
        ? "Monthly"
        : minutes >= 10080
          ? "Weekly"
          : minutes === 300
            ? "5-hour"
            : `${minutes}-minute`
    return [quotaWindow(label, window.usedPercent, window.resetsAt)]
  })
  if (main.individualLimit) {
    result.push(
      quotaWindow(
        "Monthly individual limit",
        100 - main.individualLimit.remainingPercent,
        main.individualLimit.resetsAt,
      ),
    )
  }
  return result
}

export function quotaWindow(label: string, percent: number, resetsAt?: number | null) {
  return {
    label,
    usedPercent: Math.min(100, Math.max(0, percent)),
    ...(resetsAt && resetsAt > 0 ? { resetsAt: resetsAt * 1000 } : {}),
  }
}

export const readCodexUsage = Effect.fn("ProviderUsage.codex")(
  function* (cwd: string, path?: string) {
    const binary = findExecutable("codex", path || process.env.CODEX_BIN)
    if (!binary) {
      return {
        source: "codex",
        windows: [],
        message: path
          ? "The configured Codex executable was not found."
          : "Install Codex and run codex login, or connect a Codex account in OpenCode.",
      } satisfies Usage
    }
    return yield* Effect.tryPromise(async (signal): Promise<Usage> => {
      const child = spawn(binary, ["app-server", "--listen", "stdio://"], {
        cwd,
        signal,
        windowsHide: true,
        stdio: ["pipe", "pipe", "ignore"],
      })
      const output = createInterface({ input: child.stdout, crlfDelay: Infinity })
      child.on("error", () => output.close())
      child.stdin.on("error", () => output.close())
      const lines = output[Symbol.asyncIterator]()
      let id = 0
      try {
        await request("initialize", {
          clientInfo: { name: "opencode_provider_usage", version: "0.1.0" },
        })
        child.stdin.write(JSON.stringify({ method: "initialized" }) + "\n")
        const auth = decodeAccount(await request("account/read", { refreshToken: false }))
        if (!auth.account)
          return {
            source: "codex",
            windows: [],
            message: "Sign in with codex login on the OpenCode server.",
          }
        if (auth.account.type !== "chatgpt" || !auth.requiresOpenaiAuth) {
          return {
            source: "codex",
            windows: [],
            message: "The Codex login does not have a ChatGPT subscription quota.",
          }
        }
        const route = decodeConfig(await request("config/read", { includeLayers: false })).config
        const base = route.openai_base_url ? URL.parse(route.openai_base_url) : null
        if (
          (route.model_provider && route.model_provider !== "openai") ||
          (route.openai_base_url &&
            !(
              base?.protocol === "https:" &&
              ["api.openai.com", "chatgpt.com"].includes(base.hostname)
            ))
        ) {
          return {
            source: "codex",
            windows: [],
            message: "Codex is configured to use a custom provider or gateway.",
          }
        }
        const quota = windows(decodeLimits(await request("account/rateLimits/read", null)))
        return {
          source: "codex",
          windows: quota,
          ...(quota.length
            ? {}
            : { message: "Codex did not report quota windows for this account." }),
        }
      } finally {
        output.close()
        child.stdin.end()
        child.kill()
      }

      async function request(method: string, params: object | null) {
        const requestId = ++id
        child.stdin.write(JSON.stringify({ id: requestId, method, params }) + "\n")
        while (!signal.aborted) {
          const line = await lines.next()
          if (line.done) break
          const response = decodeReply(line.value)
          if (response._tag === "Some" && response.value.id === requestId)
            return response.value.result
        }
        throw new Error("Codex stopped before replying")
      }
    })
  },
  (effect) =>
    effect.pipe(
      Effect.timeout("20 seconds"),
      Effect.orElseSucceed(() => ({
        source: "codex" as const,
        windows: [],
        message: "Could not read Codex quota. Check your CLI version and sign-in.",
      })),
    ),
)
