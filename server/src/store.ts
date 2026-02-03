export const BASE_MAX_ID = 1_000_000;

function isSafePositiveInt(n: unknown): n is number {
  return typeof n === "number" && Number.isSafeInteger(n) && n > 0;
}

function uniqInts(values: unknown[] | undefined): number[] {
  if (!values) return [];
  const out: number[] = [];
  const seen = new Set<number>();
  for (const v of values) {
    if (!isSafePositiveInt(v)) continue;
    if (seen.has(v)) continue;
    seen.add(v);
    out.push(v);
  }
  return out;
}

function lowerBound(arr: number[], x: number): number {
  let lo = 0;
  let hi = arr.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (arr[mid] < x) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

function mergeSortedUnique(a: number[], b: number[]): number[] {
  // Both arrays must be sorted ascending and contain no duplicates internally.
  const out: number[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    const av = a[i];
    const bv = b[j];
    if (av === bv) {
      out.push(av);
      i++;
      j++;
      continue;
    }
    if (av < bv) {
      out.push(av);
      i++;
    } else {
      out.push(bv);
      j++;
    }
  }
  while (i < a.length) out.push(a[i++]);
  while (j < b.length) out.push(b[j++]);
  return out;
}

export type AddItemsResult = {
  added: number[];
  skippedExisting: number[];
  invalid: unknown[];
};

export type ApplyResult = {
  selectedCount: number;
};

export type SelectSmallestResult = {
  added: number[];
  selectedCount: number;
};

export type StateSnapshot = {
  selectedOrder: number[];
  selectedCount: number;
  extraCount: number;
};

export type PageResult = {
  items: number[];
  nextCursor: number | null;
};

export class Store {
  private extraIds = new Set<number>();
  private extraSorted: number[] = [];

  private selectedSet = new Set<number>();
  private selectedOrder: number[] = [];

  hasItem(id: number): boolean {
    if (id >= 1 && id <= BASE_MAX_ID) return true;
    return this.extraIds.has(id);
  }

  getState(): StateSnapshot {
    return {
      selectedOrder: [...this.selectedOrder],
      selectedCount: this.selectedOrder.length,
      extraCount: this.extraIds.size
    };
  }

  addItems(rawIds: unknown[]): AddItemsResult {
    const added: number[] = [];
    const skippedExisting: number[] = [];
    const invalid: unknown[] = [];

    const toAdd: number[] = [];
    const seen = new Set<number>();

    for (const raw of rawIds) {
      if (!isSafePositiveInt(raw)) {
        invalid.push(raw);
        continue;
      }
      const id = raw;
      if (seen.has(id)) continue;
      seen.add(id);

      if (id >= 1 && id <= BASE_MAX_ID) {
        skippedExisting.push(id);
        continue;
      }
      if (this.extraIds.has(id)) {
        skippedExisting.push(id);
        continue;
      }
      this.extraIds.add(id);
      toAdd.push(id);
      added.push(id);
    }

    if (toAdd.length) {
      toAdd.sort((a, b) => a - b);
      this.extraSorted = mergeSortedUnique(this.extraSorted, toAdd);
    }

    return { added, skippedExisting, invalid };
  }

  apply(input: {
    select?: unknown[];
    deselect?: unknown[];
    setOrder?: unknown[];
  }): ApplyResult {
    const deselect = uniqInts(input.deselect);
    const select = uniqInts(input.select);

    const toDeselect = new Set<number>(deselect);
    // If a value appears in both, treat it as deselect (last-write-wins semantics).
    const finalSelect = select.filter((id) => !toDeselect.has(id));

    if (toDeselect.size) {
      this.selectedOrder = this.selectedOrder.filter((id) => !toDeselect.has(id));
      for (const id of toDeselect) this.selectedSet.delete(id);
    }

    for (const id of finalSelect) {
      if (!this.hasItem(id)) continue;
      if (this.selectedSet.has(id)) continue;
      this.selectedSet.add(id);
      this.selectedOrder.push(id);
    }

    if (input.setOrder) {
      const setOrder = uniqInts(input.setOrder);
      if (setOrder.length === this.selectedSet.size) {
        let ok = true;
        for (const id of setOrder) {
          if (!this.selectedSet.has(id)) {
            ok = false;
            break;
          }
        }
        if (ok) this.selectedOrder = [...setOrder];
      }
    }

    return { selectedCount: this.selectedOrder.length };
  }

  selectSmallest(countRaw: unknown): SelectSmallestResult {
    const count =
      typeof countRaw === "number" && Number.isFinite(countRaw)
        ? Math.max(1, Math.min(2000, Math.floor(countRaw)))
        : 1;

    const extras = this.extraSorted;
    let basePtr = 1;
    let extraPtr = 0;
    const added: number[] = [];

    while (added.length < count) {
      const hasBase = basePtr <= BASE_MAX_ID;
      const hasExtra = extraPtr < extras.length;
      if (!hasBase && !hasExtra) break;

      let nextId: number;
      if (hasBase && (!hasExtra || basePtr < extras[extraPtr])) {
        nextId = basePtr;
        basePtr++;
      } else {
        nextId = extras[extraPtr];
        extraPtr++;
      }

      if (this.selectedSet.has(nextId)) continue;
      this.selectedSet.add(nextId);
      this.selectedOrder.push(nextId);
      added.push(nextId);
    }

    return { added, selectedCount: this.selectedOrder.length };
  }

  getLeftPage(input: {
    q?: unknown;
    cursor?: unknown;
    limit?: unknown;
  }): PageResult {
    const q = typeof input.q === "string" ? input.q.trim() : "";
    const limit =
      typeof input.limit === "number" && Number.isFinite(input.limit)
        ? Math.max(1, Math.min(20, Math.floor(input.limit)))
        : 20;

    const cursor =
      typeof input.cursor === "number" && Number.isFinite(input.cursor)
        ? Math.max(0, Math.floor(input.cursor))
        : 0;

    const items: number[] = [];

    let basePtr = Math.max(1, cursor + 1);
    const extras = this.extraSorted;
    let extraPtr = lowerBound(extras, cursor + 1);

    const hasFilter = q.length > 0;

    let last: number | null = null;

    while (items.length < limit) {
      const hasBase = basePtr <= BASE_MAX_ID;
      const hasExtra = extraPtr < extras.length;
      if (!hasBase && !hasExtra) break;

      let nextId: number;
      if (hasBase && (!hasExtra || basePtr < extras[extraPtr])) {
        nextId = basePtr;
        basePtr++;
      } else {
        nextId = extras[extraPtr];
        extraPtr++;
      }

      if (this.selectedSet.has(nextId)) continue;
      if (hasFilter && !String(nextId).includes(q)) continue;

      items.push(nextId);
      last = nextId;
    }

    // If we couldn't fill a page, we've likely reached the end of the dataset for this query.
    return { items, nextCursor: items.length === limit ? last : null };
  }

  getRightPage(input: {
    q?: unknown;
    cursor?: unknown;
    limit?: unknown;
  }): PageResult {
    const q = typeof input.q === "string" ? input.q.trim() : "";
    const limit =
      typeof input.limit === "number" && Number.isFinite(input.limit)
        ? Math.max(1, Math.min(20, Math.floor(input.limit)))
        : 20;

    const cursor =
      typeof input.cursor === "number" && Number.isFinite(input.cursor)
        ? Math.max(0, Math.floor(input.cursor))
        : 0;

    const order = this.selectedOrder;

    if (!q) {
      const slice = order.slice(cursor, cursor + limit);
      const nextCursor = cursor + slice.length < order.length ? cursor + slice.length : null;
      return { items: slice, nextCursor };
    }

    // Filtered pagination: cursor is an offset in the filtered list.
    const items: number[] = [];
    let filteredIndex = 0;
    let hasMore = false;

    for (let i = 0; i < order.length; i++) {
      const id = order[i];
      if (!String(id).includes(q)) continue;

      if (filteredIndex < cursor) {
        filteredIndex++;
        continue;
      }

      if (items.length < limit) {
        items.push(id);
        filteredIndex++;
        continue;
      }

      // We already collected `limit`, but need to know if there are more matches after this page.
      hasMore = true;
      break;
    }

    const nextCursor = hasMore ? cursor + items.length : null;
    return { items, nextCursor };
  }
}
