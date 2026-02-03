import type { DragEndEvent } from "@dnd-kit/core";
import { DndContext, PointerSensor, closestCenter, useSensor, useSensors } from "@dnd-kit/core";
import { SortableContext, arrayMove, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { useEffect, useMemo, useState } from "react";
import { useBottomSentinel } from "./hooks";
import { SortableRow } from "./SortableRow";

const DEBUG = typeof window !== "undefined" && new URLSearchParams(window.location.search).has("debug");
function dbg(...args: unknown[]) {
  if (DEBUG) console.log("[RightPane]", ...args);
}

function includesFilter(id: number, q: string): boolean {
  if (!q) return true;
  return String(id).includes(q);
}

function applyFilteredReorder(full: number[], q: string, newFiltered: number[]): number[] {
  let i = 0;
  return full.map((id) => (includesFilter(id, q) ? newFiltered[i++] : id));
}

export function RightPane(props: {
  filter: string;
  onFilterChange: (value: string) => void;
  selectedOrder: number[];
  onDeselect: (id: number) => void;
  onReorder: (nextOrder: number[]) => void;
}) {
  const [listRootEl, setListRootEl] = useState<HTMLDivElement | null>(null);
  const [visibleCount, setVisibleCount] = useState(20);
  const [userScrolled, setUserScrolled] = useState(false);

  useEffect(() => {
    setVisibleCount(20);
    dbg("reset visibleCount=20", { filter: props.filter, selectedLen: props.selectedOrder.length });
  }, [props.filter, props.selectedOrder.length]);

  const filtered = useMemo(() => {
    if (!props.filter) return props.selectedOrder;
    return props.selectedOrder.filter((id) => includesFilter(id, props.filter));
  }, [props.filter, props.selectedOrder]);

  const visible = filtered.slice(0, visibleCount);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 6 }
    })
  );

  const onDragEnd = (event: DragEndEvent) => {
    const over = event.over;
    if (!over) return;
    const activeId = Number(event.active.id);
    const overId = Number(over.id);
    if (!Number.isFinite(activeId) || !Number.isFinite(overId)) return;
    if (activeId === overId) return;

    const oldIndex = filtered.indexOf(activeId);
    const newIndex = filtered.indexOf(overId);
    if (oldIndex === -1 || newIndex === -1) return;

    const nextFiltered = arrayMove(filtered, oldIndex, newIndex);
    const nextFull = applyFilteredReorder(props.selectedOrder, props.filter, nextFiltered);
    dbg("dragEnd reorder", { activeId, overId, oldIndex, newIndex, filter: props.filter });
    props.onReorder(nextFull);
  };

  const sentinelRef = useBottomSentinel<HTMLDivElement>({
    // Gate IO so it only pages after user scroll (prevents auto-loading everything).
    enabled: userScrolled && visibleCount < filtered.length,
    root: listRootEl,
    onVisible: () => {
      setVisibleCount((c) => {
        if (c >= filtered.length) return c;
        const next = Math.min(filtered.length, c + 20);
        dbg("loadMore", { from: c, to: next, filteredLen: filtered.length });
        return next;
      });
    }
  });

  return (
    <section className="pane">
      <div className="paneHeader">
        <div className="paneTitle">Selected</div>
        <div className="paneHint">Drag&Drop sort (works on filtered list). Infinite scroll (20/page).</div>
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
          if (notScrollable) {
            setVisibleCount((c) => Math.min(filtered.length, c + 20));
          }
        }}
        onTouchMove={() => setUserScrolled(true)}
      >
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={onDragEnd}>
          <SortableContext items={visible.map(String)} strategy={verticalListSortingStrategy}>
            {visible.map((id) => (
              <SortableRow key={id} id={id} onRemove={() => props.onDeselect(id)} />
            ))}
          </SortableContext>
        </DndContext>

        {!visible.length ? <div className="listStatus">No selected items</div> : null}
        {visibleCount < filtered.length ? <div className="listStatus">Scroll to load more…</div> : null}
        <div ref={sentinelRef} className="sentinel" />
      </div>
    </section>
  );
}
