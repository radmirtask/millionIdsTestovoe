export type BatchOp =
  | {
      id: string;
      type: "getState";
    }
  | {
      id: string;
      type: "getLeft";
      q?: string;
      cursor?: number;
      limit?: number;
    }
  | {
      id: string;
      type: "getRight";
      q?: string;
      cursor?: number;
      limit?: number;
    }
  | {
      id: string;
      type: "apply";
      select?: unknown[];
      deselect?: unknown[];
      setOrder?: unknown[];
    }
  | {
      id: string;
      type: "selectSmallest";
      count: number;
    }
  | {
      id: string;
      type: "addItems";
      ids: unknown[];
    };

export type BatchRequestBody = {
  ops: BatchOp[];
};

export type BatchResponseBody = {
  results: Record<string, unknown>;
};
