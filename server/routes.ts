import { Router } from "express";
import {
  getQueue,
  addToQueue,
  removeFromQueue,
  reorderQueue,
  updateEntry,
} from "./queue.js";
import { listAssignedTickets } from "./jira.js";
import { execSync } from "child_process";
import { runPlanPhase, runImplementPhase, runPrPhase, runRevisionPhase, runPlanRevisionPhase, cancelTicket, removeWorktree, runQueue } from "./runner.js";
import { getAllLogs, clearLogs } from "./logs.js";
import { getTicket } from "./jira.js";

const router = Router();

// GET /api/tickets — fetch assigned Jira tickets
router.get("/tickets", (_req, res) => {
  try {
    const tickets = listAssignedTickets();
    res.json(tickets);
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
});

// GET /api/queue
router.get("/queue", (_req, res) => {
  res.json(getQueue());
});

// GET /api/tickets/:key — fetch a single ticket by key
router.get("/tickets/:key", (req, res) => {
  const { key } = req.params;
  try {
    const ticket = getTicket(key);
    if (!ticket) {
      res.status(404).json({ error: `Ticket ${key} not found` });
      return;
    }
    res.json(ticket);
  } catch (err) {
    res.status(500).json({ error: String(err) });
  }
});

// GET /api/logs
router.get("/logs", (_req, res) => {
  res.json(getAllLogs());
});

// POST /api/queue — add tickets
router.post("/queue", (req, res) => {
  const { tickets } = req.body as { tickets: Parameters<typeof addToQueue>[0] };
  if (!Array.isArray(tickets)) {
    res.status(400).json({ error: "tickets must be an array" });
    return;
  }
  const queue = addToQueue(tickets);
  res.json(queue);
});

// DELETE /api/queue/:key
router.delete("/queue/:key", (req, res) => {
  const { key } = req.params;
  cancelTicket(key);
  removeWorktree(key);
  clearLogs(key);
  const queue = removeFromQueue(key);
  res.json(queue);
});

// PUT /api/queue/reorder
router.put("/queue/reorder", (req, res) => {
  const { keys } = req.body as { keys: string[] };
  if (!Array.isArray(keys)) {
    res.status(400).json({ error: "keys must be an array" });
    return;
  }
  const queue = reorderQueue(keys);
  res.json(queue);
});

// POST /api/queue/run — start running all pending tickets
router.post("/queue/run", (_req, res) => {
  runQueue();
  res.json({ started: true });
});

// POST /api/queue/:key/approve — approve plan and start implementation
router.post("/queue/:key/approve", (req, res) => {
  const { key } = req.params;
  const entry = updateEntry(key, { ticketStatus: "awaiting-approval" });
  if (!entry) {
    res.status(404).json({ error: "Ticket not found" });
    return;
  }
  runImplementPhase(key);
  res.json({ started: true });
});

// POST /api/queue/:key/reject — reject plan
router.post("/queue/:key/reject", (req, res) => {
  const { key } = req.params;
  cancelTicket(key);
  const entry = updateEntry(key, { ticketStatus: "rejected" });
  if (!entry) {
    res.status(404).json({ error: "Ticket not found" });
    return;
  }
  res.json(entry);
});

// POST /api/queue/:key/retry — retry a failed ticket
router.post("/queue/:key/retry", (req, res) => {
  const { key } = req.params;
  updateEntry(key, { ticketStatus: "pending", errorMessage: null, plan: null });
  runPlanPhase(key);
  res.json({ started: true });
});

// POST /api/queue/:key/run — run a single pending ticket
router.post("/queue/:key/run", (req, res) => {
  const { key } = req.params;
  runPlanPhase(key);
  res.json({ started: true });
});

// POST /api/queue/:key/approve-pr — approve implementation and create PR
router.post("/queue/:key/approve-pr", (req, res) => {
  const { key } = req.params;
  const { title } = req.body as { title?: string };
  const entry = updateEntry(key, { ticketStatus: "awaiting-pr-approval" });
  if (!entry) {
    res.status(404).json({ error: "Ticket not found" });
    return;
  }
  runPrPhase(key, title);
  res.json({ started: true });
});

// POST /api/queue/:key/request-plan-changes — send feedback on the plan and re-plan
router.post("/queue/:key/request-plan-changes", (req, res) => {
  const { key } = req.params;
  const { feedback } = req.body as { feedback: string };
  if (!feedback?.trim()) {
    res.status(400).json({ error: "feedback is required" });
    return;
  }
  const entry = getQueue().find((e) => e.key === key);
  if (!entry) {
    res.status(404).json({ error: "Ticket not found" });
    return;
  }
  runPlanRevisionPhase(key, feedback.trim());
  res.json({ started: true });
});

// POST /api/queue/:key/request-changes — send revision feedback and re-implement
router.post("/queue/:key/request-changes", (req, res) => {
  const { key } = req.params;
  const { feedback } = req.body as { feedback: string };
  if (!feedback?.trim()) {
    res.status(400).json({ error: "feedback is required" });
    return;
  }
  const entry = getQueue().find((e) => e.key === key);
  if (!entry) {
    res.status(404).json({ error: "Ticket not found" });
    return;
  }
  runRevisionPhase(key, feedback.trim());
  res.json({ started: true });
});

// POST /api/queue/:key/cancel-pr — cancel after implementation, discard PR
router.post("/queue/:key/cancel-pr", (req, res) => {
  const { key } = req.params;
  const entry = updateEntry(key, { ticketStatus: "rejected" });
  if (!entry) {
    res.status(404).json({ error: "Ticket not found" });
    return;
  }
  res.json(entry);
});

// GET /api/queue/:key/diff — return git diff as HTML
router.get("/queue/:key/diff", (req, res) => {
  const { key } = req.params;
  const entry = getQueue().find((e) => e.key === key);
  if (!entry?.worktreePath) {
    res.status(404).send("Worktree not found");
    return;
  }
  try {
    const diff = execSync(`git -C "${entry.worktreePath}" diff origin/master..HEAD`, {
      encoding: "utf-8",
      maxBuffer: 10 * 1024 * 1024,
    });
    const escaped = diff.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    const lines = escaped.split("\n").map((line) => {
      if (line.startsWith("+") && !line.startsWith("+++")) return `<span class="add">${line}</span>`;
      if (line.startsWith("-") && !line.startsWith("---")) return `<span class="del">${line}</span>`;
      if (line.startsWith("@@")) return `<span class="hunk">${line}</span>`;
      if (line.startsWith("diff ") || line.startsWith("index ") || line.startsWith("---") || line.startsWith("+++")) return `<span class="meta">${line}</span>`;
      return `<span>${line}</span>`;
    }).join("\n");
    res.send(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${key} diff</title>
<style>
  body { background: #0d1117; color: #e6edf3; font-family: monospace; font-size: 13px; margin: 0; padding: 16px; }
  pre { white-space: pre-wrap; word-break: break-all; }
  .add { color: #3fb950; background: #0d4429; display: block; }
  .del { color: #f85149; background: #67060c; display: block; }
  .hunk { color: #79c0ff; display: block; }
  .meta { color: #8b949e; display: block; }
</style></head><body><pre>${lines || "(no changes)"}</pre></body></html>`);
  } catch (err) {
    res.status(500).send(`<pre>${String(err)}</pre>`);
  }
});

// POST /api/queue/:key/stop — stop an active ticket and reset to pending
router.post("/queue/:key/stop", (req, res) => {
  const { key } = req.params;
  cancelTicket(key);
  const entry = updateEntry(key, { ticketStatus: "pending" });
  if (!entry) {
    res.status(404).json({ error: "Ticket not found" });
    return;
  }
  res.json(entry);
});

export default router;
