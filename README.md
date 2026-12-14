<h1 align="center">Provider Usage</h1>

<p align="center">Subscription quotas and reset times for <a href="https://github.com/anomalyco/opencode/tree/dev/packages/desktop">OpenCode (Rune)</a> and the OpenCode TUI.</p>

<p align="center">
  <a href="https://opencode.ai"><picture><source srcset="https://opencode.ai/brand/badges/opencode-works-with-a-dark-20.svg" media="(prefers-color-scheme: dark)"><source srcset="https://opencode.ai/brand/badges/opencode-works-with-a-light-20.svg" media="(prefers-color-scheme: light)"><img src="https://opencode.ai/brand/badges/opencode-works-with-a-light-20.svg" alt="Works with OpenCode" height="20"></picture></a>
  <a href="https://github.com/Pavior0/opencode-provider-usage/actions/workflows/ci.yml"><img src="https://github.com/Pavior0/opencode-provider-usage/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="License: MIT"></a>
</p>

<p align="center"><a href="README.md">English</a> · <a href="README.zh-CN.md">简体中文</a></p>

<p align="center">
  <picture>
    <source srcset="docs/assets/new-session-usage-dark.png" media="(prefers-color-scheme: dark)">
    <source srcset="docs/assets/new-session-usage-light.png" media="(prefers-color-scheme: light)">
    <img src="docs/assets/new-session-usage-light.png" alt="OpenCode Rune new session showing quota for the selected model" width="100%">
  </picture>
  <br>
  <sub>Usage details in a new session · Example data</sub>
</p>

## Installation

Requires OpenCode V2 with `@opencode/plugin` 2.4.3 or later. The Rune window plugin requires plugin contract 1.15 or later; from contract 1.20, Rune denies privileged capabilities to third-party plugins by default, so `plugin.toml` declares the `process` and `server-write` it uses.

### Install with an agent

Paste the following into a coding agent:

```text
Install Provider Usage using https://github.com/Pavior0/opencode-provider-usage#installation-steps. Follow the steps for my client and server, and preserve my existing configuration.
```

### Installation steps

**OpenCode server.** Run this on the server host as the user that runs OpenCode:

```sh
opencode plugin add https://github.com/Pavior0/opencode-provider-usage.git
```

This completes the TUI installation. For Rune, install the window plugin on the client machine as well:

1. Locate the Rune data directory containing `opencode.sqlite`. Stable and Beta use `rune-opencode.stable` and `rune-opencode.beta`, respectively. On a fresh Rune installation, launch the app once to create the directory.

   | Platform | Dev data directory                                                          |
   | -------- | --------------------------------------------------------------------------- |
   | macOS    | `~/Library/Application Support/rune-opencode`                               |
   | Windows  | `%APPDATA%\rune-opencode`                                                   |
   | Linux    | `$XDG_DATA_HOME/rune-opencode` (defaults to `~/.local/share/rune-opencode`) |

2. Clone or download this repository. Copy the entire `rune/provider-usage` directory to `<Rune data directory>/plugins/provider-usage`, with `plugin.toml` at the root of the copied directory. Preserve local modifications when updating an existing installation.
3. Reopen Rune and select **Enable** at the approval prompt. To update an installed plugin, use **Settings → Extensions → Plugins → Provider Usage → Reload**.

See [Rune's installation documentation](https://github.com/anomalyco/opencode/blob/dev/packages/desktop/crates/opencode-plugin-spec/docs/writing-a-plugin.md#8-run-and-install-it).

## Usage

**Rune.** Open **Settings → Provider usage** to view limits and reset times. In a new session, **Usage Limits** below the composer shows the selected model's quota. Disable **Usage in new sessions** to hide the shortcut.

**TUI.** Run `/provider-usage`.

### Support matrix

| Quota source                  | Rune settings | Rune new session | Rune model picker | TUI |
| ----------------------------- | ------------- | ---------------- | ----------------- | --- |
| OpenCode Go                   | Yes           | Yes              | Built into Rune   | —   |
| Codex via ChatGPT sign-in     | Yes           | Yes              | Yes               | Yes |
| Codex CLI                     | Yes           | —                | —                 | Yes |
| Google AI via Antigravity CLI | Yes           | Yes              | Yes               | Yes |
| Qoder CLI                     | Yes           | Yes              | Yes               | Yes |

New-session details and model-picker badges are available only for compatible models.

<p align="center">
  <picture>
    <source srcset="docs/assets/provider-usage-settings-dark.png" media="(prefers-color-scheme: dark)">
    <source srcset="docs/assets/provider-usage-settings-light.png" media="(prefers-color-scheme: light)">
    <img src="docs/assets/provider-usage-settings-light.png" alt="Rune settings with OpenCode Go, OpenAI, and Antigravity quota windows" width="100%">
  </picture>
  <br>
  <sub>Provider usage settings · Example data</sub>
</p>

## Configure the server

Usage is queried on demand for supported providers available in the current OpenCode location.

Under **OpenAI → Usage source**, select **Automatic**, **ChatGPT account**, or **Codex CLI**. Automatic uses the ChatGPT login in OpenCode when available and otherwise uses Codex CLI.

For a local server, set an absolute path to the Codex, Antigravity, or Qoder executable in **Settings → Provider usage**. Clear the path to restore automatic detection.

Configure the plugin in `opencode.json(c)`. See the [example configuration](examples/opencode.jsonc).

| Option                | Default | Meaning                                                            |
| --------------------- | ------- | ------------------------------------------------------------------ |
| `codex.path`          | Auto    | Codex executable path. Overrides `CODEX_BIN`.                      |
| `antigravity.path`    | Auto    | Antigravity executable path. Overrides `AGY_BIN`.                  |
| `codex.enabled`       | `true`  | Set to `false` to disable OpenAI quota queries at the server.      |
| `antigravity.enabled` | `true`  | Set to `false` to disable Antigravity quota queries at the server. |
| `qoder.path`          | Auto    | Qoder CLI executable path. Overrides `QODER_BIN`.                  |
| `qoder.enabled`       | `true`  | Set to `false` to disable Qoder quota queries at the server.       |
| `qoder.providerId`    | `qoder` | Provider ID to show Qoder usage for in Rune.                       |

Qoder usage appears only when the current OpenCode location has a provider matching `qoder.providerId`. The default is `qoder`; for a custom provider, use the exact ID before the slash in `provider/model`. When usage is queried, the server loads the official [Qoder Agent SDK](https://docs.qoder.com/cli/sdk/cost-usage) on demand. Install an up-to-date Qoder CLI on the OpenCode server and sign in there, or set `QODER_PERSONAL_ACCESS_TOKEN` in the server environment. Reading quota does not run a model.

## Development

```sh
bun install
bun run check
```

Use the checkout as a local OpenCode plugin. Launch Rune with `--plugin-hot` to reload window plugin changes.

## License

MIT. See [LICENSE](LICENSE).
