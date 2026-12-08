import { execFile } from "node:child_process"
import { promisify } from "node:util"
import { Effect, Schema } from "effect"
import type { Usage } from "../rpc.js"
import { findExecutable } from "./executable.js"

const exec = promisify(execFile)
const decodeStatus = Schema.decodeUnknownEffect(
  Schema.fromJsonString(Schema.Struct({ logged_in: Schema.Boolean })),
)
const creditAmount = Schema.optionalKey(Schema.Finite)
const creditBucket = Schema.Struct({ used: creditAmount, total: creditAmount })
const quota = Schema.Struct({
  userQuota: Schema.optionalKey(Schema.NullOr(creditBucket)),
  addOnQuota: Schema.optionalKey(Schema.NullOr(creditBucket)),
  orgResourcePackage: Schema.optionalKey(
    Schema.NullOr(
      Schema.Struct({
        used: creditAmount,
        cap: creditAmount,
        available: Schema.optionalKey(Schema.Boolean),
      }),
    ),
  ),
})
const decodeQuota = Schema.decodeUnknownEffect(Schema.NullOr(quota))
const signInMessage = "Sign in to Qoder CLI on the OpenCode server to see your quota."
const unavailableMessage = "Could not read Qoder usage. Try again."

function creditWindows(usage: typeof quota.Type): Usage["windows"] {
  const org = usage.orgResourcePackage
  const buckets = [
    ["Plan Credits", usage.userQuota?.used, usage.userQuota?.total],
    ["Add-on Credits", usage.addOnQuota?.used, usage.addOnQuota?.total],
    ["Org Resource Package", org?.used, org?.available === false ? undefined : org?.cap],
  ] as const
  return buckets.flatMap(([label, used, total]) => {
    if (used === undefined || total === undefined || used < 0 || total <= 0) return []
    return [{ label, usedPercent: (Math.min(used, total) / total) * 100, credits: { used, total } }]
  })
}

const readQuota = Effect.fn("QoderUsage.quota")(function* (binary: string) {
  const status = yield* Effect.tryPromise((signal) =>
    exec(binary, ["status", "-o", "json"], { signal, maxBuffer: 16 * 1024, windowsHide: true }),
  ).pipe(
    Effect.flatMap(({ stdout }) => decodeStatus(stdout)),
    Effect.mapError(() => "Could not check Qoder CLI sign-in status."),
    Effect.timeoutOrElse({
      duration: "5 seconds",
      orElse: () => Effect.fail("Checking Qoder CLI sign-in timed out."),
    }),
  )
  if (!status.logged_in) return yield* Effect.fail(signInMessage)

  return yield* Effect.acquireUseRelease(
    Effect.tryPromise({
      try: async () => {
        const { startDaemon, qodercliAuth, accessTokenFromEnv, DEFAULT_ACCESS_TOKEN_ENV_VAR } =
          await import("@qoder-ai/qoder-agent-sdk")
        const auth = process.env[DEFAULT_ACCESS_TOKEN_ENV_VAR]?.trim()
          ? accessTokenFromEnv()
          : qodercliAuth()
        return startDaemon({
          pathToQoderCLIExecutable: binary,
          launchMode: "process",
          initializeTimeoutMs: 7_000,
          auth,
        })
      },
      catch: () => "Could not start the Qoder SDK. Check that Qoder CLI is up to date.",
    }),
    (daemon) =>
      Effect.tryPromise({ try: () => daemon.auth(), catch: () => unavailableMessage }).pipe(
        Effect.flatMap((authenticated) =>
          authenticated
            ? Effect.tryPromise({
                try: () => daemon.getUsageInfo(),
                catch: () => unavailableMessage,
              }).pipe(
                Effect.flatMap((usage) =>
                  decodeQuota(usage).pipe(
                    Effect.mapError(() => "Qoder returned an unrecognized quota response."),
                  ),
                ),
              )
            : Effect.fail(signInMessage),
        ),
        Effect.timeoutOrElse({
          duration: "12 seconds",
          orElse: () => Effect.fail("The Qoder usage query timed out. Try again."),
        }),
      ),
    (daemon) => Effect.tryPromise(() => daemon.stop()).pipe(Effect.ignore),
  )
})

export const readQoderUsage = Effect.fn("QoderUsage.read")(function* (path?: string) {
  const source = "qodercli" as const
  const binary = findExecutable("qodercli", path)
  if (!binary)
    return {
      source,
      windows: [],
      message: path
        ? "The configured Qoder executable was not found."
        : "Install Qoder CLI on the OpenCode server and sign in.",
    }

  return yield* readQuota(binary).pipe(
    Effect.map((usage): Usage => {
      if (!usage) return { source, windows: [], message: unavailableMessage }
      const windows = creditWindows(usage)
      return windows.length
        ? { source, windows }
        : { source, windows, message: "Qoder did not report any usable credit limits." }
    }),
    Effect.catch((message): Effect.Effect<Usage> =>
      Effect.succeed({ source, windows: [], message }),
    ),
  )
})
