import { spawn, execSync } from "child_process";
import fs from "fs";
import path from "path";
import { updateEntry, getEntry, getQueue } from "./queue.js";
import { appendLog } from "./logs.js";
import type { WsServer } from "./index.js";

const WORKTREE_BASE = "/tmp/jira-automation";
const REPO_PATH = "/path/to/frontend";
const PROMPTS_DIR = path.join(process.env.HOME ?? "", ".jira-automation", "prompts");
const MAX_CONCURRENCY = 3;
const CLAUDE_BIN = path.join(process.env.HOME ?? "", ".local", "bin", "claude");

let wsServer: WsServer | null = null;
const activeProcesses = new Map<string, ReturnType<typeof spawn>>();
let runningCount = 0;

export function setWsServer(ws: WsServer): void {
  wsServer = ws;
}

export function reconcileQueueOnStartup(): void {
  const queue = getQueue();
  for (const entry of queue) {
    if (entry.ticketStatus === "planning" || entry.ticketStatus === "implementing") {
      // Process was killed mid-run — reset to pending so it can be restarted
      updateEntry(entry.key, { ticketStatus: "pending", errorMessage: "Server restarted mid-run" });
    }
  }
}

function broadcast(message: unknown): void {
  if (!wsServer) return;
  const data = JSON.stringify(message);
  wsServer.clients.forEach((client) => {
    if (client.readyState === 1) {
      client.send(data);
    }
  });
}

function sendLog(ticketKey: string, line: string): void {
  console.log(`[${ticketKey}] ${line}`);
  appendLog(ticketKey, line);
  broadcast({ type: "log", ticketKey, payload: line });
}

function sendStatus(ticketKey: string, status: string, extra?: Record<string, unknown>): void {
  broadcast({ type: "status", ticketKey, payload: { status, ...extra } });
}

export function createWorktree(ticketKey: string, branch: string): string {
  const worktreePath = path.join(WORKTREE_BASE, ticketKey);
  fs.mkdirSync(WORKTREE_BASE, { recursive: true });

  if (fs.existsSync(worktreePath)) {
    return worktreePath;
  }

  try {
    // Try creating a new branch from origin/master
    execSync(
      `git -C "${REPO_PATH}" worktree add "${worktreePath}" -b "${branch}" origin/master`,
      { encoding: "utf-8", stdio: "pipe" }
    );
  } catch {
    // Branch already exists from a previous run — reuse it
    execSync(
      `git -C "${REPO_PATH}" worktree add "${worktreePath}" "${branch}"`,
      { encoding: "utf-8", stdio: "pipe" }
    );
  }
  return worktreePath;
}

export function removeWorktree(ticketKey: string): void {
  const worktreePath = path.join(WORKTREE_BASE, ticketKey);
  try {
    execSync(
      `git -C "${REPO_PATH}" worktree remove --force "${worktreePath}"`,
      { encoding: "utf-8", stdio: "pipe" }
    );
  } catch {
    // Best effort
    try {
      fs.rmSync(worktreePath, { recursive: true, force: true });
    } catch {
      // ignore
    }
  }
}

function parseStreamLine(line: string, toolInputAccumulator: Map<number, string>): string | null {
  try {
    const event = JSON.parse(line) as Record<string, unknown>;
    const type = event.type as string | undefined;
    const index = (event.index as number | undefined) ?? 0;

    // Final result line: {"result":"...","stop_reason":"end_turn",...}
    if (typeof event.result === "string") {
      return event.result;
    }

    if (type === "content_block_start") {
      const block = event.content_block as Record<string, unknown> | undefined;
      if (block?.type === "tool_use") {
        toolInputAccumulator.set(index, "");
        return `[tool] ${block.name as string}`;
      }
    }

    if (type === "content_block_delta") {
      const delta = event.delta as Record<string, unknown> | undefined;
      if (delta?.type === "text_delta") return delta.text as string;
      if (delta?.type === "input_json_delta") {
        toolInputAccumulator.set(index, (toolInputAccumulator.get(index) ?? "") + ((delta.partial_json as string) ?? ""));
        return null;
      }
    }

    if (type === "content_block_stop" && toolInputAccumulator.has(index)) {
      toolInputAccumulator.delete(index);
      return null;
    }

    return null;
  } catch {
    return null;
  }
}

