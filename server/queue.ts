import fs from "fs";
import path from "path";

const QUEUE_PATH = path.join(process.env.HOME ?? "", ".jira-automation", "queue.json");

export type TicketStatus =
  | "pending"
  | "planning"
  | "awaiting-approval"
  | "implementing"
  | "done"
  | "failed"
  | "rejected";

export type QueueEntry = {
  id: string;
  key: string;
  summary: string;
  type: string;
  priority: string;
  status: string;
  ticketStatus: TicketStatus;
  worktreePath: string | null;
  branch: string | null;
  plan: unknown | null;
  prUrl: string | null;
  errorMessage: string | null;
  addedAt: string;
  updatedAt: string;
};

type QueueState = {
  entries: QueueEntry[];
};

function load(): QueueState {
  try {
    const raw = fs.readFileSync(QUEUE_PATH, "utf-8");
    return JSON.parse(raw) as QueueState;
  } catch {
    return { entries: [] };
  }
}

function save(state: QueueState): void {
  fs.writeFileSync(QUEUE_PATH, JSON.stringify(state, null, 2), "utf-8");
}

export function getQueue(): QueueEntry[] {
  return load().entries;
}

export function addToQueue(tickets: Omit<QueueEntry, "ticketStatus" | "worktreePath" | "branch" | "plan" | "prUrl" | "errorMessage" | "addedAt" | "updatedAt">[]): QueueEntry[] {
  const state = load();
  const now = new Date().toISOString();
  const newEntries = tickets
    .filter((t) => !state.entries.find((e) => e.key === t.key))
    .map((t) => ({
      ...t,
      ticketStatus: "pending" as TicketStatus,
      worktreePath: null,
      branch: null,
      plan: null,
      prUrl: null,
      errorMessage: null,
      addedAt: now,
      updatedAt: now,
    }));
  state.entries.push(...newEntries);
  save(state);
  return state.entries;
}

export function removeFromQueue(key: string): QueueEntry[] {
  const state = load();
  state.entries = state.entries.filter((e) => e.key !== key);
  save(state);
  return state.entries;
}

export function reorderQueue(keys: string[]): QueueEntry[] {
  const state = load();
  const map = new Map(state.entries.map((e) => [e.key, e]));
  state.entries = keys.map((k) => map.get(k)).filter(Boolean) as QueueEntry[];
  save(state);
  return state.entries;
}

export function updateEntry(key: string, updates: Partial<QueueEntry>): QueueEntry | null {
  const state = load();
  const idx = state.entries.findIndex((e) => e.key === key);
  if (idx === -1) return null;
  state.entries[idx] = { ...state.entries[idx], ...updates, updatedAt: new Date().toISOString() };
  save(state);
  return state.entries[idx];
}

export function getEntry(key: string): QueueEntry | null {
  return load().entries.find((e) => e.key === key) ?? null;
}
