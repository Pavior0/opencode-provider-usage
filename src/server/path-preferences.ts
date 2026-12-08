import { readFile } from "node:fs/promises"
import { homedir } from "node:os"
import { isAbsolute, join, resolve } from "node:path"
import { Effect } from "effect"
import type { ProviderId } from "../rpc.js"

const fileNames = {
  openai: "codex.path",
  "antigravity-acp": "antigravity.path",
  qoder: "qoder.path",
}

export const pathDirectory = resolve(
  process.env.OPENCODE_CONFIG_DIR ||
    join(process.env.XDG_CONFIG_HOME || join(homedir(), ".config"), "opencode"),
  "provider-usage",
)

export function readPathOverride(provider: ProviderId) {
  return Effect.tryPromise(() => readFile(join(pathDirectory, fileNames[provider]), "utf8")).pipe(
    Effect.map((value) => {
      const path = value.trim()
      return isAbsolute(path) ? path : undefined
    }),
    Effect.orElseSucceed(() => undefined),
  )
}
