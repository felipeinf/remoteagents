import { readFile, readdir, realpath, stat } from "node:fs/promises";
import { homedir } from "node:os";
import { resolve } from "node:path";

export function parseCdTarget(text: string): string | null {
  const trimmed = text.trim();
  if (trimmed === "cd") return "";
  if (!trimmed.startsWith("cd ")) return null;
  return unquote(trimmed.slice(3).trim());
}

export function parseCatTarget(text: string): string | null {
  const trimmed = text.trim();
  if (!trimmed.startsWith("cat ")) return null;
  return unquote(trimmed.slice(4).trim());
}

export async function resolveDirectory(target: string, cwd: string, previousCwd: string): Promise<string> {
  const expanded = expandTarget(target, previousCwd);
  const path = expanded.startsWith("/") ? expanded : resolve(cwd, expanded);
  const info = await stat(path);
  if (!info.isDirectory()) throw new Error(`cd: not a directory: ${target || "~"}`);
  return realpath(path);
}

export async function listDirectory(cwd: string, includeHidden = false): Promise<string> {
  const entries = await readdir(cwd, { withFileTypes: true });
  return entries
    .filter((entry) => includeHidden || !entry.name.startsWith("."))
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((entry) => entry.isDirectory() ? `${entry.name}/` : entry.name)
    .join("\n") || "(empty)";
}

export async function readTextFile(target: string, cwd: string): Promise<string> {
  if (!target) throw new Error("cat: missing file");
  const path = resolve(cwd, expandTarget(target, cwd));
  const info = await stat(path);
  if (info.isDirectory()) throw new Error(`cat: is a directory: ${target}`);
  return readFile(path, "utf8");
}

function expandTarget(target: string, previousCwd: string): string {
  if (!target || target === "~") return homedir();
  if (target === "-") return previousCwd;
  if (target.startsWith("~/")) return resolve(homedir(), target.slice(2));
  return target;
}

function unquote(value: string): string {
  if (
    (value.startsWith('"') && value.endsWith('"')) ||
    (value.startsWith("'") && value.endsWith("'"))
  ) {
    return value.slice(1, -1);
  }
  return value;
}