function cleanSummary(summary: string): string {
  return summary
    .replace(/^(\[?(fe|platform)\]?\s*[:\-]?\s*)+/i, "")
    .trim();
}

function buildPrompt(templatePath: string, vars: Record<string, string>): string {
  let content = fs.readFileSync(templatePath, "utf-8");
  for (const [key, value] of Object.entries(vars)) {
    content = content.replaceAll(`{{${key}}}`, value);
  }
  return content;
}

export function runPlanPhase(ticketKey: string): void {
  if (runningCount >= MAX_CONCURRENCY) {
    setTimeout(() => runPlanPhase(ticketKey), 5000);
    return;
  }

  const entry = getEntry(ticketKey);
  if (!entry) return;
  if (entry.ticketStatus !== "pending") return;
  if (activeProcesses.has(`${ticketKey}:plan`)) return;

  runningCount++;
  updateEntry(ticketKey, { ticketStatus: "planning" });
  sendStatus(ticketKey, "planning");

  // Create worktree
  const summarySlug = cleanSummary(entry.summary)
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 4)
    .join("-")
    .slice(0, 35)
    .replace(/-+$/, "");
  const branchName = `${ticketKey.toUpperCase()}-${summarySlug}`;
  let worktreePath: string;
  try {
    worktreePath = createWorktree(ticketKey, branchName);
  } catch (err) {
    runningCount--;
    const msg = err instanceof Error ? err.message : String(err);
    updateEntry(ticketKey, { ticketStatus: "failed", errorMessage: `Worktree creation failed: ${msg}` });
    sendStatus(ticketKey, "failed", { error: msg });
    return;
  }

  updateEntry(ticketKey, { worktreePath, branch: branchName });

  const promptPath = path.join(PROMPTS_DIR, "plan.md");
  const prompt = buildPrompt(promptPath, {
    TICKET_KEY: ticketKey,
    TICKET_SUMMARY: cleanSummary(entry.summary),
  });

  sendLog(ticketKey, `[runner] Starting Phase A (planning) for ${ticketKey}`);
  sendLog(ticketKey, `[runner] Worktree: ${worktreePath}`);

  console.log(`[runner] Spawning Phase A for ${ticketKey} in ${worktreePath}`);

  const proc = spawn(
    CLAUDE_BIN,
    ["--print", prompt, "--output-format", "stream-json", "--include-partial-messages", "--verbose", "--tools", "Bash,Read,Grep,Glob,Agent,WebSearch,WebFetch", "--dangerously-skip-permissions"],
    { cwd: worktreePath, env: { ...process.env }, stdio: ["ignore", "pipe", "pipe"] }
  );

  activeProcesses.set(`${ticketKey}:plan`, proc);
  sendLog(ticketKey, "[runner] Claude process started, waiting for output...");

  let textBuffer = "";
  let rawStdout = "";
  let stderrBuffer = "";
  let planFound = false;
  const toolInputs = new Map<number, string>();

  proc.stdout.on("data", (chunk: Buffer) => {
    const raw = chunk.toString();
    rawStdout += raw;
    for (const line of raw.split("\n")) {
      if (!line.trim()) continue;
      const extracted = parseStreamLine(line, toolInputs);
      if (extracted === null) continue;

      textBuffer += extracted;
      if (extracted.trim()) sendLog(ticketKey, extracted.trimEnd());
      if (!planFound && textBuffer.includes("PLAN_READY:")) {
        const idx = textBuffer.indexOf("PLAN_READY:");
        const lineEnd = textBuffer.indexOf("\n", idx);
        const sentinelLine = textBuffer.slice(idx, lineEnd === -1 ? undefined : lineEnd);
        if (sentinelLine.includes("{")) {
          try {
            const plan = JSON.parse(sentinelLine.slice("PLAN_READY:".length).trim()) as unknown;
            planFound = true;
            updateEntry(ticketKey, { ticketStatus: "awaiting-approval", plan });
            sendStatus(ticketKey, "awaiting-approval", { plan });
          } catch { /* incomplete JSON yet */ }
        }
      }
    }
  });

  proc.stderr.on("data", (chunk: Buffer) => {
    const text = chunk.toString();
    stderrBuffer += text;
    console.error(`[runner][stderr] ${text.trim()}`);
    for (const line of text.split("\n")) {
      if (line.trim()) sendLog(ticketKey, `[stderr] ${line}`);
    }
  });

  proc.on("close", (code) => {
    console.log(`[runner] Phase A closed for ${ticketKey} (code: ${code})`);
    console.log(`[runner] Phase A raw stdout (${rawStdout.length} bytes):\n${rawStdout.slice(-2000) || "(empty)"}`);
    if (stderrBuffer) console.error(`[runner] Phase A stderr:\n${stderrBuffer}`);
    runningCount--;
    activeProcesses.delete(`${ticketKey}:plan`);
    const currentEntry = getEntry(ticketKey);
    if (currentEntry?.ticketStatus === "planning") {
      // Sentinel may have spanned chunks — scan full buffer
      const idx = textBuffer.indexOf("PLAN_READY:");
      if (idx !== -1) {
        const lineEnd = textBuffer.indexOf("\n", idx);
        const sentinelLine = textBuffer.slice(idx, lineEnd === -1 ? undefined : lineEnd);
        try {
          const plan = JSON.parse(sentinelLine.slice("PLAN_READY:".length).trim()) as unknown;
          updateEntry(ticketKey, { ticketStatus: "awaiting-approval", plan });
          sendStatus(ticketKey, "awaiting-approval", { plan });
          return;
        } catch { /* fall through */ }
      }
      const tail = textBuffer.slice(-500).trim();
      const stderrTail = stderrBuffer.slice(-300).trim();
      console.error(`[runner] Phase A failed for ${ticketKey} — no PLAN_READY sentinel found`);
      if (tail) console.error(`[runner] Last stdout (${textBuffer.length} chars total):\n${tail}`);
      if (stderrTail) console.error(`[runner] Stderr:\n${stderrTail}`);
      const detail = [
        tail ? `Last output: ${tail}` : "",
        stderrTail ? `Stderr: ${stderrTail}` : "",
      ].filter(Boolean).join(" | ");
      const errMsg = `Phase A exited with code ${code ?? "null"} without producing a plan${detail ? ` — ${detail}` : ""}`;
      updateEntry(ticketKey, { ticketStatus: "failed", errorMessage: errMsg });
      sendStatus(ticketKey, "failed", { error: errMsg });
    }
    sendLog(ticketKey, `[runner] Phase A finished (exit code: ${code ?? "null"})`);
  });
}

