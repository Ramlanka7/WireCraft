import { useState } from "react";
import type { HistoryEntry } from "../../shared/contracts/ipc";

interface HistorySidebarProps {
  history: HistoryEntry[];
  historyTotal: number;
  historyHasMore: boolean;
  isLoadingHistory: boolean;
  onOpenHistoryEntry: (entry: HistoryEntry) => void;
  onDeleteHistoryEntry: (id: string) => void;
  onClearHistory: () => void;
  onLoadMore: () => void;
  formatTime: (timestamp: number) => string;
}

export const HistorySidebar = ({
  history,
  historyTotal,
  historyHasMore,
  isLoadingHistory,
  onOpenHistoryEntry,
  onDeleteHistoryEntry,
  onClearHistory,
  onLoadMore,
  formatTime,
}: HistorySidebarProps) => {
  const [filter, setFilter] = useState("");

  const visible = filter.trim()
    ? history.filter(
        (e) =>
          e.request.url.toLowerCase().includes(filter.toLowerCase()) ||
          e.request.method.toLowerCase().includes(filter.toLowerCase()),
      )
    : history;

  return (
  <section
    className="sidebar-card"
    aria-label="Request history"
    style={{ flex: 1, overflow: "hidden", display: "flex", flexDirection: "column", gap: 8 }}
  >
    <div className="sidebar-col-header">
      <p className="eyebrow" style={{ flex: 1 }}>
        Recent ({historyTotal})
      </p>
      {history.length > 0 && (
        <button
          className="ghost-button"
          style={{ minHeight: 32, padding: "0 10px", fontSize: "0.75rem" }}
          aria-label="Clear all history"
          onClick={onClearHistory}
        >
          Clear all
        </button>
      )}
    </div>
    <input
      className="inline-input"
      placeholder="Filter history…"
      value={filter}
      aria-label="Filter history"
      onChange={(e) => setFilter(e.target.value)}
      style={{ fontSize: "0.82rem" }}
    />
    <ul className="sidebar-list" role="list" style={{ overflowY: "auto", flex: 1, margin: 0 }}>
      {visible.length === 0 && (
        <li className="muted-copy" style={{ fontSize: "0.8rem" }}>
          {filter ? "No matches." : "No history yet."}
        </li>
      )}
      {visible.map((entry) => (
        <li
          key={entry.id}
          className="sidebar-request-row history-row"
          title={`${entry.request.method} ${entry.request.url}`}
        >
          <span
            className={`method-badge method-badge--${entry.request.method.toLowerCase()}`}
            aria-label={entry.request.method}
          >
            {entry.request.method}
          </span>
          <button
            className="sidebar-request-name sidebar-request-name--muted"
            onClick={() => onOpenHistoryEntry(entry)}
          >
            {entry.request.url.length > 28 ? `${entry.request.url.slice(0, 28)}…` : entry.request.url}
          </button>
          <span
            className={`status-pill status-pill--small ${entry.response.ok ? "status-pill--ok" : "status-pill--err"}`}
            aria-label={`Status ${entry.response.status}`}
          >
            {entry.response.status || "—"}
          </span>
          <span className="history-time">{formatTime(entry.sentAt)}</span>
          <button
            className="icon-button"
            title="Re-run in new tab"
            aria-label="Re-run this request in a new tab"
            onClick={(e) => {
              e.stopPropagation();
              onOpenHistoryEntry(entry);
            }}
          >
            ▶
          </button>
          <button
            className="icon-button icon-button--danger"
            title="Delete entry"
            aria-label="Delete this history entry"
            onClick={(e) => {
              e.stopPropagation();
              onDeleteHistoryEntry(entry.id);
            }}
          >
            ✕
          </button>
        </li>
      ))}
    </ul>
    {historyHasMore && (
      <button
        className="ghost-button ghost-button--sm"
        type="button"
        disabled={isLoadingHistory}
        onClick={onLoadMore}
      >
        {isLoadingHistory ? "Loading…" : "Load more"}
      </button>
    )}
  </section>
  );
};