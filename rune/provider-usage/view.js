const ui = require("@opencode/ui")

const names = { openai: "OpenAI", "antigravity-acp": "Antigravity" }
const sources = { opencode: "OpenCode account", codex: "Codex CLI", agy: "Antigravity CLI" }
const paths = { openai: "codex.path", "antigravity-acp": "antigravity.path" }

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
  const used = window.usedPercent
  const reached = window.limited || used >= 100
  const reset = resetLabel(window.resetsAt, now)
  const label = window.label === "5-hour" ? "5-hour window" : window.label
  return ui.col({ key: "window-" + index, w: "full", gap: 12 }, [
    ui.row({ w: "full", align: "center", justify: "between", gap: 6, wrap: true }, [
      ui.row({ align: "center", gap: 6 }, [
        ui.text(label, { weight: "semibold", size: 14 }),
        ui.text("·", { color: "text-muted" }),
        ui.text(Math.round(used) + "% used", {
          tabular: true,
          color: reached ? "status-danger-strong" : "text-muted",
        }),
      ]),
      ...(reset ? [ui.text(reset, { size: 12, color: "text-muted", tabular: true })] : []),
    ]),
    ui.row({ key: "track", w: "full", h: 8, gap: 4 }, [
      ...(used > 0
        ? [
            ui.box({
              key: "used",
              grow: used,
              h: 8,
              radius: 2,
              fill: reached ? "status-danger-strong" : "accent",
            }),
          ]
        : []),
      ...(used < 100
        ? [
            ui.box({
              key: "remaining",
              grow: 100 - used,
              h: 8,
              radius: 2,
              fill: "surface-4",
              border: "border-weak",
              borderWidth: 0.5,
            }),
          ]
        : []),
    ]),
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
  return rows.length
    ? [
        ui.col(
          {
            key: "quota",
            w: "full",
            gap: 20,
            pad: 20,
            radius: 6,
            fill: "surface-1",
            border: "border-weak",
            borderWidth: 0.5,
          },
          rows,
        ),
      ]
    : []
}

function page(state, now, toggle, editPath) {
  if (!state.reports && !state.go) {
    return ui.text(state.message || "Reading usage…", { size: 14, color: "text-muted" })
  }
  return ui.col({ w: "full", gap: 24 }, [
    ...(state.go
      ? [
          ui.col({ key: "opencode-go", w: "full", gap: 12 }, [
            ui.text("OpenCode Go", { size: 16, weight: "medium" }),
            ...quota({ ...state.go, enabled: true }, now),
          ]),
        ]
      : []),
    ...(state.message ? [ui.text(state.message, { color: "text-muted" })] : []),
    ...(state.reports ?? []).map((report) => {
      const title = names[report.provider]
      const path = report.executable || "Automatic"
      return ui.col({ key: report.provider, w: "full", gap: 12 }, [
        ui.text(title, { size: 16, weight: "medium" }),
        ...quota(report, now),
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
              description:
                editPath && state.pathDirectory
                  ? path
                  : "Server plugin option: " + paths[report.provider],
            },
            editPath && state.pathDirectory
              ? ui.button({
                  key: report.provider + "-edit-path",
                  text: "Edit",
                  label: "Edit " + title + " executable path",
                  variant: "neutral",
                  disabled: state.phase !== "ready",
                  onPress: () => editPath(report),
                })
              : ui.text(path, { color: "text-muted", maxW: 260, truncate: true }),
          ),
        ]),
      ])
    }),
  ])
}

module.exports = { page, names }
