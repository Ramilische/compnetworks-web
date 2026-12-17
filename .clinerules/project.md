# Project: compnetworks-web

Web version of a university "Computer Networks" project: a GUI application for solving
the network design task. Frontend is React, backend is FastAPI.

## What it does

A user designs a computer network by specifying:

- **Nodes (УК / switching nodes)** — name + coordinates (x, y).
- **Channels (channel types)** — name, bandwidth (пропускная способность), price per meter.
- **Node types (variants of УК)** — name, speed, price.
- **Traffic** — expected traffic intensity between node pairs (symmetric matrix + unit, e.g. Мбит/с).

The scheme is sent to the backend and persisted as JSON on the server. Later the user
can list and load saved schemes.

## Frontend routes

Defined in `frontend/src/App.jsx` (React Router, `BrowserRouter`):

| Route             | Page                     | Purpose                                   |
| ----------------- | ------------------------ | ----------------------------------------- |
| `/`               | `Start.jsx`              | Home page, choose action                  |
| `/new-scheme`     | `NetworkDesignForm.jsx`  | Form to design a new network scheme      |
| `/choose-scheme`  | `ChooseScheme.jsx`       | List saved schemes, load one from server  |
| `/edit-scheme/:schemeName` | `EditScheme.jsx` | Edit a saved scheme: node map + tables, click-to-edit nodes |

In production the SPA is served under `/compnetworks/` and `BrowserRouter` uses that
as its basename (from Vite `BASE_URL`); the routes above are relative to it, e.g.
`https://ramilische.ru/compnetworks/edit-scheme/<name>`.

## Backend API

Base URL used by frontend: `API_URL` from `network-design-form/constants.js`; in dev it
falls back to `http://localhost:1234/api/`, in production builds it is the relative
`/compnetworks/api/` from `frontend/.env.production` (overridable via `VITE_API_URL`).
The FastAPI app has `root_path='/api'`: nginx maps external `/compnetworks/api/...` to
`/api/...` on the backend.
All responses are JSON shaped like `{ "message": "..." , ... }` — `message` is a
human-readable status ("Success", "Scheme already exists", ...).

| Method | Endpoint           | Body / Query                       | Result                                        |
| ------ | ------------------ | ---------------------------------- | --------------------------------------------- |
| POST   | `/create-scheme`   | JSON payload (see below)           | Creates `nodes.json` for the scheme; 400 if scheme already exists |
| GET    | `/get-scheme-list` | —                                  | `{ schemes: [name, ...] }` for the client host; 404 if host dir missing |
| GET    | `/get-scheme`      | `scheme_name=<name>`               | `{ scheme: <payload> }`; 404 if not found     |
| POST   | `/update-scheme`   | JSON payload (same shape as create)| Overwrites `nodes.json` of an existing scheme; 404 if scheme missing; 400 on invalid name/JSON |

There is a commented-out `POST /init-node` endpoint in `backend/app/main.py` (not active,
do not rely on it).

## Scheme storage

Filesystem-based, no database:

```
backend/app/schemes/<client-host>/<schemeName>/nodes.json
```

- `<client-host>` is the caller's IP (e.g. `127.0.0.1`), sanitized for filesystem safety.
- `<schemeName>` must match `^[\w\s-]+$` on the backend (letters, digits, spaces, `-`, `_`).
- The whole create/update-scheme payload is dumped verbatim into `nodes.json`
  (the backend does not validate calculation-result fields such as `routeResult`/`flowResult`).

## Scheme payload shape

Built by `buildPayload()` in `frontend/src/pages/network-design-form/api.js`:

```json
{
  "schemeName": "My scheme",
  "packetSizeKb": 32,
  "nodes": [{ "name": "УК1", "x": 10, "y": 20, "typeId": 1 }],
  "channelTypes": [{ "id": 1, "name": "...", "bandwidth": 100, "pricePerMeter": 5 }],
  "channels": [{ "from": 0, "to": 1, "typeId": 1 }],
  "nodeTypes": [{ "id": 1, "name": "...", "speed": 100, "price": 1000 }],
  "traffic": { "unit": "Мбит/с", "matrix": [[0]] },
  "routeResult": {
    "routes": [{ "from": 0, "to": 1, "nodes": [0, 1], "channels": [0], "length": 28.28 }],
    "unreachable": [],
    "ignoredChannels": [],
    "directed": false,
    "ordered": false
  },
  "flowResult": { "flows": [7], "unit": "Мбит/с" }
}
```

Notes:
- `nodeTypes[].id` and `channelTypes[].id` are **auto-assigned** by `buildPayload`
  (sequential numbers `1..N` within each list) and never edited by the user.
- `nodes[].typeId` references `nodeTypes[].id`; the new-scheme form defaults every node
  to the first node type, the edit page can change the type of an existing node.
