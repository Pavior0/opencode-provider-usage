# opencode-provider-usage

<p align="center">Unofficial provider quota labels for OpenCode (Rune).</p>

<p align="center">
  <a href="https://github.com/Pavior0/opencode-provider-usage/actions/workflows/ci.yml"><img src="https://github.com/Pavior0/opencode-provider-usage/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="License: MIT"></a>
</p>

<p align="center"><a href="README.md">English</a> · <a href="README.zh-CN.md">简体中文</a></p>

Open the model picker to see the highest percentage used across the active OpenAI Codex account's quota windows beside its models. Run **OpenAI usage** from the command palette or type `/openai-usage` to see individual windows and when they reset. The built-in OpenCode Go meter stays separate.

## Requirements

- OpenCode V2 server with the Effect plugin API (`@opencode/plugin` 2.4.3).
- OpenCode (Rune) with plugin contract 1.15 or later for the picker and command.
- OpenAI connected in OpenCode through **Codex browser (legacy)** or **Codex device code (legacy)**, using the native Codex endpoint. This is the same connection OpenCode uses to run `openai/*` models.

**Sign in with ChatGPT** (token sharing) uses a separate quota shown in **ChatGPT Settings → Usage**. API keys and custom OpenAI gateways are also outside this integration. No label is shown for those connections.

## Install

This project is source-first and is not published to npm. Install the server half on the OpenCode server that owns your workspace:

```sh
opencode plugin add https://github.com/Pavior0/opencode-provider-usage.git
```

See [examples/opencode.jsonc](examples/opencode.jsonc) for the resulting configuration. Use `plugin add` for the first install so OpenCode fetches the Git package. Pin a Git tag or commit for reproducible installs.

Clone the repository on the machine running Rune, then launch it with the window plugin:

```sh
git clone https://github.com/Pavior0/opencode-provider-usage.git
opencode-desktop --live --plugin-dir ./opencode-provider-usage/rune/provider-usage
```

`opencode-desktop` is the Rune executable. On macOS it is inside the app bundle at `Contents/MacOS/opencode-desktop`. For a persistent install, place the entire `rune/provider-usage` folder inside [Rune's installed plugins directory](https://github.com/anomalyco/opencode-rune/blob/dev/crates/opencode-plugin-spec/docs/writing-a-plugin.md).

## How it fits

```mermaid
flowchart LR
  A[Rune model picker and command] --> B[OpenCode server RPC]
  B --> C[OpenAI Codex account quota]
```

The server resolves the active connection on each read and queries the same account-usage endpoint used by [Codex](https://github.com/openai/codex/tree/main/codex-rs/backend-client). Shared account windows follow the presentation used by [T3 Code](https://github.com/pingdotgg/t3code). Only window labels, percentages and reset times go back to Rune. The plugin does not read Codex CLI credential files, expose tokens to Rune, or send inference requests.

The picker fetches when opened with OpenAI models available. The command also works without opening the picker. If the account does not report quota or the read fails, the command explains why the label is missing.

## Development

```sh
bun install
bun run check
```

Use the checkout as a local OpenCode server plugin and pass `--plugin-hot` to Rune to reload window plugin edits. The window plugin is CommonJS and needs no bundle.

## License

MIT. See [LICENSE](LICENSE).
