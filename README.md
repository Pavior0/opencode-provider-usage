<h1 align="center">Provider Usage</h1>

<p align="center">See Codex and Google Antigravity usage limits in <a href="https://github.com/anomalyco/opencode-rune">OpenCode (Rune)</a> and the OpenCode TUI.<br>
  Track ChatGPT subscription quota, rate limits, and reset times.</p>

<p align="center">
  <a href="https://opencode.ai"><picture><source srcset="https://opencode.ai/brand/badges/opencode-works-with-a-dark-20.svg" media="(prefers-color-scheme: dark)"><source srcset="https://opencode.ai/brand/badges/opencode-works-with-a-light-20.svg" media="(prefers-color-scheme: light)"><img src="https://opencode.ai/brand/badges/opencode-works-with-a-light-20.svg" alt="Works with OpenCode" height="20"></picture></a>
  <a href="https://github.com/Pavior0/opencode-provider-usage/actions/workflows/ci.yml"><img src="https://github.com/Pavior0/opencode-provider-usage/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="License: MIT"></a>
</p>

<p align="center"><a href="README.md">English</a> · <a href="README.zh-CN.md">简体中文</a></p>

## What it shows

- **Rune**: Open **Settings → Provider usage** or run `/provider-usage` for per-window bars, percentages, reset times, and a switch per provider. The model picker also shows compatible account quotas beside the models.
- **OpenCode Go** (Rune): Shows the 5-hour, weekly and monthly windows for the active OpenCode Console workspace. It uses the same OpenCode usage endpoint and login as the built-in Usage dialog. No separate sign-in is required.
- **OpenCode TUI**: Run `/provider-usage` or choose **Provider usage** from the command palette. **Provider usage: Enable or disable queries** changes the same server-side preferences as Rune.
- **OpenAI**: Automatically uses OpenCode's active native Codex OAuth connection when available. Otherwise it reads the signed-in Codex CLI account over the official app-server protocol. A configured `codex.path` or `CODEX_BIN` selects the CLI account for the usage page. The CLI account may differ from OpenCode's, so its quota is not attached to OpenAI model rows. ChatGPT token sharing and API-key billing are separate from Codex subscription quota.
- **Antigravity**: Detects `agy` and uses its signed-in Google account via `agy usage --json` (1.5.22+). Gemini and Claude/GPT have separate pools. The usage plugin works without the Antigravity ACP plugin; it only annotates model rows when that provider is present.

## Install

Requires OpenCode V2 with `@opencode/plugin` 2.4.3 or newer. Rune requires plugin contract 1.15 or newer.

On the machine running the OpenCode server:

```sh
opencode plugin add https://github.com/Pavior0/opencode-provider-usage.git
```

The V2 TUI loads the package's TUI entry from the server plugin installation. For Rune, also clone the repository on the machine running Rune and load the window plugin:

```sh
git clone https://github.com/Pavior0/opencode-provider-usage.git
opencode-desktop --live --plugin-dir ./opencode-provider-usage/rune/provider-usage
```

On macOS, the Rune executable is inside the app bundle at `Contents/MacOS/opencode-desktop`. For persistent installation, copy the entire `rune/provider-usage` folder to [Rune's installed plugins directory](https://github.com/anomalyco/opencode-rune/blob/dev/crates/opencode-plugin-spec/docs/writing-a-plugin.md).

## Configure the server

On this machine, open **Settings → Provider usage**, then click **Edit** beside the executable. Enter an absolute path. Clear it to return to the server default. The override is saved in the local OpenCode configuration directory and also applies to the TUI.

For a remote server, set the plugin’s `options` in `opencode.json(c)`. See [the example](examples/opencode.jsonc).

| Option                | Default | Meaning                                                            |
| --------------------- | ------- | ------------------------------------------------------------------ |
| `codex.path`          | Auto    | Codex executable path. Overrides `CODEX_BIN`.                      |
| `antigravity.path`    | Auto    | Antigravity executable path. Overrides `AGY_BIN`.                  |
| `codex.enabled`       | `true`  | Set to `false` to disable OpenAI quota queries at the server.      |
| `antigravity.enabled` | `true`  | Set to `false` to disable Antigravity quota queries at the server. |

The settings and TUI switches persist per OpenCode server. A provider that is disabled in server configuration cannot be enabled from a client. There is no polling; usage is queried when you open the page or picker or run the command. CLI results are reused for 30 seconds. Commands run under the server user's login; the plugin sends no prompts, reads no CLI credential files, and returns no tokens to clients.

The quota probes follow [Codex](https://github.com/openai/codex/tree/main/codex-rs/app-server-protocol) and [T3 Code](https://github.com/pingdotgg/t3code). The Rune quota panels follow [OpenCode Console](https://opencode.ai/console) → Billing → Go usage, using Rune’s theme colors.

## Development

```sh
bun install
bun run check
```

Use the checkout as a local OpenCode plugin. Launch Rune with `--plugin-hot` to reload window plugin changes.

## License

MIT. See [LICENSE](LICENSE).
