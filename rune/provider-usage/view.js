const ui = require("@opencode/ui")

const names = { openai: "OpenAI", "antigravity-acp": "Antigravity", qoder: "Qoder" }
const sources = {
  opencode: "ChatGPT account",
  codex: "Codex CLI",
  agy: "Antigravity CLI",
  qodercli: "Qoder CLI",
}
const openaiSources = { auto: "Automatic", chatgpt: "ChatGPT account", codex: "Codex CLI" }
const paths = { openai: "codex.path", "antigravity-acp": "antigravity.path", qoder: "qoder.path" }
const executableTitles = {
  openai: "Codex executable",
  "antigravity-acp": "Antigravity executable",
  qoder: "Qoder executable",
}
const sections = [
  { id: "opencode-go", title: "OpenCode Go", icon: "opencode", layout: [false, false, false] },
  { id: "openai", title: "OpenAI", icon: "openai", layout: [false] },
  { id: "antigravity-acp", title: "Google AI", icon: "google", layout: [true] },
  { id: "qoder", title: "Qoder", icon: "custom-managed-provider", layout: [false] },
]
const quotaGap = 20
const quotaPadding = 20
const meterHeaderHeight = 18
const meterTrackHeight = 8
const meterGap = 12
const quotaGroupHeight = 22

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

function meter(window, now, index, compact = false) {
  const used = window.usedPercent
  const reached = window.limited || used >= 100
  const reset = resetLabel(window.resetsAt, now)
  const label = window.label === "5-hour" ? "5-hour window" : window.label
  const percent = Math.round(used) + "% used"
  const usage = window.credits
    ? window.credits.used.toLocaleString() +
      " / " +
      window.credits.total.toLocaleString() +
      " Credits (" +
      percent +
      ")"
    : percent
  const trackHeight = compact ? 4 : meterTrackHeight
  const resetText = reset
    ? ui.text(reset, { w: "full", wrap: true, size: 12, color: "text-muted", tabular: true })
    : null
  const labelStyle = { weight: compact ? "medium" : "semibold", size: compact ? 12 : 14 }
  const usageStyle = {
    ...(compact ? { size: 12 } : {}),
    tabular: true,
    color: reached ? "status-danger-strong" : "text-muted",
  }
  const summary = window.credits
    ? ui.col({ w: "full", gap: 3 }, [
        ui.text(label, { ...labelStyle, w: "full", wrap: true }),
        ui.text(usage, { ...usageStyle, w: "full", wrap: true }),
      ])
    : ui.rich(
        [
          { text: label, weight: labelStyle.weight },
          { text: " · " + usage, color: usageStyle.color },
        ],
        { w: "full", wrap: true, size: labelStyle.size, tabular: true },
      )
  return ui.col({ key: "window-" + index, w: "full", gap: compact ? 6 : meterGap }, [
    ui.col({ w: "full", minH: compact ? undefined : meterHeaderHeight, gap: 3 }, [
      summary,
      ...(resetText ? [resetText] : []),
    ]),
    ui.row({ key: "track", w: "full", h: trackHeight, gap: 4 }, [
      ...(used > 0
        ? [
            ui.box({
              key: "used",
              grow: used,
              h: trackHeight,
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
              h: trackHeight,
              radius: 2,
              fill: "surface-4",
              ...(compact ? {} : { border: "border-weak", borderWidth: 0.5 }),
            }),
          ]
        : []),
    ]),
  ])
}

function quotaLayout(windows) {
  return windows.map((window, index) =>
    Boolean(window.group && window.group !== windows[index - 1]?.group),
  )
}

function quota(layout, report, loading, now, credits) {
  const rows = []
  if (loading) {
    for (const [index, grouped] of layout.entries()) {
      if (grouped) {
        rows.push(
          ui.row({ key: "group-" + index, h: quotaGroupHeight, align: "center" }, [
            ui.box({ w: 92, h: 8, radius: 3, fill: "surface-3" }),
          ]),
        )
      }
      rows.push(
        ui.col({ key: "window-" + index, w: "full", gap: meterGap }, [
          ui.row({ w: "full", h: meterHeaderHeight, align: "center" }, [
            ui.box({ w: 112, h: 8, radius: 3, fill: "surface-3" }),
          ]),
          ...(credits ? [ui.box({ w: 156, h: 8, radius: 3, fill: "surface-3" })] : []),
          ui.box({ w: "full", h: meterTrackHeight, radius: 2, fill: "surface-3" }),
        ]),
      )
    }
  } else if (!report?.enabled || report.message || !report.windows?.length) {
    const message =
      report?.enabled === false
        ? "Usage queries are off."
        : (report?.message ?? "Quota unavailable.")
    rows.push(ui.text(message, { w: "full", wrap: true, color: "text-muted", size: 13 }))
  } else {
    const groups = quotaLayout(report.windows)
    for (const [index, window] of report.windows.entries()) {
      if (groups[index]) {
        rows.push(
          ui.row({ key: "group-" + index, minH: quotaGroupHeight, align: "center" }, [
            ui.text(window.group, {
              w: "full",
              wrap: true,
              weight: "medium",
              size: 13,
              lineHeight: 16,
            }),
          ]),
        )
      }
      rows.push(meter(window, now, index))
    }
  }
  return ui.col(
    {
      key: "quota",
      w: "full",
      gap: quotaGap,
      pad: quotaPadding,
      radius: 8,
      fill: "surface-1",
      border: "border-weak",
      borderWidth: 0.5,
    },
    rows,
  )
}

