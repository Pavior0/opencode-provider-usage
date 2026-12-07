const provider = "openai"
const rpcId = "provider-usage"
const method = "openai"
const title = "OpenAI usage"
const slash = "openai-usage"
const timeout = 20
const unavailable =
  "OpenAI quota is unavailable. Check that the provider usage server plugin is installed."

const plugin = require("@opencode/plugin")
module.exports = plugin.defineWindow((ctx) => {
  const composer = ctx.GetService("Composer")
  const models = ctx.GetService("Models")
  const sessions = ctx.GetService("Sessions")
  const server = ctx.GetService("Server")
  const servers = ctx.GetService("Servers")
  const dialog = ctx.GetService("Dialog")
  const system = ctx.GetService("System")
  let pending = null

  function location() {
    const directory = composer.Directory()
    const serverId = servers.Current()
    return {
      key: JSON.stringify([serverId, directory]),
      directory,
      server: serverId || undefined,
    }
  }

  function modelEntries() {
    return models.List().filter((model) => model.providerId === provider)
  }

  function refresh() {
    const scope = location()
    if (pending?.key === scope.key) return pending.result
    const request = { key: scope.key, result: null }
    pending = request
    request.result = read()
    return request.result

    async function read() {
      let output
      try {
        const response = await server.RpcAsync(
          rpcId,
          method,
          {},
          {
            directory: scope.directory,
            server: scope.server,
            timeout,
          },
        )
        output = response.ok ? (response.json?.output ?? response.json?.data?.output) : null
      } catch {
        output = null
      }
      if (pending !== request) return null
      pending = null
      if (location().key !== scope.key) return null
      const windows = Array.isArray(output?.windows) ? output.windows : []
      models.SetBadges(
        windows.length
          ? modelEntries().map((model) => {
              const highest = Math.max(...windows.map((window) => window.usedPercent))
              return {
                providerId: provider,
                modelId: model.modelId,
                label: highest >= 100 ? "Limit reached" : Math.round(highest) + "% used",
                critical: highest >= 100,
              }
            })
          : [],
      )
      return { windows, message: output?.message }
    }
  }

  function refreshPicker() {
    if (composer.Picker() === "model" && server.IsLive() && modelEntries().length) {
      task.spawn(refresh)
    }
  }

  function locationChanged() {
    pending = null
    models.SetBadges([])
    refreshPicker()
  }

  function windowLine(window) {
    const minutes = Math.ceil((window.resetsAt - system.Now()) / 60000)
    const hours = Math.floor(minutes / 60)
    const remaining =
      minutes > 0 ? " · resets in " + (hours > 0 ? hours + "h " : "") + (minutes % 60) + "m" : ""
    return window.label + " · " + Math.round(window.usedPercent) + "% used" + remaining
  }

  ctx.AddCommand({
    id: "usage",
    title,
    section: "session",
    slash: { name: slash },
    enabled: () => composer.Active() && server.IsLive(),
    run: () =>
      task.spawn(async () => {
        const result = await refresh()
        if (!result) return
        const body = result.windows.map(windowLine).join("\n")
        await dialog.AlertAsync({
          title,
          body: body || result.message || unavailable,
        })
      }),
  })

  composer.PickerChanged.Connect((kind) => {
    if (kind !== "model") return
    models.SetBadges([])
    refreshPicker()
  })
  models.Changed.Connect(refreshPicker)
  sessions.RoutedChanged.Connect(locationChanged)
  server.Connected.Connect(locationChanged)
})
