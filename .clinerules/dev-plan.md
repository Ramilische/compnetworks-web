# Development plan: compnetworks-web

Big stages and small, single-prompt updates. This file is a planning aid — it
describes intended work, not shipped code. Update it when stages are completed
or dropped; keep it concise and in English (code comments/UI stay in Russian).

## Big stages

1. **Edit page: toolbar & interactive tools** (done)
   - Min-width 1200 px for the edit page.
   - Top toolbar: «Выделить» (default), «Создать узел», «Создать канал», «Построить оптимальное дерево».
   - Select tool: click node/channel → highlight + quick action menu.
   - Make a channel tool: click node A, then node B → add channel in memory.
   - Generate optimal tree tool: compute tree over existing nodes, add channels in memory.
   - Existing Save / Reset / Back actions stay below the content.

2. **Node type assignment** — per-node type selector (quick menu / node table) (done)

3. **Channel type assignment** — per-channel type selector (channel table / quick menu) (done)

4. **Routing & network calculations** (done)
   - Build routes between every pair of nodes (all pairs at once) (4.1).
   - Calculate flows in channels (4.2).
   - Assign bandwidths (automatically and manually) (4.3).
   - Calculate delays in channels and nodes (4.4).
   - Calculate average network delay (4.5).
   - Calculate cost (4.5).

5. **Manual route editing** (done)
   - Per-route modal path builder (simple path over existing channels).
   - Manual routes flagged (`manual`), saved with `routeResult`.
   - Confirmation before automatic recalculation replaces manual routes.

## Single-prompt updates (each can be done in one prompt, Act mode)

### Stage 1 — Edit page toolbar & tools
- [x] Set `.es` min-width to 1200 px (`frontend/src/pages/styles/EditScheme.css`).
- [x] Add `Toolbar.jsx` (4 tool buttons + active-tool highlight) in `edit-scheme/`.
- [x] Wire `activeTool` state into `useEditScheme.js` (select / create-node / make-channel / generate-tree).
- [x] Select tool: reuse existing node context menu; add channel quick menu (change type, remove channel).
- [x] Create node tool: click on map background creates auto-named node
      (УК1, УК2…) with default type and 0.01-precision coordinates.
- [x] Make a channel tool: first click marks start node, second click adds
      `{from, to, typeId}` channel; dirty flag set.
- [x] Generate optimal tree tool: pure helper in `edit-scheme/constants.js`
      (MST over complete graph), add resulting channels in memory.
- [x] Add `QuickMenu` / popover primitive to UI kit if needed; page-specific
      menus stay in `edit-scheme/`.

### Stage 2 — Node type assignment
- [x] Node type select in context menu (modal with name/type/coords) / node table row.
- [x] Validate `typeId` references an existing `nodeType`.

### Stage 3 — Channel type assignment
- [x] Channel type select in channel quick menu (modal).
- [x] Validate `typeId` references an existing `channelType`.

### Packet size selection (done)
- [x] Add `packetSizeKb` field to the new-scheme form with default 32 kB,
      stored in the create-scheme payload (`packetSizeKb`).
- [x] Frontend validation: numeric, > 0.

- [x] **Creation → edit redirect** — after creating a scheme, redirect to
   `/edit-scheme/:schemeName` instead of showing raw JSON.

### Traffic matrix editing on the edit page (done)
- [x] `TrafficMatrixCard` component — editable symmetric matrix table
- [x] `setTrafficValue(i, j, value)` in `useEditScheme.js` — updates
      `matrix[i][j]` and `matrix[j][i]`, sets dirty flag
- [x] `addNode` in `edit-scheme/constants.js` — expands `traffic.matrix`
      with a new row/column of zeros
- [x] `deleteNodeAt` already removes row/column `index` from matrix

### Stage 4 — Routing & network calculations (in progress)
- [x] **4.1 Routes** — `edit-scheme/calculations.js` (`buildChannelGraph`,
      `computeRoutes`: Dijkstra by Euclidean channel length, all pairs, unordered by
      default; `isValidRouteResult` for loaded data); `RoutesCard.jsx`; state in
      `useEditScheme.js`. Limit `MAX_ROUTE_NODES` = 100 nodes. Results become stale when
      the scheme object changes, are saved with the scheme in `routeResult` (marking
      dirty) and loaded/validated on open. Ready for directed channels / ordered routes
      via the `DIRECTED_CHANNELS` / `ORDERED_ROUTES` flags.
- [x] **4.2 Flows** — `computeFlows`/`isValidFlowResult` in `calculations.js`: channel
      flow = sum of pair intensities along the pair's route (unordered pair counted
      once, unit = `traffic.unit`, error on unreachable pairs with non-zero traffic);
      `FlowsCard.jsx`; `flowResult` saved/loaded like routes and stale when the scheme
      or routes change.
- [x] **4.3 Bandwidth** — `computeCapacityReport`/`autoAssignChannelTypes`/`toMbps` in
      `calculations.js`: cheapest sufficient type per valid channel (pricePerMeter,
      then smaller bandwidth, then id), zero-flow channels included, atomic error if
      no sufficient type; `BandwidthCard.jsx` with statuses and auto-assign button;
      manual assignment via channel menu. Type-only changes preserve current
      route/flow results.
- [x] **4.4 Delays** — `DelaysCard.jsx` + `computeDelays`/`computeNodeLoads`/
      `packetSizeToMbit`/`toMbps` in `calculations.js`: per-channel and per-node delays,
      model selector M/M/1 (default) or M/D/1; 1 кБ = 1024 bytes; node load includes all
      nodes of the route (endpoints + transit); strict `capacity > load` required, errors
      list offending channels/nodes. Derived live from current routes/flows/types (not
      stored); node type/name edits preserve routes/flows.
- [x] **4.5 Average delay & cost** — `ResultsCard.jsx` + `computeAverageDelay`/
      `computeTotalTrafficMbps`/`computeCost` in `calculations.js`: traffic-weighted
      average of channel + node delays (nulls when total traffic is 0); total cost =
      node type prices + channel `pricePerMeter` × channel length; derived live (not
      stored); cost independent of flows.

### Manual route editing (done)
- [x] `buildRouteFromChannels` / `replaceRouteInResult` in `calculations.js`;
      `isValidRouteResult` accepts optional boolean `manual`.
- [x] `RouteEditorModal.jsx` — step-by-step simple-path builder (current path,
      truncate/undo/reset, choose next channel with direction considered).
- [x] `RoutesCard` per-row «Изменить» + «вручную» marker; `RouteRecalcConfirmModal`
      confirmation before automatic recalculation replaces manual routes.
- [x] Manual edit marks scheme dirty and makes flows stale (recalculate flows);
      manual routes saved/loaded inside `routeResult`.

## Conventions to keep
- UI strings and comments in **Russian**.
- 4-space indentation, plain JSX/Python, no new libraries without discussion.
- Page structure per `architecture.md` (thin shell + page folder).
- Errors via `<Alert>` / `<ErrorText>` in Russian.
- No API contract changes unless frontend + backend + `project.md` are updated together.

## Verification
- Frontend: `npm run lint` + `npm run build` in `frontend/`.
- Backend: `uv run tests` in `backend/` (only if API changes).
- Cross-cutting: run both servers, verify flow in browser at `localhost:5173`.