function providerHeading(section, open, switchState, toggleSection) {
  const { id, title, icon } = section
  // Match the Models group trigger (packages/app/src/settings/settings.css).
  return ui.row(
    { w: "full", h: 28, pr: quotaPadding, align: "center", justify: "between", gap: 8 },
    [
      ui.row(
        {
          key: id + "-group-toggle",
          role: "button",
          label: (open ? "Collapse " : "Expand ") + title,
          h: 28,
          pl: 4,
          pr: 8,
          gap: 4,
          align: "center",
          radius: 4,
          hover: "surface-hover",
          press: "surface-press",
          onPress: toggleSection,
        },
        [
          ui.box({ w: 20, h: 20, center: true }, [
            ui.icon(open ? "chevron-down" : "chevron-right", { size: 14, color: "text-muted" }),
          ]),
          ui.row({ gap: 8, align: "center" }, [
            ui.icon(icon, { size: 16 }),
            ui.text(title, { size: 13, weight: "medium", lineHeight: 16 }),
          ]),
        ],
      ),
      ui.switch({
        key: id + "-usage-switch",
        label: "Show " + title + " usage",
        help: switchState.help,
        checked: switchState.enabled,
        disabled: switchState.disabled,
        onChange: (event) => switchState.change(event.checked),
      }),
    ],
  )
}

function page(state, now, editPath, preferences) {
  const busy = state.phase === "idle" || state.phase === "saving" || state.phase === "loading"
  const visibleSections = sections.filter(({ id }) => state.providers?.includes(id))
  return ui.col({ w: "full", gap: 24 }, [
    ui.settingsList({ key: "usage-display" }, [
      ui.settingsRow(
        {
          id: "usage-in-new-sessions",
          title: "Usage in new sessions",
          description: "Show the usage shortcut below the composer.",
        },
        ui.switch({
          key: "draft-usage-switch",
          checked: preferences.showDraft,
          onChange: (event) => preferences.toggleDraft(event.checked),
        }),
      ),
    ]),
    ...(!state.providers && busy
      ? [ui.text("Checking configured providers…", { size: 13, color: "text-muted" })]
      : []),
    ...(state.phase === "ready" && !visibleSections.length
      ? [ui.text("No supported providers are available.", { size: 13, color: "text-muted" })]
      : []),
    ...visibleSections.map((section) => {
      const { id, title } = section
      const go = id === "opencode-go"
      const openai = id === "openai"
      const report = go
        ? preferences.go
          ? state.go && { ...state.go, enabled: true }
          : { enabled: false }
        : state.reports?.find((item) => item.provider === id)
      const loading = !report && busy
      const open = !preferences.collapsed[id]
      const switchState = {
        enabled: go ? preferences.go : !!report?.enabled,
        disabled: go ? state.phase === "saving" : busy || !report?.configurable,
        change: go ? preferences.toggleGo : (enabled) => preferences.toggleProvider(id, enabled),
        help:
          report?.configurable === false ? "Disabled on this server" : "Show " + title + " usage",
      }
      const executable = report?.executable || "Automatic"
      return ui.col({ key: id, w: "full", gap: 12 }, [
        providerHeading(section, open, switchState, () => preferences.toggleSection(id)),
        ...(open
          ? [
              quota(
                preferences.quotaLayout?.[id] ?? section.layout,
                report,
                loading,
                now,
                id === "qoder",
              ),
              ...(!go
                ? [
                    ui.box({ w: "full", minH: 15 }, [
                      report?.enabled && sources[report.source]
                        ? ui.text(sources[report.source], {
                            color: "text-muted",
                            size: 12,
                            lineHeight: 15,
                          })
                        : null,
                    ]),
                    ui.settingsList({ key: "preferences" }, [
                      ...(openai
                        ? [
                            ui.settingsRow(
                              {
                                id: "openai-usage-source",
                                title: "Usage source",
                                description:
                                  report && !report.openaiSource
                                    ? "Update the OpenCode server plugin to select a usage source."
                                    : undefined,
                              },
                              ui.button({
                                key: "openai-select-source",
                                text:
                                  openaiSources[report?.openaiSource] ??
                                  (report ? "Unavailable" : "—"),
                                label: "OpenAI usage source",
                                variant: "neutral",
                                disabled: busy || !report?.openaiSource,
                                onPress: () => preferences.selectOpenAISource(report.openaiSource),
                              }),
                            ),
                          ]
                        : []),
                      ui.settingsRow(
                        {
                          id: id + "-path",
                          title: executableTitles[id],
                          description: editPath ? executable : "Server plugin option: " + paths[id],
                        },
                        editPath
                          ? ui.button({
                              key: id + "-edit-path",
                              text: "Edit",
                              label: "Edit " + title + " executable path",
                              variant: "neutral",
                              disabled: state.phase !== "ready" || !report || !state.pathDirectory,
                              onPress: () => editPath(report),
                            })
                          : ui.text(executable, { color: "text-muted", maxW: 260, truncate: true }),
                      ),
                    ]),
                  ]
                : []),
            ]
          : []),
      ])
    }),
    ...(state.message ? [ui.text(state.message, { color: "text-muted" })] : []),
  ])
}

