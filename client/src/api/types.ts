export type StateSnapshot = {
  selectedOrder: number[];
  selectedCount: number;
  extraCount: number;
};

export type PageResult = {
  items: number[];
  nextCursor: number | null;
};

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

export type BatchOpNoId =
  | { type: "getState" }
  | {
      type: "getLeft";
      q?: string;
      cursor?: number;
      limit?: number;
    }
  | {
      type: "getRight";
      q?: string;
      cursor?: number;
      limit?: number;
    }
  | {
      type: "apply";
      select?: number[];
      deselect?: number[];
      setOrder?: number[];
    }
  | {
      type: "selectSmallest";
      count: number;
    }
  | {
      type: "addItems";
      ids: number[];
    };

export type BatchOp = BatchOpNoId & { id: string };

export type BatchResponse = {
  results: Record<string, unknown>;
};
