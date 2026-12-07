const plugin = require("@opencode/plugin")
const view = require("./view")
const paths = require("./path")
const ui = require("@opencode/ui")

module.exports = plugin.defineWindow((ctx) => {
  const composer = ctx.GetService("Composer")
  const models = ctx.GetService("Models")
  const sessions = ctx.GetService("Sessions")
  const server = ctx.GetService("Server")
  const servers = ctx.GetService("Servers")
  const layout = ctx.GetService("Layout")
  const dialog = ctx.GetService("Dialog")
  const process = ctx.GetService("Process")
  const app = ctx.GetService("App")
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

  async function readGo(location) {
    try {
      // Rune's built-in Usage dialog reads the active Console workspace through this endpoint.
      const query = location.directory
        ? "?location%5Bdirectory%5D=" + server.EncodeUri(location.directory)
        : ""
      const response = await server.RequestAsync(
        "GET",
        "/api/experimental/usage/limits" + query,
        null,
        { server: location.server, timeout: 15 },
      )
      if (!response.ok) return { message: "Could not read OpenCode Go usage." }
      const info = response.json?.data ?? response.json
      if (!info?.workspace) {
        return { message: "Connect OpenCode Console to view Go usage." }
      }
      if (!info.go) return { message: "This OpenCode workspace has no Go allowance." }
      const windows = [
        ["5-hour", info.go.rolling],
        ["Weekly", info.go.weekly],
        ["Monthly", info.go.monthly],
      ].flatMap(([label, window]) =>
        Number.isFinite(window?.percent)
          ? [
              {
                label,
                usedPercent: Math.max(0, Math.min(100, window.percent)),
                resetsAt: window.resetsAt,
                limited: window.limited,
              },
            ]
          : [],
      )
      return windows.length ? { windows } : { message: "Could not read OpenCode Go usage." }
    } catch {
      return { message: "Could not read OpenCode Go usage." }
    }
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
      pathDirectory: state.key === location.key ? state.pathDirectory : undefined,
      go: state.key === location.key ? state.go : undefined,
    }
    set(request)
    task.spawn(async () => {
      let reports = request.reports
      let go = request.go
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
        const [result, nextGo] = await Promise.all([
          rpc(location, "read", {}).catch(() => undefined),
          provider && go ? go : readGo(location),
        ])
        go = nextGo
        if (!result) throw new Error("Could not read provider usage.")
        if (state === request && scope().key === location.key) {
          set({
            phase: "ready",
            key: location.key,
            reports: result.reports,
            pathDirectory: result.pathDirectory,
            go,
          })
        }
      } catch {
        if (state === request && scope().key === location.key) {
          set({
            phase: "failed",
            key: location.key,
            reports,
            pathDirectory: request.pathDirectory,
            go,
            message: "Could not read provider usage. Check the server plugin and try again.",
          })
        }
      }
    })
  }

  function editPath(report) {
    const location = scope()
    const directory = state.pathDirectory
    if (state.phase !== "ready" || !directory || !servers.Endpoint(location.server)?.sameMachine)
      return
    task.spawn(async () => {
      const input = await dialog.PromptAsync({
        title: report.provider === "openai" ? "Codex executable" : "Antigravity executable",
        body: "Enter an absolute path. Leave blank to use the server default.",
        confirmLabel: "Save",
        placeholder: report.executable || "Automatic",
        initial: report.pathOverride || "",
      })
      if (input == null || scope().key !== location.key) return
      const result = await paths.save(
        process,
        app.CliCommand(),
        report.provider,
        directory,
        input.trim(),
      )
      if (result.error) {
        await dialog.AlertAsync({ title: "Could not change executable", body: result.error })
        return
      }
      if (scope().key !== location.key) return
      pickerRead = null
      models.SetBadges([])
      refresh()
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
      const local = app.Platform !== "web" && servers.Endpoint()?.sameMachine === true
      return v.Memo("provider-usage", key + ":" + changed.Version() + ":" + local, () =>
        view.page(current, system.Now(), refresh, local ? editPath : undefined),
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
