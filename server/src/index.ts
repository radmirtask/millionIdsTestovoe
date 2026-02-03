import compression from "compression";
import express from "express";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { Store } from "./store.js";
import type { BatchOp, BatchRequestBody, BatchResponseBody } from "./types.js";

const app = express();
app.use(compression());
app.use(express.json({ limit: "5mb" }));

const store = new Store();
const DEBUG_LOGS = process.env.DEBUG_LOGS === "1";

app.get("/api/health", (_req, res) => {
  res.json({ ok: true });
});

if (DEBUG_LOGS) {
  app.get("/api/debug/state", (_req, res) => {
    res.json(store.getState());
  });
}

app.post("/api/batch", (req, res) => {
  const body = req.body as Partial<BatchRequestBody>;
  const ops = Array.isArray(body?.ops) ? body.ops : [];

  const results: BatchResponseBody["results"] = {};
  if (DEBUG_LOGS) {
    const types = ops.map((o) => (o && typeof o === "object" ? (o as { type?: unknown }).type : "invalid"));
    // eslint-disable-next-line no-console
    console.log(`[batch] ops=${ops.length}`, types);
  }

  // Apply mutations first so queries in the same batch can observe updated state.
  const applyOps = ops.filter((op): op is BatchOp & { type: "apply" } => op?.type === "apply");
  for (const op of applyOps) {
    results[op.id] = store.apply(op);
  }

  const selectSmallestOps = ops.filter(
    (op): op is BatchOp & { type: "selectSmallest" } => op?.type === "selectSmallest"
  );
  for (const op of selectSmallestOps) {
    results[op.id] = store.selectSmallest(op.count);
  }

  const addOps = ops.filter((op): op is BatchOp & { type: "addItems" } => op?.type === "addItems");
  for (const op of addOps) {
    results[op.id] = store.addItems(Array.isArray(op.ids) ? op.ids : []);
  }

  for (const op of ops) {
    if (!op || typeof op !== "object") continue;
    if (op.type === "apply" || op.type === "selectSmallest" || op.type === "addItems") continue;

    switch (op.type) {
      case "getState":
        results[op.id] = store.getState();
        break;
      case "getLeft":
        results[op.id] = store.getLeftPage(op);
        break;
      case "getRight":
        results[op.id] = store.getRightPage(op);
        break;
    }
  }

  res.json({ results } satisfies BatchResponseBody);
});

// Serve built client if present (single-service deploy).
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const clientDist = path.resolve(__dirname, "../../client/dist");
if (fs.existsSync(path.join(clientDist, "index.html"))) {
  app.use(express.static(clientDist));
  app.get("*", (_req, res) => {
    res.sendFile(path.join(clientDist, "index.html"));
  });
}

const port = process.env.PORT ? Number(process.env.PORT) : 3000;
app.listen(port, () => {
  // eslint-disable-next-line no-console
  console.log(`Server listening on http://localhost:${port}`);
});
