export type TicketStatus =
  | "pending"
  | "planning"
  | "awaiting-approval"
  | "implementing"
  | "awaiting-pr-approval"
  | "done"
  | "failed"
  | "rejected";

export type JiraTicket = {
  id: string;
  key: string;
  summary: string;
  type: string;
  priority: string;
  status: string;
  url: string;
};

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
  plan: PlanData | null;
  prUrl: string | null;
  errorMessage: string | null;
  addedAt: string;
  updatedAt: string;
};

export type PlanData = {
  summary?: string;
  approach?: string;
  files?: Array<{ path: string; change: string }>;
  risks?: string[];
  estimatedEffort?: string;
  [key: string]: unknown;
};

export type WsMessage =
  | { type: "log"; ticketKey: string; payload: string }
  | { type: "status"; ticketKey: string; payload: { status: TicketStatus; plan?: PlanData; prUrl?: string; error?: string } }
  | { type: "plan"; ticketKey: string; payload: PlanData }
  | { type: "done"; ticketKey: string; payload: { prUrl: string } };
