<h1 align="center">Provider Usage</h1>

<p align="center">适用于 <a href="https://github.com/anomalyco/opencode/tree/dev/packages/desktop">OpenCode (Rune)</a> 和 OpenCode TUI 的订阅额度与重置时间面板。</p>

<p align="center">
  <a href="https://opencode.ai"><picture><source srcset="https://opencode.ai/brand/badges/opencode-works-with-a-dark-20.svg" media="(prefers-color-scheme: dark)"><source srcset="https://opencode.ai/brand/badges/opencode-works-with-a-light-20.svg" media="(prefers-color-scheme: light)"><img src="https://opencode.ai/brand/badges/opencode-works-with-a-light-20.svg" alt="Works with OpenCode" height="20"></picture></a>
</p>

<p align="center"><a href="README.md">English</a> · 简体中文</p>

<p align="center">
  <picture>
    <source srcset="docs/assets/new-session-usage-dark.png" media="(prefers-color-scheme: dark)">
    <source srcset="docs/assets/new-session-usage-light.png" media="(prefers-color-scheme: light)">
    <img src="docs/assets/new-session-usage-light.png" alt="Rune 新会话的输入框下显示所选模型的额度" width="100%">
  </picture>
  <br>
  <sub>新会话中的用量详情 · 示例数据</sub>
</p>

## 安装

要求 OpenCode V2（`@opencode/plugin` 2.4.3 或更高版本）。Rune 窗口插件要求插件契约 1.15 或更高版本；契约 1.20 起的 Rune 对第三方插件默认拒绝特权能力，`plugin.toml` 已按需声明 `process` 和 `server-write`。

### 使用 Agent 安装

将以下指令复制到编程 Agent：

```text
按照 https://github.com/Pavior0/opencode-provider-usage/blob/main/README.zh-CN.md#安装步骤 安装 Provider Usage，根据当前客户端和服务端位置选择相应步骤，并保留现有配置。
```

### 安装步骤

**OpenCode 服务端。** 在服务端所在主机上，以运行服务端的用户身份执行：

```sh
opencode plugin add https://github.com/Pavior0/opencode-provider-usage.git
```

使用 TUI 时，安装至此完成。使用 Rune 时，还需在客户端安装窗口插件：

1. 确认 Rune 数据目录，即包含 `opencode.sqlite` 的目录。Stable 和 Beta 分别使用 `rune-opencode.stable` 和 `rune-opencode.beta`。首次安装 Rune 时，先启动一次以创建数据目录。

   | 平台    | Dev 数据目录                                                          |
   | ------- | --------------------------------------------------------------------- |
   | macOS   | `~/Library/Application Support/rune-opencode`                         |
   | Windows | `%APPDATA%\rune-opencode`                                             |
   | Linux   | `$XDG_DATA_HOME/rune-opencode`（默认 `~/.local/share/rune-opencode`） |

2. 克隆或下载本仓库，将 `rune/provider-usage` 整个目录复制到 `<Rune 数据目录>/plugins/provider-usage`。确认 `plugin.toml` 位于目标目录的根部。更新前保留已有的本地修改。
3. 重新打开 Rune，在授权提示中选择 **Enable**。更新已安装的插件时，可在 **Settings → Extensions → Plugins → Provider Usage → Reload** 重新加载。

参见 [Rune 插件安装文档](https://github.com/anomalyco/opencode/blob/dev/packages/desktop/crates/opencode-plugin-spec/docs/writing-a-plugin.md#8-run-and-install-it)。

## 使用

**Rune。** 在 **Settings → Provider usage** 查看用量与重置时间。新会话输入框下方的 **Usage Limits** 显示当前模型的额度详情；可通过 **Usage in new sessions** 隐藏此入口。

**TUI。** 运行 `/provider-usage`。

### 支持矩阵

| 额度来源                     | Rune 设置页 | Rune 新会话 | Rune 模型选择器 | TUI  |
| ---------------------------- | ----------- | ----------- | --------------- | ---- |
| OpenCode Go                  | 支持        | 支持        | Rune 内置       | —    |
| Codex（ChatGPT 登录）        | 支持        | 支持        | 支持            | 支持 |
| Codex CLI                    | 支持        | —           | —               | 支持 |
| Google AI（Antigravity CLI） | 支持        | 支持        | 支持            | 支持 |
| Qoder CLI                    | 支持        | 支持        | 支持            | 支持 |

新会话的额度详情和模型选择器的用量标记仅适用于兼容模型。

<p align="center">
  <picture>
    <source srcset="docs/assets/provider-usage-settings-dark.png" media="(prefers-color-scheme: dark)">
    <source srcset="docs/assets/provider-usage-settings-light.png" media="(prefers-color-scheme: light)">
    <img src="docs/assets/provider-usage-settings-light.png" alt="Rune 设置页显示 OpenCode Go、OpenAI 和 Antigravity 的额度" width="100%">
  </picture>
  <br>
  <sub>Provider usage 设置页 · 示例数据</sub>
</p>

## 配置

插件只对当前 OpenCode 工作区中可用的受支持 provider 按需查询用量。

在 **OpenAI → Usage source** 中可选择 **Automatic**、**ChatGPT account** 或 **Codex CLI**。自动模式优先使用 OpenCode 中的 ChatGPT 登录，其次使用 Codex CLI。

在 **Settings → Provider usage** 中，可为本地服务端设置 Codex、Antigravity 或 Qoder 可执行文件的绝对路径。清空该值可恢复自动检测。

服务端可以通过 `opencode.json(c)` 配置。参见[配置示例](examples/opencode.jsonc)。

| 选项                  | 默认    | 用途                                           |
| --------------------- | ------- | ---------------------------------------------- |
| `codex.path`          | 自动    | Codex 可执行文件路径，优先于 `CODEX_BIN`。     |
| `antigravity.path`    | 自动    | Antigravity 可执行文件路径，优先于 `AGY_BIN`。 |
| `codex.enabled`       | `true`  | 设为 `false` 停止 OpenAI 用量查询。            |
| `antigravity.enabled` | `true`  | 设为 `false` 停止 Antigravity 用量查询。       |
| `qoder.path`          | 自动    | Qoder CLI 可执行文件路径，优先于 `QODER_BIN`。 |
| `qoder.enabled`       | `true`  | 设为 `false` 停止 Qoder 用量查询。             |
| `qoder.providerId`    | `qoder` | Rune 中关联 Qoder 用量的 provider ID。         |

只有当前 OpenCode 工作区存在与 `qoder.providerId` 匹配的 provider 时，才显示 Qoder 用量。默认 ID 是 `qoder`；自定义 provider 请填写 `provider/model` 中斜杠前的实际 ID。查询时服务端按需加载官方 [Qoder Agent SDK](https://docs.qoder.com/cli/sdk/cost-usage)。请在服务端安装新版 Qoder CLI 并登录，或在服务端环境设置 `QODER_PERSONAL_ACCESS_TOKEN`。额度查询不会调用模型。

## 开发

```sh
bun install
bun run check
```

## 许可证

MIT，见 [LICENSE](LICENSE)。