export function runPlanRevisionPhase(ticketKey: string, feedback: string): void {
  const entry = getEntry(ticketKey);
  if (!entry || !entry.worktreePath) {
    sendStatus(ticketKey, "failed", { error: "No worktree path found" });
    return;
  }

  runningCount++;
  updateEntry(ticketKey, { ticketStatus: "planning", plan: null });
  sendStatus(ticketKey, "planning");

  const promptPath = path.join(PROMPTS_DIR, "revise-plan.md");
  const prompt = buildPrompt(promptPath, {
    TICKET_KEY: ticketKey,
    TICKET_SUMMARY: cleanSummary(entry.summary),
    FEEDBACK: feedback,
  });

  sendLog(ticketKey, `[runner] Revising plan for ${ticketKey}`);
  sendLog(ticketKey, `[runner] Feedback: ${feedback}`);

  const proc = spawn(
    CLAUDE_BIN,
    ["--print", prompt, "--output-format", "stream-json", "--include-partial-messages", "--verbose", "--tools", "Bash,Read,Grep,Glob,Agent,WebSearch,WebFetch", "--dangerously-skip-permissions"],
    { cwd: entry.worktreePath, env: { ...process.env }, stdio: ["ignore", "pipe", "pipe"] }
  );

  activeProcesses.set(`${ticketKey}:plan`, proc);
  sendLog(ticketKey, "[runner] Claude process started, waiting for output...");

  let textBuffer = "";
  let planFound = false;
  const toolInputs = new Map<number, string>();

  proc.stdout.on("data", (chunk: Buffer) => {
    const raw = chunk.toString();
    for (const line of raw.split("\n")) {
      if (!line.trim()) continue;
      const extracted = parseStreamLine(line, toolInputs);
      if (extracted === null) continue;
      textBuffer += extracted;
      if (extracted.trim()) sendLog(ticketKey, extracted.trimEnd());
      if (!planFound && textBuffer.includes("PLAN_READY:")) {
        const idx = textBuffer.indexOf("PLAN_READY:");
        const lineEnd = textBuffer.indexOf("\n", idx);
        const sentinelLine = textBuffer.slice(idx, lineEnd === -1 ? undefined : lineEnd);
        if (sentinelLine.includes("{")) {
          try {
            const plan = JSON.parse(sentinelLine.slice("PLAN_READY:".length).trim()) as unknown;
            planFound = true;
            updateEntry(ticketKey, { ticketStatus: "awaiting-approval", plan });
            sendStatus(ticketKey, "awaiting-approval", { plan });
          } catch { /* incomplete JSON yet */ }
        }
      }
    }
  });

  proc.stderr.on("data", (chunk: Buffer) => {
    const text = chunk.toString();
    for (const line of text.split("\n")) {
      if (line.trim()) sendLog(ticketKey, `[stderr] ${line}`);
    }
  });

  proc.on("close", (code) => {
    runningCount--;
    activeProcesses.delete(`${ticketKey}:plan`);
    const currentEntry = getEntry(ticketKey);
    if (currentEntry?.ticketStatus === "planning") {
      const idx = textBuffer.indexOf("PLAN_READY:");
      if (idx !== -1) {
        const lineEnd = textBuffer.indexOf("\n", idx);
        const sentinelLine = textBuffer.slice(idx, lineEnd === -1 ? undefined : lineEnd);
        try {
          const plan = JSON.parse(sentinelLine.slice("PLAN_READY:".length).trim()) as unknown;
          updateEntry(ticketKey, { ticketStatus: "awaiting-approval", plan });
          sendStatus(ticketKey, "awaiting-approval", { plan });
          return;
        } catch { /* fall through */ }
      }
      const errMsg = `Plan revision exited with code ${code ?? "null"} without producing a plan`;
      updateEntry(ticketKey, { ticketStatus: "failed", errorMessage: errMsg });
      sendStatus(ticketKey, "failed", { error: errMsg });
    }
    sendLog(ticketKey, `[runner] Plan revision finished (exit code: ${code ?? "null"})`);
  });
}

