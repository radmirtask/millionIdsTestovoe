import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { CSSProperties } from "react";

export function SortableRow(props: { id: number; onRemove: () => void }) {
  const sortable = useSortable({ id: String(props.id) });

  const style: CSSProperties = {
    transform: CSS.Transform.toString(sortable.transform),
    transition: sortable.transition,
    opacity: sortable.isDragging ? 0.7 : 1
  };

  return (
    <div ref={sortable.setNodeRef} style={style} className="row rowDraggable">
      <button
        className="dragHandle"
        type="button"
        title="Drag to reorder"
        {...sortable.attributes}
        {...sortable.listeners}
      >
        ≡
      </button>
      <div className="rowId">{props.id}</div>
      <button className="btn btnSmall btnDanger" type="button" onClick={props.onRemove}>
        Remove
      </button>
    </div>
  );
}
