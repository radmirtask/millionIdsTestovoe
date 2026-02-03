import { useEffect, useMemo, useState } from "react";
import { ApiQueue } from "../api/apiQueue";
import type { SelectSmallestResult, StateSnapshot } from "../api/types";
import { LeftPane } from "./LeftPane";
import { RightPane } from "./RightPane";

export function App() {
  const api = useMemo(() => new ApiQueue(), []);

  const [selectedOrder, setSelectedOrder] = useState<number[]>([]);
  const [serverLoaded, setServerLoaded] = useState(false);
  const [serverError, setServerError] = useState<string | null>(null);
  const [addQueueCount, setAddQueueCount] = useState(0);

  const [leftFilter, setLeftFilter] = useState("");
  const [rightFilter, setRightFilter] = useState("");

  const selectedSet = useMemo(() => new Set(selectedOrder), [selectedOrder]);
  const [leftRefreshKey, setLeftRefreshKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    api
      .getState<StateSnapshot>()
      .then((s) => {
        if (cancelled) return;
        setSelectedOrder(s.selectedOrder ?? []);
        setServerLoaded(true);
      })
      .catch((err) => {
        if (cancelled) return;
        setServerError(err instanceof Error ? err.message : String(err));
      });
    return () => {
      cancelled = true;
    };
  }, [api]);

  useEffect(() => {
    const t = window.setInterval(() => setAddQueueCount(api.getPendingAddCount()), 1000);
    return () => window.clearInterval(t);
  }, [api]);

  const onSelect = (id: number) => {
    setSelectedOrder((prev) => {
      if (prev.includes(id)) return prev;
      return [...prev, id];
    });
    api.queueSelect(id);
    setLeftRefreshKey((x) => x + 1);
  };

  const onSelectSmallest = async (count: number) => {
    try {
      const res = await api.selectSmallest<SelectSmallestResult>(count);
      const added = Array.isArray(res?.added) ? res.added : [];
      if (!added.length) return;
      setSelectedOrder((prev) => {
        const set = new Set(prev);
        const next = [...prev];
        for (const id of added) {
          if (typeof id !== "number") continue;
          if (set.has(id)) continue;
          set.add(id);
          next.push(id);
        }
        return next;
      });
      setLeftRefreshKey((x) => x + 1);
    } catch {
      // ignore; top-level banner covers backend errors
    }
  };

  const onDeselect = (id: number) => {
    setSelectedOrder((prev) => prev.filter((x) => x !== id));
    api.queueDeselect(id);
    setLeftRefreshKey((x) => x + 1);
  };

  const onReorder = (nextOrder: number[]) => {
    setSelectedOrder(nextOrder);
    api.queueSetOrder(nextOrder);
  };

  return (
    <div className="app">
      <header className="topbar">
        <div className="brand">
          <div className="brandTitle">1,000,000 IDs</div>
          <div className="brandSub">
            Two-pane select + sort • requests queued (1s/10s) • in-memory server state
          </div>
        </div>
        <div className="stats">
          <div className="stat">
            <div className="statLabel">Selected</div>
            <div className="statValue">{selectedOrder.length}</div>
          </div>
          <div className="stat">
            <div className="statLabel">Add queue</div>
            <div className="statValue">{addQueueCount}</div>
          </div>
        </div>
      </header>

      {!serverLoaded && !serverError ? (
        <div className="loading">Loading server state…</div>
      ) : null}
      {serverError ? (
        <div className="error">
          Backend error: {serverError}. Make sure the server is running on `http://localhost:3000`.
        </div>
      ) : null}

      <main className="grid">
        <LeftPane
          api={api}
          filter={leftFilter}
          onFilterChange={setLeftFilter}
          selectedSet={selectedSet}
          refreshKey={leftRefreshKey}
          onSelect={onSelect}
          onSelectSmallest={onSelectSmallest}
        />
        <RightPane
          filter={rightFilter}
          onFilterChange={setRightFilter}
          selectedOrder={selectedOrder}
          onDeselect={onDeselect}
          onReorder={onReorder}
        />
      </main>
    </div>
  );
}
