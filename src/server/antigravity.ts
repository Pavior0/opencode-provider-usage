import { execFile } from "node:child_process"
import { Effect, Schema } from "effect"
import type { Usage } from "../rpc.js"
import { findExecutable } from "./executable.js"

const bucket = Schema.Struct({
  id: Schema.String,
  name: Schema.optional(Schema.String),
  window: Schema.optional(Schema.String),
  remaining_fraction: Schema.optional(Schema.Finite),
  reset_time: Schema.optional(Schema.String),
})
const output = Schema.Struct({
  status: Schema.Literal("SUCCESS"),
  command: Schema.Struct({
    name: Schema.Literal("usage"),
    data: Schema.Struct({
      groups: Schema.Array(
        Schema.Struct({
          name: Schema.optional(Schema.String),
          buckets: Schema.optional(Schema.Array(bucket)),
        }),
      ),
    }),
  }),
})
const decodeOutput = Schema.decodeUnknownEffect(Schema.fromJsonString(output))

function usageWindows(payload: typeof output.Type): Usage["windows"] {
  return payload.command.data.groups.flatMap((group) =>
    (group.buckets ?? []).flatMap((quota) => {
      if (quota.remaining_fraction === undefined) return []
      const timestamp = Date.parse(quota.reset_time ?? "")
      const family = quota.id.startsWith("gemini-")
        ? "gemini"
        : quota.id.startsWith("3p-")
          ? "third-party"
          : undefined
      const period =
        quota.window === "5h"
          ? "5-hour"
          : quota.window === "weekly"
            ? "Weekly"
            : quota.name || "Quota"
      return [
        {
          label: period,
          group: group.name || "Antigravity",
          usedPercent: Math.min(100, Math.max(0, (1 - quota.remaining_fraction) * 100)),
          ...(timestamp > 0 ? { resetsAt: timestamp } : {}),
          ...(family ? { family } : {}),
        },
      ]
    }),
  )
}

export const readAntigravityUsage = Effect.fn("AntigravityUsage.read")(
  function* (cwd: string, path?: string) {
    const binary = findExecutable("agy", path || process.env.AGY_BIN)
    if (!binary)
      return {
        windows: [],
        message: path
          ? "The configured Antigravity executable was not found."
          : "Install Antigravity CLI on the OpenCode server and sign in.",
      }

    const result = yield* Effect.callback<{ stdout: string } | { message: string }, never>(
      (resume, signal) => {
        const env = Object.fromEntries(
          Object.entries(process.env).filter(
            ([key]) =>
              !["GEMINI_API_KEY", "GOOGLE_API_KEY", "GOOGLE_APPLICATION_CREDENTIALS"].includes(
                key.toUpperCase(),
              ),
          ),
        )
        const child = execFile(
          binary,
          ["usage", "--json"],
          {
            cwd,
            env,
            signal,
            timeout: 30_000,
            maxBuffer: 256 * 1024,
            windowsHide: true,
          },
          (error, stdout, stderr) => {
            if (!error) return resume(Effect.succeed({ stdout }))
            const message = /please sign in/i.test(stderr)
              ? "Sign in to the Antigravity CLI to see your quota."
              : /unexpected argument.*usage|unknown command.*usage/i.test(stderr)
                ? "Update Antigravity CLI to 1.5.22 or later to see quota."
                : error.code === "ENOENT"
                  ? "Antigravity CLI was not found on the OpenCode server."
                  : "Could not read Antigravity quota. Try again."
            resume(Effect.succeed({ message }))
          },
        )
        child.stdin?.end()
      },
    )
    if ("message" in result) return { windows: [], message: result.message }
    const windows = usageWindows(yield* decodeOutput(result.stdout.trim()))
    return windows.length
      ? { windows }
      : { windows, message: "Antigravity did not report any usable quota windows." }
  },
  (effect) =>
    effect.pipe(
      Effect.orElseSucceed(() => ({
        windows: [],
        message: "Antigravity returned an unrecognized quota response.",
      })),
    ),
)
