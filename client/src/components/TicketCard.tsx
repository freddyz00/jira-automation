import React, { useState, useEffect, useRef } from "react";
import {
  Box,
  Typography,
  Chip,
  IconButton,
  Tooltip,
  Link,
  Paper,
  Button,
  TextField,
} from "@mui/material";
import DeleteIcon from "@mui/icons-material/Delete";
import ReplayIcon from "@mui/icons-material/Replay";
import PlayArrowIcon from "@mui/icons-material/PlayArrow";
import StopIcon from "@mui/icons-material/Stop";
import OpenInNewIcon from "@mui/icons-material/OpenInNew";
import CheckIcon from "@mui/icons-material/Check";
import CloseIcon from "@mui/icons-material/Close";
import DiffIcon from "@mui/icons-material/DifferenceOutlined";
import type { QueueEntry, PlanData } from "../types";
import { PlanViewer } from "./PlanViewer";
import { LogViewer } from "./LogViewer";

type Props = {
  entry: QueueEntry;
  logs: string[];
  onRemove: (key: string) => void;
  onApprove: (key: string) => void;
  onReject: (key: string) => void;
  onRetry: (key: string) => void;
  onRun: (key: string) => void;
  onStop: (key: string) => void;
  onApprovePr: (key: string, title: string) => void;
  onCancelPr: (key: string) => void;
  onRequestChanges: (key: string, feedback: string) => void;
  onRequestPlanChanges: (key: string, feedback: string) => void;
};

const STATUS_COLOR: Record<string, "default" | "primary" | "warning" | "success" | "error" | "info"> = {
  pending: "default",
  planning: "primary",
  "awaiting-approval": "warning",
  implementing: "info",
  "awaiting-pr-approval": "warning",
  done: "success",
  failed: "error",
  rejected: "default",
};

