import fs from "fs";
import path from "path";

const LOGS_DIR = path.join(process.env.HOME ?? "", ".jira-automation", "logs");

function ensureDir(): void {
  fs.mkdirSync(LOGS_DIR, { recursive: true });
}

function logFile(key: string): string {
  return path.join(LOGS_DIR, `${key}.jsonl`);
}

export function appendLog(key: string, line: string): void {
  ensureDir();
  fs.appendFileSync(logFile(key), JSON.stringify(line) + "\n");
}

export function getLogsForKey(key: string): string[] {
  try {
    return fs
      .readFileSync(logFile(key), "utf-8")
      .split("\n")
      .filter(Boolean)
      .map((l) => JSON.parse(l) as string);
  } catch {
    return [];
  }
}

export function getAllLogs(): Record<string, string[]> {
  ensureDir();
  const result: Record<string, string[]> = {};
  try {
    for (const file of fs.readdirSync(LOGS_DIR)) {
      if (!file.endsWith(".jsonl")) continue;
      const key = file.replace(".jsonl", "");
      result[key] = getLogsForKey(key);
    }
  } catch { /* ignore */ }
  return result;
}

export function clearLogs(key: string): void {
  try { fs.unlinkSync(logFile(key)); } catch { /* ignore */ }
}
