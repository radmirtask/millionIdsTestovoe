import type { BatchOp, BatchOpNoId, BatchResponse } from "./types";

type Resolver = {
  resolve: (value: unknown) => void;
  reject: (reason: unknown) => void;
};

type PendingOp = {
  op: BatchOpNoId;
  resolvers: Resolver[];
};

function isSafePositiveInt(n: unknown): n is number {
  return typeof n === "number" && Number.isSafeInteger(n) && n > 0;
}

function uniq(nums: number[]): number[] {
  const out: number[] = [];
  const seen = new Set<number>();
  for (const n of nums) {
    if (seen.has(n)) continue;
    seen.add(n);
    out.push(n);
  }
  return out;
}

export class ApiQueue {
  private nextOpId = 1;

  private fastPending = new Map<string, PendingOp>();
  private fastInFlight = false;
  private fastInterval: number;

  private pendingSelect = new Set<number>();
  private pendingDeselect = new Set<number>();
  private pendingSetOrder: number[] | null = null;

  private addPending = new Set<number>();
  private addInFlight = false;
  private addInterval: number;

  constructor() {
    // Requirement: batch fetch + mutations once per second; add operations once per 10 seconds.
    this.fastInterval = window.setInterval(() => void this.flushFast(), 1000);
    this.addInterval = window.setInterval(() => void this.flushAdds(), 10_000);
  }

  dispose() {
    window.clearInterval(this.fastInterval);
    window.clearInterval(this.addInterval);
  }

  enqueue<T>(key: string, op: BatchOpNoId): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      const existing = this.fastPending.get(key);
      const resolver: Resolver = { resolve: (v) => resolve(v as T), reject };
      if (existing) {
        existing.op = op; // last-write-wins within the same batch window
        existing.resolvers.push(resolver);
      } else {
        this.fastPending.set(key, { op, resolvers: [resolver] });
      }
    });
  }

  getState<T>(): Promise<T> {
    return this.enqueue<T>("getState", { type: "getState" });
  }

  getLeft<T>(q: string, cursor: number | null): Promise<T> {
    const cur = cursor ?? 0;
    const key = `getLeft:${q}|${cur}`;
    return this.enqueue<T>(key, { type: "getLeft", q, cursor: cur, limit: 20 });
  }

  // Right list is computed client-side, but endpoint is left available for debugging.
  getRight<T>(q: string, cursor: number | null): Promise<T> {
    const cur = cursor ?? 0;
    const key = `getRight:${q}|${cur}`;
    return this.enqueue<T>(key, { type: "getRight", q, cursor: cur, limit: 20 });
  }

  selectSmallest<T>(count: number): Promise<T> {
    const c = Number.isFinite(count) ? Math.max(1, Math.min(2000, Math.floor(count))) : 1;
    // Dedupe: repeated clicks within the same 1s flush window will collapse to one op.
    const key = `selectSmallest:${c}`;
    return this.enqueue<T>(key, { type: "selectSmallest", count: c });
  }

  queueSelect(id: number) {
    if (!isSafePositiveInt(id)) return;
    this.pendingDeselect.delete(id);
    this.pendingSelect.add(id);
    if (this.pendingSetOrder && !this.pendingSetOrder.includes(id)) {
      this.pendingSetOrder = [...this.pendingSetOrder, id];
    }
  }

  queueDeselect(id: number) {
    if (!isSafePositiveInt(id)) return;
    this.pendingSelect.delete(id);
    this.pendingDeselect.add(id);
    if (this.pendingSetOrder) {
      this.pendingSetOrder = this.pendingSetOrder.filter((x) => x !== id);
    }
  }

  queueSetOrder(order: number[]) {
    // Keep this as the last known desired order. Selection changes can still happen in the same batch.
    this.pendingSetOrder = uniq(order.filter((n) => isSafePositiveInt(n)));
  }

  queueAdd(id: number) {
    if (!isSafePositiveInt(id)) return;
    this.addPending.add(id);
  }

  getPendingAddCount(): number {
    return this.addPending.size;
  }

  private buildApplyOp(): BatchOpNoId | null {
    const select = [...this.pendingSelect];
    const deselect = [...this.pendingDeselect];
    const setOrder = this.pendingSetOrder;

    if (!select.length && !deselect.length && !setOrder) return null;

    return {
      type: "apply",
      select: select.length ? select : undefined,
      deselect: deselect.length ? deselect : undefined,
      setOrder: setOrder ?? undefined
    };
  }

  private async flushFast() {
    if (this.fastInFlight) {
      return;
    }

    const applyOpNoId = this.buildApplyOp();

    const pendingEntries = [...this.fastPending.entries()];
    if (!applyOpNoId && pendingEntries.length === 0) return;

    const idToResolvers = new Map<string, Resolver[]>();
    const ops: BatchOp[] = [];

    if (applyOpNoId) {
      ops.push({ id: `op_${this.nextOpId++}`, ...applyOpNoId });
      // Clear pending mutation state only once it made it into a request.
      this.pendingSelect.clear();
      this.pendingDeselect.clear();
      this.pendingSetOrder = null;
    }

    // Clear pending map before sending: new calls will be collected for the next flush.
    this.fastPending.clear();

    for (const [_key, p] of pendingEntries) {
      const id = `op_${this.nextOpId++}`;
      ops.push({ id, ...p.op });
      idToResolvers.set(id, p.resolvers);
    }

    this.fastInFlight = true;
    try {
      const resp = await fetch("/api/batch", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ops })
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      const json = (await resp.json()) as BatchResponse;

      for (const op of ops) {
        const resolvers = idToResolvers.get(op.id);
        if (!resolvers) continue;
        const value = json?.results?.[op.id];
        for (const r of resolvers) r.resolve(value);
      }
    } catch (err) {
      // Reject all inflight callers. Keep it simple (no retries) for this test task.
      for (const resolvers of idToResolvers.values()) {
        for (const r of resolvers) r.reject(err);
      }
    } finally {
      this.fastInFlight = false;
    }
  }

  private async flushAdds() {
    if (this.addInFlight) {
      return;
    }

    if (this.addPending.size === 0) return;

    const ids = [...this.addPending];
    this.addPending.clear();

    const op: BatchOp = { id: `op_${this.nextOpId++}`, type: "addItems", ids };
    this.addInFlight = true;
    try {
      const resp = await fetch("/api/batch", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ ops: [op] })
      });
      if (!resp.ok) throw new Error(`HTTP ${resp.status}`);
      // Result is currently only used for debugging/UI; ignore errors here.
      await resp.json();
    } catch (err) {
      // Put back to queue if network fails.
      for (const id of ids) this.addPending.add(id);
    } finally {
      this.addInFlight = false;
    }
  }
}