function draftTrigger(provider, windows, open, toggle) {
  const title = provider === "opencode-go" ? "OpenCode Go" : names[provider]
  const highest = windows.reduce(
    (highest, window) => (!highest || window.usedPercent > highest.usedPercent ? window : highest),
    undefined,
  )
  const percent = highest && Math.round(highest.usedPercent)
  const label =
    percent === undefined
      ? title + " usage"
      : title + " usage: " + highest.label + ", " + percent + "% used"

  // Align with the project selector in apps/desktop/src/shell/view/draft_location.rs.
  return ui.col({ w: "full", align: "start", pl: 8 }, [
    ui.row(
      {
        key: "draft-usage-trigger",
        role: "button",
        label,
        help: label,
        h: 28,
        pl: 6,
        pr: 8,
        gap: 6,
        align: "center",
        radius: 4,
        hover: "surface-hover",
        press: "surface-press",
        fill: open ? "surface-press" : undefined,
        onPress: toggle,
      },
      [
        ui.box({ key: "draft-usage-ring", w: 16, h: 16, center: true }, [
          ui.progressCircle({ appearance: "compact", size: 14, percentage: percent ?? 0 }),
        ]),
        ui.text("Usage Limits", { size: 13, color: "text-muted" }),
        ui.box({ key: "draft-usage-percent", w: 34, h: 16 }, [
          ui.text(percent === undefined ? "—" : percent + "%", {
            size: 13,
            color: percent === undefined ? "text-faint" : "text-muted",
            tabular: true,
          }),
        ]),
      ],
    ),
  ])
}

function draftAction(key, icon, size, label, onPress) {
  return ui.row(
    {
      key,
      role: onPress ? "button" : undefined,
      label,
      help: label,
      w: 24,
      h: 24,
      center: true,
      radius: 4,
      hover: onPress ? "surface-hover" : undefined,
      press: onPress ? "surface-press" : undefined,
      onPress,
    },
    [ui.icon(icon, { size, color: onPress ? "text-muted" : "text-faint" })],
  )
}

function draftUsage(state, windows, now, actions) {
  const loading = state.phase === "loading"
  const status =
    state.message ||
    state.report?.message ||
    (windows.length
      ? ""
      : loading
        ? "Reading usage…"
        : state.report?.enabled === false
          ? "Usage queries are off."
          : "No quota available for this model.")
  return ui.col(
    {
      key: "draft-usage-card",
      w: 344,
      minW: 0,
      shrink: true,
      gap: 12,
      pad: 12,
      radius: 8,
      fill: "surface-1",
    },
    [
      ui.row({ align: "center", justify: "between", gap: 6, wrap: true, w: "full" }, [
        ui.text("Usage Limits", { size: 14, weight: "semibold" }),
        ui.row({ align: "center", gap: 2 }, [
          draftAction(
            "draft-usage-settings",
            "settings-gear",
            14,
            "Provider usage settings",
            actions.settings,
          ),
          draftAction(
            "draft-usage-refresh",
            "refresh",
            16,
            loading ? "Refreshing usage" : "Refresh usage",
            loading ? undefined : actions.refresh,
          ),
          draftAction("draft-usage-dismiss", "close", 18, "Close usage", actions.dismiss),
        ]),
      ]),
      ...(status
        ? [ui.text(status, { w: "full", wrap: true, color: "text-muted", size: 13 })]
        : []),
      ...windows.map((window, index) => meter(window, now, index, true)),
    ],
  )
}

module.exports = { page, executableTitles, openaiSources, quotaLayout, draftTrigger, draftUsage }
