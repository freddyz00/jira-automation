import React, { useState, useRef } from "react";
import {
  Box,
  Typography,
  Button,
  Chip,
  List,
  ListItem,
  ListItemText,
  Divider,
  Paper,
  TextField,
} from "@mui/material";
import CheckCircleIcon from "@mui/icons-material/CheckCircle";
import CancelIcon from "@mui/icons-material/Cancel";
import ReplayIcon from "@mui/icons-material/Replay";
import type { PlanData } from "../types";

type Props = {
  ticketKey: string;
  plan: PlanData;
  onApprove: () => void;
  onReject: () => void;
  onRequestChanges: (feedback: string) => void;
};

export function PlanViewer({ ticketKey, plan, onApprove, onReject, onRequestChanges }: Props): React.ReactElement {
  const [requestingChanges, setRequestingChanges] = useState(false);
  const [feedback, setFeedback] = useState("");
  const feedbackRef = useRef<HTMLTextAreaElement>(null);

  return (
    <Paper variant="outlined" sx={{ p: 2, mt: 1 }}>
      <Typography variant="subtitle2" gutterBottom color="primary">
        Plan for {ticketKey}
      </Typography>

      {plan.summary && (
        <Box sx={{ mb: 1.5 }}>
          <Typography variant="caption" color="text.secondary">Summary</Typography>
          <Typography variant="body2">{plan.summary}</Typography>
        </Box>
      )}

      {plan.approach && (
        <Box sx={{ mb: 1.5 }}>
          <Typography variant="caption" color="text.secondary">Approach</Typography>
          <Typography variant="body2" sx={{ whiteSpace: "pre-wrap" }}>{plan.approach}</Typography>
        </Box>
      )}

      {plan.files && plan.files.length > 0 && (
        <Box sx={{ mb: 1.5 }}>
          <Typography variant="caption" color="text.secondary">Files to modify</Typography>
          <List dense disablePadding>
            {plan.files.map((f, i) => (
              <ListItem key={i} disableGutters sx={{ py: 0 }}>
                <ListItemText
                  primary={
                    <Box sx={{ display: "flex", gap: 1, alignItems: "flex-start" }}>
                      <Typography variant="caption" sx={{ fontFamily: "monospace", color: "info.main", flexShrink: 0 }}>
                        {f.path}
                      </Typography>
                      <Typography variant="caption" color="text.secondary">
                        — {f.change}
                      </Typography>
                    </Box>
                  }
                />
              </ListItem>
            ))}
          </List>
        </Box>
      )}

      {plan.risks && plan.risks.length > 0 && (
        <Box sx={{ mb: 1.5 }}>
          <Typography variant="caption" color="text.secondary">Risks</Typography>
          <Box sx={{ display: "flex", flexWrap: "wrap", gap: 0.5, mt: 0.5 }}>
            {plan.risks.map((r, i) => (
              <Chip key={i} label={r} size="small" color="warning" variant="outlined" />
            ))}
          </Box>
        </Box>
      )}

      {plan.estimatedEffort && (
        <Box sx={{ mb: 1.5 }}>
          <Typography variant="caption" color="text.secondary">
            Estimated effort: <strong>{plan.estimatedEffort}</strong>
          </Typography>
        </Box>
      )}

      <Divider sx={{ my: 1.5 }} />

      {!requestingChanges ? (
        <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
          <Button
            variant="contained"
            color="success"
            size="small"
            startIcon={<CheckCircleIcon />}
            onClick={onApprove}
          >
            Approve
          </Button>
          <Button
            variant="outlined"
            color="warning"
            size="small"
            startIcon={<ReplayIcon />}
            onClick={() => {
              setRequestingChanges(true);
              setTimeout(() => feedbackRef.current?.focus(), 50);
            }}
          >
            Request Changes
          </Button>
          <Button
            variant="outlined"
            color="error"
            size="small"
            startIcon={<CancelIcon />}
            onClick={onReject}
          >
            Reject
          </Button>
        </Box>
      ) : (
        <Box sx={{ display: "flex", flexDirection: "column", gap: 1 }}>
          <TextField
            inputRef={feedbackRef}
            size="small"
            multiline
            minRows={2}
            placeholder="Describe what you'd like changed in the plan…"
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
                onRequestChanges(feedback);
                setRequestingChanges(false);
                setFeedback("");
              }}
            >
              Submit & Re-plan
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
    </Paper>
  );
}
