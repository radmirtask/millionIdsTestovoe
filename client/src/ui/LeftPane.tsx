import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ApiQueue } from "../api/apiQueue";
import type { PageResult } from "../api/types";
import { useBottomSentinel } from "./hooks";

const DEBUG = typeof window !== "undefined" && new URLSearchParams(window.location.search).has("debug");
function dbg(...args: unknown[]) {
  if (DEBUG) console.log("[LeftPane]", ...args);
}

export function LeftPane(props: {
  api: ApiQueue;
  filter: string;
  onFilterChange: (value: string) => void;
  selectedSet: Set<number>;
  refreshKey: number;
  onSelect: (id: number) => void;
  onSelectSmallest: (count: number) => Promise<void>;
}) {
  const [addValue, setAddValue] = useState("");
  const [addError, setAddError] = useState<string | null>(null);
  const [bulkSelecting, setBulkSelecting] = useState(false);
  const [userScrolled, setUserScrolled] = useState(false);

  const [listRootEl, setListRootEl] = useState<HTMLDivElement | null>(null);

  const [items, setItems] = useState<number[]>([]);
  const [cursor, setCursor] = useState<number | null>(0);
  const [loading, setLoading] = useState(false);
  const [hasMore, setHasMore] = useState(true);

  const requestVersion = useRef(0);

  const filteredItems = useMemo(() => {
    // Server already excludes selected, but local state can be ahead by up to 1 second (batching window).
    return items.filter((id) => !props.selectedSet.has(id));
  }, [items, props.selectedSet]);

  const loadPage = useCallback(
    async (reset: boolean) => {
      if (loading && !reset) return;
      if (!hasMore && !reset) return;

      setLoading(true);
      const version = ++requestVersion.current;

      const nextCursor = reset ? 0 : cursor ?? 0;

      dbg("loadPage", { reset, q: props.filter, cursor: nextCursor });
      try {
        const res = await props.api.getLeft<PageResult>(props.filter, nextCursor);
        if (requestVersion.current !== version) return;

        const pageItems = Array.isArray(res?.items) ? res.items : [];
        const newCursor = typeof res?.nextCursor === "number" ? res.nextCursor : null;

        setItems((prev) => (reset ? pageItems : [...prev, ...pageItems]));
        setCursor(newCursor);
        setHasMore(newCursor !== null);
        dbg("pageResult", { received: pageItems.length, nextCursor: newCursor });
      } catch {
        // Ignore UI errors for this assignment; the top-level banner covers connection issues.
      } finally {
        if (requestVersion.current === version) setLoading(false);
      }
    },
    [cursor, hasMore, loading, props.api, props.filter]
  );

  // Reset paging when the filter changes or selection changes (so "left = all except selected" stays intuitive).
  useEffect(() => {
    requestVersion.current++;
    setItems([]);
    setCursor(0);
    setHasMore(true);
    setLoading(false);
    dbg("reset paging", { q: props.filter, refreshKey: props.refreshKey });
    void loadPage(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.filter, props.refreshKey]);

  const onAdd = () => {
    const n = Number(addValue);
    if (!Number.isSafeInteger(n) || n <= 0) {
      setAddError("ID must be a positive integer");
      return;
    }
    props.api.queueAdd(n);
    setAddValue("");
    setAddError(null);
  };

  const onAdd500 = async () => {
    if (bulkSelecting) return;
    setBulkSelecting(true);
    try {
      await props.onSelectSmallest(500);
    } finally {
      setBulkSelecting(false);
    }
  };

  const sentinelRef = useBottomSentinel<HTMLDivElement>({
    // Gate IO so we never "auto-fill" multiple pages without user scroll.
    enabled: userScrolled && hasMore && !loading,
    root: listRootEl,
    onVisible: () => void loadPage(false)
  });

  return (
    <section className="pane">
      <div className="paneHeader">
        <div className="paneTitle">All (except selected)</div>
        <div className="paneHint">Filter + infinite scroll (20/page). Add IDs are batched every 10s.</div>
      </div>

      <div className="controls">
        <label className="field">
          <div className="fieldLabel">Filter by ID</div>
          <input
            className="input"
            value={props.filter}
            onChange={(e) => props.onFilterChange(e.target.value)}
            inputMode="numeric"
            placeholder="e.g. 42"
          />
        </label>

        <button className="btn" onClick={onAdd500} type="button" disabled={bulkSelecting}>
          {bulkSelecting ? "Selecting 500…" : "Select 500 smallest →"}
        </button>

        <div className="addRow">
          <label className="field">
            <div className="fieldLabel">Add new ID</div>
            <input
              className="input"
              value={addValue}
              onChange={(e) => setAddValue(e.target.value)}
              inputMode="numeric"
              placeholder="e.g. 1000001"
            />
          </label>
          <button className="btn" onClick={onAdd} type="button">
            Queue add
          </button>
        </div>
        {addError ? <div className="inlineError">{addError}</div> : null}
      </div>

      <div
        className="list"
        ref={setListRootEl}
        onScroll={() => setUserScrolled(true)}
        onWheel={(e) => {
          if (e.deltaY <= 0) return;
          setUserScrolled(true);
          const el = listRootEl;
          if (!el) return;
          const notScrollable = el.scrollHeight <= el.clientHeight + 2;
          if (notScrollable && hasMore && !loading) void loadPage(false);
        }}
        onTouchMove={() => setUserScrolled(true)}
      >
        {filteredItems.map((id) => (
          <div key={id} className="row">
            <div className="rowId">{id}</div>
            <button className="btn btnSmall" type="button" onClick={() => props.onSelect(id)}>
              Select →
            </button>
          </div>
        ))}
        {loading ? <div className="listStatus">Loading…</div> : null}
        {!hasMore ? <div className="listStatus">End</div> : null}
        <div ref={sentinelRef} className="sentinel" />
      </div>
    </section>
  );
}
