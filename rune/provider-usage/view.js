const ui = require("@opencode/ui")

const names = { openai: "OpenAI", "antigravity-acp": "Antigravity" }
const sources = { opencode: "OpenCode account", codex: "Codex CLI", agy: "Antigravity CLI" }
const paths = { openai: "codexPath", "antigravity-acp": "agyPath" }

function resetLabel(resetsAt, now) {
  const minutes = Math.ceil((resetsAt - now) / 60000)
  if (!(minutes > 0)) return ""
  if (minutes >= 1440) {
    const days = Math.floor(minutes / 1440)
    const hours = Math.floor((minutes % 1440) / 60)
    return "Resets in " + days + "d " + hours + "h"
  }
  if (minutes >= 60) return "Resets in " + Math.floor(minutes / 60) + "h " + (minutes % 60) + "m"
  return "Resets in " + minutes + "m"
}

function meter(window, now, index) {
  const reached = window.usedPercent >= 100
  const used = Math.round(window.usedPercent) + "% used"
  const reset = resetLabel(window.resetsAt, now)
  return ui.col({ key: "window-" + index, w: "full", gap: 6 }, [
    ui.row({ w: "full", align: "center", gap: 10 }, [
      ui.text(window.label, { grow: 1, size: 14 }),
      ui.text(used, { tabular: true, color: reached ? "status-danger-strong" : "text-base" }),
    ]),
    ui.box({ key: "track", w: "full", h: 8, radius: 2, fill: "surface-3", clip: true }, [
      ui.box({
        key: "fill",
        w: window.usedPercent + "%",
        h: 8,
        fill: reached ? "status-danger-strong" : "surface-inverse",
      }),
    ]),
    ...(reset ? [ui.text(reset, { size: 13, color: "text-muted", tabular: true })] : []),
  ])
}

function quota(report, now) {
  if (!report.enabled) return []
  if (report.message) return [ui.text(report.message, { color: "text-muted", size: 14 })]
  const rows = []
  let group = null
  for (const [index, window] of report.windows.entries()) {
    if (window.group && window.group !== group) {
      group = window.group
      rows.push(ui.text(group, { key: "group-" + index, weight: "medium", size: 14, pt: 4 }))
    }
    rows.push(meter(window, now, index))
  }
  return rows
}

function page(state, now, toggle) {
  if (!state.reports) {
    return ui.text(state.message || "Reading usage…", { size: 14, color: "text-muted" })
  }
  return ui.col({ w: "full", gap: 24 }, [
    ...(state.message ? [ui.text(state.message, { color: "text-muted" })] : []),
    ...state.reports.map((report) => {
      const title = names[report.provider]
      const path = report.executable || "Automatic"
      return ui.col({ key: report.provider, w: "full", gap: 12 }, [
        ui.text(title, { size: 16, weight: "medium" }),
        ui.settingsList({ key: "preferences" }, [
          ui.settingsRow(
            {
              id: report.provider + "-usage",
              title: "Query usage",
              description: report.configurable
                ? sources[report.source] || "Read quota from the server"
                : "Disabled in server configuration",
            },
            ui.switch({
              checked: report.enabled,
              disabled:
                !report.configurable || state.phase === "saving" || state.phase === "loading",
              onChange: (event) => toggle(report.provider, event.checked),
            }),
          ),
          ui.settingsRow(
            {
              id: report.provider + "-path",
              title: report.provider === "openai" ? "Codex executable" : "Antigravity executable",
              description: "Server plugin option: " + paths[report.provider],
            },
            ui.text(path, { color: "text-muted", maxW: 260, truncate: true }),
          ),
        ]),
        ...quota(report, now),
      ])
    }),
  ])
}

module.exports = { page, names }
