export function quotaWindow(label: string, percent: number, resetsAt?: number | null) {
  return {
    label,
    usedPercent: Math.min(100, Math.max(0, percent)),
    ...(resetsAt && resetsAt > 0 ? { resetsAt: resetsAt * 1000 } : {}),
  }
}