export function runImplementPhase(ticketKey: string): void {
  const entry = getEntry(ticketKey);
  if (!entry || !entry.worktreePath) {
    sendStatus(ticketKey, "failed", { error: "No worktree path found" });
    return;
  }

  runningCount++;
  updateEntry(ticketKey, { ticketStatus: "implementing" });
  sendStatus(ticketKey, "implementing");

  const promptPath = path.join(PROMPTS_DIR, "implement.md");
  const planJson = JSON.stringify(entry.plan ?? {});
  const prompt = buildPrompt(promptPath, {
    TICKET_KEY: ticketKey,
    TICKET_SUMMARY: cleanSummary(entry.summary),
    PLAN_JSON: planJson,
    BRANCH: entry.branch ?? `${ticketKey.toLowerCase()}-fix`,
  });

  sendLog(ticketKey, `[runner] Starting Phase B (implementation) for ${ticketKey}`);

  const proc = spawn(
    CLAUDE_BIN,
    ["--print", prompt, "--output-format", "stream-json", "--include-partial-messages", "--verbose", "--tools", "Bash,Edit,Read,Grep,Glob,Write,Agent,WebSearch,WebFetch", "--dangerously-skip-permissions"],
    { cwd: entry.worktreePath, env: { ...process.env }, stdio: ["ignore", "pipe", "pipe"] }
  );

  activeProcesses.set(`${ticketKey}:implement`, proc);
  sendLog(ticketKey, "[runner] Claude process started, waiting for output...");

  let implBuffer = "";
  const implToolInputs = new Map<number, string>();

  proc.stdout.on("data", (chunk: Buffer) => {
    const raw = chunk.toString();
    for (const line of raw.split("\n")) {
      if (!line.trim()) continue;
      const extracted = parseStreamLine(line, implToolInputs);
      if (extracted === null) continue;

      implBuffer += extracted;
      if (extracted.trim()) sendLog(ticketKey, extracted.trimEnd());
      if (implBuffer.includes("IMPLEMENTATION_DONE:")) {
        updateEntry(ticketKey, { ticketStatus: "awaiting-pr-approval" });
        sendStatus(ticketKey, "awaiting-pr-approval");
      }
    }
  });

  proc.stderr.on("data", (chunk: Buffer) => {
    const text = chunk.toString();
    for (const line of text.split("\n")) {
      if (line.trim()) sendLog(ticketKey, `[stderr] ${line}`);
    }
  });

  proc.on("close", (code) => {
    runningCount--;
    activeProcesses.delete(`${ticketKey}:implement`);
    const currentEntry = getEntry(ticketKey);
    if (currentEntry?.ticketStatus === "implementing") {
      const errMsg = `Phase B exited with code ${code ?? "null"} without completing implementation`;
      updateEntry(ticketKey, { ticketStatus: "failed", errorMessage: errMsg });
      sendStatus(ticketKey, "failed", { error: errMsg });
    }
    sendLog(ticketKey, `[runner] Phase B finished (exit code: ${code ?? "null"})`);
  });
}

