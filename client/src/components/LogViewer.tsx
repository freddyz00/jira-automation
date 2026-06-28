import React, { useEffect, useRef, useState } from "react";
import {
  Box,
  IconButton,
  Typography,
  Tooltip,
  Collapse,
  Paper,
} from "@mui/material";
import ContentCopyIcon from "@mui/icons-material/ContentCopy";
import ExpandMoreIcon from "@mui/icons-material/ExpandMore";
import ExpandLessIcon from "@mui/icons-material/ExpandLess";

type Props = {
  ticketKey: string;
  logs: string[];
  defaultExpanded?: boolean;
};

export function LogViewer({ ticketKey, logs, defaultExpanded = false }: Props): React.ReactElement {
  const [expanded, setExpanded] = useState(defaultExpanded);
  const [copied, setCopied] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (expanded && bottomRef.current) {
      bottomRef.current.scrollIntoView({ behavior: "smooth" });
    }
  }, [logs, expanded]);

  const handleCopy = async (): Promise<void> => {
    await navigator.clipboard.writeText(logs.join("\n"));
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <Box>
      <Box
        sx={{
          display: "flex",
          alignItems: "center",
          cursor: "pointer",
          userSelect: "none",
        }}
        onClick={() => setExpanded((e) => !e)}
      >
        <Typography variant="caption" color="text.secondary" sx={{ flexGrow: 1 }}>
          Logs ({logs.length} lines)
        </Typography>
        <Tooltip title={copied ? "Copied!" : "Copy logs"}>
          <IconButton
            size="small"
            onClick={(e) => {
              e.stopPropagation();
              void handleCopy();
            }}
          >
            <ContentCopyIcon sx={{ fontSize: 14 }} />
          </IconButton>
        </Tooltip>
        <IconButton size="small">
          {expanded ? <ExpandLessIcon sx={{ fontSize: 14 }} /> : <ExpandMoreIcon sx={{ fontSize: 14 }} />}
        </IconButton>
      </Box>
      <Collapse in={expanded}>
        <Paper
          variant="outlined"
          sx={{
            mt: 0.5,
            p: 1,
            maxHeight: 300,
            overflowY: "auto",
            bgcolor: (theme) => theme.palette.mode === "dark" ? "#0d1117" : "#1e1e1e",
            fontFamily: "monospace",
            fontSize: "0.72rem",
            lineHeight: 1.5,
          }}
        >
          {logs.length === 0 ? (
            <Typography variant="caption" sx={{ color: "#888" }}>
              No logs yet for {ticketKey}
            </Typography>
          ) : (
            logs.map((line, i) => (
              <Box
                key={i}
                component="div"
                sx={{ color: line.startsWith("[stderr]") ? "#f0883e" : "#e6edf3" }}
              >
                {line}
              </Box>
            ))
          )}
          <div ref={bottomRef} />
        </Paper>
      </Collapse>
    </Box>
  );
}
