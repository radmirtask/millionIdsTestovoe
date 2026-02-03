# Fullstack test: 1,000,000 items

Backend: Express.js (in-memory state, no DB).
Frontend: React + Vite.

## Requirements implemented

- Two panes:
  - Left: all items except selected.
  - Right: selected items.
- Filtering by ID (substring match).
- Infinite scroll (page size 20).
- Add new items with arbitrary IDs.
- Drag&Drop sorting in the right pane (also works when filtered).
- Persist selection + sort across page reload (server-side state).
- Client-side request queue with dedupe + batching:
  - Add items: batch every 10 seconds.
  - Fetch + mutations: batch every 1 second.

## Local run

Prereqs: Node.js 18+.

Run commands from the repo root (recommended) because this project uses **npm workspaces**.

```bash
npm install
npm run dev
```

- Frontend dev server: `http://localhost:5173`
- Backend API: `http://localhost:3000`

### Useful workspace commands

```bash
# Only server (from repo root)
npm run dev -w server
npm run build -w server

# Only client (from repo root)
npm run dev -w client
npm run build -w client
```

## Production build

```bash
npm install
npm run build
npm start
```

Open `http://localhost:3000`.

## Deploy

This repo is deployable as a single Node service (Express serves the built frontend).

Suggested platforms:
- Render / Railway / Fly.io (Node web service)

Build command:
```bash
npm install && npm run build
```

Start command:
```bash
npm start
```

### Docker

```bash
docker build -t million-items-test .
docker run -p 3000:3000 million-items-test
```

Open `http://localhost:3000`.

## Notes

- Server state is **in-memory**. Restarting the backend resets selection/order and added IDs.
- Batch endpoint: all client requests go through `POST /api/batch` and are queued + deduplicated on the client:
  - fetch/mutations: flushed once per second
  - add items: flushed once per 10 seconds