- `channels[i]` has the shape `{ from, to, typeId }` where `from`/`to` are 0-based
  indices into `nodes` and `typeId` references `channelTypes[].id`. Links are created
  and edited on the edit page.
- `traffic.matrix` is symmetric, ordered like `nodes`, diagonal is 0.
- `routeResult` is **optional** (absent until routes are calculated). It is filled on
  the edit page by `computeRoutes` (`edit-scheme/calculations.js`), saved by the normal
  «Сохранить» (`POST /update-scheme`, makes the scheme dirty) and loaded back on open.
  Loaded results are checked by `isValidRouteResult` (all pairs covered, route
  references/lengths match the current topology); invalid ones are ignored. Results
  become stale on scheme edits except non-topological changes that only modify
  `channels[].typeId` or a node's `name`/`typeId` — those preserve current route/flow
  results — and are dropped from the payload when saving without recalculating.
- `flowResult` is **optional** and computed by `computeFlows` (`edit-scheme/calculations.js`)
  from the current `routeResult` and `traffic.matrix`: `flows[c]` is the sum of pair
  intensities whose routes use channel `c` (unordered pair counted once; invalid channels
  always 0). `flows.length === channels.length`; unit is `traffic.unit`. It requires a
  valid current `routeResult`; unreachable pairs with non-zero traffic are an error.
  Loaded results are checked by `isValidFlowResult` (including recomputation) and only
  accepted together with a valid `routeResult`. Saved/loaded/stale rules match
  `routeResult`, plus flows also become stale when routes are recalculated.
- Channel type assignment (stage 4.3): `computeCapacityReport` compares flows (converted
  to Мбит/с by `toMbps`) with the current `channels[].typeId` bandwidth; `autoAssignChannelTypes`
  picks for every valid channel (including zero-flow ones) the cheapest channel type
  (`pricePerMeter`) with `bandwidth >= flow`, tie-breaked by smaller sufficient bandwidth
  then id; it is atomic — if any valid channel has no sufficient type, it throws and no
  channel changes. Manual type selection stays in the channel context menu. Capacity
  status is derived (not stored separately), and type-only changes preserve current
  route/flow results.
- Delays (stage 4.4) are **derived, not stored**: `computeDelays` (`edit-scheme/calculations.js`)
  computes per-channel and per-node delays from the current `routeResult`, `flowResult`,
  channel/node types and `packetSizeKb`. Model is page state (default M/M/1, selectable
  M/D/1) and is not saved. Packet size uses 1 кБ = 1024 bytes and 1 Мбит = 10^6 bits.
  `computeNodeLoads` sums route traffic for every node on the route, including endpoints.
  For finite delay, strict margin is required (`bandwidth > flow`, `speed > load`);
  equality/overload is an error listing offending elements. Node `name`/`typeId` edits
  preserve routes/flows (coordinate edits invalidate), so delays update automatically.
- Average network delay and cost (stage 4.5) are **derived, not stored**:
  `computeAverageDelay` returns traffic-weighted channel and node components
  (`Σ flowMbps·delayMs` and `Σ loadMbps·delayMs` divided by `computeTotalTrafficMbps`,
  which sums route traffic); it uses the selected M/M/1 or M/D/1 `delayReport` and returns
  nulls when total traffic is 0. `computeCost` returns `nodesCost` (node type prices),
  `channelsCost` (`pricePerMeter × Euclidean length` in metres) and `totalCost`; all valid
  channels are counted (including zero-flow), invalid-endpoint channels are skipped, and
  missing types / invalid prices / non-numeric coordinates are errors. Cost does not
  depend on routes/flows.
- Manual route editing: `buildRouteFromChannels` (`edit-scheme/calculations.js`) builds a
  simple path along existing channels, checks connectivity/direction/no repeated nodes and
  computes length; the route gets `manual: true`. `replaceRouteInResult` replaces one route
  while preserving the rest of `routeResult`; `isValidRouteResult` accepts an optional
  boolean `manual` and deliberately does not require the path to be shortest. `RoutesCard`
  has per-row «Изменить» (manual rows are marked «вручную»); `RouteEditorModal` builds the
  path step by step. Applying an edit marks the scheme dirty and makes the current
  `flowResult` stale (flows must be recalculated). If manual routes exist, «Рассчитать
  маршруты» asks for confirmation (`RouteRecalcConfirmModal`) and then replaces all routes
  with automatic shortest ones. Manual routes are saved/loaded inside `routeResult`;
  backend is unchanged.

## Current status / TODO (from root README)

Done:
- Router models, packet size, "generate input file" (i.e. create-scheme flow), frontend–backend
  integration, frontend split into components/pages.
- Edit-scheme page step 1 (`/edit-scheme/:schemeName`): loads a scheme via `GET /get-scheme`
  and displays it (SVG node map by x/y, nodes/channels tables). Entry point: «Открыть» button
  in the choose-scheme list.
