import { Rpc } from "@opencode/plugin/rpc"

export const UsageRpc = Rpc.define({
  id: "provider-usage",
  methods: {
    openai: {
      input: { type: "object", properties: {}, additionalProperties: false },
      output: {
        type: "object",
        properties: {
          message: { type: "string" },
          windows: {
            type: "array",
            items: {
              type: "object",
              properties: {
                label: { type: "string" },
                usedPercent: { type: "number" },
                resetsAt: { type: "number" },
              },
              required: ["label", "usedPercent"],
              additionalProperties: false,
            },
          },
        },
        required: ["windows"],
        additionalProperties: false,
      },
    },
  },
  events: {},
})