export function runPrPhase(ticketKey: string, prTitle?: string): void {
  const entry = getEntry(ticketKey);
  if (!entry || !entry.worktreePath) {
    sendStatus(ticketKey, "failed", { error: "No worktree path found" });
    return;
  }

  runningCount++;
  updateEntry(ticketKey, { ticketStatus: "implementing" });
  sendStatus(ticketKey, "implementing");

  const cleanedSummary = cleanSummary(entry.summary);
  const resolvedTitle = prTitle ?? `[${ticketKey}]: ${cleanedSummary}`;

  const promptPath = path.join(PROMPTS_DIR, "create-pr.md");
  const prompt = buildPrompt(promptPath, {
    TICKET_KEY: ticketKey,
    TICKET_SUMMARY: cleanedSummary,
    PR_TITLE: resolvedTitle,
    BRANCH: entry.branch ?? `${ticketKey.toLowerCase()}-fix`,
  });

  sendLog(ticketKey, `[runner] Starting Phase C (PR creation) for ${ticketKey}`);

  const proc = spawn(
    CLAUDE_BIN,
    ["--print", prompt, "--output-format", "stream-json", "--include-partial-messages", "--verbose", "--tools", "Bash", "--dangerously-skip-permissions"],
    { cwd: entry.worktreePath, env: { ...process.env }, stdio: ["ignore", "pipe", "pipe"] }
  );

  activeProcesses.set(`${ticketKey}:pr`, proc);
  sendLog(ticketKey, "[runner] Claude process started, waiting for output...");

  let prBuffer = "";
  const prToolInputs = new Map<number, string>();

  proc.stdout.on("data", (chunk: Buffer) => {
    const raw = chunk.toString();
    for (const line of raw.split("\n")) {
      if (!line.trim()) continue;
      const extracted = parseStreamLine(line, prToolInputs);
      if (extracted === null) continue;

      prBuffer += extracted;
      if (extracted.trim()) sendLog(ticketKey, extracted.trimEnd());
      if (prBuffer.includes("PR_CREATED:")) {
        const idx = prBuffer.indexOf("PR_CREATED:");
        const lineEnd = prBuffer.indexOf("\n", idx);
        const prUrl = prBuffer.slice(idx + "PR_CREATED:".length, lineEnd === -1 ? undefined : lineEnd).trim();
        if (prUrl) {
          updateEntry(ticketKey, { ticketStatus: "done", prUrl });
          sendStatus(ticketKey, "done", { prUrl });
        }
      }
    }
  });

  proc.stderr.on("data", (chunk: Buffer) => {
    const text = chunk.toString();
    for (const line of text.split("\n")) {
      if (line.trim()) sendLog(ticketKey, `[stderr] ${line}`);
    }
  });

  proc.on("close", (code) => {
    runningCount--;
    activeProcesses.delete(`${ticketKey}:pr`);
    const currentEntry = getEntry(ticketKey);
    if (currentEntry?.ticketStatus === "implementing") {
      const errMsg = `Phase C exited with code ${code ?? "null"} without creating a PR`;
      updateEntry(ticketKey, { ticketStatus: "failed", errorMessage: errMsg });
      sendStatus(ticketKey, "failed", { error: errMsg });
    }
    sendLog(ticketKey, `[runner] Phase C finished (exit code: ${code ?? "null"})`);
    if (currentEntry?.ticketStatus === "done") {
      removeWorktree(ticketKey);
    }
  });
}

