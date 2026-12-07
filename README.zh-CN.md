# opencode-provider-usage

[English](README.md) · 简体中文

在 OpenCode (Rune) 的模型选择器中，OpenAI 模型行会显示当前 Codex 账号所有额度窗口中的最高已用百分比。在命令面板选择 **OpenAI usage**，或输入 `/openai-usage`，可以查看每个窗口的用量和重置时间。

## 要求

- OpenCode V2 server，支持 Effect 插件 API（`@opencode/plugin` 2.4.3）。
- OpenCode (Rune) 插件契约 1.15 或更新版本。
- OpenCode 里的 OpenAI provider 使用 **Codex browser (legacy)** 或 **Codex device code (legacy)** 登录，并走原生 Codex 端点。

**Sign in with ChatGPT**（token sharing）用的是另一份额度，请在 **ChatGPT Settings → Usage** 查看。API key 和自定义 OpenAI 网关也不显示该标签。

## 安装

在工作区所用的 OpenCode server 上安装服务端插件：

```sh
opencode plugin add https://github.com/Pavior0/opencode-provider-usage.git
```

安装后的配置见 [examples/opencode.jsonc](examples/opencode.jsonc)。首次安装请用 `plugin add` 拉取 Git 包。在运行 Rune 的机器上克隆仓库，再加载窗口插件：

```sh
git clone https://github.com/Pavior0/opencode-provider-usage.git
opencode-desktop --live --plugin-dir ./opencode-provider-usage/rune/provider-usage
```

macOS 的 Rune 可执行文件在 app bundle 的 `Contents/MacOS/opencode-desktop`。持久安装可以把整个 `rune/provider-usage` 文件夹放进 [Rune 的插件目录](https://github.com/anomalyco/opencode-rune/blob/dev/crates/opencode-plugin-spec/docs/writing-a-plugin.md)。

## 查询逻辑

OpenCode server 使用它当前的 OpenAI 账号查询 Codex 用量接口。Rune 只接收窗口名称、百分比和重置时间。插件不会读取 Codex CLI 的本地凭证文件，也不会发送推理请求。

## 开发

```sh
bun install
bun run check
```

MIT，见 [LICENSE](LICENSE)。
