const fileNames = {
  openai: "codex.path",
  "antigravity-acp": "antigravity.path",
  qoder: "qoder.path",
}

const writer = `
const { access, constants, mkdir, rename, rm, stat, writeFile } = require("node:fs/promises");
const { randomUUID } = require("node:crypto");
const { basename, isAbsolute, join } = require("node:path");

async function save({ directory, file, path }) {
  if (!isAbsolute(directory) || basename(directory) !== "provider-usage" || !${JSON.stringify(Object.values(fileNames))}.includes(file)) {
    return { error: "The server did not provide a valid settings directory." };
  }

  const target = join(directory, file);
  if (!path) {
    await rm(target, { force: true });
    return { saved: true };
  }

  if (!isAbsolute(path) || /[\\r\\n]/.test(path)) return { error: "Enter an absolute executable path." };
  try {
    if (!(await stat(path)).isFile()) return { error: "Choose an executable file." };
    await access(path, process.platform === "win32" ? constants.F_OK : constants.X_OK);
  } catch {
    return { error: "The file is missing or is not executable." };
  }

  await mkdir(directory, { recursive: true, mode: 0o700 });
  const temporary = join(directory, "." + file + "." + randomUUID());
  try {
    await writeFile(temporary, path + "\\n", { flag: "wx", mode: 0o600 });
    await rename(temporary, target);
  } finally {
    await rm(temporary, { force: true });
  }
  return { saved: true };
}

try {
  console.log(JSON.stringify(await save(JSON.parse(await Bun.stdin.text()))));
} catch {
  console.log(JSON.stringify({ error: "Could not write the local OpenCode settings." }));
}
`

async function save(process, cli, provider, directory, path) {
  const spec = {
    args: ["-e", writer],
    stdin: JSON.stringify({ directory, file: fileNames[provider], path }),
    timeout: 15,
  }
  const programs = cli?.program ? [cli.program, "bun"] : ["bun"]
  for (const program of programs) {
    try {
      const result = await process.RunAsync({ ...spec, program, env: { BUN_BE_BUN: "1" } })
      if (!result.ok) continue
      const reply = JSON.parse(result.stdout.trim())
      if (reply.saved || reply.error) return reply
    } catch {
      // Try the standalone Bun executable if the embedded CLI runtime is unavailable.
    }
  }
  return { error: "No local Bun runtime is available to save the path." }
}

module.exports = { save }
