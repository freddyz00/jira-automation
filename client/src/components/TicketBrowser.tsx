import React, { useState, useEffect, useRef } from "react";
import {
  Box,
  Typography,
  TextField,
  MenuItem,
  Select,
  FormControl,
  InputLabel,
  Checkbox,
  Button,
  CircularProgress,
  Chip,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  Paper,
  Alert,
  SelectChangeEvent,
  IconButton,
  Tooltip,
} from "@mui/material";
import RefreshIcon from "@mui/icons-material/Refresh";
import AddIcon from "@mui/icons-material/Add";
import OpenInNewIcon from "@mui/icons-material/OpenInNew";
import PlayArrowIcon from "@mui/icons-material/PlayArrow";
import type { JiraTicket, QueueEntry } from "../types";

type Props = {
  queue: QueueEntry[];
  onAddToQueue: (tickets: JiraTicket[]) => void;
  onRunDirect: (ticket: JiraTicket) => void;
};

const PRIORITY_COLOR: Record<string, "error" | "warning" | "info" | "default"> = {
  Critical: "error",
  Highest: "error",
  High: "warning",
  Medium: "info",
  Low: "default",
  Lowest: "default",
};

export function TicketBrowser({ queue, onAddToQueue, onRunDirect }: Props): React.ReactElement {
  const [tickets, setTickets] = useState<JiraTicket[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [filterStatus, setFilterStatus] = useState("all");
  const [filterType, setFilterType] = useState("all");
  const [search, setSearch] = useState("");

  const [manualKey, setManualKey] = useState("");
  const [manualLoading, setManualLoading] = useState(false);
  const [manualError, setManualError] = useState<string | null>(null);
  const manualInputRef = useRef<HTMLInputElement>(null);

  const queuedKeys = new Set(queue.map((e) => e.key));

  const handleManualAdd = async (): Promise<void> => {
    const key = manualKey.trim().toUpperCase();
    if (!key) return;
    if (queuedKeys.has(key)) {
      setManualError(`${key} is already in the queue`);
      return;
    }
    setManualLoading(true);
    setManualError(null);
    try {
      const res = await fetch(`/api/tickets/${key}`);
      if (!res.ok) {
        const err = (await res.json()) as { error: string };
        throw new Error(err.error);
      }
      const ticket = (await res.json()) as JiraTicket;
      onRunDirect(ticket);
      setManualKey("");
    } catch (err) {
      setManualError(err instanceof Error ? err.message : String(err));
    } finally {
      setManualLoading(false);
    }
  };

  const fetchTickets = async (): Promise<void> => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/tickets");
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as JiraTicket[];
      setTickets(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchTickets();
  }, []);

  const filtered = tickets.filter((t) => {
    if (filterStatus !== "all" && t.status !== filterStatus) return false;
    if (filterType !== "all" && t.type !== filterType) return false;
    if (search && !t.key.toLowerCase().includes(search.toLowerCase()) && !t.summary.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  });

  const allSelected = filtered.length > 0 && filtered.every((t) => selected.has(t.key));

  const toggleAll = (): void => {
    if (allSelected) {
      setSelected((s) => {
        const next = new Set(s);
        filtered.forEach((t) => next.delete(t.key));
        return next;
      });
    } else {
      setSelected((s) => {
        const next = new Set(s);
        filtered.forEach((t) => next.add(t.key));
        return next;
      });
    }
  };

  const toggle = (key: string): void => {
    setSelected((s) => {
      const next = new Set(s);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const handleAddToQueue = (): void => {
    const toAdd = tickets.filter((t) => selected.has(t.key) && !queuedKeys.has(t.key));
    if (toAdd.length === 0) return;
    onAddToQueue(toAdd);
    setSelected(new Set());
  };

  const statuses = Array.from(new Set(tickets.map((t) => t.status)));
  const types = Array.from(new Set(tickets.map((t) => t.type)));

  return (
    <Box>
      <Box sx={{ display: "flex", alignItems: "center", gap: 2, mb: 2, flexWrap: "wrap" }}>
        <Typography variant="h6" sx={{ flexGrow: 1 }}>
          Jira Backlog
        </Typography>
        <TextField
          size="small"
          placeholder="Search…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          sx={{ width: 180 }}
        />
        <FormControl size="small" sx={{ minWidth: 130 }}>
          <InputLabel>Status</InputLabel>
          <Select
            value={filterStatus}
            label="Status"
            onChange={(e: SelectChangeEvent) => setFilterStatus(e.target.value)}
          >
            <MenuItem value="all">All</MenuItem>
            {statuses.map((s) => (
              <MenuItem key={s} value={s}>{s}</MenuItem>
            ))}
          </Select>
        </FormControl>
        <FormControl size="small" sx={{ minWidth: 120 }}>
          <InputLabel>Type</InputLabel>
          <Select
            value={filterType}
            label="Type"
            onChange={(e: SelectChangeEvent) => setFilterType(e.target.value)}
          >
            <MenuItem value="all">All</MenuItem>
            {types.map((t) => (
              <MenuItem key={t} value={t}>{t}</MenuItem>
            ))}
          </Select>
        </FormControl>
        <Button
          variant="outlined"
          size="small"
          startIcon={loading ? <CircularProgress size={14} /> : <RefreshIcon />}
          onClick={fetchTickets}
          disabled={loading}
        >
          Refresh
        </Button>
        <Button
          variant="contained"
          size="small"
          startIcon={<AddIcon />}
          onClick={handleAddToQueue}
          disabled={selected.size === 0}
        >
          Add to Queue ({selected.size})
        </Button>
      </Box>

      <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 2 }}>
        <TextField
          inputRef={manualInputRef}
          size="small"
          placeholder="Enter ticket key (e.g. SQ-12345)"
          value={manualKey}
          onChange={(e) => { setManualKey(e.target.value); setManualError(null); }}
          onKeyDown={(e) => { if (e.key === "Enter") void handleManualAdd(); }}
          sx={{ width: 280 }}
          disabled={manualLoading}
        />
        <Button
          variant="contained"
          size="small"
          startIcon={manualLoading ? <CircularProgress size={14} /> : <PlayArrowIcon />}
          onClick={() => void handleManualAdd()}
          disabled={!manualKey.trim() || manualLoading}
        >
          Add & Run
        </Button>
        {manualError && (
          <Typography variant="caption" color="error.main">{manualError}</Typography>
        )}
      </Box>

      {error && <Alert severity="error" sx={{ mb: 2 }}>{error}</Alert>}

      <TableContainer component={Paper} variant="outlined">
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell padding="checkbox">
                <Checkbox
                  checked={allSelected}
                  indeterminate={selected.size > 0 && !allSelected}
                  onChange={toggleAll}
                />
              </TableCell>
              <TableCell>Key</TableCell>
              <TableCell>Summary</TableCell>
              <TableCell>Type</TableCell>
              <TableCell>Priority</TableCell>
              <TableCell>Status</TableCell>
              <TableCell />
            </TableRow>
          </TableHead>
          <TableBody>
            {loading && (
              <TableRow>
                <TableCell colSpan={7} align="center" sx={{ py: 4 }}>
                  <CircularProgress size={24} />
                </TableCell>
              </TableRow>
            )}
            {!loading && filtered.length === 0 && (
              <TableRow>
                <TableCell colSpan={7} align="center" sx={{ py: 4, color: "text.secondary" }}>
                  No tickets found
                </TableCell>
              </TableRow>
            )}
            {filtered.map((ticket) => {
              const inQueue = queuedKeys.has(ticket.key);
              return (
                <TableRow
                  key={ticket.key}
                  hover
                  selected={selected.has(ticket.key)}
                  sx={{ opacity: inQueue ? 0.5 : 1 }}
                >
                  <TableCell padding="checkbox">
                    <Checkbox
                      checked={selected.has(ticket.key)}
                      onChange={() => toggle(ticket.key)}
                      disabled={inQueue}
                    />
                  </TableCell>
                  <TableCell sx={{ fontFamily: "monospace", whiteSpace: "nowrap" }}>
                    {ticket.key}
                    {inQueue && <Chip label="queued" size="small" sx={{ ml: 1 }} />}
                  </TableCell>
                  <TableCell>{ticket.summary}</TableCell>
                  <TableCell>{ticket.type}</TableCell>
                  <TableCell>
                    <Chip
                      label={ticket.priority}
                      size="small"
                      color={PRIORITY_COLOR[ticket.priority] ?? "default"}
                      variant="outlined"
                    />
                  </TableCell>
                  <TableCell>{ticket.status}</TableCell>
                  <TableCell padding="none" sx={{ pr: 1, whiteSpace: "nowrap" }}>
                    {!inQueue && (
                      <Tooltip title="Run now">
                        <IconButton size="small" color="primary" onClick={() => onRunDirect(ticket)}>
                          <PlayArrowIcon sx={{ fontSize: 14 }} />
                        </IconButton>
                      </Tooltip>
                    )}
                    <Tooltip title="Open in Jira">
                      <IconButton size="small" href={ticket.url} target="_blank" rel="noopener" component="a">
                        <OpenInNewIcon sx={{ fontSize: 14 }} />
                      </IconButton>
                    </Tooltip>
                  </TableCell>
                </TableRow>
              );
            })}
          </TableBody>
        </Table>
      </TableContainer>
    </Box>
  );
}
