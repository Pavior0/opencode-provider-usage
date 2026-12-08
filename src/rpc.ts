import { Rpc } from "@opencode/plugin/rpc"
import { Schema } from "effect"

export const ProviderId = Schema.Literals(["openai", "antigravity-acp", "qoder"])
export type ProviderId = typeof ProviderId.Type
export const OpenAISource = Schema.Literals(["auto", "chatgpt", "codex"])
export type OpenAISource = typeof OpenAISource.Type

const Window = Schema.Struct({
  label: Schema.String,
  group: Schema.optionalKey(Schema.String),
  usedPercent: Schema.Finite,
  credits: Schema.optionalKey(
    Schema.Struct({
      used: Schema.Finite,
      total: Schema.Finite,
    }),
  ),
  resetsAt: Schema.optionalKey(Schema.Finite),
  family: Schema.optionalKey(Schema.Literals(["gemini", "third-party"])),
})
const Source = Schema.Literals(["opencode", "codex", "agy", "qodercli"])
const Usage = Schema.Struct({
  source: Schema.optionalKey(Source),
  message: Schema.optionalKey(Schema.String),
  windows: Schema.Array(Window),
})
export type Usage = typeof Usage.Type

const Report = Schema.Struct({
  provider: ProviderId,
  modelProviderId: Schema.optionalKey(Schema.String),
  enabled: Schema.Boolean,
  configurable: Schema.Boolean,
  executable: Schema.optionalKey(Schema.String),
  pathOverride: Schema.optionalKey(Schema.String),
  openaiSource: Schema.optionalKey(OpenAISource),
  ...Usage.fields,
})

export const UsageRpc = Rpc.define({
  id: "provider-usage",
  methods: {
    list: {
      input: Schema.toStandardSchemaV1(Schema.Struct({})),
      output: Schema.toStandardSchemaV1(
        Schema.Struct({
          providers: Schema.Array(ProviderId),
          go: Schema.optionalKey(Schema.Boolean),
        }),
      ),
    },
    read: {
      input: Schema.toStandardSchemaV1(
        Schema.Struct({
          providers: Schema.optionalKey(Schema.Array(ProviderId)),
          modelProviders: Schema.optionalKey(Schema.Array(Schema.String)),
          picker: Schema.optionalKey(Schema.Boolean),
          fresh: Schema.optionalKey(Schema.Boolean),
        }),
      ),
      output: Schema.toStandardSchemaV1(
        Schema.Struct({
          reports: Schema.Array(Report),
          pathDirectory: Schema.optionalKey(Schema.String),
        }),
      ),
    },
    openai: {
      input: Schema.toStandardSchemaV1(Schema.Struct({})),
      output: Schema.toStandardSchemaV1(Usage),
    },
    setEnabled: {
      input: Schema.toStandardSchemaV1(
        Schema.Struct({ provider: ProviderId, enabled: Schema.Boolean }),
      ),
      output: Schema.toStandardSchemaV1(Schema.Struct({ enabled: Schema.Boolean })),
    },
    setOpenAISource: {
      input: Schema.toStandardSchemaV1(Schema.Struct({ source: OpenAISource })),
      output: Schema.toStandardSchemaV1(Schema.Struct({ source: OpenAISource })),
    },
  },
  events: {},
})
