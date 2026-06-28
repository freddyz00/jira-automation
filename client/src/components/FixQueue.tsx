import React from "react";
import {
  Box,
  Typography,
  Button,
  Stack,
} from "@mui/material";
import PlayArrowIcon from "@mui/icons-material/PlayArrow";
import type { QueueEntry } from "../types";
import { TicketCard } from "./TicketCard";

type Props = {
  queue: QueueEntry[];
  logs: Record<string, string[]>;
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
  onRunQueue: () => void;
  onReorder: (keys: string[]) => void;
};

export function FixQueue({
  queue,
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
  onRunQueue,
}: Props): React.ReactElement {
  const active = queue.filter((e) => e.ticketStatus !== "done");
  const done = queue.filter((e) => e.ticketStatus === "done");
  const hasRunnable = active.some((e) => e.ticketStatus === "pending");
  const pendingApproval = active.filter((e) => e.ticketStatus === "awaiting-approval").length;

  const renderCard = (entry: QueueEntry): React.ReactElement => (
    <TicketCard
      key={entry.key}
      entry={entry}
      logs={logs[entry.key] ?? []}
      onRemove={onRemove}
      onApprove={onApprove}
      onReject={onReject}
      onRetry={onRetry}
      onRun={onRun}
      onStop={onStop}
      onApprovePr={onApprovePr}
      onCancelPr={onCancelPr}
      onRequestChanges={onRequestChanges}
      onRequestPlanChanges={onRequestPlanChanges}
    />
  );

  return (
    <Box>
      <Box sx={{ display: "flex", alignItems: "center", gap: 2, mb: 2 }}>
        <Typography variant="h6" sx={{ flexGrow: 1 }}>
          Fix Queue
          {active.length > 0 && (
            <Typography component="span" variant="caption" color="text.secondary" sx={{ ml: 1 }}>
              ({active.length} tickets{pendingApproval > 0 ? `, ${pendingApproval} awaiting approval` : ""})
            </Typography>
          )}
        </Typography>
        <Button
          variant="contained"
          color="primary"
          startIcon={<PlayArrowIcon />}
          onClick={onRunQueue}
          disabled={!hasRunnable}
          size="small"
        >
          Run Queue
        </Button>
      </Box>

      {active.length === 0 ? (
        <Box
          sx={{
            p: 4,
            textAlign: "center",
            border: "1px dashed",
            borderColor: "divider",
            borderRadius: 1,
            color: "text.disabled",
          }}
        >
          <Typography variant="body2">
            Queue is empty. Add tickets from the browser above.
          </Typography>
        </Box>
      ) : (
        <Stack spacing={1}>
          {active.map(renderCard)}
        </Stack>
      )}

      {done.length > 0 && (
        <Box sx={{ mt: 4 }}>
          <Typography variant="h6" sx={{ mb: 2 }}>
            Completed
            <Typography component="span" variant="caption" color="text.secondary" sx={{ ml: 1 }}>
              ({done.length} tickets)
            </Typography>
          </Typography>
          <Stack spacing={1}>
            {done.map(renderCard)}
          </Stack>
        </Box>
      )}
    </Box>
  );
}
