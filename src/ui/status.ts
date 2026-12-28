export function updateStats(
  statsEl: Pick<HTMLElement, "textContent">,
  matchingRecordCount: number,
  total: number,
) {
  statsEl.textContent = `Showing ${matchingRecordCount} of ${total} entries`;
}

export function updateLastUpdated(
  lastUpdatedEl: Pick<HTMLElement, "textContent"> | null,
  lastUpdated: Date | null,
) {
  if (!lastUpdatedEl) {
    return;
  }

  const formatted = formatLastUpdated(lastUpdated);
  lastUpdatedEl.textContent = formatted ? `Last updated: ${formatted}` : "";
}

function formatLastUpdated(date: Date | null) {
  if (!date || Number.isNaN(date.getTime())) {
    return "";
  }

  return date.toLocaleString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
