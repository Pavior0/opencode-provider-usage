import { accessSync, constants, statSync } from "node:fs"
import { homedir } from "node:os"
import { delimiter, isAbsolute, join, resolve } from "node:path"

export function findExecutable(name: "agy" | "codex" | "qodercli", override?: string) {
  const home = homedir()
  const windows = process.platform === "win32"
  const binary = windows ? `${name}.exe` : name
  const configured = override?.trim()
  const candidates = configured
    ? [isAbsolute(configured) ? configured : resolve(configured.replace(/^~(?=[\\/])/, home))]
    : [
        ...(process.env.PATH ?? "")
          .split(delimiter)
          .filter(isAbsolute)
          .map((dir) => join(dir, binary)),
        join(home, ".local", "bin", binary),
        join(home, ".bun", "bin", binary),
        join(home, "bin", binary),
        ...(windows
          ? [join(process.env.LOCALAPPDATA || home, "Programs", "Antigravity", "bin", binary)]
          : [`/opt/homebrew/bin/${binary}`, `/usr/local/bin/${binary}`]),
      ]
  return candidates.find((file) => {
    try {
      if (!statSync(file).isFile()) return false
      accessSync(file, windows ? constants.F_OK : constants.X_OK)
      return true
    } catch {
      return false
    }
  })
}
