import React, { useState, useCallback, useEffect, useMemo } from "react";
import {
  ThemeProvider,
  createTheme,
  CssBaseline,
  AppBar,
  Toolbar,
  Typography,
  Divider,
  Container,
  IconButton,
  Tooltip,
} from "@mui/material";
import BugReportIcon from "@mui/icons-material/BugReport";
import DarkModeIcon from "@mui/icons-material/DarkMode";
import LightModeIcon from "@mui/icons-material/LightMode";
import { TicketBrowser } from "./components/TicketBrowser";
import { FixQueue } from "./components/FixQueue";
import { useWebSocket } from "./hooks/useWebSocket";
import type { JiraTicket, QueueEntry, WsMessage } from "./types";

type ColorMode = "light" | "dark";

function buildTheme(mode: ColorMode) {
  return createTheme({
    palette: {
      mode,
      primary: { main: mode === "dark" ? "#4fc3f7" : "#0288d1" },
      secondary: { main: mode === "dark" ? "#81c784" : "#388e3c" },
      background: mode === "dark"
        ? { default: "#0f1117", paper: "#1a1d27" }
        : { default: "#f5f6fa", paper: "#ffffff" },
    },
    typography: {
      fontFamily: '"Inter", "Roboto", "Helvetica", "Arial", sans-serif',
    },
    components: {
      MuiPaper: {
        styleOverrides: {
          outlined: {
            borderColor: mode === "dark" ? "rgba(255,255,255,0.1)" : "rgba(0,0,0,0.12)",
          },
        },
      },
    },
  });
}

