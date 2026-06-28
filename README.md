# Jira Automation

A local web app that automates the resolution of assigned Jira tickets end-to-end by orchestrating the Claude Code CLI. It pulls your open Jira tickets, lets you queue them, and then drives each one through a **plan → implement → PR** pipeline — with human approval gates between every phase — while streaming live logs to the browser.

> Internal tooling. Currently wired to a frontend repo (configured via
> `REPO_PATH` in `server/runner.ts`).

## How it works

Each queued ticket flows through a state machine of phases. Every phase spawns a headless `claude` process inside a dedicated git worktree, and progress is detected by sentinel strings the prompts are instructed to emit.

| Phase | Trigger | Prompt | Sentinel | Result |
|-------|---------|--------|----------|--------|
| **A — Plan** | Run ticket | `prompts/plan.md` | `PLAN_READY:{json}` | `awaiting-approval` |
| **B — Implement** | Approve plan | `prompts/implement.md` | `IMPLEMENTATION_DONE:` | `awaiting-pr-approval` |
| **C — PR** | Approve implementation | `prompts/create-pr.md` | `PR_CREATED:<url>` | `done` |
| Revise plan | Request plan changes | `prompts/revise-plan.md` | `PLAN_READY:{json}` | back to `awaiting-approval` |
| Revise code | Request changes | `prompts/revise.md` | `IMPLEMENTATION_DONE:` | back to `awaiting-pr-approval` |

Ticket lifecycle: `pending → planning → awaiting-approval → implementing → awaiting-pr-approval → done` (with `failed` / `rejected` as exits).

**Key mechanics**
- **Worktree isolation** — each ticket gets its own branch + worktree under `/tmp/jira-automation/<KEY>`, branched off `origin/master`. The worktree is removed once the PR is created.
- **Concurrency** — at most `MAX_CONCURRENCY` (3) tickets run at once; extras retry until a slot frees.
- **Live streaming** — Claude's `stream-json` output is parsed and pushed to the client over WebSocket (`/ws`) as `log` and `status` messages.
- **Crash recovery** — on startup, any ticket left mid-run (`planning`/`implementing`) is reset to `pending`.
- **Jira integration** — tickets are read via the `acli` CLI (`assignee = currentUser() AND statusCategory != Done`).

## Tech stack

**Frontend** — React 19, MUI 6 (Emotion), Vite 5
**Backend** — Express 4, `ws` (WebSocket), run with `tsx`
**Language/tooling** — TypeScript 5.6, Yarn, `concurrently`

## Project layout

```
client/                 React + MUI frontend
  src/
    components/         FixQueue, TicketBrowser, TicketCard, PlanViewer, LogViewer
    hooks/useWebSocket  live log/status stream
    App.tsx, types.ts
server/                 Express + WebSocket backend
  index.ts              server bootstrap + WS setup
  routes.ts             REST API (/api/...)
  runner.ts             phase orchestration, worktrees, claude spawning
  jira.ts               Jira access via acli
  queue.ts              persistent queue (queue.json)
  logs.ts               per-ticket log buffer
prompts/                phase prompt templates ({{TICKET_KEY}} etc.)
```

## API

| Method | Route | Description |
|--------|-------|-------------|
| `GET` | `/api/tickets` | Assigned Jira tickets |
| `GET` | `/api/tickets/:key` | Single ticket |
| `GET` | `/api/queue` | Current queue |
| `POST` | `/api/queue` | Add tickets `{ tickets }` |
| `DELETE` | `/api/queue/:key` | Remove ticket (kills run, removes worktree, clears logs) |
| `PUT` | `/api/queue/reorder` | Reorder `{ keys }` |
| `POST` | `/api/queue/run` | Run all pending |
| `POST` | `/api/queue/:key/run` | Plan a single ticket |
| `POST` | `/api/queue/:key/approve` | Approve plan → implement |
| `POST` | `/api/queue/:key/reject` | Reject plan |
| `POST` | `/api/queue/:key/request-plan-changes` | Re-plan with `{ feedback }` |
| `POST` | `/api/queue/:key/approve-pr` | Approve impl → create PR `{ title? }` |
| `POST` | `/api/queue/:key/request-changes` | Re-implement with `{ feedback }` |
| `POST` | `/api/queue/:key/cancel-pr` | Discard after implementation |
| `POST` | `/api/queue/:key/retry` | Retry a failed ticket |
| `POST` | `/api/queue/:key/stop` | Stop run, reset to pending |
| `GET` | `/api/queue/:key/diff` | Rendered HTML git diff of the worktree |
| `GET` | `/api/logs` | All buffered logs |

## Prerequisites

- Node.js + Yarn
- [Claude Code CLI](https://claude.com/claude-code) (path configured via `CLAUDE_BIN` in `server/runner.ts`)
- `acli` (Atlassian CLI) authenticated against Jira
- A local clone of the target repo with a `master` remote tracking branch

> Paths (`REPO_PATH`, `CLAUDE_BIN`, `WORKTREE_BASE`, `PROMPTS_DIR`) are currently hardcoded in `server/runner.ts`.

## Getting started

```bash
yarn install
yarn dev          # runs server (:3001) + Vite client concurrently
```

- Server: http://localhost:3001
- Client (dev): Vite dev server (proxies to the API)

### Production build

```bash
yarn build        # build:client (vite) + build:server (tsc)
NODE_ENV=production node dist/server/index.js
```

In production the server serves the built client from `dist/client`.

## ⚠️ Notes

- The runner spawns Claude with `--dangerously-skip-permissions`, so phases run fully autonomously inside the worktree. Use only against repos/branches you're comfortable having modified automatically.
- `queue.json` is gitignored (local state).
