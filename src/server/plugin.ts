import { define } from "@opencode/plugin/effect/plugin"
import { Effect } from "effect"
import { UsageRpc } from "../rpc.js"
import { readOpenAIUsage } from "./openai.js"

export const Plugin = define({
  id: "opencode-provider-usage",
  effect: Effect.fn("ProviderUsagePlugin")(function* (ctx) {
    yield* ctx.rpc
      .register(UsageRpc, {
        openai: () => readOpenAIUsage(ctx),
      })
      .pipe(Effect.orDie)
  }),
})
