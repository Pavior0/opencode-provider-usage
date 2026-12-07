<h1 align="center">Provider Usage</h1>

<p align="center">在 OpenCode (Rune) 和 TUI 查看 Codex、ChatGPT 订阅及 Google Antigravity 的用量和重置时间。</p>

<p align="center">
  <a href="https://opencode.ai"><picture><source srcset="https://opencode.ai/brand/badges/opencode-works-with-a-dark-20.svg" media="(prefers-color-scheme: dark)"><source srcset="https://opencode.ai/brand/badges/opencode-works-with-a-light-20.svg" media="(prefers-color-scheme: light)"><img src="https://opencode.ai/brand/badges/opencode-works-with-a-light-20.svg" alt="Works with OpenCode" height="20"></picture></a>
</p>

<p align="center"><a href="README.md">English</a> · 简体中文</p>

在 **Rune → 设置 → Provider usage** 查看 OpenCode Go、OpenAI 和 Antigravity 的订阅额度。每个额度窗口都有进度条、已用百分比和重置时间。**OpenCode TUI** 可输入 `/provider-usage`，或从命令面板查看 OpenAI 和 Antigravity。

- **OpenCode Go**：复用内置用量窗口的服务端接口和当前 Console 登录，显示 5 小时、周、月三个窗口，无需另行登录。
- **OpenAI**：优先读取 OpenCode 当前使用的 Codex OAuth 连接。没有兼容的连接时，通过官方 Codex app-server 查询服务端已登录的 Codex CLI 账号。配置 `codex.path` 或 `CODEX_BIN` 会直接选用 CLI 账号。CLI 额度会标明来源，不会冒充 OpenCode 模型额度。ChatGPT token sharing 与 API key 有各自独立的计费。
- **Antigravity**：自动找 `agy`，用 `agy usage --json` 读取 Google 登录对应的额度（需要 1.5.22+）。Gemini 和 Claude/GPT 分开显示；查询不依赖 Antigravity ACP 插件。

## 安装

服务端需要 OpenCode V2 和 `@opencode/plugin` 2.4.3+。用 CLI 安装：

```sh
opencode plugin add https://github.com/Pavior0/opencode-provider-usage.git
```

V2 TUI 会加载该包的 TUI 入口。Rune 另需插件契约 1.15+，在 Rune 所在机器上运行：

```sh
git clone https://github.com/Pavior0/opencode-provider-usage.git
opencode-desktop --live --plugin-dir ./opencode-provider-usage/rune/provider-usage
```

macOS 可执行文件在 Rune 的 app bundle 内：`Contents/MacOS/opencode-desktop`。也可以将整个 `rune/provider-usage` 目录放进 [Rune 的插件目录](https://github.com/anomalyco/opencode-rune/blob/dev/crates/opencode-plugin-spec/docs/writing-a-plugin.md) 持久加载。

## 配置

本机 Rune 可在 **设置 → Provider usage → Codex executable / Antigravity executable → Edit** 输入绝对路径。清空后恢复服务端默认。路径保存在 OpenCode 服务端机器的本地配置目录下，TUI 同样生效。

远程服务端可在 `opencode.json(c)` 设置插件选项，见 [示例](examples/opencode.jsonc)：

| 选项                  | 默认   | 用途                                           |
| --------------------- | ------ | ---------------------------------------------- |
| `codex.path`          | 自动   | Codex 可执行文件路径，优先于 `CODEX_BIN`。     |
| `antigravity.path`    | 自动   | Antigravity 可执行文件路径，优先于 `AGY_BIN`。 |
| `codex.enabled`       | `true` | 设为 `false` 停止 OpenAI 用量查询。            |
| `antigravity.enabled` | `true` | 设为 `false` 停止 Antigravity 用量查询。       |

Rune 页面和 TUI 的 **Provider usage: Enable or disable queries** 都可以改开关，修改保存在 OpenCode 服务端。配置文件硬关闭的 provider 无法从客户端重新打开。插件只在打开相关 UI 或执行命令时查询，不持续轮询；CLI 查询结果复用 30 秒。

## 开发

```sh
bun install
bun run check
```

MIT，见 [LICENSE](LICENSE)。
