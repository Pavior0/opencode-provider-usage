import { Rpc } from "@opencode/plugin/rpc"
import { Schema } from "effect"

export const ProviderId = Schema.Literals(["openai", "antigravity-acp"])
export type ProviderId = typeof ProviderId.Type

const Window = Schema.Struct({
  label: Schema.String,
  group: Schema.optionalKey(Schema.String),
  usedPercent: Schema.Finite,
  resetsAt: Schema.optionalKey(Schema.Finite),
  family: Schema.optionalKey(Schema.Literals(["gemini", "third-party"])),
})
const Source = Schema.Literals(["opencode", "codex", "agy"])
const Usage = Schema.Struct({
  source: Schema.optionalKey(Source),
  message: Schema.optionalKey(Schema.String),
  windows: Schema.Array(Window),
})
export type Usage = typeof Usage.Type

const Report = Schema.Struct({
  provider: ProviderId,
  enabled: Schema.Boolean,
  configurable: Schema.Boolean,
  executable: Schema.optionalKey(Schema.String),
  pathOverride: Schema.optionalKey(Schema.String),
  ...Usage.fields,
})

export const UsageRpc = Rpc.define({
  id: "provider-usage",
  methods: {
    read: {
      input: Schema.toStandardSchemaV1(
        Schema.Struct({
          providers: Schema.optionalKey(Schema.Array(ProviderId)),
          picker: Schema.optionalKey(Schema.Boolean),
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
  },
  events: {},
})