- Edit-scheme page step 2: LMB click on a node selects it and opens a context menu
  (change type / name / coordinates, delete node with confirmation). Edits are **in-memory
  only** (dirty flag + «Сбросить изменения» re-fetches); deleting a node also drops its
  channels and its row/column in `traffic.matrix` (helpers `updateNodeAt`/`deleteNodeAt`
  in `edit-scheme/constants.js`).
- Edit-scheme page step 3: «Сохранить» button (visible while dirty, disabled while saving)
  posts the scheme to `POST /update-scheme`; success alert on 200, error alert otherwise.
  Payload falls back to the route's `schemeName` if the loaded object lacks it.
- Edit-scheme tools: create node / make channel / MST tree; node and channel type
  assignment; traffic matrix editing. After successful create-scheme the form navigates
  to `/edit-scheme/<schemeName>`.
- Edit-scheme calculations, stage 4.1 «Маршруты»: shortest routes for all node pairs via
  `computeRoutes` in `edit-scheme/calculations.js` (Dijkstra by Euclidean channel length;
  undirected channels / unordered pairs by default; up to 100 nodes), shown in `RoutesCard`
  with lengths in metres. Saved as `routeResult` in `nodes.json` and loaded on open.
  Any topology edit makes routes stale (hidden until recalculated); saving without
  recalculating drops them. Code has `DIRECTED_CHANNELS` / `ORDERED_ROUTES` switches for
  future directed channels and ordered routes.
- Edit-scheme calculations, stage 4.2 «Потоки в каналах»: `computeFlows` sums pair
  intensities along current routes into each channel (flows shown in `FlowsCard`, in
  `traffic.unit`); `isValidFlowResult` validates loaded data. Stored as `flowResult`
  in `nodes.json`, loaded on open together with valid routes; stale when the scheme or
  routes change.
- Edit-scheme calculations, stage 4.3 «Пропускные способности»: `BandwidthCard` shows
  flow/capacity/status per channel and has the automatic assignment button
  (`assignBandwidths` in the page hook); manual assignment via the channel menu no
  longer invalidates routes/flows. Automatic assignment marks the scheme dirty; no new
  payload fields are added.
- Edit-scheme calculations, stage 4.4 «Задержки»: `DelaysCard` shows per-channel and
  per-node delays with an M/M/1 / M/D/1 selector; `computeNodeLoads`, `computeDelays`,
  `packetSizeToMbit` in `calculations.js`. Node type/name edits now preserve routes/flows.
  No new payload fields or backend changes.
- Edit-scheme calculations, stage 4.5 «Итоги»: `ResultsCard` shows average network delay
  (weighted channel + node components, current СМО model) and cost breakdown
  (`computeAverageDelay`, `computeTotalTrafficMbps`, `computeCost` in `calculations.js`).
  No new payload fields or backend changes.
- Manual route editing: `RouteEditorModal` + `RouteRecalcConfirmModal`; route helpers
  `buildRouteFromChannels` / `replaceRouteInResult`; per-row «Изменить» in `RoutesCard`,
  manual routes marked «вручную»; route edits mark flows stale and require flow
  recalculation; automatic recalculation of manual routes requires confirmation.

All planned stages (toolbar, type assignment, routing, flows, bandwidth, delays,
average delay, cost, manual route editing) are complete.

## Deployment

- `DEPLOY.md` has full instructions for two alternatives (the site is served at
  `/compnetworks/`, API at `/compnetworks/api/`):
  1. nginx + systemd + uv/npm: nginx serves `frontend/dist` under `/compnetworks/` and
     proxies `/compnetworks/api/` to uvicorn `/api/` on `127.0.0.1:1234`;
     `deploy/nginx/ramilische.ru.conf` and `deploy/systemd/compnetworks-web.service`.
  2. Docker: multi-stage `Dockerfile` builds frontend + backend with
     `VITE_BASE_PATH=/compnetworks/` and runs `backend/app/production.py`
     (API + SPA static, `FRONTEND_DIST=/app/frontend/dist`) on port 8000; host nginx
     strips `/compnetworks/` and proxies to `127.0.0.1:8000` using
     `deploy/nginx/ramilische.ru.docker.conf`; persist `/app/backend/app/schemes` via a
     volume.
- Production frontend uses relative `VITE_API_URL=/compnetworks/api/` and Vite base
  `/compnetworks/`; CORS is only for dev. `BrowserRouter` basename comes from Vite
  `BASE_URL`.
- Backend production process: `.venv/bin/uvicorn app.main:app --host 127.0.0.1
  --port 1234 --proxy-headers --forwarded-allow-ips=127.0.0.1` (no `reload`).
  Docker uses `app.production:app` with `--forwarded-allow-ips=*` behind a loopback-only
  published port; nginx overwrites `X-Forwarded-For` from `$remote_addr`.
