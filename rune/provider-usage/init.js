const plugin = require("@opencode/plugin")
const view = require("./view")
const paths = require("./path")
const ui = require("@opencode/ui")

const draftFreshForMs = 30_000
const builtInDraftProviders = ["openai", "antigravity-acp", "opencode-go"]

module.exports = plugin.defineWindow((ctx) => {
  const composer = ctx.GetService("Composer")
  const models = ctx.GetService("Models")
  const sessions = ctx.GetService("Sessions")
  const tabs = ctx.GetService("Tabs")
  const server = ctx.GetService("Server")
  const servers = ctx.GetService("Servers")
  const layout = ctx.GetService("Layout")
  const popover = ctx.GetService("Popover")
  const store = ctx.GetService("Store")
  const goEnabled = store.Value("show-go-usage", true)
  const showDraftUsage = store.Value("show-draft-usage", true)
  const collapsedSections = store.Value("collapsed-usage-sections", {})
  const quotaLayouts = store.Value("quota-layouts", {})
  const dialog = ctx.GetService("Dialog")
  const process = ctx.GetService("Process")
  const app = ctx.GetService("App")
  const system = ctx.GetService("System")
  const changed = ctx.CreateSignal()
  const draftChanged = ctx.CreateSignal()
  let state = { phase: "idle" }
  const draftCache = new Map()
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
    if (!response.ok) throw new Error("Could not read OpenCode Go usage.")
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
    if (!windows.length) throw new Error("Could not read OpenCode Go usage.")
    return { windows }
  }

  function set(next) {
    state = next
    changed.Fire()
  }

  function refresh(change) {
    const location = scope()
    if (state.key === location.key && (state.phase === "loading" || state.phase === "saving"))
      return
    let request = {
      phase: change ? "saving" : "loading",
      key: location.key,
      providers: state.key === location.key ? state.providers : undefined,
      reports: state.key === location.key ? state.reports : undefined,
      pathDirectory: state.key === location.key ? state.pathDirectory : undefined,
      go: state.key === location.key ? state.go : undefined,
    }
    set(request)
    task.spawn(async () => {
      let reports = request.reports
      let go = request.go
      const isCurrent = () => state === request && scope().key === location.key
      try {
        if (change) {
          const saved =
            change.type === "source"
              ? {
                  openaiSource: (await rpc(location, "setOpenAISource", { source: change.source }))
                    .source,
                }
              : await rpc(location, "setEnabled", {
                  provider: change.provider,
                  enabled: change.enabled,
                })
          reports = reports?.map((report) =>
            report.provider === change.provider
              ? { ...report, ...saved, source: undefined, message: undefined, windows: [] }
              : report,
          )
          invalidateDrafts(
            location.server || "local",
            change.provider === "qoder" ? undefined : change.provider,
          )
          if (scope().key === location.key) {
            pickerRead = null
            models.SetBadges([])
          }
        }
        const pendingGo = !goEnabled.Get()
          ? undefined
          : change && go
            ? go
            : readGo(location).catch(() => ({ message: "Could not read OpenCode Go usage." }))
        const catalog = await rpc(location, "list", {}).catch(() => undefined)
        if (!isCurrent()) return
        if (catalog) {
          reports = reports?.filter((report) => catalog.providers.includes(report.provider))
          request = { ...request, providers: catalog.providers, reports }
          set(request)
        }
        const [result, nextGo] = await Promise.all([
          rpc(location, "read", catalog ? { providers: catalog.providers } : {}).catch(
            () => undefined,
          ),
          pendingGo,
        ])
        go = nextGo
        if (!result) throw new Error("Could not read provider usage.")
        if (isCurrent()) {
          const layouts = quotaLayouts.Get()
          const layoutKey = location.key
          const nextLayout = { ...layouts[layoutKey] }
          for (const report of result.reports) {
            if (report.windows.length)
              nextLayout[report.provider] = view.quotaLayout(report.windows)
          }
          if (JSON.stringify(nextLayout) !== JSON.stringify(layouts[layoutKey]))
            quotaLayouts.Set({ ...layouts, [layoutKey]: nextLayout })
          set({
            phase: "ready",
            key: location.key,
            providers: result.reports.map((report) => report.provider),
            reports: result.reports,
            pathDirectory: result.pathDirectory,
            go,
          })
        }
      } catch {
        if (isCurrent()) {
          set({
            phase: "failed",
            key: location.key,
            providers: request.providers,
            reports,
            pathDirectory: request.pathDirectory,
            go,
            message: "Could not read provider usage. Check the server plugin and try again.",
          })
        }
      }
    })
  }

  async function selectOpenAISource(current) {
    const location = scope()
    const source = await dialog.SelectAsync({
      title: "OpenAI usage source",
      value: current,
      options: Object.entries(view.openaiSources).map(([value, label]) => ({ value, label })),
    })
    if (source && source !== current && scope().key === location.key)
      refresh({ type: "source", provider: "openai", source })
  }

  function editPath(report) {
    const location = scope()
    const directory = state.pathDirectory
    if (state.phase !== "ready" || !directory || !servers.Endpoint(location.server)?.sameMachine)
      return
    task.spawn(async () => {
      const input = await dialog.PromptAsync({
        title: view.executableTitles[report.provider],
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
      invalidateDrafts(
        location.server || "local",
        report.provider === "qoder" ? undefined : report.provider,
      )
      if (scope().key !== location.key) return
      pickerRead = null
      models.SetBadges([])
      refresh()
    })
  }

  function modelWindows(report, model) {
    if (report.provider !== "antigravity-acp") return report.windows
    const id = model.modelId.toLowerCase()
    const family = id.startsWith("gemini-")
      ? "gemini"
      : /^(claude|gpt)-/.test(id)
        ? "third-party"
        : null
    return family ? report.windows.filter((window) => window.family === family) : []
  }

  function modelBadges(reports) {
    return models.List().flatMap((model) => {
      const report = modelReport(reports, model.providerId)
      if (!report || report.source === "codex") return []
      const windows = modelWindows(report, model)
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

  function modelReport(reports, providerId) {
    const matching = reports.filter(
      (report) => (report.modelProviderId ?? report.provider) === providerId,
    )
    return matching.find((report) => report.provider === "qoder" && report.enabled) ?? matching[0]
  }

  function readPicker() {
    const location = scope()
    if (composer.Picker() !== "model" || !server.IsLive() || pickerRead?.key === location.key)
      return
    const modelProviders = [...new Set(models.List().map((model) => model.providerId))]
    if (!modelProviders.length) return
    pickerRead = location
    task.spawn(async () => {
      try {
        const result = await rpc(location, "read", { modelProviders, picker: true })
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
    popover.Close()
    pickerRead = null
    models.SetBadges([])
    readPicker()
  }

  function invalidateDrafts(serverId, provider) {
    for (const [key, entry] of draftCache) {
      if ((!serverId || entry.serverId === serverId) && (!provider || entry.provider === provider))
        draftCache.delete(key)
    }
    draftChanged.Fire()
  }

  function draftSelection() {
    const model = composer.Model()
    if (!model) return null
    const tab = tabs.List().find((item) => item.active)
    if (tab?.kind !== "draft") return null
    const location = scope()
    return {
      model,
      location,
      key: JSON.stringify([location.key, model.providerId]),
    }
  }

  async function readDraft(selection, fresh) {
    if (!showDraftUsage.Get() || draftSelection()?.key !== selection.key || !server.IsLive()) return
    if (selection.model.providerId === "opencode-go" && !goEnabled.Get()) return
    const previous = draftCache.get(selection.key)
    if (previous?.phase === "loading" || (!fresh && previous?.refreshAfter > system.Now())) return
    const provider = selection.model.providerId
    const identity = { provider, serverId: selection.location.server || "local" }
    const request = {
      ...identity,
      phase: "loading",
      report: previous?.report,
    }
    draftCache.set(selection.key, request)
    draftChanged.Fire()
    let result
    try {
      let report
      if (provider === "opencode-go") {
        report = { ...(await readGo(selection.location)), enabled: true }
      } else {
        const response = await rpc(selection.location, "read", {
          modelProviders: [provider],
          picker: true,
          fresh,
        })
        report = modelReport(response.reports, provider)
      }
      result = { phase: "ready", report }
    } catch {
      result = { phase: "failed", report: request.report, message: "Could not refresh usage." }
    }
    if (draftCache.get(selection.key) !== request) return
    draftCache.set(selection.key, {
      ...identity,
      ...result,
      refreshAfter: system.Now() + draftFreshForMs,
    })
    draftChanged.Fire()
  }

  ctx.AddSlot({
    id: "draft-usage",
    at: "new-session.composer.after",
    render(v) {
      if (!showDraftUsage.Get()) return null
      const selection = draftSelection()
      if (!selection) return null
      const version = draftChanged.Version()
      const model = selection.model
      if (!server.IsLive() || (model.providerId === "opencode-go" && !goEnabled.Get())) return null
      const current = draftCache.get(selection.key)
      if (!current || (current.phase !== "loading" && current.refreshAfter <= system.Now()))
        task.defer(() => readDraft(selection, false))
      const report = current?.report
      if (
        !report &&
        (current?.phase === "ready" || !builtInDraftProviders.includes(model.providerId))
      )
        return null
      if (report?.enabled === false || report?.openaiSource === "codex") return null
      const windows = report?.windows ? modelWindows(report, model) : []
      const open = popover.IsOpen("draft-usage")
      return v.Memo(
        "draft-usage",
        JSON.stringify([selection.key, model.modelId, version, open]),
        () =>
          view.draftTrigger(report?.provider ?? model.providerId, windows, open, () =>
            popover.Toggle({
              id: "draft-usage",
              anchorKey: "draft-usage-trigger",
              triggerKey: "draft-usage-trigger",
              align: "start",
              gap: 4,
            }),
          ),
      )
    },
  })

  ctx.AddPopover({
    id: "draft-usage",
    title: "Usage Limits",
    render(v) {
      const selection = draftSelection()
      if (!selection) return null
      const model = selection.model
      const current = draftCache.get(selection.key) ?? { phase: "loading" }
      const windows = current.report?.windows ? modelWindows(current.report, model) : []
      return v.Memo(
        "draft-usage-details",
        JSON.stringify([selection.key, model.modelId, draftChanged.Version()]),
        () =>
          view.draftUsage(current, windows, system.Now(), {
            settings: () => {
              popover.Close()
              layout.OpenSettings("usage")
              refresh()
            },
            refresh: () => task.spawn(() => readDraft(selection, true)),
            dismiss: () => popover.Close(),
          }),
      )
    },
  })

  ctx.AddSettingsPage({
    id: "usage",
    title: "Provider usage",
    description: "Subscription limits and reset times.",
    entries: [
      { id: "usage-in-new-sessions", title: "Usage in new sessions" },
      { id: "openai-usage-source", title: "OpenAI usage source" },
      { id: "openai-path", title: view.executableTitles.openai },
      { id: "antigravity-acp-path", title: view.executableTitles["antigravity-acp"] },
    ],
    render(v, props) {
      const key = scope().key
      const current = state.key === key ? state : { phase: "idle" }
      if (current.phase === "idle")
        task.defer(() => {
          if (scope().key === key && (state.key !== key || state.phase === "idle")) refresh()
        })
      const local = app.Platform !== "web" && servers.Endpoint()?.sameMachine === true
      const go = goEnabled.Get()
      const showDraft = showDraftUsage.Get()
      const quotaLayout = quotaLayouts.Get()[key]
      const entry = props?.target
      const reveal = entry === "openai-usage-source" ? "openai" : entry?.replace(/-path$/, "")
      const collapsed = collapsedSections.Get()
      if (reveal && collapsed[reveal]) {
        task.defer(() => {
          const current = collapsedSections.Get()
          if (current[reveal]) collapsedSections.Set({ ...current, [reveal]: false })
        })
      }
      return v.Memo(
        "provider-usage",
        JSON.stringify([
          key,
          changed.Version(),
          local,
          go,
          showDraft,
          collapsedSections.Version(),
          quotaLayouts.Version(),
          reveal,
        ]),
        () =>
          view.page(current, system.Now(), local ? editPath : undefined, {
            go,
            quotaLayout,
            showDraft,
            toggleGo: (enabled) => goEnabled.Set(enabled),
            toggleDraft: (enabled) => showDraftUsage.Set(enabled),
            toggleProvider: (provider, enabled) => refresh({ type: "enabled", provider, enabled }),
            selectOpenAISource,
            collapsed: reveal ? { ...collapsed, [reveal]: false } : collapsed,
            toggleSection: (id) => {
              const collapsed = collapsedSections.Get()
              collapsedSections.Set({ ...collapsed, [id]: !collapsed[id] })
            },
          }),
      )
    },
    renderActions(v) {
      return v.Memo("provider-usage-actions", changed.Version(), () =>
        ui.button({
          key: "refresh",
          text: "Refresh",
          w: 90,
          loading: state.phase === "loading",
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
  goEnabled.Changed.Connect(() => {
    if (composer.Model()?.providerId === "opencode-go") popover.Close()
    invalidateDrafts(undefined, "opencode-go")
    set({ ...state, phase: "idle", go: undefined })
  })
  showDraftUsage.Changed.Connect((enabled) => {
    if (!enabled) popover.Close()
    draftChanged.Fire()
    changed.Fire()
  })
  sessions.RoutedChanged.Connect(routeChanged)
  server.Connected.Connect(routeChanged)
  server.OnEvent("provider.updated").Connect((event) => {
    const location = scope()
    if (event.directory && event.directory !== location.directory) return
    invalidateDrafts(event.serverId)
    if (state.key === location.key && state.phase !== "saving") set({ ...state, phase: "idle" })
    routeChanged()
  })
  server.OnEvent("credential.", { server: "*" }).Connect((event) => {
    const integration = event.data?.integrationID
    if (integration === "openai") invalidateDrafts(event.serverId, "openai")
    if (integration === "opencode") invalidateDrafts(event.serverId, "opencode-go")
  })
})
