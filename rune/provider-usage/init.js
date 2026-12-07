const plugin = require("@opencode/plugin")
const view = require("./view")
const ui = require("@opencode/ui")

module.exports = plugin.defineWindow((ctx) => {
  const composer = ctx.GetService("Composer")
  const models = ctx.GetService("Models")
  const sessions = ctx.GetService("Sessions")
  const server = ctx.GetService("Server")
  const servers = ctx.GetService("Servers")
  const layout = ctx.GetService("Layout")
  const system = ctx.GetService("System")
  const changed = ctx.CreateSignal()
  let state = { phase: "idle" }
  let pickerRead = null

  function scope() {
    const directory = composer.Directory() || undefined
    const active = servers.Current() || undefined
    return { key: JSON.stringify([active, directory]), directory, server: active, timeout: 40 }
  }

  async function rpc(location, method, input) {
    const response = await server.RpcAsync("provider-usage", method, input, location)
    const output = response.json?.output ?? response.json?.data?.output
    if (!response.ok || !output) throw new Error("Provider usage is unavailable on this server.")
    return output
  }

  function set(next) {
    state = next
    changed.Fire()
  }

  function refresh(provider, enabled) {
    const location = scope()
    if (state.key === location.key && (state.phase === "loading" || state.phase === "saving"))
      return
    const request = {
      phase: provider ? "saving" : "loading",
      key: location.key,
      reports: state.key === location.key ? state.reports : undefined,
    }
    set(request)
    task.spawn(async () => {
      let reports = request.reports
      try {
        if (provider) {
          const saved = await rpc(location, "setEnabled", { provider, enabled })
          reports = reports?.map((report) =>
            report.provider === provider
              ? { ...report, enabled: saved.enabled, windows: [] }
              : report,
          )
          if (scope().key === location.key) {
            pickerRead = null
            models.SetBadges([])
          }
        }
        const result = await rpc(location, "read", {})
        if (state === request && scope().key === location.key) {
          set({ phase: "ready", key: location.key, reports: result.reports })
        }
      } catch {
        if (state === request && scope().key === location.key) {
          set({
            phase: "failed",
            key: location.key,
            reports,
            message: "Could not read provider usage. Check the server plugin and try again.",
          })
        }
      }
    })
  }

  function modelBadges(reports) {
    return models.List().flatMap((model) => {
      const report = reports.find(
        (entry) => entry.provider === model.providerId && entry.source !== "codex",
      )
      if (!report) return []
      const id = model.modelId.toLowerCase()
      const family = id.startsWith("gemini-")
        ? "gemini"
        : /^(claude|gpt)-/.test(id)
          ? "third-party"
          : null
      const windows =
        report.provider === "antigravity-acp"
          ? report.windows.filter((window) => family && window.family === family)
          : report.windows
      if (!windows.length) return []
      const highest = Math.max(...windows.map((window) => window.usedPercent))
      return [
        {
          providerId: model.providerId,
          modelId: model.modelId,
          critical: highest >= 100,
          label: highest >= 100 ? "Limit reached" : Math.round(highest) + "% used",
        },
      ]
    })
  }

  function readPicker() {
    const location = scope()
    if (composer.Picker() !== "model" || !server.IsLive() || pickerRead?.key === location.key)
      return
    const providers = [...new Set(models.List().map((model) => model.providerId))].filter((id) =>
      Object.hasOwn(view.names, id),
    )
    if (!providers.length) return
    pickerRead = location
    task.spawn(async () => {
      try {
        const result = await rpc(location, "read", { providers, picker: true })
        if (pickerRead === location && scope().key === location.key)
          models.SetBadges(modelBadges(result.reports))
      } catch {
        if (pickerRead === location) models.SetBadges([])
      } finally {
        if (pickerRead === location) pickerRead = null
      }
    })
  }

  function routeChanged() {
    pickerRead = null
    models.SetBadges([])
    readPicker()
  }

  ctx.AddSettingsPage({
    id: "usage",
    title: "Provider usage",
    description: "Subscription limits and reset times.",
    entries: Object.entries(view.names).flatMap(([id, name]) => [
      { id: id + "-usage", title: name + " usage queries" },
      { id: id + "-path", title: name + " executable" },
    ]),
    render(v) {
      const key = scope().key
      const current = state.key === key ? state : { phase: "idle" }
      if (current.phase === "idle")
        task.defer(() => {
          if (state.key !== key) refresh()
        })
      return v.Memo("provider-usage", key + ":" + changed.Version(), () =>
        view.page(current, system.Now(), refresh),
      )
    },
    renderActions(v) {
      return v.Memo("provider-usage-actions", changed.Version(), () =>
        ui.button({
          key: "refresh",
          text: state.phase === "loading" || state.phase === "saving" ? "Refreshing…" : "Refresh",
          variant: "neutral",
          disabled: state.phase === "loading" || state.phase === "saving",
          onPress: () => refresh(),
        }),
      )
    },
  })

  ctx.AddCommand({
    id: "usage",
    title: "Provider usage",
    slash: { name: "provider-usage" },
    run: () => {
      layout.OpenSettings("usage")
      refresh()
    },
  })

  composer.PickerChanged.Connect((kind) => {
    if (kind !== "model") return
    models.SetBadges([])
    readPicker()
  })
  models.Changed.Connect(readPicker)
  sessions.RoutedChanged.Connect(routeChanged)
  server.Connected.Connect(routeChanged)
})