export function TicketCard({
  entry,
  logs,
  onRemove,
  onApprove,
  onReject,
  onRetry,
  onRun,
  onStop,
  onApprovePr,
  onCancelPr,
  onRequestChanges,
  onRequestPlanChanges,
}: Props): React.ReactElement {
  const isActive = ["planning", "implementing"].includes(entry.ticketStatus);

  const [elapsed, setElapsed] = useState(0);
  useEffect(() => {
    if (!isActive) { setElapsed(0); return; }
    const start = new Date(entry.updatedAt).getTime();
    const tick = (): void => setElapsed(Math.floor((Date.now() - start) / 1000));
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [isActive, entry.updatedAt]);

  const [requestingChanges, setRequestingChanges] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [prTitle, setPrTitle] = useState(`[${entry.key}]: ${entry.summary}`);
  const feedbackRef = useRef<HTMLTextAreaElement>(null);

  const formatElapsed = (s: number): string => {
    const m = Math.floor(s / 60);
    const sec = s % 60;
    return m > 0 ? `${m}m ${sec}s` : `${sec}s`;
  };

  return (
    <Paper
      variant="outlined"
      sx={{
        p: 1.5,
        opacity: entry.ticketStatus === "rejected" ? 0.6 : 1,
        border: ["awaiting-approval", "awaiting-pr-approval"].includes(entry.ticketStatus) ? "1px solid" : undefined,
        borderColor: ["awaiting-approval", "awaiting-pr-approval"].includes(entry.ticketStatus) ? "warning.main" : undefined,
      }}
    >
      <Box sx={{ display: "flex", alignItems: "flex-start", gap: 1 }}>
        <Box sx={{ flexGrow: 1, minWidth: 0 }}>
          <Box sx={{ display: "flex", alignItems: "center", gap: 1, flexWrap: "wrap" }}>
            <Typography variant="caption" sx={{ fontFamily: "monospace", fontWeight: 600, color: "primary.main" }}>
              {entry.key}
            </Typography>
            <Chip
              label={entry.ticketStatus}
              size="small"
              color={STATUS_COLOR[entry.ticketStatus] ?? "default"}
              variant={isActive ? "filled" : "outlined"}
            />
            <Chip label={entry.type} size="small" variant="outlined" />
            <Typography variant="caption" color="text.secondary" sx={{ ml: "auto" }}>
              {entry.branch}
            </Typography>
          </Box>
          <Typography variant="body2" sx={{ mt: 0.5, color: "text.secondary" }} noWrap title={entry.summary}>
            {entry.summary}
          </Typography>

          {entry.ticketStatus === "done" && entry.prUrl && (
            <Box sx={{ mt: 0.5 }}>
              <Link href={entry.prUrl} target="_blank" rel="noopener" sx={{ display: "inline-flex", alignItems: "center", gap: 0.5 }}>
                <Typography variant="caption">View PR</Typography>
                <OpenInNewIcon sx={{ fontSize: 12 }} />
              </Link>
            </Box>
          )}

          {entry.ticketStatus === "failed" && entry.errorMessage && (
            <Typography variant="caption" color="error.main" sx={{ mt: 0.5, display: "block" }}>
              {entry.errorMessage}
            </Typography>
          )}

          {isActive && (
            <Box sx={{ display: "flex", alignItems: "center", gap: 0.75, mt: 0.75 }}>
              <Box
                component="span"
                sx={{
                  display: "inline-block",
                  color: "primary.main",
                  fontSize: "0.85rem",
                  "@keyframes claudeSpin": {
                    "0%":   { content: '"⠋"' },
                    "10%":  { content: '"⠙"' },
                    "20%":  { content: '"⠹"' },
                    "30%":  { content: '"⠸"' },
                    "40%":  { content: '"⠼"' },
                    "50%":  { content: '"⠴"' },
                    "60%":  { content: '"⠦"' },
                    "70%":  { content: '"⠧"' },
                    "80%":  { content: '"⠇"' },
                    "90%":  { content: '"⠏"' },
                    "100%": { content: '"⠋"' },
                  },
                  "&::before": {
                    content: '"⠋"',
                    animation: "claudeSpin 0.8s steps(10, end) infinite",
                  },
                }}
              />
              <Typography variant="caption" sx={{ fontFamily: "monospace", color: "text.secondary" }}>
                {entry.ticketStatus === "planning" ? "thinking…" : "implementing…"}
                <Box component="span" sx={{ ml: 0.75, opacity: 0.5 }}>{formatElapsed(elapsed)}</Box>
              </Typography>
            </Box>
          )}

          {entry.ticketStatus === "awaiting-approval" && entry.plan && (
            <PlanViewer
              ticketKey={entry.key}
              plan={entry.plan as PlanData}
              onApprove={() => onApprove(entry.key)}
              onReject={() => onReject(entry.key)}
              onRequestChanges={(fb) => onRequestPlanChanges(entry.key, fb)}
            />
          )}

          {entry.ticketStatus === "awaiting-pr-approval" && (
            <Box sx={{ mt: 1 }}>
              {!requestingChanges ? (
                <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
                  <TextField
                    size="small"
                    label="PR title"
                    value={prTitle}
                    onChange={(e) => setPrTitle(e.target.value)}
                    fullWidth
                  />
                  <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
                  <Button
                    size="small"
                    variant="contained"
                    color="success"
                    startIcon={<CheckIcon />}
                    disabled={!prTitle.trim()}
                    onClick={() => onApprovePr(entry.key, prTitle.trim())}
                  >
                    Approve & Create PR
                  </Button>
                  <Button
                    size="small"
                    variant="outlined"
                    startIcon={<DiffIcon />}
                    href={`/api/queue/${entry.key}/diff`}
                    target="_blank"
                    rel="noopener"
                    component="a"
                  >
                    View Changes
                  </Button>
                  <Button
                    size="small"
                    variant="outlined"
                    color="warning"
                    startIcon={<ReplayIcon />}
                    onClick={() => {
                      setRequestingChanges(true);
                      setTimeout(() => feedbackRef.current?.focus(), 50);
                    }}
                  >
                    Request Changes
                  </Button>
                  <Button
                    size="small"
                    variant="outlined"
                    color="error"
                    startIcon={<CloseIcon />}
                    onClick={() => onCancelPr(entry.key)}
                  >
                    Discard
                  </Button>
                  </Box>
                </Box>
              ) : (
                <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
                  <TextField
                    inputRef={feedbackRef}
                    size="small"
                    multiline
                    minRows={2}
                    placeholder="Describe the changes you want Claude to make…"
                    value={feedback}
                    onChange={(e) => setFeedback(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") { setRequestingChanges(false); setFeedback(""); }
                    }}
                    fullWidth
                  />
                  <Box sx={{ display: "flex", gap: 1 }}>
                    <Button
                      size="small"
                      variant="contained"
                      color="warning"
                      startIcon={<ReplayIcon />}
                      disabled={!feedback.trim()}
                      onClick={() => {
                        onRequestChanges(entry.key, feedback);
                        setRequestingChanges(false);
                        setFeedback("");
                      }}
                    >
                      Submit & Revise
                    </Button>
                    <Button
                      size="small"
                      variant="text"
                      onClick={() => { setRequestingChanges(false); setFeedback(""); }}
                    >
                      Cancel
                    </Button>
                  </Box>
                </Box>
              )}
            </Box>
          )}

          <Box sx={{ mt: 1 }}>
            <LogViewer
              ticketKey={entry.key}
              logs={logs}
              defaultExpanded={isActive}
            />
          </Box>
        </Box>

        <Box sx={{ display: "flex", flexDirection: "column", gap: 0.5 }}>
          {entry.ticketStatus === "pending" && (
            <Tooltip title="Run this ticket">
              <IconButton size="small" color="primary" onClick={() => onRun(entry.key)}>
                <PlayArrowIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          )}
          {isActive && (
            <Tooltip title="Stop">
              <IconButton size="small" color="warning" onClick={() => onStop(entry.key)}>
                <StopIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          )}
          {entry.ticketStatus === "failed" && (
            <Tooltip title="Retry">
              <IconButton size="small" onClick={() => onRetry(entry.key)}>
                <ReplayIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          )}
          <Tooltip title="Remove">
            <IconButton size="small" onClick={() => onRemove(entry.key)}>
              <DeleteIcon fontSize="small" />
            </IconButton>
          </Tooltip>
        </Box>
      </Box>
    </Paper>
  );
}
