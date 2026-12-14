import { execFile, execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync } from "node:fs";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);

export function stableId(prefix: string, seed: string): string {
  return `${prefix}:${createHash("sha256").update(seed).digest("hex").slice(0, 16)}`;
}

export function normalizePath(input: string): string {
  if (!input) return "";
  const cleaned = input.trim().replace(/^file:\/\/\/?/i, "");
  const normalized = path.normalize(cleaned);
  return process.platform === "win32" ? normalized.toLowerCase() : normalized;
}

export function prettyPath(input: string): string {
  if (!input) return "";
  return input.replace(/\\/g, "/");
}

export function repoNameFromCwd(cwd: string): string {
  if (!cwd) return "";
  const clean = cwd.replace(/[\\/]+$/, "");
  return path.basename(clean);
}

export function cleanText(text: string, maxLen = 280): string {
  const single = text.replace(/\s+/g, " ").trim();
  const chars = [...single];
  return chars.length > maxLen ? `${chars.slice(0, maxLen).join("")}…` : single;
}

export function extractUrls(text: string): string[] {
  const matches = text.match(/https?:\/\/[^\s<>"'`)\]]+/g) ?? [];
  const cleaned = matches.map((u) => u.replace(/[.,;:!?]+$/, ""));
  return [...new Set(cleaned)].slice(0, 20);
}

export function extractGithubRepos(text: string): string[] {
  const repos = new Set<string>();
  for (const m of text.matchAll(/github\.com\/([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)(?:\/(?:pull|issues)\/\d+)?/gi)) {
    const repo = m[1].replace(/\.git$/i, "");
    if (!repo.startsWith("settings/")) repos.add(repo);
  }
  return [...repos];
}

export function extractPrAnchor(text: string): string | null {
  const m = /github\.com\/([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)\/(?:pull|issues)\/(\d+)/i.exec(text);
  return m ? `github:${m[1].toLowerCase()}#${m[2]}` : null;
}

export function extractFeishuDocAnchor(text: string): string | null {
  const m = /(?:feishu\.cn|larkoffice\.com)\/(?:docx|wiki|docs|sheets|base)\/([A-Za-z0-9_-]+)/i.exec(text);
  return m ? `feishu-doc:${m[1]}` : null;
}

export function extractGoogleDocAnchor(text: string): string | null {
  const m = /docs\.google\.com\/(?:document|spreadsheets|presentation)\/d\/([A-Za-z0-9_-]+)/i.exec(text);
  return m ? `gdoc:${m[1]}` : null;
}

export function anchorForRepo(repo: string): string {
  return `repo:${repo.trim().toLowerCase()}`;
}

export function anchorForCwd(cwd: string): string {
  const base = repoNameFromCwd(cwd).toLowerCase();
  return base ? `workspace:${base}` : `path:${normalizePath(cwd)}`;
}

export function resolveCommand(bin: string): { file: string; prefixArgs: string[] } | null {
  const pathEnv = process.env.PATH ?? "";
  const dirs = pathEnv.split(path.delimiter).filter(Boolean);
  if (process.platform === "win32") {
    const exts = [".exe", ".cmd", ".bat"];
    for (const dir of dirs) {
      for (const ext of exts) {
        const full = path.join(dir, bin.endsWith(ext) ? bin : `${bin}${ext}`);
        if (existsSync(full)) {
          if (ext === ".cmd" || ext === ".bat") {
            return { file: process.env.ComSpec || "cmd.exe", prefixArgs: ["/d", "/s", "/c", full] };
          }
          return { file: full, prefixArgs: [] };
        }
      }
    }
    return null;
  }
  for (const dir of dirs) {
    const full = path.join(dir, bin);
    if (existsSync(full)) return { file: full, prefixArgs: [] };
  }
  return null;
}

export async function runCli(
  bin: string,
  args: string[],
  options: { cwd?: string; timeoutMs?: number; env?: Record<string, string | undefined> } = {},
): Promise<{ ok: boolean; stdout: string; stderr: string; code: number }> {
  const resolved = resolveCommand(bin);
  if (!resolved) {
    return { ok: false, stdout: "", stderr: `${bin} not found on PATH`, code: 127 };
  }
  try {
    const { stdout, stderr } = await execFileAsync(resolved.file, [...resolved.prefixArgs, ...args], {
      cwd: options.cwd,
      timeout: options.timeoutMs ?? 15_000,
      maxBuffer: 16 * 1024 * 1024,
      windowsHide: true,
      env: options.env ? { ...process.env, ...options.env } : process.env,
    });
    return { ok: true, stdout: stdout ?? "", stderr: stderr ?? "", code: 0 };
  } catch (err: any) {
    return {
      ok: false,
      stdout: String(err?.stdout ?? ""),
      stderr: String(err?.stderr ?? err?.message ?? ""),
      code: typeof err?.code === "number" ? err.code : 1,
    };
  }
}

export function runCliSync(
  bin: string,
  args: string[],
  options: { cwd?: string; timeoutMs?: number } = {},
): { ok: boolean; stdout: string; stderr: string } {
  const resolved = resolveCommand(bin);
  if (!resolved) return { ok: false, stdout: "", stderr: `${bin} not found` };
  try {
    const stdout = execFileSync(resolved.file, [...resolved.prefixArgs, ...args], {
      cwd: options.cwd,
      timeout: options.timeoutMs ?? 8_000,
      encoding: "utf8",
      windowsHide: true,
      stdio: ["ignore", "pipe", "pipe"],
    });
    return { ok: true, stdout, stderr: "" };
  } catch (err: any) {
    return { ok: false, stdout: String(err?.stdout ?? ""), stderr: String(err?.stderr ?? err?.message ?? "") };
  }
}

export function parseJsonSafe<T>(text: string): T | null {
  try {
    return JSON.parse(text) as T;
  } catch {
    return null;
  }
}

export function hoursSince(isoTime: string, now = Date.now()): number {
  const t = Date.parse(isoTime);
  if (!Number.isFinite(t)) return 9999;
  return Math.max(0, (now - t) / 3_600_000);
}

export function formatRelativeZh(isoTime: string, now = Date.now()): string {
  const t = Date.parse(isoTime);
  if (!Number.isFinite(t)) return "";
  const diffMin = Math.round((now - t) / 60_000);
  if (diffMin < 0) {
    const ahead = -diffMin;
    if (ahead < 60) return `${ahead} 分钟后`;
    if (ahead < 24 * 60) return `${Math.round(ahead / 60)} 小时后`;
    return `${Math.round(ahead / 1440)} 天后`;
  }
  if (diffMin < 2) return "刚刚";
  if (diffMin < 60) return `${diffMin} 分钟前`;
  if (diffMin < 24 * 60) return `${Math.round(diffMin / 60)} 小时前`;
  return `${Math.round(diffMin / 1440)} 天前`;
}