export function runRevisionPhase(ticketKey: string, feedback: string): void {
  const entry = getEntry(ticketKey);
  if (!entry || !entry.worktreePath) {
    sendStatus(ticketKey, "failed", { error: "No worktree path found" });
    return;
  }

  runningCount++;
  updateEntry(ticketKey, { ticketStatus: "implementing" });
  sendStatus(ticketKey, "implementing");

  const promptPath = path.join(PROMPTS_DIR, "revise.md");
  const prompt = buildPrompt(promptPath, {
    TICKET_KEY: ticketKey,
    TICKET_SUMMARY: cleanSummary(entry.summary),
    BRANCH: entry.branch ?? `${ticketKey.toLowerCase()}-fix`,
    FEEDBACK: feedback,
  });

  sendLog(ticketKey, `[runner] Starting revision phase for ${ticketKey}`);
  sendLog(ticketKey, `[runner] Feedback: ${feedback}`);

  const proc = spawn(
    CLAUDE_BIN,
    ["--print", prompt, "--output-format", "stream-json", "--include-partial-messages", "--verbose", "--tools", "Bash,Edit,Read,Grep,Glob,Write,Agent,WebSearch,WebFetch", "--dangerously-skip-permissions"],
    { cwd: entry.worktreePath, env: { ...process.env }, stdio: ["ignore", "pipe", "pipe"] }
  );

  activeProcesses.set(`${ticketKey}:implement`, proc);
  sendLog(ticketKey, "[runner] Claude process started, waiting for output...");

  let revBuffer = "";
  const revToolInputs = new Map<number, string>();

  proc.stdout.on("data", (chunk: Buffer) => {
    const raw = chunk.toString();
    for (const line of raw.split("\n")) {
      if (!line.trim()) continue;
      const extracted = parseStreamLine(line, revToolInputs);
      if (extracted === null) continue;
      revBuffer += extracted;
      if (extracted.trim()) sendLog(ticketKey, extracted.trimEnd());
      if (revBuffer.includes("IMPLEMENTATION_DONE:")) {
        updateEntry(ticketKey, { ticketStatus: "awaiting-pr-approval" });
        sendStatus(ticketKey, "awaiting-pr-approval");
      }
    }
  });

  proc.stderr.on("data", (chunk: Buffer) => {
    const text = chunk.toString();
    for (const line of text.split("\n")) {
      if (line.trim()) sendLog(ticketKey, `[stderr] ${line}`);
    }
  });

  proc.on("close", (code) => {
    runningCount--;
    activeProcesses.delete(`${ticketKey}:implement`);
    const currentEntry = getEntry(ticketKey);
    if (currentEntry?.ticketStatus === "implementing") {
      const errMsg = `Revision phase exited with code ${code ?? "null"} without completing`;
      updateEntry(ticketKey, { ticketStatus: "failed", errorMessage: errMsg });
      sendStatus(ticketKey, "failed", { error: errMsg });
    }
    sendLog(ticketKey, `[runner] Revision phase finished (exit code: ${code ?? "null"})`);
  });
}

export function cancelTicket(ticketKey: string): void {
  for (const phase of ["plan", "implement", "pr"]) {
    const proc = activeProcesses.get(`${ticketKey}:${phase}`);
    if (proc) {
      proc.kill("SIGTERM");
      activeProcesses.delete(`${ticketKey}:${phase}`);
    }
  }
  runningCount = Math.max(0, runningCount - 1);
}

export function runQueue(): void {
  const queue = getQueue();
  const pending = queue.filter((e) => e.ticketStatus === "pending");
  for (const entry of pending) {
    if (runningCount >= MAX_CONCURRENCY) break;
    runPlanPhase(entry.key);
  }
}