export default function App(): React.ReactElement {
  const [colorMode, setColorMode] = useState<ColorMode>(() => {
    return (localStorage.getItem("colorMode") as ColorMode | null) ?? "dark";
  });
  const theme = useMemo(() => buildTheme(colorMode), [colorMode]);

  const toggleColorMode = (): void => {
    setColorMode((m) => {
      const next = m === "dark" ? "light" : "dark";
      localStorage.setItem("colorMode", next);
      return next;
    });
  };

  const [queue, setQueue] = useState<QueueEntry[]>([]);
  const [logs, setLogs] = useState<Record<string, string[]>>({});

  // Load queue and persisted logs on mount
  useEffect(() => {
    fetch("/api/queue")
      .then((r) => r.json())
      .then((data: unknown) => setQueue(data as QueueEntry[]))
      .catch(console.error);
    fetch("/api/logs")
      .then((r) => r.json())
      .then((data: unknown) => setLogs(data as Record<string, string[]>))
      .catch(console.error);
  }, []);

  // Request notification permission on mount
  useEffect(() => {
    if ("Notification" in window && Notification.permission === "default") {
      void Notification.requestPermission();
    }
  }, []);

  const handleWsMessage = useCallback((msg: WsMessage) => {
    if (msg.type === "log") {
      setLogs((prev) => ({
        ...prev,
        [msg.ticketKey]: [...(prev[msg.ticketKey] ?? []), msg.payload],
      }));
    } else if (msg.type === "status") {
      setQueue((prev) =>
        prev.map((e) => {
          if (e.key !== msg.ticketKey) return e;
          return {
            ...e,
            ticketStatus: msg.payload.status,
            ...(msg.payload.plan ? { plan: msg.payload.plan } : {}),
            ...(msg.payload.prUrl ? { prUrl: msg.payload.prUrl } : {}),
            ...(msg.payload.error ? { errorMessage: msg.payload.error } : {}),
          };
        })
      );
      if ("Notification" in window && Notification.permission === "granted") {
        if (msg.payload.status === "awaiting-approval") {
          new Notification(`${msg.ticketKey} — Plan ready for review`, {
            body: "Claude has produced a plan. Your approval is needed before implementation begins.",
            icon: "/favicon.ico",
          });
        } else if (msg.payload.status === "awaiting-pr-approval") {
          new Notification(`${msg.ticketKey} — Implementation complete`, {
            body: "Claude has finished implementing. Review the changes and approve the PR.",
            icon: "/favicon.ico",
          });
        } else if (msg.payload.status === "failed") {
          new Notification(`${msg.ticketKey} — Failed`, {
            body: msg.payload.error ?? "An error occurred.",
            icon: "/favicon.ico",
          });
        }
      }
    }
  }, []);

  useWebSocket(handleWsMessage);

  const addToQueue = async (tickets: JiraTicket[]): Promise<void> => {
    const res = await fetch("/api/queue", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tickets }),
    });
    const updated = (await res.json()) as QueueEntry[];
    setQueue(updated);
  };

  const runDirect = async (ticket: JiraTicket): Promise<void> => {
    const res = await fetch("/api/queue", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ tickets: [ticket] }),
    });
    const updated = (await res.json()) as QueueEntry[];
    setQueue(updated);
    await fetch(`/api/queue/${ticket.key}/run`, { method: "POST" });
  };

  const removeFromQueue = async (key: string): Promise<void> => {
    const res = await fetch(`/api/queue/${key}`, { method: "DELETE" });
    const updated = (await res.json()) as QueueEntry[];
    setQueue(updated);
    setLogs((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const reorderQueue = async (keys: string[]): Promise<void> => {
    const res = await fetch("/api/queue/reorder", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ keys }),
    });
    const updated = (await res.json()) as QueueEntry[];
    setQueue(updated);
  };

  const runQueue = async (): Promise<void> => {
    await fetch("/api/queue/run", { method: "POST" });
  };

  const approveTicket = async (key: string): Promise<void> => {
    await fetch(`/api/queue/${key}/approve`, { method: "POST" });
  };

  const rejectTicket = async (key: string): Promise<void> => {
    const res = await fetch(`/api/queue/${key}/reject`, { method: "POST" });
    const updated = (await res.json()) as QueueEntry;
    setQueue((prev) => prev.map((e) => (e.key === updated.key ? updated : e)));
  };

  const retryTicket = async (key: string): Promise<void> => {
    await fetch(`/api/queue/${key}/retry`, { method: "POST" });
  };

  const approvePr = async (key: string, title: string): Promise<void> => {
    await fetch(`/api/queue/${key}/approve-pr`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ title }),
    });
  };

  const cancelPr = async (key: string): Promise<void> => {
    const res = await fetch(`/api/queue/${key}/cancel-pr`, { method: "POST" });
    const updated = (await res.json()) as QueueEntry;
    setQueue((prev) => prev.map((e) => (e.key === updated.key ? updated : e)));
  };

  const requestChanges = async (key: string, feedback: string): Promise<void> => {
    await fetch(`/api/queue/${key}/request-changes`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ feedback }),
    });
  };

  const requestPlanChanges = async (key: string, feedback: string): Promise<void> => {
    await fetch(`/api/queue/${key}/request-plan-changes`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ feedback }),
    });
  };

  const runTicket = async (key: string): Promise<void> => {
    await fetch(`/api/queue/${key}/run`, { method: "POST" });
  };

  const stopTicket = async (key: string): Promise<void> => {
    const res = await fetch(`/api/queue/${key}/stop`, { method: "POST" });
    const updated = (await res.json()) as QueueEntry;
    setQueue((prev) => prev.map((e) => (e.key === updated.key ? updated : e)));
  };

  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <AppBar position="static" color="default" elevation={0} sx={{ borderBottom: "1px solid", borderColor: "divider" }}>
        <Toolbar variant="dense">
          <BugReportIcon sx={{ mr: 1, color: "primary.main" }} />
          <Typography variant="h6" component="div" sx={{ fontWeight: 700 }}>
            Jira Automation
          </Typography>
          <Typography variant="caption" color="text.secondary" sx={{ ml: 2 }}>
            Autonomous Jira fix queue
          </Typography>
          <Tooltip title={colorMode === "dark" ? "Switch to light mode" : "Switch to dark mode"}>
            <IconButton onClick={toggleColorMode} size="small" sx={{ ml: "auto" }}>
              {colorMode === "dark" ? <LightModeIcon fontSize="small" /> : <DarkModeIcon fontSize="small" />}
            </IconButton>
          </Tooltip>
        </Toolbar>
      </AppBar>

      <Container maxWidth="xl" sx={{ py: 3 }}>
        <TicketBrowser queue={queue} onAddToQueue={(t) => void addToQueue(t)} onRunDirect={(t) => void runDirect(t)} />
        <Divider sx={{ my: 3 }} />
        <FixQueue
          queue={queue}
          logs={logs}
          onRemove={(k) => void removeFromQueue(k)}
          onApprove={(k) => void approveTicket(k)}
          onReject={(k) => void rejectTicket(k)}
          onRetry={(k) => void retryTicket(k)}
          onRun={(k) => void runTicket(k)}
          onStop={(k) => void stopTicket(k)}
          onApprovePr={(k, t) => void approvePr(k, t)}
          onCancelPr={(k) => void cancelPr(k)}
          onRequestChanges={(k, f) => void requestChanges(k, f)}
          onRequestPlanChanges={(k, f) => void requestPlanChanges(k, f)}
          onRunQueue={() => void runQueue()}
          onReorder={(keys) => void reorderQueue(keys)}
        />
      </Container>
    </ThemeProvider>
  );
}
