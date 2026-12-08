import { Plugin } from "@opencode/plugin/tui"
import { UsageRpc, type ProviderId } from "./rpc.js"

const names = { openai: "OpenAI", "antigravity-acp": "Antigravity", qoder: "Qoder" }
const sources = {
  opencode: "ChatGPT account",
  codex: "Codex CLI",
  agy: "Antigravity CLI",
  qodercli: "Qoder CLI",
}

export default Plugin.define({
  id: "opencode-provider-usage",
  setup(ctx) {
    const rpc = ctx.client.rpc(UsageRpc)
    function scope() {
      const route = ctx.ui.router.current()
      const location =
        route.type === "session" ? ctx.data.session.get(route.sessionID)?.location : ctx.location
      return {
        location: location || ctx.data.location.default(),
        signal: AbortSignal.timeout(40_000),
      }
    }

    ctx.keymap.layer(() => ({
      mode: "global",
      commands: [
        {
          id: "provider-usage.view",
          title: "Provider usage",
          palette: true,
          slash: { name: "provider-usage" },
          run: async () => {
            try {
              const { reports } = await rpc.read({}, scope())
              const message = reports
                .map((report) => {
                  const header =
                    names[report.provider] + (report.source ? ` · ${sources[report.source]}` : "")
                  const details = report.windows.map((window) => {
                    const filled = Math.round(window.usedPercent / 10)
                    const bar = "■".repeat(filled) + "·".repeat(10 - filled)
                    const label = window.group ? `${window.group} · ${window.label}` : window.label
                    const reset = window.resetsAt
                      ? ` · resets ${new Date(window.resetsAt).toLocaleString()}`
                      : ""
                    const percent = `${Math.round(window.usedPercent)}% used`
                    const usage = window.credits
                      ? `${window.credits.used.toLocaleString()} / ${window.credits.total.toLocaleString()} Credits (${percent})`
                      : percent
                    return `${label}\n${bar}  ${usage}${reset}`
                  })
                  return [
                    header,
                    ...(details.length
                      ? details
                      : [
                          report.enabled
                            ? report.message || "Quota unavailable"
                            : "Usage queries off",
                        ]),
                  ].join("\n")
                })
                .join("\n\n")
              await ctx.ui.dialog.alert({
                title: "Provider usage",
                message: message || "No supported providers are available.",
              })
            } catch {
              await ctx.ui.dialog.alert({
                title: "Provider usage",
                message: "Could not read usage from the OpenCode server.",
              })
            }
          },
        },
        {
          id: "provider-usage.configure",
          title: "Provider usage: Enable or disable queries",
          palette: true,
          run: async () => {
            const location = scope()
            const catalog = await rpc.list({}, location).catch(() => undefined)
            if (!catalog?.providers.length) {
              await ctx.ui.dialog.alert({
                title: "Provider usage",
                message: catalog
                  ? "No supported providers are available."
                  : "Could not read providers from the OpenCode server.",
              })
              return
            }
            const provider = await ctx.ui.dialog.select<ProviderId>({
              title: "Provider usage",
              options: catalog.providers.map((provider) => ({
                title: names[provider],
                value: provider,
              })),
            })
            if (!provider) return
            const enabled = await ctx.ui.dialog.select<boolean>({
              title: names[provider],
              options: [
                { title: "Enable usage queries", value: true },
                { title: "Disable usage queries", value: false },
              ],
            })
            if (enabled === undefined) return
            try {
              const saved = await rpc.setEnabled(
                { provider, enabled },
                {
                  ...location,
                  signal: AbortSignal.timeout(40_000),
                },
              )
              await ctx.ui.dialog.alert({
                title: names[provider],
                message:
                  enabled && !saved.enabled
                    ? "Queries are disabled in server configuration."
                    : saved.enabled
                      ? "Usage queries enabled."
                      : "Usage queries disabled.",
              })
            } catch {
              await ctx.ui.dialog.alert({
                title: names[provider],
                message: "Could not save the preference on the server.",
              })
            }
          },
        },
      ],
    }))
  },
})
