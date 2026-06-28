import { execSync } from "child_process";

const JIRA_BASE_URL = process.env.JIRA_BASE_URL ?? "https://your-domain.atlassian.net";

export type JiraTicket = {
  id: string;
  key: string;
  summary: string;
  type: string;
  priority: string;
  status: string;
  url: string;
  description?: string;
};

export function listAssignedTickets(): JiraTicket[] {
  try {
    const raw = execSync(
      'acli jira workitem search --jql "assignee = currentUser() AND statusCategory != Done ORDER BY updated DESC" --json --limit 50',
      { encoding: "utf-8", timeout: 30000 }
    );
    const parsed = JSON.parse(raw) as unknown;
    return normalizeTickets(parsed);
  } catch (err) {
    console.error("Failed to list Jira tickets via acli:", err);
    return [];
  }
}

export function getTicket(key: string): JiraTicket | null {
  try {
    const raw = execSync(`acli jira workitem view ${key} --json`, {
      encoding: "utf-8",
      timeout: 30000,
    });
    const parsed = JSON.parse(raw) as unknown;
    const tickets = normalizeTickets(parsed);
    return tickets[0] ?? null;
  } catch (err) {
    console.error(`Failed to get Jira ticket ${key}:`, err);
    return null;
  }
}

type RawAcliItem = {
  id?: string;
  key?: string;
  fields?: {
    summary?: string;
    issuetype?: { name?: string };
    priority?: { name?: string };
    status?: { name?: string };
    description?: string;
  };
  summary?: string;
  type?: string;
  priority?: string;
  status?: string;
};

function normalizeTickets(parsed: unknown): JiraTicket[] {
  if (!parsed) return [];
  const items: RawAcliItem[] = Array.isArray(parsed) ? (parsed as RawAcliItem[]) : [parsed as RawAcliItem];
  return items.map((item) => {
    const key = item.key ?? "";
    return {
      id: item.id ?? key,
      key,
      summary: item.fields?.summary ?? item.summary ?? "",
      type: item.fields?.issuetype?.name ?? item.type ?? "Task",
      priority: item.fields?.priority?.name ?? item.priority ?? "Medium",
      status: item.fields?.status?.name ?? item.status ?? "To Do",
      url: `${JIRA_BASE_URL}/browse/${key}`,
      description: item.fields?.description ?? "",
    };
  });
}
