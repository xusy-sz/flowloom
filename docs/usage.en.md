# flowloom Usage Manual

For host developers embedding flowloom into their own apps: from the assembly baseline to every capability. Targets flowloom 1.33+; examples are TypeScript — JS hosts can drop the type annotations.

Documentation map: the pitch and feature overview live in the [README](../README.md) ([中文](../README.zh-CN.md)); this is the English mirror of the manual, the Chinese source face is [usage.md](usage.md). Release history: `CHANGELOG.md` (Chinese).

## Table of contents

- [1.35.0 behavior changes](#1350-behavior-changes)
- [Assembly baseline](#assembly-baseline)
- [Node registry](#node-registry)
- [Node placement](#node-placement)
- [Wiring and connection validation](#wiring-and-connection-validation)
- [Selection, copy, and undo](#selection-copy-and-undo)
- [Drag snapping and guides](#drag-snapping-and-guides)
- [Gap handles, duplicate, and batch connect](#gap-handles-duplicate-and-batch-connect)
- [Groups, subgraphs, and edge paths](#groups-subgraphs-and-edge-paths)
- [Group collapse and group-frame resize](#group-collapse-and-group-frame-resize)
- [Edge interactions](#edge-interactions)
- [Edge data and custom edge content](#edge-data-and-custom-edge-content)
- [History timeline](#history-timeline)
- [Layout and alignment](#layout-and-alignment)
- [Incremental layout](#incremental-layout)
- [Command registry and keybindings](#command-registry-and-keybindings)
- [Zoom control and lock](#zoom-control-and-lock)
- [Input configuration (`input`)](#input-configuration-input)
- [Accessibility (keyboard and aria)](#accessibility-keyboard-and-aria)
- [Presentation customization](#presentation-customization)
- [Background and world overlay](#background-and-world-overlay)
- [Observation-window capabilities at a glance](#observation-window-capabilities-at-a-glance)
- [Focus and dimming](#focus-and-dimming)
- [Rich content nodes](#rich-content-nodes)
- [Animation (entry and camera)](#animation-entry-and-camera)
- [Viewport culling](#viewport-culling)
- [Zoom tiers (LOD)](#zoom-tiers-lod)
- [Rendering at scale: minimap, edge layer, low-tier content](#rendering-at-scale-minimap-edge-layer-low-tier-content)
- [Lift peek (detail card)](#lift-peek-detail-card)
- [Satellite components](#satellite-components)
- [External data sources and AI agent integration](#external-data-sources-and-ai-agent-integration)
- [Read-only posture](#read-only-posture)
- [Persistence](#persistence)
- [PNG·SVG export](#pngsvg-export)
- [TS type narrowing](#ts-type-narrowing)
- [Headless kernel](#headless-kernel)
- [API reference](#api-reference)
- [Local demo pages](#local-demo-pages)
- [dist entry and source consumption](#dist-entry-and-source-consumption)

## 1.35.0 behavior changes

> **Upgrading from 1.34.0?** Three items dominate the upgrade notes:
>
> - **Clicking an edge selects it; it no longer inserts a waypoint.** A plain click on an edge path replaces the selection with that edge (graph-neutral, zero snapshots); dragging more than 3px inserts a reroute point at the press point and drags it. There is no prop to restore click-insertion — hosts that depended on it switch to dragging.
> - **Minimap draws its base map to a canvas by default.** `renderMode` defaults to `'canvas'`; environments without a 2D context (jsdom, older browsers) fall back to the per-node SVG automatically. Pass `renderMode: 'svg'` for the verbatim 1.34.0 DOM.
> - **Every other new capability is off unless enabled.** `snap`, `edgeTools`, `edgeHidden`, `background`, `overlay`, `edgeLayer`, `edgeComponent`, and `lowTier` change nothing by default; `HistoryTimeline`, `ZoomControl`, and `GapHandles` are opt-in satellites. `CanvasEdge.data` is the only new semantic field (it participates in `semanticHash`, the clipboard, and duplicate).
>
> The rest of the release is additive: new props, fields, methods, commands, tokens, `data-*` hooks, and kernel pure functions. Neither `CanvasView` nor any satellite gains a required prop.

## Assembly baseline

flowloom is a two-piece set: a framework-agnostic kernel (`flowloom/kernel`, pure TypeScript, zero DOM dependencies) + a Svelte 5 rendering layer (`flowloom/svelte`). Zero runtime dependencies; the only peerDependency is `svelte ^5`.

```js
import { createNodeRegistry, createGraph } from 'flowloom/kernel';
import { createCanvasController, CanvasView } from 'flowloom/svelte';
import 'flowloom/tokens.css'; // light default + dark override, a two-segment token sheet

const registry = createNodeRegistry([{ typeId: 'step', label: 'Step', inputs: [], outputs: [] }]);
const controller = createCanvasController({ registry, initialGraph: createGraph() });
// Svelte host: <CanvasView {controller} />
// Non-compiled host (browser extension etc.): mount(CanvasView, { target: el, props: { controller } })
```

Theming: with no attribute set, `tokens.css` follows the system `prefers-color-scheme`; setting `<html data-fl-theme="dark|light">` locks the theme explicitly (the attribute and its persistence belong to the host shell; apply before first paint to avoid a flash):

```js
const choice = localStorage.getItem('theme'); // '' | 'light' | 'dark'
if (choice === 'dark' || choice === 'light') {
  document.documentElement.dataset.flTheme = choice;
} // no value = follow the system
```

One controller per canvas. Satellite components (NodeSearchBox / PropertiesPanel / Minimap / SelectionToolbox / GapHandles / HistoryTimeline / ZoomControl / ContextMenu) share the same controller as the canvas; mount each where you need it. `CanvasView` ships its own DOM event normalization pipeline: wheel zoom (pointer-anchored), empty-canvas left-drag/space/middle-drag panning, Ctrl-drag box select, and FitView work out of the box.

Three commonly missed items: ① `tokens.css` must be imported (otherwise components fall back to built-in light values); ② the theme attribute goes on `<html>`; ③ container sizes are measured by the host (except Minimap — see [Satellite components](#satellite-components)).

## Node registry

The node registry is host data: the library enumerates no node types; `createNodeRegistry([...])` injects an open set. Each `NodeTypeDef` declares the node's shape:

```js
createNodeRegistry([
  {
    typeId: 'ckpt',                    // type identifier (host-defined)
    label: 'Checkpoint',               // display name
    color: '#b39ddb',                  // optional: category color, tints the title band
    edgeShape: 'step',                 // optional: shape of edges sourced by this type
    chrome: 'content',                 // optional: 'content' = rich content node (see below)
    lowTier: 'content',                // optional: keep the content component mounted at low LOD (content chrome only)
    defaultSize: { width: 320, height: 220 }, // optional: base size when no explicit size
    inputs: [{ portId: 'in', label: 'In' }],
    outputs: [{ portId: 'out', label: 'Out', typeId: 'model' }], // port typeId = data type id
    widgets: [                          // optional: controls for node body & properties panel
      { name: 'steps', kind: 'number', label: 'Steps', min: 1, max: 150 },
      { name: 'mode', kind: 'enum', label: 'Sampler', options: ['euler', 'ddim'] },
    ],
    initialData: () => ({ status: 'todo' }), // optional: seeding factory (see below)
  },
]);
```

Built-in widget kinds: `text` / `number` / `boolean` / `enum` / `textarea`; custom kinds take over via the registration slot (see [Presentation customization](#presentation-customization)). A port's `typeId` is a data type id: port dots and links take the `--fl-port-{typeId}` / `--fl-link-{typeId}` open token set (values come from host CSS; undeclared falls back to neutral):

```css
:root { --fl-port-model: #b39ddb; --fl-link-model: #b39ddb; }
```

### initialData seeding

A registry entry may declare an `initialData?: () => Record<string, unknown>` factory, called at placement time to produce the node's initial data: the official channel for widget defaults and required-field seeds. The factory must return a fresh object (called once per placement; a bare object literal would be shared across same-type nodes, corrupting clone and undo semantics). All three placement routes (`placeNode` / `placeNodeConnected` / search-box confirm, sidebar drop) consume the seed uniformly; it lands inside the placement's single snapshot, so one undo removes node, edge, and seed together:

```js
const registry = createNodeRegistry([
  {
    typeId: 'phase',
    label: 'Phase',
    inputs: [],
    outputs: [{ portId: 'next', label: 'Next' }],
    initialData: () => ({ status: 'todo', level: 1 }),
  },
]);
```

Boundaries: entries without `initialData` and unregistered types still get `data: {}`; `addNode` is a fully self-contained channel that takes data directly and is not seeded; the external gate is unaffected (the `entry.data` channel already exists); factory throws propagate (placement aborts, zero snapshots). The return type is always the wide `Record<string, unknown>`; generic narrowing does not cascade to the return value (see the boundaries in [TS type narrowing](#ts-type-narrowing)).

## Node placement

Three placement routes, each producing exactly one undoable snapshot:

1. **Double-click empty canvas** opens the node search box (registry filtering / keyboard navigation / Enter to place — wired inside CanvasView).
2. **Sidebar drag-and-drop**: the host's sidebar item writes a structured MIME type on dragstart; the canvas auto-allows the drop and places the node at the drop point:

```js
import { setNodeDragData } from 'flowloom/svelte';
// sidebar item dragstart: writes application/x-flowloom-node-type + text/plain fallback
item.addEventListener('dragstart', (e) => {
  if (e.dataTransfer !== null) setNodeDragData(e.dataTransfer, def.typeId);
});
```

3. **Drag a link to empty canvas**: the search box opens; confirming places a new node and auto-connects a compatible port (same name preferred). Hosts may take over the drop UI themselves: `controller.onLinkEmptyDrop = (origin, at) => {...}`.

Imperative placement:

```js
controller.placeNode('step', 200, 140); // returns the new node
controller.placeNodeConnected('step', 200, 140, originPortHit); // place + connect in one step
```

Node double-click can be diverted to the host: `controller.onNodeDoubleClick = (node, screen) => openNodeDialog(node, screen)` — being set and not returning `false` takes over (the built-in rename is skipped); returning `false` falls back to the built-in inline rename. Arguments are the hit node and canvas-local screen coordinates (for anchoring overlays). The diversion covers the node body only: double-click on empty canvas and subgraph placeholders behaves as before.

## Wiring and connection validation

**Port drag-to-connect**: drag from an output port to an input port to create an edge; dragging an already-connected input port re-wires it (old edge removed, new one takes its place, one snapshot); dragging a link to empty canvas places a new node and auto-connects. Link visuals: default 3px `#64748b` (zoom-insensitive width, customizable via `--fl-link`), port dots and waypoints visible at node edges, and edges adjacent to a selected node highlight in the selection color (select a node to see its connection surface).

**Directed arrows**: a solid triangle at the edge's `to` end, screen-constant 11px (arrow size on screen never changes with zoom), color follows the edge family (type color / neutral default / selection highlight / theme-adaptive), back edges flip orientation automatically; z-order is above edge paths and below port dots (the dot caps the arrow tip — arrow enters the port).

**Connection validation** (`connectionRules`): declare which connections are legal. The ruleset is a host-side declaration: it never enters node.data / undo / semanticHash / UI format, and swapping it takes effect immediately (the props form resets on unmount). Supplying both forms ANDs them:

```js
// Registry type-compat matrix sugar: typeId-to-typeId directed map (zero boilerplate for pure-type graphs, serializable data)
controller.setConnectionRules({
  portTypeCompat: { image: ['image', 'mask'], control: ['control'] },
});
// Predicate form: dynamic logic (connection caps / cross-field / runtime state), rich endpoint payloads
controller.setConnectionRules({
  isValidConnection: (from, to) => from.node.id !== to.node.id,
});
controller.setConnectionRules(undefined); // remove (opt-out)
```

Choosing: pure-type graphs use the matrix (it only intercepts registered rows — a `from` type not in the map passes, so no full enumeration required); dynamic logic uses the predicate (arguments are `ConnectionEndpoint = { node, port, side }`; direction is always from=output side → to=input side). Same-node self-connection passes the base gate; the predicate decides (cycle semantics belong to the consumer).

Scope: three routes check, four gates never do. Checked: new-link gestures, re-wire head changes, and the auto-connect of drag-to-empty confirmations; a failed check turns the preview line red immediately (`data-fl-link-valid='false'`) and releasing silently aborts with zero snapshots. Not checked: both `applyExternal` gates (the source of truth is authoritative), direct `addEdge` (the host's own hand), undo/redo (replaying settled history), and paste (faithful reproduction, edges unfiltered). Drag-to-link preview at a locked endpoint also shows red and silently aborts — no dialogs, no toasts; the red preview is the feedback.

## Selection, copy, and undo

**Selection**: box select (Ctrl-drag on empty canvas by default; plain empty drag with `emptyDrag:'box'`), Ctrl-click to add/remove, drag as a whole, Delete — all with gesture-level snapshot granularity (drag frames never enqueue; releasing commits exactly one snapshot).

**Copy-paste**: with the canvas focused, Ctrl/Cmd+C copies the selection, Ctrl/Cmd+V pastes. Ids are fully remapped, intra-set edges are kept, extra-set edges are dropped, repeated pastes offset each time, one snapshot each. The clipboard is a versioned JSON contract (unknown versions are rejected without crashing); cross-tab and cross-app paste works out of the box:

```js
const text = controller.copySelection(); // selection → contract text; undefined for empty selection
controller.paste(text); // paste (defaults to the in-page cache); bad text / unknown version is a no-op
```

**Undo/redo**: `controller.undo()` / `controller.redo()` — snapshot-style, covering every graph edit (the viewport never enters undo). Stack queries `canUndo()` / `canRedo()` always come with a subscribe notification when the stack changes, so host buttons can gray out without polling. Toolbar buttons share the same source as keybindings: `controller.commands.executeCommand('fl:undo')`.

**Multiple tabs**: one controller + component family per tab, fully isolated across graph/viewport/selection/undo (zero shared mutable module state in the library). Switching form:

```js
const registry = createNodeRegistry([...]); // read-only, shareable across tabs
const tabs = new Map(); // tabId → controller (the tab shell is host-managed)
let view;

function activate(tabId) {
  if (view !== undefined) unmount(view); // switching away: unmount the view, controller keeps full state
  let controller = tabs.get(tabId);
  if (controller === undefined) {
    controller = createCanvasController({ registry, initialGraph: createGraph() });
    tabs.set(tabId, controller);
  }
  // switching back: remounting the same controller restores graph/viewport/selection/undo
  view = mount(CanvasView, { target: panelEl, props: { controller } });
}
function close(tabId) { tabs.delete(tabId); } // closing = dropping the reference; persist per tab key
```

A resident form (multiple `CanvasView` mounted on the same page) works equally well: instances never sense each other, keybindings only fire within each canvas's focus scope; satellite components mount per tab, sharing that tab's controller.

## Drag snapping and guides

`CanvasView.snap` adds alignment snapping and smart guides to pointer drags. It is **off by default** — omitted or `false` keeps 1.34.0 behavior with zero extra DOM. `true` turns on the full defaults; the object form narrows them:

```svelte
<CanvasView {controller} snap />
<CanvasView {controller} snap={{ thresholdPx: 6, align: 'edges', equalSpacing: false }} />
```

| Option | Default | Meaning |
|---|---|---|
| `snap` | omitted / `false` | Off: no snapping, no guides |
| `thresholdPx` | `8` | Snap distance in **screen px** (divided by the viewport scale before solving); non-finite/negative falls back to 8, `0` means exact alignment only |
| `align` | `'edges+centers'` | Snap anchors: node edges and centers; `'edges'` = edges only (group-frame resize forces this) |
| `equalSpacing` | `true` | Equal-gap snapping between same-row / same-column candidates |
| `multiSelect` | `true` | Multi-selection drags snap as one union bounding box; `false` disables snapping for multi-rect drags |
| `resize` | `true` | Group-frame resize reuses the same solver; `false` disables snapping while resizing a group |
| `guides` | `true` | Draw guides; `false` still snaps but produces no guides |

- **What snaps**: a single node's edges and center; a multi-selection's union bounding box; and a whole group drag, which snaps by the group frame (members translate rigidly with the box; if the frame has no anchor in that axis, the solver falls back to the members' content union). A partial member selection snaps as ordinary node content, not as the group frame.
- **Equal spacing**: when the moving box sits between two candidates in the same row or column, the solver centers it so both gaps match; the guide renders the distance plus two equal segments. Same-row/same-column candidates use a 28 graph-px cross-axis tolerance and need a minimum gap of 8; v1 only centers between two existing candidates (it does not continue an existing rhythm). Alignment wins ties, so enabling equal spacing does not move the 1.34.0 alignment result when both are equally close.
- **Alt temporarily disables snapping** during pointer-move; releasing Alt restores it. The Alt phase is layered by event phase: Alt at pointer-down starts the duplicate gesture (below), Alt during pointer-move turns snapping off.
- **Programmatic moves never snap**: `moveNode`, `applyExternal`, `previewNodePositions`/`commitNodePositions`, paste, duplicate, and layout commands write exactly the coordinates they were given. Read-only canvases never start a snapping drag.
- **Candidates are viewport-culled** before solving (the visible graph rectangle plus the 200px overscan ring), so an off-screen node is not a snap target. The kernel does not run a spatial index or scan the whole graph.
- **Guides are presentation only**: a world-coordinate overlay above the nodes, `pointer-events: none`, empty (zero DOM) whenever no drag is snapping. Alignment lines carry `data-fl-snap-guide="vertical|horizontal"`; equal-spacing annotations carry `data-fl-snap-spacing-guide` / `-segment` / `-tick` / `-label`. Colors come from `--fl-guide`, with `--fl-guide-label-bg` / `--fl-guide-label-fg` for the spacing labels; they never enter the graph, undo, serialization, or `semanticHash`.
- A drag still commits **exactly one snapshot**, on release; the snap correction is applied before each write and is not accumulated across frames.

Snap uses the same `viewportLimits`-clamped viewport as every other camera path. Hosts only configure it through the `snap` prop; the controller-side `getSnapGuides` / `snapArena` / `setSnapOptions` / `setSnapGuides` methods are rendering-layer seams (see the [API reference](#api-reference)).

## Gap handles, duplicate, and batch connect

### Gap handles

`GapHandles` is a host-mounted satellite that edits the spacing between selected nodes by dragging the gap itself:

```svelte
<GapHandles {controller} />
```

With at least two ordinary nodes selected, it places draggable handles in the gaps between axis-adjacent neighbours (same row or column when the cross-axis projections overlap by at least 50% of the smaller node size). Dragging a handle sets that segment's gap and pushes the later nodes in axis order; preview frames write positions only (zero snapshots), and release or pointer-cancel commits exactly one snapshot — one undo removes the whole drag. Double-clicking a handle equalizes that axis with the same math as `controller.distributeSelection(axis)`, so the two entries cannot drift apart.

Boundaries: the selection is unchanged; handles do not participate in snapping; groups, subgraph placeholders, boundary proxies, and members of groups are excluded in v1 (ordinary nodes only); negative gaps (overlapping nodes) show no handle; read-only canvases hide the satellite. The satellite root is `pointer-events: none` with only the handle buttons interactive, so canvas drags and box selection pass through; buttons carry an `aria-label` and title. The underlying controller API is the batch position pair `previewNodePositions(positions)` / `commitNodePositions()`.

### Duplicate: Mod+D and Alt+drag

`controller.duplicateSelection(offset?)` copies the current selection with fresh ids and exactly one snapshot; undo removes only the copies, never the originals:

```js
controller.duplicateSelection(); // default offset: +20px / +20px (PASTE_OFFSET_PX)
controller.duplicateSelection({ x: 40, y: 0 }); // explicit graph-coordinate offset
// returns the new node id set (the new selection), or undefined for an empty selection
```

- **Copied**: selected nodes (data carried like the clipboard); edges whose both endpoints are selected; groups whose entire member set is selected. Group frames translate with the copies (not recomputed from members) and memberships are re-keyed; reroutes move by the same offset.
- **Not copied**: edges with an endpoint outside the selection; partially selected groups (no dangling frame); reserved subgraph placeholders/boundary proxies; `nodeStates` (host sidecar, always absent on copies). The host guarantees node data is deep-copyable/serializable. An empty selection, or one made up entirely of reserved nodes, returns `undefined` with zero snapshots.
- One snapshot per call or gesture. In read-only posture the command and the Alt gesture are blocked; the programmatic method is allowed (host's hand).

The default binding for the new built-in command `fl:duplicate` is **Mod+D** (Ctrl on Windows/Linux, Cmd on macOS; rebindable through `controller.commands`).

**Alt+drag** is the pointer form: Alt at pointer-down on a selected node (or a fully selected group) clones the selection at the start of the drag; the clone follows the pointer and the originals stay put. A click without crossing the drag threshold does **not** duplicate. Releasing Alt mid-drag does not cancel the clone. While Alt remains held the clone does not snap; after release the normal snapping rules apply. Release commits one snapshot.

### Batch connect

With at least two ordinary nodes selected, a connection handle appears at the right edge of the selection's bounding box. Drag it onto a target node body or port; the library calls the same public API:

```js
const result = controller.connectSelectionTo({ nodeId: 'merge', portId: 'in', side: 'input' });
// { graph, created, skipped } — target may be a node body (first input port) or an explicit port
```

For each selected source, the kernel picks the first compatible output port in declaration order and runs the existing connection validation (base output→input, locks, registry matrix, host `ConnectionRules` predicate). Compatible edges are created; incompatible sources, unknown ids, and duplicate existing edges are skipped. `created === 0` is a no-op: zero snapshots, zero notifications. Otherwise all created edges share **one snapshot**, so one undo removes the whole batch. The selection is unchanged.

`CanvasView.onBatchConnect` reports `{ graph, created, skipped }` after each gesture — including zero-created no-ops, so the host can say "no compatible source". Dragging to empty canvas still takes the existing search-place-and-connect-one-edge path (v1 does not batch-place into empty space). Whether a target port accepts several edges remains the host's `ConnectionRules` call; batch connect adds no cardinality rule. Read-only canvases show no handle, and the controller command is a zero-result no-op; the kernel pure function remains the programmatic surface.

```svelte
<CanvasView
  {controller}
  onBatchConnect={(result) => toast(`${result.created} edges, ${result.skipped} skipped`)}
/>
```

## Groups, subgraphs, and edge paths

**Groups**: Ctrl/Cmd+G toggles grouping on the selection (if the selection is a subset of one group, that group dissolves; otherwise a group forms; memberships are exclusive, the group box = member bounding box + padding). Clicking a group box selects all members; dragging moves the whole group. Deleting members prunes; the group dies with its last member. Group data lives in the UI format's layout half and never enters semanticHash (grouping is an organization concern; revisions stay untouched):

```js
controller.toggleGroupSelection();
controller.fitGroupsToContents(); // recompute group boxes back to bounding boxes
```

**Subgraphs**: Ctrl/Cmd+Shift+E converts the selection into a nested container; edges crossing the boundary are split into "placeholder port ↔ boundary proxy" pairs (parent-side edges hang on placeholders, child-side on proxies). Double-click a placeholder to enter; breadcrumb navigation and `navigateBack()` for the way out; each container has its own viewport (LRU memory, restored on re-entry). Subgraphs live in the UI format's semantic half (conversion/content changes alter semanticHash); the clipboard never carries subgraphs:

```js
controller.convertSelectionToSubgraph(); // empty selection is a no-op
controller.enterSubgraph('fls-1', { width, height }); // size optional = fit fallback without viewport memory
controller.exitSubgraph();
controller.navigateBack();
controller.getNavPath(); // root-to-current subgraph id chain; getBreadcrumb() returns the segments
```

Deleting a placeholder kills the subgraph and all its content; deleting a boundary proxy removes its pair and the parent-side edge. Node/edge ids are globally unique across containers.

**Reroute waypoints**: a press on an edge path is now a pending click — releasing within 3px selects the edge (see [Edge interactions](#edge-interactions)); dragging past 3px (`REROUTE_CLICK_THRESHOLD_PX`, the same dead zone as an empty-canvas click) inserts a waypoint at the press point and drags it (segmented bezier follows instantly). Drag a waypoint to reshape it, click a waypoint to remove it — one snapshot per insertion/drag/removal (gesture-level granularity). The old "click anywhere on an edge to insert a point" behavior is gone in 1.35.0. Waypoints live in the UI format's layout half (`layout.reroutes`, keyed by edge id) and never enter semanticHash; they die with the edge; the clipboard doesn't carry them. Purely gesture-driven, zero wiring needed in the rendering layer; headless environments feed normalized events to the same effect:

```js
controller.dispatchInput({ type: 'pointer-down', x, y, button: 0, modifiers: [] });
controller.getRerouteState(); // in-flight gesture
import { edgeWaypoints, insertReroute, hitTestEdgePath } from 'flowloom/kernel';
```

## Group collapse and group-frame resize

### Collapsing a group

A group can fold into a folder card. Three optional fields on `CanvasGroup` carry the state; all three live in the UI format's **layout half** (`layout.groups`) and never enter `semanticHash`:

| Field | Meaning |
|---|---|
| `collapsed?: true` | `true` = folded folder card; absent = expanded (old files without the key read as expanded; a `collapsed` record without valid bounds also reads as expanded) |
| `expandedBounds?: Bounds` | the pre-collapse group frame, restored on expand; it moves with the group while folded |
| `collapseShifts?: Record<nodeId, Point>` | pre-collapse position **anchors** for peers moved by reflow (not raw deltas); layout-only |

```js
controller.toggleGroupCollapsed('flg-1'); // one snapshot per toggle; false for unknown groups
```

- **One gesture, one snapshot**: collapsing writes the card plus the reflow shifts in one snapshot; expanding writes the restored frame plus peer positions in one snapshot. Read-only blocks the toggle (returns `false`, zero snapshots); unknown ids are no-ops.
- **Visual form**: the folded card is 220×64 (`GROUP_COLLAPSED_WIDTH` / `GROUP_COLLAPSED_HEIGHT`, exported). It shows the member count and an expand arrow. A collapse button appears at the group's top-left on hover or when the group is selected, with `aria-expanded` kept in sync; double-clicking the group header is equivalent to clicking the button. Host CSS may restyle the visuals, but hit geometry and reflow use the constants.
- **What is not mounted**: member nodes and **only internal edges whose both endpoints belong to the same folded group**. Cross-group edges (one endpoint inside, one outside — including two different folded groups) stay mounted, with the inside endpoint anchored to the midpoint of the nearest side of the folded card (fixed in 1.35.1/1.35.2). The graph, selection, clipboard, and serialization keep everything; a selected member stays selected but is not mounted, and clicking its old position no longer hits it. Expanding remounts by the current cull/LOD state. This is view folding, not deletion.
- **Reflow**: peers in the same row or column within **28 graph px** (`GROUP_REFLOW_TOLERANCE`) are recognized as successors and move with the card: on collapse they close toward the compressed card (left/up, preserving the gap to the card), and on expand they return (right/down). If a move would create a new overlap it did not have before, that axis is abandoned and the other axis may still move. Locked external nodes are never pushed and act as a same-axis barrier. Ordinary nodes and members of other groups move only by their own positions; their group frames do not follow. On expand, a node still at its post-collapse position returns to its pre-collapse anchor; a node the user moved manually keeps its new position.
- **Other seams**: dragging the folded group also shifts `expandedBounds`, so expanding lands at the dragged location. `fitGroupsToContents` skips folded groups. The fields are additive UI-format v1 keys; no version bump.

### Resizing a group frame

Selecting an expanded group shows eight resize handles. Dragging a handle previews the frame; the membership settlement happens on release:

- **Center rule**: an ordinary (ungrouped) node whose **center** falls inside the new frame joins the group; a direct member whose center falls outside leaves it. Boundary points count as inside (all four edges are closed). Locked nodes neither join nor leave. Members of other groups are never stolen. A group inside a subgraph container only resolves nodes in that container view.
- **Membership is id-level**: nodes keep absolute graph coordinates (the membership record is the relative relationship); edges, `nodeStates`, asset identities, and the selection are unchanged.
- **One snapshot**: frame geometry and membership changes commit together, so one undo restores both the size and the previous membership. A folded group refuses resizing (false, zero snapshots); an unknown group or an unchanged frame+membership is also a no-op.
- **Snapping while resizing** reuses the [drag snap solver](#drag-snapping-and-guides) on edges only (`align: 'edges'`; centers do not snap); `snap.resize: false` disables it. With `snap` off, resizing is free.
- `controller.resizeGroup(groupId, bounds)` exposes the same path programmatically. `bounds` may be reversed (min/max are normalized). Read-only posture only blocks the handle gesture; the programmatic method is allowed.

```js
controller.resizeGroup('flg-1', { minX: 40, minY: 80, maxX: 520, maxY: 420 });
```

## Edge interactions

Edge selection is interaction state, not graph state: the selection machine now carries an `edges` set alongside the node set, so node and edge selections coexist. Selecting an edge makes zero graph changes and zero snapshots. A plain click on an edge path **replaces the whole selection** with that edge; Ctrl/Shift-click toggles the edge while keeping selected nodes; clicking empty canvas or pressing Esc clears both; box selection still selects nodes only. Delete removes the selected nodes and edges in one snapshot; edges frozen by a locked endpoint are filtered out while the rest of the selection still deletes, and surviving objects stay selected. Edges whose endpoint ports cannot be resolved (center-fallback edges) are not selectable. Read-only posture still allows selecting an edge (selecting is viewing) but blocks Delete and the cut tool.

| Method | Meaning |
|---|---|
| `getSelectedEdges()` | selected edge objects in graph order (empty array when none) |
| `selectEdge(edgeId, { additive? })` | programmatic selection; `additive` toggles within the edge set, otherwise replaces the selection; unknown edge returns false |
| `clearEdgeSelection()` | clears only the edge set, keeping node selection and in-flight gestures |
| `removeEdge(edgeId)` | deletes one edge with exactly one snapshot; unknown edge returns false |

**Reroute behavior change**: a press on an edge path is a pending click. Releasing within the 3px dead zone selects the edge; dragging past 3px inserts a waypoint at the press point and drags it (one snapshot). Clicking a waypoint still removes it, and dragging a waypoint still reshapes the path. The 1.34.0 "click inserts a point" behavior is removed.

**Hover cut (`edgeTools`)**: `CanvasView.edgeTools` defaults to `false`. When `true`, hovering an edge for about 400ms reveals a cut button at the edge midpoint; clicking it removes the edge with exactly one snapshot. Moving away or pressing Esc hides it (Esc only dismisses the tool — it does not clear the selection or exit the canvas). The tool is disabled for touch pointers, read-only canvases, hidden edges, and frozen edges (either endpoint locked). The button carries `data-fl-edge-cut="<edgeId>"` and uses `--fl-edge-cut-bg` / `--fl-edge-cut-border` / `--fl-edge-cut-fg`; it consumes only its own hit area and does not steal canvas gestures.

**Hide all edge visuals (`edgeHidden`)**: `CanvasView.edgeHidden` defaults to `false`. When `true`, the link visual layer and its derived geometry/hover work are unmounted, while the graph, connection index, asset references, culling, LOD, and export stay intact — export always reads graph data. Entering the hidden state clears the edge selection (zero graph changes, zero snapshots) and puts `data-fl-edge-hidden="true"` on the canvas root; `data-fl-edge-count` still reports the graph total. Showing edges again does not restore the old edge selection. `edgeTools` does not reveal cut buttons while hidden.

**Hooks and tokens**: both the edge track path and its arrow carry `data-fl-edge-selected` and `data-fl-edge-hover` (empty string when present). Colors are token-driven: `--fl-edge-selected` (aliased to `--fl-selection` in `tokens.css`) and `--fl-edge-hover`. Edge keyboard traversal (Tab into edges) is not in v1; edge selection is pointer- and host-API-driven.

## Edge data and custom edge content

**Semantic edge data** — `CanvasEdge` gains an optional `data?: Readonly<Record<string, unknown>>` that lives on the **semantic half**, unlike `reroutes`:

- It round-trips through `toUiFormat`/`fromUiFormat`; the layout half never repeats it.
- It participates in `semanticHash` via stable serialization, so external revision detection sees edge metadata changes. Edges without `data` keep the exact 1.34.0 hash.
- The clipboard carries it, and `duplicateSelection` copies it with the edge.
- `addEdge(edge)` accepts it; `controller.setEdgeData(edgeId, patch)` shallow-merges a patch with exactly one snapshot (unknown edge or empty patch: false, zero snapshots).
- The external write surface is unchanged in v1: `applyExternal` still takes node changes only; edge data changes go through `setEdgeData` as a user-gesture snapshot. There is no external edge-data ingestion yet.

```js
controller.setEdgeData('e7', { kind: 'condition', label: 'score > 0.8' });
// { ...existing data, kind, label } — one snapshot; the layout half is untouched
```

**Custom edge content** — `CanvasView.edgeComponent` is a **single** slot (not a per-type registry). It receives `{ edge, selected, hovered, scale }` and returns SVG content (labels, badges, flow animations) rendered after each edge's path and arrow in the same SVG coordinate system. The library still owns the path, arrow, hit area, and the selected/hover hooks; the slot does not take over hit testing or gestures. Branch on `edge.data.kind` inside the component; v1 deliberately introduces no edge type registry.

```svelte
<!-- EdgeLabel.svelte -->
<script lang="ts">
  import type { EdgeComponentProps } from 'flowloom/svelte';
  let { edge, selected, hovered, scale }: EdgeComponentProps = $props();
  const label = $derived(typeof edge.data?.label === 'string' ? edge.data.label : '');
</script>
{#if label}
  <text
    text-anchor="middle"
    font-size={12 / scale}
    fill={selected ? 'var(--fl-edge-selected)' : hovered ? 'var(--fl-edge-hover)' : '#64748b'}>{label}</text>
{/if}
```

```js
// Registration is a plain prop; component references live only in the rendering layer.
mount(CanvasView, { target: el, props: { controller, edgeComponent: EdgeLabel } });
```

The content wrapper carries `data-fl-edge-content="<edgeId>"`. The slot is presentation-only: it never enters the graph, undo, serialization, `semanticHash`, or PNG/SVG export (export draws the edge path and arrow without host content; capture live DOM when the labels must be archived). Not passing a component adds zero DOM.

## History timeline

`describeChange(before, after)` names a graph difference as a discriminant union. It compares the root container and every subgraph, carries only format-friendly parameters, and returns a single kind or `mixed`. The no-change sentinel is `{ kind: 'data', count: 0 }`; the first timeline cell is described from an empty graph to the first state, so an empty initial graph gets the "initial version" label while a preloaded graph gets its real first-change label:

| `kind` | Parameters | Default row text (Chinese) |
|---|---|---|
| `add-nodes` / `remove-nodes` | `count`, `typeIds` (deduped, sorted) | 新增 / 删除 N 个节点 |
| `move` / `resize` | `count` (nodes, groups, and edge reroutes count as layout items) | 移动 N 项 / 调整 N 项尺寸 |
| `connect` / `disconnect` | `count` | 连接 / 断开 N 条边 |
| `rename` | `count` | 重命名 N 项 |
| `group` | `count`, `groupIds` | 调整 N 个分组 |
| `collapse` | `count`, `expanded` (true when the whole change is expansion) | 折叠 / 展开 N 个节点 |
| `data` | `count` | 修改 N 项数据 (0 = 初始版本) |
| `mixed` | no parameters | 多项修改 |

`SnapshotStore` now exposes a read-only timeline and pointer jump:

- `entries()` returns `[undo stack…, current, redo stack in reverse…]` with index 0 = oldest, the last index = newest, and `current` marking the pointer. Index equals undo depth.
- `goTo(index)` moves the pointer without committing or clearing redo; its final state is identical to calling `undo`/`redo` the same number of times.

The controller facade:

```js
const history = controller.getHistory();
// [{ index, label: ChangeDescriptor, current: boolean }, …] — never graph snapshots
controller.jumpToHistory(3); // true on success (one notification); same index returns true without notifying; out of range false
```

Labels are computed **at read time** from adjacent snapshots, not stored at commit time. External ingestion still takes zero snapshots, but rebase re-anchors the stack, and the next read recomputes labels against the real differences. `getHistory()` is therefore safe to call after `applyExternal`. Existing `canUndo`/`canRedo`/`undo`/`redo` semantics are unchanged.

`HistoryTimeline` is the companion satellite:

```svelte
<HistoryTimeline {controller} undoRedo />
```

| Prop | Default | Meaning |
|---|---|---|
| `controller` | required | the shared controller |
| `undoRedo` | `false` | show optional undo/redo buttons (disabled from `canUndo`/`canRedo`) |
| `labels` | Chinese defaults | override the list aria-label, undo/redo text, and the row formatter |

Rows render newest-first; the current row carries `aria-current="true"` and a `data-fl-history-current` hook, each row button carries its original snapshot index in `data-fl-history-row`, and clicking a row calls `jumpToHistory`. The list uses `role="list"` with button rows. `labels.change` is a whole-function replacement receiving the `ChangeDescriptor`, which is the simplest route to English or product-specific wording:

```js
const labels = {
  list: 'History',
  undo: 'Undo',
  redo: 'Redo',
  change: (d) =>
    d.kind === 'add-nodes' ? `Added ${d.count} nodes` :
    d.kind === 'move' ? `Moved ${d.count} items` :
    d.kind === 'data' && d.count === 0 ? 'Initial version' : 'Changed',
};
```

## Layout and alignment

The kernel's layout math is pure functions (zero DOM, zero registry dependencies); the imperative facade always takes exactly one snapshot, keeps the selection after layout, and re-fits affected group boxes:

```js
controller.alignSelection('left'); // six axes: left/center-x/right/top/center-y/bottom
controller.distributeSelection('horizontal'); // even spacing (first and last stay)
controller.autoLayout(); // whole-graph layered layout (simplified Sugiyama: cycle breaking / layering / barycenter ordering / origin anchoring)
controller.autoLayout({ direction: 'tb' }); // default L→R (layers advance along x); explicit back to top-bottom
controller.autoLayoutSelection(); // layout the selection (for a group domain: click the group box to select all members, then use this)
```

Layout clears the affected edges' waypoints (edges follow the new layering directly; displacement + clearing return in the same single snapshot); a no-op with nothing to clear takes zero snapshots. Default single key L (the `fl:auto-layout` command, rebindable).

## Incremental layout

Streamed append without re-layout: `autoLayout` is the initial placement for the whole graph or a selection; live batched appends use two primitives — the external `below` hint (hang a new node downward) and the `stackNodes` command (stack existing nodes into one column in list order). Both share `nodeSize`-derived dimensions and `AUTO_LAYOUT_GAP_Y` (80), so collapsed heights and widget rows track automatically, and appending after an `autoLayout` pass leaves no visible seam:

```js
// Streamed append: hang the new node right under the previous one (x = the host-pinned
// column edge; omit x to take the anchor's left edge)
controller.applyExternal({
  nodes: { upsert: [{ id: 'T-110', typeId: 'ticket', below: 'T-109', x: 400 }] },
});
// Stack existing nodes: list order is column order; the first lands at {top,left},
// each next advances by the predecessor's actual height + 80
controller.stackNodes(['T-101', 'T-104', 'T-110'], { top: 120, left: 400 });
```

`below` allows overlap and does no occupancy scan (two nodes hung under one anchor overlap — a visible host bug, not an error), falls back to the default rung when the anchor is missing without throwing, is mutually exclusive with `near`/`y` (the guard throws), and never auto-creates edges (edges always come from the host via `edges.upsert`); later entries in one envelope may use `below` on earlier ones. `stackNodes` only moves listed nodes, never clears reroutes, takes exactly one snapshot (a no-op returns false with zero snapshots), skips dead ids, and de-dupes repeated ids keeping the first occurrence. Two boundaries: **column x and column width are host-owned** (`below`'s x can be overridden by the host; the library never measures column widths or avoids inter-column collisions); **the gap is not overridable (intentional in v1)** — overriding it would drift the spacing between the `autoLayout` and `below`/`stackNodes` paths. Mid-column insertion is two steps: `below` onto the target predecessor (overlapping the follower), then `stackNodes` over the whole column; deleting a middle/head node leaves a hole that `stackNodes` closes.

## Command registry and keybindings

Commands (id + label + executable) are separated from keybindings: twenty-six built-in commands are registered with a default binding table; hosts register their own commands, rebind, inspect, and persist without touching library code. Bindings only fire within the canvas focus scope (host-global keys are never hijacked); unmatched combos fall through to the kernel interaction machines:

```js
controller.commands.register({ id: 'host:ping', label: 'Host command', run: () => {...} });
controller.commands.bind({ key: 'p', ctrl: true, alt: true, shift: false }, 'host:ping');
controller.commands.bindings(); // current binding table (a copy)
controller.commands.executeCommand('fl:undo'); // toolbar buttons share the source with keybindings
import { serializeKeyBindings, parseKeyBindings } from 'flowloom/kernel';
const revived = parseKeyBindings(serializeKeyBindings(controller.commands.bindings()));
// binding persistence = a standalone versioned document, outside the UI format, storage is host-owned;
// a bad archive parses to undefined → fall back to the default table
```

Built-in commands: `fl:undo` `fl:redo` `fl:copy` `fl:paste` `fl:duplicate` `fl:delete-selection` `fl:cancel-gesture` `fl:fit-view` `fl:auto-layout` `fl:group-toggle` `fl:convert-subgraph` + the keyboard face `fl:select-next` `fl:select-prev` `fl:nudge-up/down/left/right` and the eight `*-large` variants, `fl:activate-selection` `fl:zoom-in` `fl:zoom-out` + the exits `fl:exit-canvas` `fl:exit-canvas-backward` (headless no-op; `CanvasView` mount replaces them with DOM focus transfer).

Default bindings: Delete / Escape (cancels gestures; with no gesture and no selection it exits forward) / Shift+Esc exits backward / Ctrl+C·V / Ctrl+D duplicate-selection / Ctrl+Z·Ctrl+Shift+Z·Ctrl+Y / F fit-view / L auto-layout / Ctrl+G / Ctrl+Shift+E + the keyboard face (Tab·Shift+Tab traversal / arrow-key nudge / Shift+arrow large step / Enter activate / +·=·- zoom). Delete/Escape semantics live in the kernel interaction machines; commands are their bindable aliases — unbinding falls back to the in-machine semantics.

## Zoom control and lock

The controller exposes the same zoom math the wheel, keyboard, and `fitView` use; the `ZoomControl` satellite is a thin surface over it:

```js
controller.setZoom(1.5); // absolute scale, clamped to viewportLimits; anchored at the viewport center
controller.setZoom(2, { anchor: { x: 120, y: 80 } }); // canvas-local screen point stays under the cursor
controller.zoomBy(1.2); // relative step (>1 in, <1 out); same anchor/clamp math as + and -
controller.setZoomLocked(true);
controller.isZoomLocked(); // true
```

| Method | Returns | Behavior |
|---|---|---|
| `setZoom(scale, { anchor? })` | `boolean` | absolute scale; anchor is a canvas-local screen point and defaults to the center of the published view size (headless fallback: screen origin); clamps to the constructor's `viewportLimits`; locked, same value after clamping, or invalid scale returns `false` with zero notifications |
| `zoomBy(factor)` | `boolean` | relative step; delegates to the same absolute path, so `fl:zoom-in` / `fl:zoom-out`, the `+`/`-` keys, and the satellite buttons cannot diverge |
| `setZoomLocked(locked)` | `void` | sidecar flip; notifies once on change, same value does not notify |
| `isZoomLocked()` | `boolean` | current lock state (default `false`) |

**Lock only blocks zoom**: wheel and ctrl+wheel pinch, keyboard `+`/`-`/`=`, the satellite buttons, `setZoom`, and `zoomBy` all become no-ops. Panning (middle drag, space+drag, arrow keys), box selection, node focus, the context menu, and selection keep working. `fitView` degrades to **centering only** — it keeps the current scale and centers the fitted bounds. The lock is a sidecar: it never enters the graph, undo, `semanticHash`, the UI format, or export; it is not reset when `CanvasView` unmounts (the host explicitly unlocks).

```svelte
<ZoomControl
  {controller}
  presets={[0.25, 0.5, 1]}
  labels={{ fit: 'Fit view', lock: 'Lock zoom', unlock: 'Unlock zoom' }}
  onViewportChange={(viewport) => saveViewport(viewport)}
/>
```

`ZoomControl` renders Fit, presets, zoom in/out, and a lock toggle. Presets default to **35% / 50% / 100%**; every preset and button is clamped through the controller. While locked, zoom buttons are disabled but Fit remains (it only centers). Aria labels are overridable with `ZoomControlLabels` (defaults are Chinese). `onViewportChange` fires only when the viewport value changes — graph changes and lock flips do not fire it — and stops on unmount; the host persists it (the library never writes `localStorage`). Zoom buttons carry `data-fl-zoom-*` hooks.

## Input configuration (`input`)

`CanvasView`'s `input` is the only new input-configuration entry point; keybindings still live under `controller.commands`. Mental model (who owns what):

| Layer | Surface |
|---|---|
| Registration/data | `controller`'s `nodeComponents` / `widgetComponents` / `contextMenuItems` / `nodeStates` / `nodeLocks` / `connectionRules` |
| Presentation | `focus` / `edgeShape` / `edgeJump` / `labels` / `cull` / `lod` / `lift` / `animation` / `snap` / `edgeTools` / `edgeHidden` / `edgeComponent` / `edgeLayer` / `background` / `overlay` / `overlayInteractive` / `onBatchConnect` + focus-ring token |
| Input/posture | `readOnly` + `input.keyboard` (`tabTraversal`) + `input.pointer` (`emptyDrag` / `boxModifier`) |
| Keybindings | `controller.commands` (`bind` / `unbind` / `match` / `bindings` + `condition`) |

```svelte
<CanvasView {controller} input={{ keyboard: { tabTraversal: false } }} />
```

`input.keyboard.tabTraversal` is the Tab traversal switch; default `true`. With `false`, Tab/Shift+Tab are no longer consumed by the canvas and the browser's native tab order passes through (in-canvas controls/collapse buttons still stop there, then the canvas is left); `true` returns verbatim to graph-order traversal (selection and `aria-activedescendant` follow). Declarative semantics: omitting `input` leaves the controller slot untouched; a partial object only overrides the keys it names; unmounting or returning to `undefined` restores the pre-mount value (never clobbers a host's manual setting). Omitting a sub-object (e.g. providing `keyboard` but not `pointer`) leaves that sub-object's slot unwritten (no-touch); with `pointer` present, unspecified keys resolve to defaults (`pointer: {}` means pan/ctrl, not previous values), while an omitted `keyboard.tabTraversal` leaves the condition slot untouched. Not persisted, never enters graph data/undo/serialization/`semanticHash`; each canvas resolves its own.

**Pointer (`input.pointer`)**: the top-level mode for left-dragging from empty canvas (it only affects the route taken when the press starts on empty canvas; presses/drags on nodes, ports, edges, reroute dots, and groups behave exactly as before).

| Input | Default (`emptyDrag:'pan'`) | `emptyDrag:'box'` (1.33.0 compatibility) |
|---|---|---|
| Plain left-drag from empty | Pan the canvas (same viewport-machine route as space/middle) | Box select |
| Plain left-click on empty (total movement ≤3px) | Clear the selection | Clear the selection |
| `boxModifier` (Ctrl by default; ignored in box mode) + drag empty | **Replace** box select (clears on press, empty base) | Additive box select (Ctrl or Shift; `boxModifier` is ignored in this mode) |
| Shift + drag empty | **Additive** box select (current selection as base) | Additive box select |
| Middle-drag / space+drag | Pan | Pan |
| Double-click empty | Node search panel | Node search panel |

```svelte
<CanvasView {controller} input={{ pointer: { emptyDrag: 'pan', boxModifier: 'ctrl' } }} />
<!-- Keep the 1.33.0 box-select default: plain drag = box, Ctrl/Shift additive -->
<CanvasView {controller} input={{ pointer: { emptyDrag: 'box' } }} />
```

- `emptyDrag` defaults to `'pan'`; `'box'` returns verbatim to 1.33.0 (`boxModifier` is ignored in that mode).
- `boxModifier` defaults to `'ctrl'`, with `'meta'` / `'alt'` available. On macOS, Ctrl+left is commonly treated as a right-click by the system — use `boxModifier: 'meta'` when box select is needed.
- A press on empty released within 3px of total movement is a click: it clears the selection and never pans. More than 3px starts panning. Two ≤3px clicks never pan, and native double-click still opens search.
- Upgrade migration: hosts that pass no `input.pointer` get the new `emptyDrag:'pan'` default; to keep 1.33.0's plain-drag box select verbatim, set `emptyDrag:'box'` explicitly (`boxModifier` is ignored in that mode).
- Read-only: panning, box select, and click-to-clear all keep working (selection is interaction state, not a graph write); empty-canvas dragging performs zero graph writes and zero snapshots.
- Touch: no modifiers, so the default is panning; hosts that need box selection on touch set `emptyDrag:'box'` (no touch-specific gestures or two-finger pan in this release).
- Cursor hook: the canvas root carries `data-fl-empty-drag="pan"` **only** in that mode, for host CSS; the library does not force a canvas-wide `cursor: grab` (node/edge/group semantics differ and would mislead) and keeps the existing `.fl-panning` `grabbing` during a drag.
- Same declarative semantics as `input.keyboard`: omitting it leaves the slot untouched; a partial object only overrides the keys it names (**unspecified keys take defaults, not previous values**); unmounting or returning to `undefined` restores the pre-mount value; multiple canvases resolve independently.

**Progressive disclosure: ordinary hosts only touch the switch; only custom-keymap hosts touch conditions.** Under the hood the switch is a serializable activation condition on the two default Tab/Shift+Tab bindings (`condition: 'tabTraversal'`), not a binding removal; `bindings()` and the keybinding archive carry the field faithfully. The condition surface is needed only when hosts assemble conditioned bindings themselves:

```js
import { TAB_TRAVERSAL_CONDITION } from 'flowloom/svelte'; // also available from flowloom/kernel
controller.commands.bind(combo, 'host:command', 'canvas', 'host:mode'); // 4th arg = condition name
controller.commands.setCondition('host:mode', false); // off = this binding does not match
controller.commands.isConditionEnabled('host:mode'); // false
controller.commands.executeCommand('host:command'); // conditions never affect execution
```

Condition names default to enabled (including host-defined names); disabling only removes bindings carrying that condition from `match` — they stay in the table and remain serializable. `condition` is an additive optional field in the keybinding archive: `KEYBINDINGS_DOC_VERSION` is unchanged and legacy archives parse as before.

## Accessibility (keyboard and aria)

The claim is honest and minimal: keyboard reach + core actions operable + screen-reader recognizable (interactive-accessible tier); no WCAG compliance claim, no full screen-reader narration (no aria-live announcements).

Keyboard capabilities (consumed only within the canvas focus scope, all rebindable via the command registry):

- **Traversal**: Tab/Shift+Tab walk the graph order and change the selection (single-select semantics, equal to clicking; no selection = first/last in graph order, wraps). "Selection is focus": DOM focus always stays on the canvas root (single tab stop); nodes have no second focus source.
- **Nudge**: arrow keys move the selection 1px, Shift+arrow 10px, one snapshot per effective keypress; locked nodes allow it (locks freeze existence/connections, not movement); key repeat is debounced.
- **Enter activate**: Enter on a selected node is fully equivalent to double-click (the `onNodeDoubleClick` diversion takes priority, falling back to inline rename); on a subgraph placeholder, it enters; with an empty selection, a no-op.
- **Zoom**: `+`/`=`/`-` step ×1.2 around the viewport center.
- **Pan**: space held + arrow keys pans in 50px screen steps.
- **Exit**: Esc has three layers (gesture → cancel, selection → clear, neither → exit forward); Shift+Esc exits backward.

### Canvas exit (Esc / Shift+Esc)

The canvas root is a single-tab-stop `role="application"` region: the library owns the keyboard once focus enters, so it also ships the exit. Plain Esc (no Ctrl/Alt/Meta/Shift) is resolved in three layers — only while it still points at the built-in `fl:cancel-gesture` or the combo is unbound:

| State | Behavior |
|---|---|
| Active gesture (box/drag, link, reroute) | Cancel the gesture (existing behavior) |
| No gesture, non-empty selection | Clear the selection (existing behavior) |
| No gesture, empty selection | Execute `fl:exit-canvas` (exit forward); the selection is untouched |

`Shift+Esc` defaults to `fl:exit-canvas-backward` (exit backward): with an active gesture it is a no-op (it never steals gesture cancellation); with a selection it still exits and leaves the selection intact; key repeat is consumed without executing. Both exit commands are rebindable via `bind` / `unbind`, stay available in the read-only posture, and are no-ops when executed headlessly.

**While the context menu is open**: plain Esc closes only the menu (no exit, no selection change); both exit commands (including `Shift+Esc`) are no-ops, so focus is never pulled out from under the menu.

**Host rebind takeover**: rebinding plain Esc to any other command returns Esc entirely to the host — the three-layer exit no longer steps in. Unbinding without rebinding keeps the layered exit (the spec's "or the combo is unbound"). `Shift+Esc` and both exit commands are equally rebindable.

**Upgrade note**: in 1.33.0, Esc with no gesture and no selection was a no-op; from this release it is a forward exit. Hosts that rely on the old no-op bind plain Esc to their own command (a no-op command works) to take full ownership.

**Exit target and limits**: in the canvas's owning document, take the first focusable element after/before the canvas in DOM order (same focusable vocabulary as the lift card), skipping the canvas root and its subtree plus `aria-hidden="true"` / `inert` regions; if that direction has none, try the opposite; if neither exists, focus returns to the body. Limits: positive `tabindex` is not reordered (DOM order, not tabindex value order) and shadow DOM is not pierced; targets scroll into view with the browser's default behavior.

Focus ring: keyboard focus on the canvas root (`:focus-visible`) draws a 2px inset outline in `--fl-focus-ring` (defaults to an alias of `--fl-selection`, follows dark themes automatically); mouse clicks do not show it.

### `role="application"` keyboard contract and the Tab switch

The canvas root's `role="application"` contract: once focus enters, the library owns the keyboard — Tab/Shift+Tab traverse the graph, arrow keys nudge, Enter activates, and Esc/Shift+Esc exit. With the Tab traversal switch (`input.keyboard.tabTraversal`, on by default) turned off, the two Tab bindings remain in the table but no longer match: the browser's native tab order passes through the canvas (in-canvas collapse buttons/widget inputs become normal tab stops); host-bound Tab commands (no condition) are unaffected. Every binding remains rebindable via `controller.commands`.

The Tab default binding is a behavior change (upgrade note): with the canvas focused, Tab goes from "leave the canvas" to "traverse nodes". Hosts that need Tab to leave the canvas should prefer the switch (keeps the binding, switchable at any time — see [Input configuration](#input-configuration-input)); alternatively `controller.commands.unbind({ key: 'tab', ctrl: false, alt: false, shift: false })`.

### Host entry: skip link / entry button

The library ships no in-canvas "enter canvas" control — `role="application"` still needs the host to send focus in. Two common setups:

```svelte
<script>
  let host;
  const focusCanvas = () => host?.querySelector('.fl-canvas')?.focus();
</script>

<a href="#node-canvas" onclick={(event) => { event.preventDefault(); focusCanvas(); }}>
  Skip to node canvas
</a>
<button type="button" onclick={focusCanvas}>Enter canvas (Esc to exit)</button>
<div id="node-canvas" bind:this={host}>
  <CanvasView {controller} />
</div>
```

Put the skip link first in the document (visually hidden, visible on focus); the entry button suits a toolbar. Once focus is inside, one Esc/Shift+Esc leaves — no keyboard trap.

aria: canvas root `role="application"` + `aria-label` + `tabindex=0`; `aria-activedescendant` follows the selection; nodes are `role="group"` + `aria-label` from the `displayNodeTitle` single source; the collapse button carries `aria-label` + `aria-expanded`. Edges carry no aria (visual-path concern); `aria-selected` is unused (illegal on a neutral container role; selection semantics are expressed solely by activedescendant). i18n: library-produced aria-labels are overridable via the optional `labels` prop:

```svelte
<CanvasView {controller} labels={{ canvas: 'Node canvas', collapseNode: 'Collapse node', expandNode: 'Expand node' }} />
```

Keyboard isolation guard (the premise of form compatibility): key events originating in control domains (on-node widgets `data-fl-widget` / satellites `data-fl-satellite`) never enter the command wiring or the dispatch loop; with the canvas focused, Tab traverses nodes, while Tab inside an input walks the host's tab order untouched.

## Presentation customization

**On-node widgets**: nodes whose registry entry declares `widgets` grow controls on the node body itself (title bar + port-label rows + widget rows, a three-band shape), dual-entry with the properties panel over the same data. A control commit = `setNodeData` with exactly one snapshot; clicking a control neither changes the selection nor starts a node drag (widget rows swallow their events); typing inside a control triggers no canvas commands. Node height/width derive from a single kernel source (title bar 24 + port rows 20×rows + widget block; nodes with widgets have a minimum width of 240); ports redistribute along the new height; group boxes, layout, and edge anchoring all consume it.

**Custom widgets for complex structures**: the five built-in kinds are flat single values; nested structures (e.g. `data.pos = {x, y}`) need the `widgetComponents` registration slot — a custom component takes over by kind, covering both the panel and the node body. Three steps: ① declare the custom kind in the registry, ② write the component, ③ pass it through the slot:

```js
// ① declare the custom kind (same namespace as built-ins; the slot takes over by name):
createNodeRegistry([{
  typeId: 'mover', label: 'Mover', inputs: [], outputs: [],
  widgets: [{ name: 'pos', kind: 'vec2', label: 'Position' }], // data.pos = { x, y }
}]);
```

② the component itself (mirrors `playground/vec2-widget.svelte`; the demo page runs it live):

```svelte
<script lang="ts">
  /** Custom widget example: nested object data (pos={x,y}, beyond the built-in five kinds)
   * taken over via the widgetComponents slot by kind='vec2'. Props contract =
   * WidgetComponentProps: value = current value of the node data key, def = the registry
   * entry, onCommit = the single commit port (the caller wires it to
   * controller.setNodeData, exactly one undoable snapshot). */
  import type { WidgetComponentProps } from 'flowloom/svelte';

  let { value, def, onCommit }: WidgetComponentProps = $props();

  /** Lenient read: uninitialized / missing keys / malformed → empty-object fallback
   * (component self-defense — no crash before the first edit writes the key). */
  const cur = $derived(
    typeof value === 'object' && value !== null
      ? (value as { x?: number; y?: number })
      : {},
  );

  /** Current axis value: missing keys read 0 (display fallback, not data backfill). */
  function axis(k: 'x' | 'y'): number {
    const v = cur[k];
    return typeof v === 'number' ? v : 0;
  }

  /** A11y label: registry label prefix + axis name (def arrives as declared; use freely). */
  function axisLabel(k: 'x' | 'y'): string {
    return `${def.label ?? def.name} ${k}`;
  }

  /** One commit per axis: legal values write the whole object (shallow-merging the pos
   * key) in exactly one undoable snapshot; empty strings / non-finite numbers are not
   * written and the control re-displays the data value (same discipline as the built-in
   * number kind — a type=number input yields '' for invalid input, and '' must be
   * rejected explicitly: Number('')===0 would write a legal-looking 0). */
  function commit(k: 'x' | 'y', e: Event & { currentTarget: HTMLInputElement }) {
    const raw = e.currentTarget.value;
    const n = Number(raw);
    if (raw.trim() !== '' && Number.isFinite(n)) {
      onCommit({ ...cur, [k]: n });
    } else {
      e.currentTarget.value = String(axis(k));
    }
  }
</script>

<div class="vec2-widget" data-fl-vec2>
  <input
    class="vec2-input"
    type="number"
    aria-label={axisLabel('x')}
    value={axis('x')}
    onchange={(e) => commit('x', e)}
  />
  <input
    class="vec2-input"
    type="number"
    aria-label={axisLabel('y')}
    value={axis('y')}
    onchange={(e) => commit('y', e)}
  />
</div>

<style>
  /* Custom components bring their own styles (the library's .fl-widget-input is a scoped
   * class of WidgetControl and never reaches host components — write the same look on the
   * same token surface: two axes side by side filling the field cell; the user-select
   * override = the canvas-wide user-select:none would kill in-input text selection). */
  .vec2-widget {
    display: flex;
    width: 100%;
    min-width: 0;
    gap: 4px;
  }
  .vec2-input {
    box-sizing: border-box;
    min-width: 0;
    flex: 1;
    padding: var(--fl-panel-space-xs, 2px) var(--fl-panel-space-sm, 5px);
    border: 1px solid var(--fl-panel-border, #e2e8f0);
    border-radius: var(--fl-panel-radius, 4px);
    font: inherit;
    color: inherit;
    background: var(--fl-panel-bg, #ffffff);
    user-select: text;
  }
  .vec2-input:focus {
    outline: 2px solid color-mix(in srgb, var(--fl-selection, #2563eb) 45%, transparent);
    outline-offset: -1px;
  }
</style>
```

```js
// ③ pass through the registration slot (same props shape for both entries):
import Vec2Widget from './Vec2Widget.svelte';
// mount(PropertiesPanel, { target: panelEl, props: { controller, widgetComponents: { vec2: Vec2Widget } } })
// mount(CanvasView, { target: el, props: { controller, widgetComponents: { vec2: Vec2Widget } } })
```

`def` arrives exactly as declared (label/min etc.), consume it or not; custom components carry their own styles (the `--fl-panel-*` token surface is open to all).

**Theme and node chrome**: the dark palette is a cool slate family (canvas base `#10131a` / node face `#1e293b`, full table in tokens.css); the selection blue family spans light and dark (`--fl-selection` light `#2563eb` / dark `#60a5fa`). Any `--fl-*` token can be overridden in host CSS (the sheet loads first; later host rules win). The category color `NodeTypeDef.color` tints the title band (color-mix with the node face, theme-adaptive).

**Node collapse**: nodes whose registry entry declares `widgets` get a chevron toggle on the left of the title bar — click to collapse to a title-bar strip (height 32, width unchanged), click again to expand. Exactly one undoable snapshot:

```js
controller.toggleNodeCollapsed(nodeId); // true = toggled; unknown node returns false, zero snapshots
```

Collapse is a pure view concern: persisted in the UI format's layout half (`layout.nodes[id].collapsed`), never in semanticHash, not carried by the clipboard (pastes expand by default). Ports redistribute along the collapsed height; group boxes, layout, and hit-testing all consume it.

**Node state display** (`nodeStates`): per-instance presentation data (live status/progress) goes straight to the rendering layer via props — zero kernel seams, zero node.data writes, zero undo/semanticHash pollution; presentation is separated from storage, the source of truth held by the host (poll or push at will). Two sub-bags with open key sets (status/priority/severity/progress/load… all work):

```js
// discrete values take the data track (selector hooks), continuous quantities the vars track
// (usable in calc/width, carrying colors/unit strings)
const nodeStates = {
  n1: { data: { status: 'running' }, vars: { progress: '42%', load: 3, tone: '#ffd500' } },
};
// mount(CanvasView, { target, props: { controller, nodeStates } })
```

Transport contract: each `data` key → a `data-fl-state-{key}` attribute on the node root; each `vars` key → an inline `--fl-state-{key}` variable on the root, nothing on descendants (host CSS uses descendant selectors from the root); key shape guard `^[A-Za-z0-9_-]+$` (illegal keys are skipped as a pair); live updates replace the bag object (fresh reference). Two structural slots (structure CSS in the library, visuals all host-side — invisible until the host styles them): the badge slot = an empty `.fl-node-badge` span at the right end of the title bar, always rendered; the progress slot = a bottom-edge `.fl-node-progress` overlay (rendered only when the `vars.progress` convention key is present) whose fill mechanically consumes `width: var(--fl-state-progress, 0)`. Both are in-box overlays with zero height — the kernel's geometry never knows:

```css
/* Host visual minimum (colors/effects are entirely host-side). Specificity note: the
   library's scoped node styles and host attribute selectors tie, and the library injects
   later — prefix host selectors with an id to win. */
#app .fl-node[data-fl-state-status='running'] { border-color: #2563eb; }
#app .fl-node[data-fl-state-status='done'] .fl-node-badge { background: #16a34a; }
#app .fl-node-progress { background: rgb(100 116 139 / 20%); }
#app .fl-node-progress-fill { background: #2563eb; transition: width 120ms linear; }
```

**Edge shapes**: four routing geometries `EdgeShape = 'bezier' | 'straight' | 'step' | 'smoothstep'`, a pure rendering-layer configuration that never enters kernel graph data/serialization. Orthogonal (step/smoothstep) is the layout language of pipeline/approval-flow/state-machine graphs. Two declaration surfaces; resolution priority = the `from` node type's registry `NodeTypeDef.edgeShape` > global default > `'bezier'`:

```js
mount(CanvasView, { target: el, props: { controller, edgeShape: 'smoothstep' } }); // global default
controller.setEdgeShape('step'); // imperative equivalent (undefined = back to bezier)
```

The four: bezier = horizontal-tangent bezier (default); straight = a two-point line (under port anchoring, back edges may cross nodes — inherent to the shape); step = an orthogonal polyline with fewest corners; smoothstep = the rounded step (corner fillets, screen-constant 6px radius). Three couplings: arrow orientation follows the last segment tangent, edge-path hit-testing follows the shape, and the drag preview follows the declared shape. Reroute waypoints are fixed must-pass corners (under polyline shapes, adjacent vertices each walk their own shape segment — what you see is what you get).

**Cross-over bridge** (`edgeJump`): a clarity device inserting a semi-circular arc "hop" on one edge where two edges cross (an engineering-drawing convention) — in densely wired graphs, where two lines intersect reads at a glance. Global switch, default `false`, a pure stylistic convention that never enters the registry, graph data, serialization, or undo:

```js
mount(CanvasView, { target: el, props: { controller, edgeJump: true } });
```

The jumping edge is the one with the greater id in lexicographic order (a stable ruling — arcs appear and disappear as crossings change while dragging, but the jumping side never flips or flickers); near-anchor crossings of same-port fan-out edges draw no arc; the arc radius is screen-constant 7px. Orthogonal to obstacle avoidance: this device handles only edge-edge crossings (no rerouting); edge-node avoidance routing is out of the library; minimap is unaffected.

## Background and world overlay

**Background grid** — `CanvasView.background` draws a dots / grid / cross layer under everything in the world transform. Omitted means no layer (1.34.0 DOM unchanged):

```svelte
<CanvasView {controller} background={{ variant: 'dots', gap: 24 }} />
<CanvasView {controller} background={{ variant: 'grid', gap: 32, size: 1 }} />
```

| Option | Default | Meaning |
|---|---|---|
| `variant` | required | `'dots'` / `'grid'` / `'cross'` |
| `gap` | `24` | target screen spacing in px |
| `size` | dots `2`, grid `1`, cross `2` | dot diameter / line width / cross arm thickness, screen px |

The world gap steps by powers of two so the **screen** gap always stays in `[gap, 2×gap)` — zooming out does not smear the pattern into a solid fill and zooming in does not strand isolated marks. The layer sits at the bottom of `.fl-world`, follows pan and zoom, has `pointer-events: none`, and is `aria-hidden`. Colors come only from `--fl-bg-dot` / `--fl-bg-line` / `--fl-bg-cross` (host CSS may override). It is presentation: never in the graph, undo, serialization, or `semanticHash`, and PNG/SVG export keeps a neutral background. Image backgrounds are not in v1; use an overlay or host CSS.

**World overlay** — `CanvasView.overlay` takes a Svelte 5 `Snippet` rendered inside the world transform layer: it pans and zooms with the content, sits above the nodes and below the satellite UI (LiftOverlay, search, title editor, context menu, tooltip). The layer order is fixed by DOM insertion; there is no z-index configuration.

```svelte
{#snippet annotations()}
  <div class="lane-label" style="left: 120px; top: 40px">Training lane</div>
{/snippet}

<CanvasView {controller} overlay={annotations} overlayInteractive={false} />
```

- Default `overlayInteractive` is `false`: the wrapper is `pointer-events: none` and never steals canvas gestures. Set it to `true` to get `pointer-events: auto`; hit testing and internal gestures are then the host's responsibility (decoration children set `none` themselves; call `stopPropagation` when the canvas must not see the same event).
- The overlay never enters the graph, undo, serialization, or `semanticHash`; the host reads the controller through a closure.
- Without the prop there is zero DOM and zero behavior change. The wrapper carries `data-fl-overlay`. No z-index configuration: lower content belongs in `background`, higher HUDs in satellites.
- The slot requires a Svelte context (a compiled Svelte host). Non-Svelte hosts cannot use it; use custom node components or satellite components instead.

## Observation-window capabilities at a glance

This release adds eight capabilities for external-data-source and live observation-window canvases. All are off by default, independent, and change nothing unless enabled; every section below carries a declaration sample and a boundary list:

| # | Capability | Entry | One line |
|---|---|---|---|
| 1 | [Rich content nodes](#rich-content-nodes) | `chrome:'content'` + `nodeComponents` | The title bar stays; the whole area below it belongs to a host component (images/grids/custom UI) |
| 2 | [Focus and dimming](#focus-and-dimming) | `focus` prop | The host supplies member lists; the library drops `data-fl-focus*`/`data-fl-dim` hooks, visuals stay host CSS |
| 3 | [Animation (entry and camera)](#animation-entry-and-camera) | `animation` + `{ animate }` / `controller.animate` | External-gate-driven entry and camera flights, one versioned config |
| 4 | [Viewport culling](#viewport-culling) | `cull` prop | Mounts only nodes/edges/groups inside the viewport plus the keep ring; DOM only |
| 5 | [Zoom tiers (LOD)](#zoom-tiers-lod) | `lod` prop | Full/mid/low fidelity follows the zoom scale |
| 6 | [Lift peek (detail card)](#lift-peek-detail-card) | `lift` prop + `controller.lift` | Read-only double-click on a content node raises a detail card |
| 7 | [Incremental layout](#incremental-layout) | `ExternalNodeChange.below` + `controller.stackNodes` | Streamed appends without re-layout; the library knows no "columns" |
| 8 | [Read-only posture](#read-only-posture) | `readOnly` prop / `controller.setReadOnly` | Viewing and navigation stay; every user-initiated graph write is blocked |

The capabilities compose freely (the observation window runs `cull` + `lod` + `focus` + `readOnly` + `lift` together and feeds the stream with `below`/`stackNodes`); pairwise seams are in each section's seams/boundaries paragraph.

## Focus and dimming

Focus and dimming (`focus`) is the presentation channel for "light one lineage, dim the rest" in observation/replay views — the host passes a computed member list through the canvas-level `focus` prop and the library turns it into per-element attributes: zero built-in visuals, zero `--fl-*` variables, zero controller entry points, zero snapshots/undo/`semanticHash` pollution (the same discipline as `nodeStates`). Lineage/sibling-columns/which ids to light are host-owned (G1 extension: the library never interprets tree semantics). The `FocusSet` type is exported type-only from `flowloom/svelte`:

| Surface | Type | Meaning |
|---|---|---|
| `focus` | `FocusSet \| null` | CanvasView prop; absent/`null` = off (no flag, no member attributes); empty set = flag lit, zero marks |
| `FocusSet.nodes` | `readonly string[]` | focused node ids. A set, not a single point — a lineage lighting several nodes together is the intent |
| `FocusSet.edges` | `readonly string[]?` | focused edge ids (arrows follow their edge) |
| `FocusSet.dim` | `{ nodes?; edges? }?` | named dim bag: independent of focus membership; absent = no `data-fl-dim` |

Presentation contract (attribute names are public API that host CSS depends on — renaming is a breaking change):

| Landing spot | Attribute | Present when |
|---|---|---|
| Node root | `data-fl-focus` | id ∈ `nodes` |
| Edge track path + arrow path | `data-fl-focus` | id ∈ `edges` |
| Node root / both edge paths | `data-fl-dim` | id ∈ `dim.nodes` / `dim.edges` |
| Canvas root | `data-fl-focus-active` | prop ≠ null/undefined (lit even for an empty set) |

```js
const focus = { nodes: ['n3', 'n4'], edges: ['e2'], dim: { nodes: ['n1'] } };
// mount(CanvasView, { target: el, props: { controller, focus } })
// live updates replace the object reference (fresh arrays); in-place array mutation does not trigger
```

Host CSS is the single visual source (the "dim everything else" complement is one selector; the named bag uses `data-fl-dim`):

```css
/* complement form: while focus is active, dim every unmarked member (nodes and edges/arrows) */
[data-fl-focus-active] .fl-node:not([data-fl-focus]) { opacity: 0.25; }
[data-fl-focus-active] path:not([data-fl-focus]) { opacity: 0.15; }
/* named form: the host decides exactly what is dim (stackable with focus; the library never arbitrates) */
.fl-node[data-fl-dim] { opacity: 0.2; }
.fl-node[data-fl-focus] { outline: 2px solid var(--fl-selection, #2563eb); }
```

Three natural consequences of per-element self-lookup: ids not on the graph are silently ignored; a set that arrives before its nodes (added via `applyExternal`) marks them as soon as they mount; deleting a focused node removes the element and its marks together. An empty set `{nodes: []}` = flag lit, zero marks — combined with the complement CSS that is "dim everything", and whether to use it is the host's data decision.

**Camera composition (target pattern)**: focus and flight are two independent actions — the library never flies automatically and offers no `focusNode` sugar or follow mode; compose them at the host level:

```js
const chain = lineageOf(clickedId);               // host util, reads the sidecar source of truth
view.focus = { nodes: chain, edges: chainEdges }; // ① visual: light the lineage, dim the rest
// ② frame that one node up close (camera flight is covered in the Animation section):
await controller.animate({ to: { kind: 'ids', ids: [clickedId] } });
// …or ids: chain — frame the whole lineage. Either product semantic is the host's call
```

Flight is a one-shot action; a wheel/drag takes the camera over (flight stops, the viewport keeps the user's value), and "follow the stream" is the host deciding whether to call `animate` again on each event.

Boundaries: no `controller.setFocus`/dual entry (presentation state injected from outside goes through props); no auto-fly, `focusNode` sugar, or follow mode; no traversal helper (lineage derivation lives in the host sidecar; the future shape is a single-hop adjacency primitive); groups, port dots, and the minimap do not participate; viewport culling never pins focused ids (off-screen means unmounted, by the spatial rule); selection and focus are independent channels and coexist (one node can be both selected and focused); read-only canvases keep working (pure presentation, zero write paths); exports do not understand focus/dim and take the neutral state (for a dimmed export use the `nodeStates` status vocabulary or capture the live DOM).

## Rich content nodes

**The whole content area belongs to a host component**: a node whose registry entry declares `chrome: 'content'` is a rich content node — the title bar (title / category band / status badge / aria) is still rendered by the library, and everything below it is the content area, filled by a host component registered per typeId. Rich and default (three-band) nodes mix freely on one graph; one chrome per type (typeId-level, no per-node resolver). Default chrome (no `chrome` declared) keeps zero behavior change.

```js
// ① Registry: content chrome + exact default size (defaultSize optional).
//    Ports/widgets declarations are unchanged (ports feed edges/hit-testing/port dots;
//    widgets still feed the properties panel — the node body just draws no rows).
createNodeRegistry([
  {
    typeId: 'preview',
    label: 'Image preview',
    chrome: 'content',
    defaultSize: { width: 320, height: 220 },
    inputs: [{ portId: 'in', label: 'In' }],
    outputs: [{ portId: 'out', label: 'Out' }],
  },
]);
```

② The content component (props = `NodeContentProps`: `id` / `typeId` / `data` / `selected` / `width` / `height`, plus the additive `readOnly?` and `lod?: 'full' | 'mid' | 'low'`; the sizes are the **content area** — width = node width, height = node height − title bar 24; the low-tier content slot passes the full node box instead, see [Rendering at scale](#rendering-at-scale-minimap-edge-layer-low-tier-content)):

```svelte
<script lang="ts">
  import type { NodeContentProps } from 'flowloom/svelte';

  let { data, width, height }: NodeContentProps = $props();
</script>

<img
  src={data.src}
  alt=""
  draggable="false"
  style="width: 100%; height: 100%; object-fit: cover"
/>
```

③ Pass the registration slot (typeId→component, one per canvas instance; component references live only in the rendering layer — never in graph data, serialization, or the kernel):

```js
import { CanvasView, createCanvasController } from 'flowloom/svelte';

const nodeComponents = { preview: PreviewContent };
mount(CanvasView, { target: el, props: { controller, nodeComponents } });
```

**Size authority**: explicit `node.width/height` > registry `defaultSize` > default constants (content chrome floors height at the 24px title bar and takes width as given; widget minimum width, port rows, widget blocks, and collapse derivation are all skipped). Default chrome is unchanged — `defaultSize` only feeds the derived formula's floor there. Sizes live on the UI format's layout half (`layout.nodes[id].width/height`), stay out of `semanticHash`, and travel with the clipboard; hit-testing, box selection, group boxes, fit-view, and port anchoring all follow through the single `nodeSize` source.

**Ports and edge anchors**: content-chrome ports are still declared in the registry; `portPositions` anchors them on the left/right edges of the **content area**, evenly distributed per side: `y = node.y + 24 + (i+1)/(n+1) × contentHeight` (a single port sits at the content area's vertical center), x = node left/right edge. Zero-port nodes cannot be connected (`PortRef` model unchanged). Port dots carry `data-fl-node`/`data-fl-type` hooks so hosts can hide invisible ports per type: `circle[data-fl-type='preview'] { display: none; }` (geometry and hit-testing do not narrow — expressed in CSS, no `PortDef.hidden`).

**External size writes**: `applyExternal({ nodes: { upsert: [{ id, width, height }] } })` is writable for content-chrome nodes (new and existing alike) — rich-node geometry belongs to the host. A default-chrome node carrying width/height throws a teaching error on the strict path (suggesting `chrome:'content'` or registry `defaultSize`) and, on the resilient stack-reanchoring path, skips the size while still applying data. Whole-graph mirrors (`applyExternalGraph`) consume node width/height only for new nodes (existing-node size changes go through the changeset gate); external writes always take zero snapshots and never occupy an undo slot. There is no `setNodeSize` command.

**Structural hooks and export**: content node roots carry `class="fl-node-content"` + `data-fl-chrome="content"` (default nodes have no such attribute — their DOM is unchanged); the content wrapper carries `data-fl-node-content`; `fl-node-rich` still means "default chrome with widget rows". SVG/PNG export draws the title bar + an **empty content area** (content components cannot be rasterized, host images do not enter exports — honest presentation; capture the live DOM when you need content in an archive). Export size consumes `nodeSize` automatically.

**Boundaries**: content chrome does not collapse — no chevron, stored `collapsed` is ignored by geometry, `toggleNodeCollapsed` is a no-op returning false (zero snapshots); double-click/Enter never enter in-place rename (the `onNodeDoubleClick` hook is asked first; if the host does not consume it the event is a no-op) — rename through the API or a context menu; the content wrapper does not swallow pointer events by default (canvas drag / box selection keep working); interactive content isolates itself with `satelliteIsolation` and images set `draggable=false`; an unregistered content type renders an empty content area (no fallback to the three-band shape, no throw); reserved `fl:` synthetic defs are always default chrome.

## Animation (entry and camera)

Animation is a **pure presentation sidecar**: the kernel only produces geometry/timeline plans; DOM transitions and rAF live in the rendering layer. It writes no `node.data`, never enters snapshots/undo/serialization/`semanticHash`. **Nothing plays by default** — without an `{ animate }` option or a `controller.animate` call there is no animation run (history hydration / first paint stay silent).

### Configuration (`CanvasView` prop `animation`)

The config is plain data, serializable, versioned; omitting the prop = the full 06 prototype defaults (`applyExternal(g, { animate: true })` just works). `version: 1 | 2` are both accepted (v1 documents are filled with the `lift` group). Changing the prop affects **only the next run**: transition params are evaluated and cached when an animation starts.

| Path | Default | Meaning |
|---|---|---|
| `mode` | `'full'` | `'full'` on; `'none'` off switch; `'system'` follows `prefers-reduced-motion` (lazy probe at run start, jsdom-safe) |
| `entryDelay` | `320` | entry pre-roll (ms) |
| `edge.duration` | `600` | edge growth duration |
| `edge.reveal` | `'endpoint'` | reveal style: `'endpoint'` endpoint interpolation / `'dash'` dash reveal |
| `edge.easing` | `'outCubic'` | edge easing |
| `edge.arrowFade` | `0.12` | arrow fade-in window over the trailing visual progress |
| `node.duration` | `340` | node entry duration |
| `node.style` | `'opacity'` | `'opacity'` plain fade / `'offset'` offset from in-edge neighbour direction |
| `node.offset` | `14` | offset start distance (px); ignored by the opacity style |
| `node.easing` | `'linear'` | node easing |
| `node.overlap` | `0.35` | node start as a fraction of **edge duration** (at 0.35 the edge is visually ~72% grown — the measure is not switched to visual progress) |
| `node.stagger` | `0` | per-node entry delay within a batch (ms); order = (y, x, id) ascending |
| `node.exitDuration` | = `node.duration` | exit fade duration; **not awaited** by the entry promise |
| `camera.enabled` | `true` | whether the entry follows with the camera |
| `camera.when` | `'always'` | `'ifNeeded'`: target already fully visible → no camera track |
| `camera.mode` | `'zoom'` | `'zoom'` uses the absolute `camera.scale`; `'pan'` keeps the current scale (pure pan) |
| `camera.scale` | `0.86` | **absolute** target scale (not a factor), clamped to `controller.viewportLimits` |
| `camera.anchor` | `0.5` | target centre as a fraction of screen width; y is always centred |
| `camera.duration` | `1000` | entry camera duration |
| `camera.easing` | `'outCubic'` | camera easing |
| `camera.delay` | `'parallel'` | camera start: `'parallel'` with edges / `'afterEdges'` / `'afterNodes'` |
| `camera.focusDuration` | `460` | default duration of `controller.animate(plan)` |
| `lift.shape` | `'flip'` | detail-card opening shape (v2 additive group; the effect is covered in [Lift peek](#lift-peek-detail-card)) |
| `lift.duration` / `lift.easing` | `640` / `'spring'` | detail-card opening rhythm |
| `lift.exitDuration` | `160` | detail-card exit fade |
| `lift.fromScale` | `0.94` | `'center'` starting scale |

Bad enum literals fall back to defaults, negative durations clamp to 0, `overlap`/`anchor`/`arrowFade` clamp to [0,1] (host vocabulary data is never trusted). Easing vocabulary: `linear` / `outCubic` / `inOutCubic` / `spring` (`spring` = the 06 prototype formula, ~4% overshoot).

### Two entry points

**Entry (the only playback trigger)**: pass `{ animate: true }` (or `{ animate: { camera: false } }` to skip this batch's camera) to `applyExternal` / `applyExternalGraph` / `applyGraph`. It returns one `Promise<AnimationResult>` ("this batch's visual tracks finished"; **never rejects**):

```ts
const result = await controller.applyExternalGraph(nextGraph, { animate: true });
// { completed: true }
// | { completed: false, reason: 'aborted' | 'superseded' | 'disposed' | 'noop' }
// | { completed: true, instant: true } (off / reduced motion / no targets / no renderer / zero durations)
```

- Targets = the id diff of the absorbed root state (after cascade pruning); reserved nodes (subgraph placeholders/proxies) and machine edges never participate.
- Omitting `{ animate }` = silent ingestion (no run, zero change); local edits (`addNode`/`placeNode`/paste/group/subgraph conversion) **do not play**.
- `signal` cancellation → the graph is still applied and the promise resolves `reason:'aborted'`; a newer entry/fly supersedes the old run (old resolves `superseded`).
- Exit fades only apply to this run's removal list and are **not awaited**; a removal-only batch resolves `instant` immediately (the DOM fade still plays).

**Flight (moves the camera only, never the graph)**:

```ts
await controller.animate({ to: { kind: 'ids', ids: ['n1', 'n2'] }, scale: 1.4, duration: 600 });
// to: { kind:'ids', ids } node union bounding box | { kind:'point', x, y } | { kind:'rect', x, y, width, height }
```

`scale` is absolute (omitted = keep current, pure pan), `anchor` defaults to `camera.anchor`, `duration` to `camera.focusDuration`, `easing` to `camera.easing`; the result is clamped to `controller.viewportLimits`. Any external viewport write — wheel, drag, `fitView`, `navigateTo` — takes the camera over: the viewport keeps the user value and the run resolves `{ completed: true, cameraInterrupted: true }`.

### Timeline (entry)

```
edgeStart = entryDelay                                  320
edgeEnd   = edgeStart + edge.duration                   920
nodeStart = edgeStart + edge.duration × node.overlap    530   ← fraction of edge duration
lastStart = nodeStart + node.stagger × (n − 1)          n = nodes added in this batch
nodeEnd   = lastStart + node.duration                   870
camStart  = parallel→edgeStart | afterEdges→edgeEnd | afterNodes→nodeEnd
camEnd    = camStart + camera.duration                  1320
```

The three tracks are **three offsets on one timeline** (parallel), not three awaits; the promise resolves when all existing tracks settle (a missing camera track does not wait for `camStart + camera.duration`; a removal-only batch resolves instant). `camFrom` is the viewport at run arm time; `camTo` = anchor landing + absolute scale (kernel `entryCameraViewport`); interpolation is cam-space linear (not offset-space — that would trace an arc).

### Off switch and reduced motion

- `mode:'none'`: equal to the off switch — DOM updates synchronously, zero WAAPI calls, `instant`; `controller.animate(plan)` still lands on the target viewport (navigation keeps working).
- `mode:'system'`: reads `matchMedia('(prefers-reduced-motion: reduce)')` once at run start (falsy / unavailable = no reduction); a hit behaves like the off switch. Nothing reads it at module scope, no `svelte/motion` import.
- All-zero durations → instant; unmounting the view → in-flight run resolves `disposed` (viewport stays).

### Seams and boundaries

- **Read-only**: animation is unrelated to graph writes — a read-only canvas still plays (the host passes `{ animate }`); no switch.
- **focus/dim**: the entry fade briefly overrides the host's opacity classes (acceptable); at the end Svelte cancels the WAAPI animations and the library removes its own edge/arrow inline overrides, so host CSS is never permanently overridden.
- **Culling**: during a run the `run.nodes` / removal nodes and the run's added/removed edges stay pinned (the renderer reads them via `pinnedNodeIds()` / `pinnedEdgeIds()`; the culling wiring consumes them automatically); both sides live in the rendering layer, no public API added.
- **Export**: animation does not affect export (export reads the current graph/viewport — exporting mid-flight captures that viewport).
- **Cross-over bridges**: with `edgeJump` on, the endpoint style degrades to dash (a prefix would break bridge arcs; the combination with `edge.reveal:'endpoint'` is documented); arrows are separate paths fading in over the trailing `arrowFade`.
- **No renderer** (headless/jsdom): both entry points resolve `{ completed: true, instant: true }` and still apply the graph — headless/test environments work.
- **Multiple CanvasViews on one controller**: the driver slot is single, last mount wins (the existing multi-instance isolation convention; no broadcast).
- Not provided: a timeline editor, replaying entries by node id, graph re-layout animations during a run, group animations, `alt`/`auto` modes, `|global` transitions.

## Viewport culling

The DOM-pressure face for long graphs / long live streams: the `cull` prop on `CanvasView` mounts only the nodes, edges, and groups inside the current viewport plus an outer keep-ring; everything else stays in the graph model unrendered. **Culling only compresses DOM mounting** - the graph model, `nodeStates` bag, and decoded-image caches do not shrink; hit testing, selection, locks, connection rules, read-only, undo, serialization, and export all live on the kernel's whole-graph face and are unaffected.

```svelte
<CanvasView {controller} cull />                                       <!-- full defaults -->
<CanvasView {controller} cull={{ overscanPx: 320, pinnedIds: ['inspector'] }} />
```

| Option | Default | Meaning |
|---|---|---|
| `cull` | omitted / `false` | Off: DOM is byte-for-byte the same as without it |
| `cull: true` | - | Full defaults |
| `overscanPx` | `200` | Keep-ring outside the viewport, **screen px** (identical at every zoom level, not graph px); clamped to `[0, 2000]` |
| `pinnedIds` | `[]` | Host-forced ids to keep mounted (matches both node and edge ids) |

- **Keep-ring**: content outside the viewport that is already mounted but not yet visible - it enters the frame during a pan without mounting on the spot. The default 200 screen px is roughly the default node width plus one gap at 1x; raise it to 300-400 when host node components are heavy or panning is fast (resident DOM grows). There is no linger/hysteresis window: leaving the ring unmounts immediately.
- **Criteria**: node = derived rect intersects the cull rect (collapsed / content / unregistered all go through `nodeSize`); group = frame intersects (member visibility ignored); edge = bbox of both endpoint node rects union reroute points, expanded by a screen-constant 20px, intersects the cull rect (a long edge crossing the viewport stays mounted even when both endpoints are outside; "either endpoint visible" is deliberately not used). Port dots only for visible nodes; reroute dots follow edge visibility.
- **Pinning (correctness only)**: the `aria-activedescendant` anchor node, title-edit target, link-gesture origin, reroute drag edge, animation-run added/removed nodes and edges, and host `pinnedIds`. **Selection, focus set, `nodeLocks`, and `readOnly` are not pinned** - a selected but fully off-screen node is unmounted (selection lives in the kernel; it remounts selected when you pan back); use `pinnedIds` when the host wants "selected stays mounted".
- **Mount readouts**: `data-fl-mounted-node-count` on the `.fl-canvas` root (currently mounted nodes), `data-fl-mounted-edge-count` on the `.fl-edges` svg (currently mounted edges); `data-fl-node-count` / `data-fl-edge-count` still report **graph totals** (semantics unchanged).
- **Animation seam**: cull-driven unmount/remount is always 0ms (no outro/intro, even with `node.exitDuration` configured); deleting a visible node from the graph still plays exactly one outro, deleting an already-culled node plays none; animation-run ids stay pinned for the whole run.
- **Fail-open**: `viewSize` unpublished or 0x0 (jsdom / first paint / late-layout embeds) mounts everything; it narrows once the size is published. First-paint full-mount cost for huge graphs is host-controlled (publish a size first or start small).
- **Boundaries**: no built-in CSS/token surface (existing selectors and variables are unaffected; the only observable difference is nodes/groups/edges unmounting and remounting); nodes/groups/edges really unmount and remount - component-local DOM state (image loading, scroll position, textarea caret) resets with them; use `pinnedIds` for anything that must keep running off-screen (the tldraw `canCull=false` equivalent); at low zoom (e.g. scale 0.1) almost everything is visible and culling's benefit naturally drops - use [`lod` zoom tiers](#zoom-tiers-lod) to compress fidelity there; export builds SVG from the graph model and is unaffected; culling is orthogonal to read-only / focus / locks / `edgeJump` (cross-over bridges only run over visible edges).

## Zoom tiers (LOD)

The gap culling leaves: at overview zoom (fit-the-whole-graph) thousands of nodes sit inside the viewport, so culling filters nothing and every full node (title bar + port rows + widget rows + content component/image) still mounts. The `lod` prop makes node fidelity follow `viewport.scale`: the low tier keeps only the node placeholder rect, while a few selected / title-edit / host-named nodes return to full. **Opt-in** - without `lod` the DOM is byte-for-byte today's and no `data-fl-lod` appears.

```svelte
<CanvasView {controller} lod />                                <!-- three tiers, defaults -->
<CanvasView {controller} lod={{ lowBelowScale: 0.25, midBelowScale: false }} />
<CanvasView {controller} lod={{ fullIds: ['overview'], selectionFull: false }} />
```

| Option | Default | Meaning |
|---|---|---|
| `lod` | omitted / `false` | Off: DOM byte-identical to today (no `data-fl-lod`); `true` = three-tier defaults |
| `lowBelowScale` | `0.3` | `scale <= this` -> low tier (closed interval; no upper bound - above the viewport max means permanently low) |
| `midBelowScale` | `0.6` | `scale <= this` -> mid tier; `false` = two tiers; normalized `mid <= low` disables the mid tier |
| `fullIds` | `[]` | Host-named **always-full** node ids; fidelity only, **never forces mounting** (culling still decides membership) |
| `selectionFull` | `true` | Selected nodes return to full; `false` keeps only the selection visual (for the 21/22 lift-peek: the base stays at its current tier) |

- **Automatic tiers**: the tier is a pure function of `viewport.scale` (kernel `resolveLodTier`), closed intervals, no hysteresis (wobbling around a threshold switches tiers - keep thresholds away from common resting zooms if that matters). Non-finite / `<= 0` scale -> full (fail-open); non-finite/negative thresholds fall back to defaults; `mid <= low` disables mid. **Thresholds are the control surface** - no mode enum, **no controller face** (`setLod`/`getLod` do not exist); LOD never enters graph data / undo / serialization / `semanticHash`; each canvas resolves its own prop with no shared module state.

| Part | Full | Mid | Low |
|---|---|---|---|
| Root block (border/background/radius) | yes | yes | yes (library removes the shadow only) |
| Title bar (title + category band) | yes | yes | no |
| Status badge | yes | yes | no |
| Port label rows | yes | no | no |
| Widget rows | yes | no | no |
| Collapse chevron | yes (when widgets) | no | no |
| Content component | yes | yes | no (unless `lowTier: 'content'`) |
| Progress overlay | yes | yes | no |
| State / focus / dim / read-only root attributes | yes | yes | yes (on the root) |

- **Overrides** (per node, computed once as a set): selected (`selectionFull !== false`), title-edit target, and host `fullIds` return to full; **focus/dim, culling pins, link/reroute gestures, animation runs, read-only, and `nodeLocks` never do**. No hover restore. `Ctrl+A` selects everything -> everything full (the low-tier benefit goes to zero; recorded as-is, no magic selection cap).
- **Low form**: the node root keeps `.fl-node`, `data-fl-node`/`data-fl-type`, its DOM id, `role="group"`, `aria-label`, `--fl-node-cat`, the selected class and state/focus/dim attributes - but has **zero child elements** (`childElementCount === 0`). The library's only visual action is removing `box-shadow` (thousands of blurred shadows are paint cost); the block look belongs to host CSS:

```css
/* Host stylesheet: low block = category-tinted background + border (no LOD colors in the library) */
.fl-node[data-fl-lod='low'] {
  background: color-mix(in srgb, var(--fl-node-cat, #64748b) 14%, white);
  border-color: color-mix(in srgb, var(--fl-node-cat, #64748b) 55%, transparent);
}
```

- **Data attributes**: with `lod` on, every node root carries `data-fl-lod="full|mid|low"` = the **actual tier** (including per-node overrides); the `.fl-edges` svg root carries the **base tier** (unaffected by overrides, so hosts can tune stroke width/opacity). `data-fl-mounted-node-count` / `data-fl-mounted-edge-count` always equal the cull result and never change with the tier.
- **Edges and accessories**: only the low tier degrades - every edge keeps one `<path>` (shape / `data-fl-edge` / highlight class unchanged; without bridges `d` is identical to full); **no arrows, no reroute dots, no cross-over bridges, and `detectEdgeJumps` is not executed**; port dots only come from full-tier nodes (dragging a link off a low block takes one click to select it first). Mid is byte-identical to full. Stroke width is unchanged (screen-constant 3px).
- **Content components**: `NodeContentProps` gains `lod?: 'full' | 'mid' | 'low'` - mid mounts the component with `'mid'` (it may switch to a low-res image or placeholder), a low-tier node overridden back to full gets `'full'`, and a low-tier node whose type declares `lowTier: 'content'` mounts the component with `'low'` (a cheap thumbnail is the host's call; see [Rendering at scale](#rendering-at-scale-minimap-edge-layer-low-tier-content)). By default low never mounts the component (image decode memory is released; re-mounting/caching belongs to the host).
- **Animation seam**: a tier change is **not** an entry/exit - node roots stay keyed by id and are never remounted, only their subtree grows/shrinks; crossing a threshold mid-run switches immediately without starting a new run (bridge presence may jump the `d` by one frame, recorded as a boundary); the low-tier entry batch fades in blocks and grows skeleton edges, and there is no arrow fade because no arrow is mounted.
- **Boundaries**: low compresses DOM only - graph model / `nodeStates` bag / hit testing / selection / undo / serialization do not shrink; export builds SVG from the graph model and is always full; low blocks remain selectable/box-draggable/movable/pannable/zoomable (dragging selects first and returns to full, same geometry); in-place title editing requires selecting first; not provided: per-tier layer recipes, hover restore, accessory config switches, node-count triggers (scale only); orthogonal to culling (culling decides membership, LOD decides fidelity). Real-browser stress page: [`playground/lod.html`](../playground/lod.html).

## Rendering at scale: minimap, edge layer, low-tier content

Three independent rendering switches address large graphs. All are presentation-only: none changes the graph model, serialization, `semanticHash`, selection, or export.

### Minimap: canvas bitmap by default

`Minimap` now paints nodes, groups, and edges into a single `<canvas>` bitmap and keeps only the viewport rectangle as an SVG overlay. Panning and zooming update the overlay transform; the base map repaints only when the graph or geometry changes.

| Prop | Default | Meaning |
|---|---|---|
| `renderMode` | `'canvas'` | `'canvas'` = single bitmap; `'svg'` = the per-node SVG path, verbatim 1.34.0 |
| `stats` | `false` | while hovering the minimap, show per-type node counts plus the total (labels come from `controller.registry`; an unregistered type falls back to its typeId; not computed when not hovering) |
| `width` / `height` | `200` / `140` | thumbnail box size in px (geometry and projection share this single source) |
| `viewportSize` | self-measured | reader for the canvas container; an explicit reader always overrides the `controller.viewSize` cache |

```svelte
<Minimap {controller} /> <!-- canvas bitmap; zero per-node DOM -->
<Minimap {controller} renderMode="svg" stats />
```

The bitmap handles devicePixelRatio and caps its surface (8M pixels; oversized boxes downsample). If a 2D context is unavailable (jsdom, older environments) the canvas path falls back to the SVG renderer automatically; explicit `'svg'` always uses the old path. Clicking or dragging still recenters with the current zoom level (`centerViewportOn`), and the camera never enters undo. The hover stats layer carries `data-fl-minimap-stats` and does not take pointer input. Known boundary: the canvas base map is frozen between graph/geometry changes, so a theme switch alone does not repaint it until the next graph change or remount (the overlay colors follow CSS immediately).

### Edge layer: SVG, canvas, or auto

`CanvasView.edgeLayer` chooses how edge tracks are stroked:

| Value | Behavior |
|---|---|
| `'svg'` (default) | every edge track is an SVG path — 1.34.0 behavior |
| `'canvas'` | simple edges are stroked into one 2D bitmap; complex edges stay in SVG |
| `'auto'` | canvas when the simple-edge count is at least **1,000**; otherwise SVG |

The canvas layer draws only **simple** edges: no reroute points, no host `edgeComponent` content, not selected or hovered, not in an animation run, not gesture-hidden, no `edgeJump` bridges, no active focus/dim, and not adjacent to a selected node. Everything else stays SVG, as do arrows, hit testing, selection/hover hooks, cut buttons, and decorations. Canvas strokes are a screen-constant 3px base stroke with no arrows, labels, reroutes, bridges, entry animation, or selection glow.

The bitmap is DPR-scaled and culled to the visible graph rectangle; paths are cached by geometry revision so panning redraws without rebuilding. If the 2D context is unavailable, the view size is unpublished/zero, or the bitmap would exceed **8M pixels**, the layer falls back to SVG automatically. `edgeJump` and a host `edgeComponent` force all edges to SVG (both are deliberate: bridge computation and host content are not reproduced in canvas). `edgeHidden` still unmounts the whole edge layer. The bitmap element carries `data-fl-edge-canvas`, with `data-fl-canvas-edge-count` (simple edges eligible this frame) and `data-fl-canvas-drawn` (paths actually stroked).

### Low-tier host content slot

`NodeTypeDef.lowTier` lets a content-chrome type keep a host component mounted in the low LOD tier instead of a zero-child block:

```js
createNodeRegistry([
  {
    typeId: 'preview',
    label: 'Image preview',
    chrome: 'content',
    lowTier: 'content', // default 'block'
    defaultSize: { width: 320, height: 220 },
    inputs: [],
    outputs: [],
  },
]);
```

| Value | Behavior |
|---|---|
| `'block'` (default) | low tier renders the placeholder block with zero children — 1.34.0 behavior |
| `'content'` | only valid for `chrome: 'content'`; the low tier mounts the registered content component and passes `lod: 'low'` |

The low-tier content component receives the **full node box** as `width`/`height` (there is no title bar in the low tier), not the title-bar-subtracted content area. `lowTier: 'content'` on a default-chrome type is ignored (treated as `'block'`); an unregistered content component also stays a block. Culling membership, `selectionFull`, and host `fullIds` still promote nodes to full exactly as before. The option is registry data only: it never enters the graph, undo, serialization, or `semanticHash`.

## Lift peek (detail card)

At overview zoom a node is only tens of pixels wide, so even selecting it back to full does not make its content image readable. **Lift peek** enlarges a **content-chrome node of the current container** into a screen-centered detail card (title bar + full content area) while the base map keeps its current tier. **Opt-in** - without `lift` the DOM is byte-for-byte today's and no `data-fl-lift*` appears.

```svelte
<CanvasView {controller} readOnly lift />                          <!-- default cap 560×420 -->
<CanvasView {controller} lift={{ maxSize: { width: 720, height: 520 }, margin: 32 }} />
```

| Option | Default | Meaning |
|---|---|---|
| `lift` | omitted / `false` | Off: no card/backdrop, built-in gestures do not trigger (`controller.lift(id)` still changes state but renders no DOM) |
| `maxSize` | `{ width: 560, height: 420 }` | Card **cap** (includes the 32px title bar); non-finite / `<= 0` per dimension falls back to the default |
| `margin` | `24` | Minimum gap to the canvas edge (screen px); non-finite falls back, negatives clamp to 0 |

### Triggers

**Selection is not opening.** Built-in gestures only work on a **read-only canvas** (`controller.isReadOnly()`) with `lift` enabled:

| Gesture | Behavior |
|---|---|
| Double-click a content-chrome node / Enter (`fl:activate-selection`) | Opens the card; host `onNodeDoubleClick` returning `true` (consumed) suppresses it |
| Double-click/Enter on a default-chrome node | Unchanged (editable = in-place rename, read-only = no action) - **never** opens a card |
| Double-click/Enter a subgraph placeholder | Still navigates |
| Single click / Tab / box select / Ctrl multi-select / programmatic selection | **Never** opens |
| Editable canvas double-click | Not hijacked; lift only via `controller.lift(id)` (host context menu/toolbar) |
| Touch | Browser `dblclick` only (double tap); no long-press |

Neither the built-in trigger nor `lift(id)` changes the selection. Reserved nodes (placeholders/proxies) are ignored.

### API (controller sidecar)

```ts
controller.lift(nodeId): Promise<AnimationResult> // the opening run's finished; never rejects
controller.closeLift(): void                       // closes state immediately; 160ms exit is not awaited
controller.getLiftedId(): string | undefined       // undefined as soon as closing starts
```

- Sidecar discipline: `liftedId` never enters graph data / undo / snapshots / serialization / `semanticHash` / `getState()` / `toUiFormat` / clipboard; `applyExternal` does not wipe it (only a missing node or container switch clears it).
- Notifications go through `controller.subscribe`: exactly once on open / close / switch / invalidation, never for the same value.
- Results: open `completed:true`; `closeLift()` mid-flight `aborted`; same-channel replacement `superseded`; view unmount `disposed`; off/reduced-motion/no driver/no lift view face `instant`; invalid lift (unknown id / non-content chrome / not in the current container / reserved) `{ completed:false, reason:'noop' }` with **zero state change and zero notification**.
- While open, `lift(id2)` switches content instantly (no second FLIP); re-activating the same node is a no-op (returns the in-flight promise, else instant).

### Geometry

The content aspect comes from the content-chrome `nodeSize` minus the 24px node header; the card fits that ratio into the cap and the viewport:

```
availW = min(maxSize.width,  viewW − 2×margin)
availH = min(maxSize.height, viewH − 2×margin)
contentH = min(availH − 32, availW / aspect)
contentW = contentH × aspect
cardW = contentW, cardH = contentH + 32     // centered in the viewport
```

| Content aspect | Card | Content area |
|---|---|---|
| 16:9 | 560×347 | 560×315 |
| 3:4 | 291×420 | 291×388 |
| 21:9 | 560×272 | 560×240 |
| 1:1 | 388×420 | 388×388 |

Pure graph-size math (`graphToScreen` + `nodeSize` + the published `viewSize`) - no `getBoundingClientRect`. An unpublished / 0×0 `viewSize` fails open (tiny viewport keeps the title bar, content may compress to 0). Window resize re-centers/re-clamps without closing or replaying; node-size changes (content-chrome explicit width/height via `applyExternal`) recompute geometry and update content props; `LiftOptions` changes recompute immediately; `animation.lift` changes affect only the next run.

### Animation (the `animation.lift` group)

| Field | Default | Meaning |
|---|---|---|
| `shape` | `'flip'` | `'flip'` maps the card edge-by-edge to the node's screen rect (non-uniform, `transform-origin:0 0`); `'grow'` grows uniformly from the node center (`opacity 0.35→1`); `'center'` fades in at the screen center from `fromScale` |
| `duration` | `640` | Opening duration (ms) |
| `easing` | `'spring'` | 05 `ANIM_EASING.spring` |
| `exitDuration` | `160` | Exit fade (ms), not part of the opening promise |
| `fromScale` | `0.94` | `'center'` only |

The FLIP start is the node's whole-block screen rect (including a low-tier block); if the node is fully outside the viewport its center is clamped into the viewport (no flying in from off screen). `mode:'none'` / reduced motion under `'system'` / zero duration / no driver -> terminal state directly, and **no exit animation**. Data updates and programmatic camera changes do not interrupt the opening run.

### Close contract

| Event | Behavior |
|---|---|
| Esc | Closes, keeps selection, focus returns to the canvas root; a second Esc clears the selection |
| Backdrop pointerdown/click | Closes, keeps selection; the event is swallowed (no selection/drag through) |
| Backdrop wheel/drag | Closes and swallows that gesture (no zoom/pan) |
| Card content gestures | Belong to the host content component; the card root isolates seven events and never closes |
| Selection change (Tab/programmatic/subgraph nav) | Closes |
| Node data/size updates, `setViewport`/`animate`/`fitView` | **Do not** close |
| Node deletion / container switch / undo removal | **Instant** close (no exit), sidecar cleared, focus returned |
| Viewport resize | Does not close; re-centers/re-clamps |
| readOnly flip | Card stays; content `readOnly` follows; built-in trigger follows the posture |
| View unmount | Opening run `disposed`; controller sidecar retained |

No pinning, no multi-card, no drag/resize, no z-order management; one preview at a time.

### Layer and visuals

The card and backdrop live inside `.fl-canvas` but outside `.fl-world` (screen-space, unaffected by zoom/pan). The card ships a neutral skin: `--fl-lift-bg` / `--fl-lift-border` / `--fl-lift-radius` / `--fl-lift-shadow` (defaults tied to `--fl-panel-*` and neutral values), `--fl-lift-z` (20) / `--fl-lift-backdrop-z` (19). **The library does not dim/blur/perspective the base map** - "3D depth" means backdrop dim/blur plus a big card shadow, all host CSS:

```css
/* Host stylesheet: dim + blur the backdrop; the card already carries a large shadow */
.fl-canvas[data-fl-lift-active] [data-fl-lift-backdrop] {
  background: rgb(15 23 42 / 32%);
  backdrop-filter: blur(3px);
}
```

Card structure = 32px title bar (category band + `displayNodeTitle` + type label) + content area; **no** port rows/widget rows/chevron/badge/progress bar. The content area has no padding and the host content component fills it.

Public hooks: card root `data-fl-lift` / `data-fl-lift-node` / `data-fl-lift-type` / `data-fl-satellite`; title bar `data-fl-lift-head`; content area `data-fl-lift-content`; backdrop `data-fl-lift-backdrop`; canvas root `data-fl-lift-active="true"` (covers the exit window).

### Accessibility and seams

- Card root `role="dialog"` / `aria-modal="true"` / `aria-labelledby="<liftPrefix>-title"` / `tabindex="-1"` / `id="<liftPrefix>-card"`; backdrop `aria-hidden="true"`. `liftPrefix` is a random prefix independent of the node-id prefix (`fl-lift-...`) - a node literally named `lift` never collides with the card id. The card is not a node: no `role="group"`, no node `aria-label`, no `aria-activedescendant` change.
- On open, focus moves to the first focusable element inside the card (or the card root); Tab/Shift+Tab cycle inside; Esc returns focus to the canvas root. Other keys stop at the card root - canvas commands (Delete/undo/...) never fire while the dialog is open. Focusables inside host content are the content component's responsibility; shadow DOM is not collected; content must not use graph ids as DOM ids.
- The content component **mounts a second time**: props = `{ id, typeId, data, selected, width, height, lod:'full', readOnly }`, keyed by `liftedId` (old unmounts, new mounts), 1:1 with open/close (still mounted during the exit window); an unregistered content component = empty content area, the card still opens.
- focus/dim never lands on the card; culling excludes the card, does not pin the lifted node, and `data-fl-mounted-*` excludes card/content; export/serialization/toUiFormat/undo never include the card.
- LOD: the base node keeps its current tier; the lifted node is **exempt from "selection -> full"** (`full = selected && selectionFull !== false && id !== liftedId || titleEdit || fullIds`); the card is always `lod:'full'`. Observation windows typically pass `lod={{ selectionFull: false }}`: selection keeps only its visual, the base stays low, and after closing the selection remains with the base still low.
- **Boundaries**: no pinning/multi-card/drag-resize card, no base-map miniature/perspective, no fourth shape, no generic keyframe engine, no built-in double-click lift on editable canvases, no default-chrome clone card, no top-right close button, no touch long-press, no automatic camera flight. With multiple views sharing one controller the 05 single-slot conventions apply.

## Satellite components

**Properties panel `PropertiesPanel`**: a shell-free satellite (bring your own panel container). With exactly one node selected it renders parameter controls from the registry's widget declarations; edits write data with exactly one snapshot; unregistered types / widget-less nodes fall back to read-only JSON display.

**Minimap `Minimap`**: thumbnail navigation (node rectangles + center-lines + a viewport rectangle in motion; the projection domain = content ∪ visible area, always same-frame). Click = jump, drag = follow (the camera never enters undo). No shell, no positioning (host overlay); colors via `--fl-minimap*` tokens; the switch is mount/unmount. Zero wiring: without `viewportSize` it reads the `controller.viewSize` side-channel cache (CanvasView measures its own container on mount, follows resizes via ResizeObserver). 1.35.0 adds `renderMode: 'canvas' | 'svg'` (default `'canvas'`, a single bitmap with automatic SVG fallback) and `stats` (hover type counts); see [Rendering at scale](#rendering-at-scale-minimap-edge-layer-low-tier-content):

```svelte
<Minimap {controller} /> <!-- self-measuring by default: zero wiring -->
<Minimap {controller} viewportSize={() => ({ width: canvasEl.clientWidth, height: canvasEl.clientHeight })} />
<!-- The explicit reader always overrides, for unconventional assemblies (self-managed canvas
     container measurement); the reader must really read the canvas element — a constant
     makes the viewport rectangle permanently wrong -->
```

**Selection toolbox `SelectionToolbox`**: appears when the selection is non-empty, hides during gestures; anchored above the selection's bounding box, recomputed live with the camera. Buttons = six align axes + two distribute axes (absent operations hidden: align ≥2 nodes, distribute ≥3) + group/ungroup + delete (same source as keybindings via executeCommand). The coordinate domain is the canvas container's top-left origin; mount it inside an overlay container sharing the canvas geometry.

**Gap handles `GapHandles`**: with ≥2 ordinary nodes selected, shows draggable handles in the gaps between adjacent nodes; drag a segment to change that gap and push later nodes, double-click to equalize the axis. Preview frames take no snapshots; release commits one. No selection change, no snapping, groups/subgraphs excluded. See [Gap handles](#gap-handles).

**History timeline `HistoryTimeline`**: newest-first list of `controller.getHistory()` rows with the current row highlighted; click a row to jump. `undoRedo` adds optional undo/redo buttons and `labels` overrides the default Chinese text (the row formatter is a whole function). See [History timeline](#history-timeline).

**Zoom control `ZoomControl`**: Fit, preset scales (default 35% / 50% / 100%), zoom in/out, and a lock toggle. Every button shares the controller's clamp and anchor math with the wheel and keyboard; `labels` overrides aria text and `onViewportChange` lets the host persist the camera (the library never writes `localStorage`). See [Zoom control and lock](#zoom-control-and-lock).

**Context menu `ContextMenu`**: items are fully host-injected, zero library presets. The optional `CanvasView` prop `contextMenuItems` (a getItems callback as the main form + a static array sugar); not injecting opts the whole feature out (the native menu stays). Behavior: right-click selection change follows Windows rules (hitting inside the selection keeps it; hitting outside replaces; empty canvas et al. leave the selection alone; ctrl+right-click merges in); no popup during gestures; the SelectionToolbox yields while the menu is open; Esc closes only the menu. Item shape `{ label, shortcut?, disabled?, items?(recursive submenu), run? }`, null = separator:

```js
mount(CanvasView, {
  target: el,
  props: {
    controller,
    contextMenuItems: (context) =>
      context.kind === 'node'
        ? [{ label: 'Start', run: () => dispatch(context.nodeId) }, null, { label: 'Delete', disabled: true }]
        : [{ label: 'Auto layout', shortcut: 'L', run: () => controller.autoLayout() }],
  },
});
```

Headless equivalent: `controller.dispatchInput({ type: 'contextmenu', x, y, modifiers: [] })`; `getContextMenuState()` reads the open state, `closeContextMenu()` closes it.

**Title editing**: double-click a node title to rename in place (Enter/blur commits, Escape cancels, one snapshot; wired inside CanvasView). Custom titles live in the node data reserved key `fl:title` (display-name fallback chain = custom > registry label > typeId) and travel with the clipboard; hovering a node shows a tooltip (display name + typeId).

## External data sources and AI agent integration

A canvas mirroring an external source of truth (file / database / polling / event stream / AI agent output) is a first-class flowloom scenario.

**Silent external ingestion**: external writes go through `controller.applyExternal(changes)` (changeset · primitive) or `controller.applyExternalGraph(graph)` (whole graph · sugar; alias `applyGraph`). External changes are not user actions: **always zero snapshots, never occupying history slots** — but the gate first re-anchors the snapshot stacks (every history cell in both undo/redo piles gets the same change re-applied), so external changes always survive undo/redo, and undo strictly rolls back user operations only. Choose the gate by source completeness: state sources (perceive changes by re-reading everything) take the whole-graph gate; stream sources (naturally incremental) take the changeset gate; throttling lives at the gate (the host coalesces into one call; one call notifies at most once):

```js
// State source (poll, re-read everything) — "not on the ledger = deleted":
// sets you don't mirror must be passed explicitly as []:
controller.applyGraph({
  nodes: [
    { id: 'T-101', typeId: 'ticket', data: { title: 'Fix login', state: 'done' } },
    { id: 'T-102', typeId: 'ticket', data: { title: 'Follow-up' } },
  ],
  edges: [{ id: 'e1', from: { nodeId: 'T-101', portId: 'out' }, to: { nodeId: 'T-102', portId: 'in' } }],
  groups: [],
});

// Stream source (event increments) — the host coalesces into one envelope per delivery:
controller.applyExternal({
  nodes: {
    upsert: [{ id: 'T-103', typeId: 'ticket', near: 'T-102', data: { title: 'Follow-up' } }],
    remove: ['T-101'],
  },
});
```

Field policy (externals write semantics, not craft): node data is replaced wholesale (defaulting to `{}`; canvas hand-edits being overwritten by the next sync is exactly mirror semantics); typeId/x/y/collapse are never written on existing nodes (re-typing = remove+add, two envelopes); **width/height are writable only for content-chrome types** (rich-node geometry belongs to the host; a default-chrome node carrying width/height throws a teaching error on the strict path and skips the size while still applying data on the resilient path — see [Rich content nodes](#rich-content-nodes)); edges are connectable-writable, waypoint-not; group membership lists are writable, box geometry automatic. New-node placement takes a four-step ladder: ① x/y in the envelope are used as-is → ② the `below` hint (anchor bottom + 80, left-aligned, `x` overridable by the host; overlap allowed, no auto-connect) → ③ the `near` hint (one step right of the anchor, vertically centered, stepping +x when occupied; centering and overlap checks use the incoming node's size) → ④ deterministic default (one step right of the content bounding box, vertically centered; origin on an empty graph; the same state and envelope always replay to the same spot). Three-state preservation: the camera doesn't move; the selection prunes; an in-flight drag colliding with ingestion is harmlessly wasted. The domain is the root container; malformed envelopes throw loudly naming the field, with zero side effects.

State and structure, two seams: state goes through the `nodeStates` prop (live, zero pollution); structure goes through this gate — split one source-of-truth dataset into two envelopes.

**Structural locks** (`nodeLocks`): "the future can be rearranged; the past is untouchable" — a locked node's structural half (existence + edge connections) is frozen, while the layout half (move / box-drag / group / collapse) stays free. The lockset is a host-side declaration: never in node.data/undo/semanticHash, never flushed by applyExternal, effective immediately on swap (props form and `setNodeLocks()` are equivalent dual entries):

```js
// Predicate form: policy-derived — locks never persist, derived from host data fields
// (done means locked; no second roster to maintain)
mount(CanvasView, { target, props: { controller, nodeLocks: { predicate: (n) => n.data.status === 'done' } } });
// Id-set sugar: a state snapshot — the lock list comes from established facts elsewhere
// (both Set and array accepted)
controller.setNodeLocks({ ids: ['t27', 't31'] });
// Both forms supplied = union; remove with controller.setNodeLocks(undefined)
```

What locks lock: locked nodes can't be deleted or wired/unwired; edges on them are frozen whole; Delete on a mixed selection filters (deleting only the editable part); copy is allowed, cut = host-composed copy + Delete; paste products always carry fresh ids (the id-set form never locks them; the predicate form derives naturally from cloned data); subgraph conversion containing a locked node is a whole-envelope no-op; the auto-connect of drag-to-empty respects the lockset. Dual to external ingestion: locks intercept user gestures and canvas commands on the canvas; the external gates don't check them (the source of truth freely mutates locked nodes), and the host's direct imperative APIs don't either. A fully read-only canvas is **not** an always-true predicate — locks only freeze the structural half while still allowing move/rename/collapse/group/layout, so the coverage doesn't match; see the [read-only posture](#read-only-posture) section (`setReadOnly`).

**Host reactive wiring**: host UIs (sidebars/inspectors) following "the current selection" use the read-only store `createSelectionStore(controller)` (a `svelte/store` readable in a plain `.ts` module), consumed directly as `$selection`:

```js
import { createSelectionStore } from 'flowloom/svelte';

const selection = createSelectionStore(controller); // value = array of selected node objects (graph order)
// In Svelte host templates use $selection directly (subscribe/unsubscribe automatic);
// non-reactive contexts: controller.getSelectedNodes() in one step
```

Contract: the subscription source is controller.subscribe — no second source of truth (the store is a projection, not a copy); element-level emission debouncing (immutable value semantics: an unchanged node keeps its reference; viewport pans and graph changes not involving the selection emit nothing); read-only discipline = `subscribe` only. Sharing the same controller with PropertiesPanel: panel edits commit one snapshot, the sidebar sees the new data through the store simultaneously; deleting the selected node prunes the selection and emits the new value without dangling.

**Teachable errors**: public-gate throw messages carry three elements (cause + legal options + recovery verb) — runtime documentation written for agents. Feeding a wrong shape (e.g. pouring a `getState()` product straight back into the whole-graph gate) yields an error naming the field and the way out, not a silent no-op. Known graph-state keys (subgraphs/selection/version/semantic/layout/viewport) get targeted hints (suspected graph-state shape → strip machine fields via projection / pass unmirrored sets explicitly as [] / switch incremental sources to the changeset gate).

## Read-only posture

Read-only posture (`readOnly` / `controller.setReadOnly()`) keeps viewing and navigation and blocks every user-initiated graph write. The source of truth lives on the controller (a sidecar: never in graph data/undo/semanticHash/UI format/export, never snapshotted, never flushed by applyExternal, never persisted — a host preference stays host-owned). Two entries share the slot: the `CanvasView` `readOnly` prop is the declarative binding (undefined = take no position, don't touch the slot; true/false = bind it on mount/change, reset false on unmount or back to undefined); use `controller.setReadOnly(bool)` / `controller.isReadOnly()` for runtime control and self-checks — **do not mix the two**.

```js
mount(CanvasView, { target, props: { controller, readOnly: true } }); // declarative
controller.setReadOnly(true); // runtime toggle (same value = no notify; a flip notifies exactly once)
```

- **Kept**: click / Ctrl·Shift additive select (nodes and edges), box select, wheel and command zoom, space/middle-button pan, context menu (host items stay open; the library ships zero built-ins and doesn't filter), hover tooltip / adjacent-edge highlight / aria / Tab traversal / Enter activation / subscription notifications, double-click or Enter into a subgraph, copy, export, navigation.
- **Locked**: node and group-frame drags, Alt+drag duplicate, link create/reconnect drags, edge drag-insertion (a plain edge click still selects — selecting is viewing) / reroute-dot drags (swallowed with no action, selection untouched), Delete, double-click/Enter rename (the host `onNodeDoubleClick` hook still fires), double-click empty search, drag-drop placement, the collapse chevron (not rendered), group collapse/expand buttons and group resize handles, the hover cut tool, built-in edit commands (undo/redo/paste/duplicate/delete-selection/group-toggle/convert-subgraph/auto-layout/nudge×8 blocked by id and returning false — `setRunner` overrides are blocked too), SelectionToolbox (hidden whole), built-in five widget kinds (disabled, values visible, node height unchanged), custom widgets/content components receive the additive `readOnly` prop and own their read-only face.
- **Programmatic writes always pass**: `applyExternal`/`applyExternalGraph`/`applyGraph`/`addNode`/`removeNode`/`addEdge`/`moveNode`/`setNodeData`/`toggleNodeCollapsed`/`toggleGroupCollapsed`/`resizeGroup`/`setEdgeData`/`removeEdge`/`duplicateSelection`/`connectSelectionTo`/`placeNode(Connected)`/`paste`/`undo`/`redo`/layout/subgraph conversion/`setNodeLocks`/viewport/navigation all keep working — read-only only guarantees the library's own UI doesn't write; host code calling write APIs is the host's hand (same discipline as locks).
- **A flip takes effect and settles immediately**: an in-flight drag or reroute settles as if released (the displacement already written lands exactly one snapshot; a newly inserted reroute point is kept), a link gesture aborts (zero writes, zero snapshots), a box-select cancels (selection unchanged), the context menu closes; the search panel / title editor (no commit) close with the notification in the rendering layer. The selection survives the flip; flipping back to false only re-enables entries.
- **Visuals**: the canvas root only carries `data-fl-read-only="true"` (present only when true) — zero built-in CSS / `--fl-*` variables; dimming and cursor are the host's call; no `aria-readonly`. Read-only and `nodeLocks` are two independent sidecars (no priority, no coupling): read-only blocks the user's hand, locks block node existence + connections.

## Persistence

The UI format (semantic + layout + viewport as one) is the only persistence shape; storage is host-owned (the library binds no medium):

```js
import { fromUiFormat } from 'flowloom/kernel';

// Save: project the whole thing on every change (one key, one JSON)
controller.subscribe(() => localStorage.setItem(KEY, JSON.stringify(controller.toUiFormat())));
// Load (reopen assembly):
const ui = JSON.parse(localStorage.getItem(KEY));
const canvas = createCanvasController({
  registry,
  initialGraph: fromUiFormat(ui),
  initialViewport: ui.viewport,
});
// Bad archives don't explode: fromUiFormat throws fail-loud on unknown versions;
// the host catches and starts a fresh graph
```

`semanticHash(ui)` never changes with layout/viewport adjustments — revision detection is immune to dragging and zooming (mechanically locked by tests).

## PNG·SVG export

Export the whole graph as a self-contained SVG string / PNG Blob (reports/archival/document embedding). Data-exit facade methods (zero snapshots, zero notifications):

```js
const svg = controller.exportSVG(); // self-contained SVG string (fully headless — pure string assembly)
const png = await controller.exportPNG({ pixelRatio: 2 }); // image/png Blob (needs a DOM rasterization environment)
// options: { theme?: 'light' | 'dark', background?: string | 'transparent', pixelRatio?: number (PNG-only, default 1) }
```

Self-containment: color values are literalized (both theme sheets ship with the library; category tint bands pre-mixed into rgba literals); fonts declare `system-ui`/`ui-monospace` inline without embedding font files. The domain is uniquely the whole graph (nodes ∪ group boxes ∪ edge waypoints + margin); zero filtering (to export a subgraph: build it first, then export). The theme default comes from the `controller.exportEnv` side-channel slot (CanvasView reads `data-fl-theme`/`prefers-color-scheme` on mount and mirrors the publication — state tinting is WYSIWYG); exporting both themes = two calls passing `theme`.

Fidelity (WYSIWYG chrome follows, interaction state doesn't): followed = category tint bands / the four state conventions (`status` keys `todo`/`running`/`done`/`error` band colors, `vars.progress` progress bar) / the lock glyph (🔒) / collapse shape / the four edge shapes / node title + widget value text (built-ins formatted by kind; custom kinds degrade to short value-JSON text); not carried = selection highlights / box selection / hover / drag previews / waypoint edit states (a clean archive, not an interaction snapshot). `exportPNG` throws fail-loud in headless environments; `exportSVG` works fully headless.

Delivery = returned products, no download triggered (downloading is host UX, one line of wiring):

```js
const blob = await controller.exportPNG({ theme: 'dark' });
const a = document.createElement('a');
a.href = URL.createObjectURL(blob);
a.download = 'canvas.png'; // SVG side: a.href = 'data:image/svg+xml,' + encodeURIComponent(svg)
a.click();
URL.revokeObjectURL(a.href);
```

Boundaries: the type-color families `--fl-port-*`/`--fl-link-*` (host CSS open set) export as neutral colors (host-custom colors don't enter exports); cross-over bridge arcs don't export (a pure stylistic device); the four state bands are export-side fixed colors (no host CSS to carry); text overflow clips at the node rectangle; `background` must be a legal CSS color; the theme slot is read at publication time (passing `theme` explicitly always works); in-viewport clipping / selection filtering / JPEG are out of the library.

## TS type narrowing

A pure type-level public API (generic parameters fully erased, zero runtime change; the default is the existing wide shape — existing code needs nothing). The host declares a "typeId → data shape" map; `FlowloomNode<AppData>` distributes it into a discriminated union — at `node.typeId === 'phase'`, TypeScript narrows data to PhaseData:

```ts
import { createNodeRegistry, type FlowloomNode } from 'flowloom/kernel';
import { createCanvasController, createSelectionStore } from 'flowloom/svelte';

type PhaseData = { title: string; done: boolean }; // type aliases recommended for data shapes (see boundary below)
type ImageData = { path: string; scale: number };
type AppData = { phase: PhaseData; image: ImageData };
type AppNode = FlowloomNode<AppData>; // = CanvasNode<PhaseData,'phase'> | CanvasNode<ImageData,'image'>

const registry = createNodeRegistry<AppData>([
  // Registry drift lock: typeIds are compile-time constrained to the map keys ('bogus' errors)
  { typeId: 'phase', label: 'Phase', inputs: [], outputs: [{ portId: 'out', label: 'Out' }] },
  { typeId: 'image', label: 'Image', inputs: [{ portId: 'in', label: 'In' }], outputs: [] },
]);
const controller = createCanvasController<AppNode>({ registry }); // generic slot (default = wide shape, zero change)

for (const node of controller.getSelectedNodes()) {
  if (node.typeId === 'phase') console.log(node.data.title); // data narrowed: title is string
}
const selection = createSelectionStore(controller); // TNode inferred from the controller — the value stream is AppNode[]
```

Narrowing lands on five read/placement methods: `getSelectedNodes(): TNode[]`, `placeNode(typeId: TNode['typeId'], …): TNode`, `placeNodeConnected(…)`, `addNode(node: TNode)`, `setNodeData(id, patch: Partial<TNode['data']>)` (out-of-registry keys / wrong-typed values rejected at compile time). Registry-first hosts lock the reverse direction with satisfies:

```ts
import type { NodeTypeDef } from 'flowloom/kernel';

const defs = [
  { typeId: 'phase', label: 'Phase', inputs: [], outputs: [] },
  { typeId: 'image', label: 'Image', inputs: [], outputs: [] },
] satisfies readonly (NodeTypeDef & { typeId: keyof AppData })[]; // 'bogus' errors here
```

Boundaries (recorded as-is): `getState()`/`toUiFormat()` stay wide (graph-state/serialization never cascades generics); callback properties (`onNodeDoubleClick` etc.) stay wide `CanvasNode` (assert `node as AppNode` inside before discriminating); TNode is a host assertion, not a runtime check — without a registry `initialData`, placed data is always `{}`; declare an `initialData` factory or make the map's shapes fully optional. Prefer type aliases for data shapes (interfaces lack implicit index signatures and get blocked at "narrow controller to wide consumer" Record boundaries — a known TS behavior).

## Headless kernel

The kernel is pure TypeScript with zero DOM dependencies: the full interaction logic runs in Node (the tests do exactly this).

```js
controller.dispatchInput({ type: 'wheel', x: 120, y: 60, deltaY: -100, modifiers: [] }); // pointer-anchored zoom
controller.fitView(width, height); // fit the whole graph (with margin); the viewport never enters undo
import { hitTestNode, hitTestPort, screenToGraph } from 'flowloom/kernel'; // geometry/hit pure functions
```

## API reference

The full public surface of controller and CanvasView props (verified against the code — don't guess names from memory: in JS a missing method is a bare TypeError no error machinery can intercept before the call). TS signatures live in `controller-types.ts` and [TS type narrowing](#ts-type-narrowing).

**Controller properties** (4 read-only + 2 settable hooks):

| Property | Meaning |
|---|---|
| `registry` | the node registry (constructor-injected) |
| `commands` | command registry face: built-ins + bind/unbind/executeCommand/bindings + conditions (setCondition/isConditionEnabled) |
| `viewSize` | view-size side-channel slot (published by CanvasView on mount) |
| `exportEnv` | export-environment side-channel slot (theme + state bags) |
| `onLinkEmptyDrop` | link-dragged-to-empty hook (settable) |
| `onNodeDoubleClick` | node-double-click diversion hook (settable; returning false falls back to built-in rename) |

**Controller methods** (grouped by topic):

| Topic | Methods |
|---|---|
| Read state | `getState()` / `getViewport()` / `getViewportMachineState()` / `getSelectionState()` / `getSelectedNodes()` / `getSelectedEdges()` / `getLinkState()` / `getRerouteState()` / `getContextMenuState()` / `getNavPath()` / `getBreadcrumb()` / `canUndo()` `canRedo()` / `toUiFormat()` |
| Subscribe | `subscribe(listener) → unsubscribe fn` |
| Graph writes (exactly one snapshot) | `addNode(node)` / `removeNode(id)` / `addEdge(edge)` / `moveNode(id,x,y)` / `setNodeData(id,patch)` / `setEdgeData(edgeId,patch)` / `toggleNodeCollapsed(id)` / `removeEdge(edgeId)` / `duplicateSelection(offset?)` / `connectSelectionTo(target)` |
| Selection (interaction state, zero graph writes) | `selectEdge(edgeId,{additive?})` / `clearEdgeSelection()` |
| Batch position preview | `previewNodePositions(positions)` (zero snapshots) / `commitNodePositions()` (one snapshot when a preview moved something) |
| Placement | `placeNode(typeId,x,y)` / `placeNodeConnected(typeId,x,y,origin)` (seeded when registry `initialData` is present) |
| External ingestion (always zero snapshots) | `applyExternal(changes)` changeset primary name / `applyExternalGraph(graph)` whole-graph primary name / `applyGraph(graph)` whole-graph alias (≡applyExternalGraph); both gates accept an `{ animate }` overload returning the entry promise |
| Animation | `animate(plan, opts?) → Promise<AnimationResult>` (camera flight); `viewportLimits` (read-only viewport limits); `animationDriver` (renderer driver seam, hosts normally need not touch it) |
| Lift peek | `lift(nodeId) → Promise<AnimationResult>` / `closeLift()` / `getLiftedId()` (sidecar; zero snapshots/serialization) |
| Clipboard | `copySelection()` / `paste(text?)` |
| Groups & layout | `toggleGroupSelection()` / `toggleGroupCollapsed(groupId)` / `resizeGroup(groupId,bounds)` / `fitGroupsToContents()` / `alignSelection(axis)` / `distributeSelection(axis)` / `autoLayout(options?)` / `autoLayoutSelection(options?)` / `stackNodes(ids, options?)` |
| Subgraphs | `convertSelectionToSubgraph()` / `enterSubgraph(id,fitSize?)` / `exitSubgraph(fitSize?)` / `navigateTo(path,fitSize?)` / `navigateBack()` |
| Viewport (never in undo) | `setViewport(viewport)` / `fitView(width,height,margin?)` (locked zoom: center only) / `setZoom(scale,{anchor?})` / `zoomBy(factor)` / `setZoomLocked(bool)` / `isZoomLocked()` - zoom clamps and anchors through kernel `zoomTo`; lock only blocks zoom |
| Input | `dispatchInput(event)` (normalized event, direct feed for headless) |
| Internal seam (not host config surface) | `setInputPointer` / `getInputPointer` / `getContextHitAt` / `getSnapGuides` / `snapArena` / `setSnapOptions` / `setSnapGuides` / `isEdgeLocked` - rendering-layer internals (animationDriver precedent); hosts configure snapping via `CanvasView.snap` and pointer input via `CanvasView.input` |
| Side declarations (zero snapshots, zero notifications) | `setNodeLocks(locks?)` / `setConnectionRules(rules?)` / `setEdgeShape(shape?)` |
| Read-only posture | `setReadOnly(bool)` / `isReadOnly()` (a flip notifies exactly once; same value no notify) |
| History | `getHistory()` / `jumpToHistory(index)` / `undo()` / `redo()` |
| Context menu | `closeContextMenu()` |
| Export | `exportSVG(options?) → string` / `exportPNG(options?) → Promise<Blob>` |

**CanvasView props** (`controller` required, all others optional):

| Prop | Meaning |
|---|---|
| `controller` | a controller instance (one per canvas) |
| `widgetComponents` | custom widget registration slot |
| `nodeComponents` | rich content component registration slot (typeId → component; see [Rich content nodes](#rich-content-nodes)) |
| `contextMenuItems` | context menu items injection (not injected = opt-out, native menu) |
| `nodeStates` | node state bags |
| `nodeLocks` | structural lockset |
| `connectionRules` | connection validation ruleset |
| `edgeShape` | edge-shape global default |
| `edgeJump` | cross-over bridge switch |
| `labels` | library-produced aria-label overrides |
| `focus` | focus/dim set (`FocusSet` attribute hooks, pure presentation; absent = off) |
| `readOnly` | read-only posture (undefined = don't touch the slot; true/false = declarative binding, reset false on unmount) |
| `input` | input configuration (`keyboard.tabTraversal` + `pointer.emptyDrag` / `pointer.boxModifier`; undefined = don't touch the slot, changes write through, unmount/back-to-undefined restores the pre-mount value) |
| `animation` | animation config (plain data / serializable / versioned; omitted = the full 06 defaults; turn off with `mode:'none'`) |
| `cull` | viewport culling (omitted = off; `true` = defaults; object form: `overscanPx` keep-ring in screen px + `pinnedIds` host-resident ids) |
| `lod` | zoom-tier LOD (omitted / `false` = off; `true` = three-tier defaults; object form: `lowBelowScale` / `midBelowScale` (`false` = two tiers) / `fullIds` / `selectionFull`; node types may declare `lowTier:'content'` to keep a host component mounted at low fidelity) |
| `lift` | lift peek (omitted / `false` = off; `true` = default cap; object form: `maxSize` / `margin` - read-only double-click/Enter opens a content detail card) |
| `snap` | drag snapping and guides (omitted / `false` = off; `true` = defaults; object form: `thresholdPx` / `align` / `equalSpacing` / `multiSelect` / `resize` / `guides`) |
| `edgeTools` | hover cut tool (omitted / `false` = off; `true` = hover ~400ms to reveal a midpoint cut button) |
| `edgeHidden` | hide all edge visuals while keeping graph/connections/export (omitted / `false` = off; entering `true` clears edge selection) |
| `edgeComponent` | single custom edge-content slot (`{ edge, selected, hovered, scale }`; SVG content after the path/arrow; never exported) |
| `edgeLayer` | `'svg'` (default) / `'canvas'` / `'auto'` edge-track rendering layer |
| `background` | dots / grid / cross background (`variant` required, `gap` default 24 screen px, `size`) |
| `overlay` | world-coordinate `Snippet` above nodes, below satellites |
| `overlayInteractive` | overlay pointer events (default `false` = `pointer-events:none`; `true` = host-managed hit testing) |
| `onBatchConnect` | batch-connect result callback (`{ graph, created, skipped }` after a selection-handle drag; zero-created gestures also report) |

### 1.35.0 public exports

New names exported from `flowloom/svelte`: components `GapHandles`, `HistoryTimeline`, `ZoomControl`; types `EdgeComponent`, `EdgeComponentProps`, `SnapOptions`, `SnapGuide`, `BackgroundOptions`, `HistoryEntry`, `HistoryTimelineLabels`, `ZoomControlLabels`, `SetZoomOptions`, `BatchConnectResult`, `BatchConnectTarget`.

New kernel pure-function families (all zero-DOM, Node-testable):

| Family | Functions / types |
|---|---|
| Snapping | `computeSnap`, `resolveSnapOptions`, `SnapOptions`, `SnapGuide`, `SnapArena`, `SNAP_DEFAULT_THRESHOLD_PX`; `bestSpacing`, `SNAP_SPACING_CROSS_TOLERANCE`, `SNAP_SPACING_MIN_GAP` |
| Group collapse / reflow | `collapseGroup`, `expandGroup`, `toggleGroupCollapse`, `collapseGroupLayout`, `GROUP_COLLAPSED_WIDTH`, `GROUP_COLLAPSED_HEIGHT`, `GROUP_REFLOW_TOLERANCE`, `collapsedMemberIds`, `withoutCollapsedMembers`, `hittableNodes`, `hittableEdges`, `shiftExpandedBounds` |
| Group resize | `resizeGroupToBounds` |
| Edge selection | `selectedEdges`, `pruneSelectedEdges`, `deleteSelectionObjects`, `deletableEdgeIds`, `selectEdgeSelection`, `hitTestSelectableEdge` |
| Edge data | `updateEdgeData` |
| History | `describeChange`, `ChangeDescriptor`, `ChangeKind`; `SnapshotStore.entries()` / `goTo(index)` |
| Duplicate | `duplicateSelection(graph, selected, { offset, alloc })` (the kernel form requires an id allocator; hosts normally use the controller method) |
| Batch connect | `connectSelectionTo(graph, sourceIds, target, env)` (the pure form takes registry/locks/rules in `env`; hosts normally use the controller method) |
| Gap layout | `distributeWithGap`, `dragGapSegment`, `gapChain`, `gapBetween`, `orderedAxisNodes`, `axisExtent` |
| Low tier | `nodeLowTier`, `NodeLowTier` |
| Viewport zoom | `zoomTo(viewport, anchor, scale, limits)` / `zoomAt(...)` (absolute/relative clamp+anchor math shared by wheel, keyboard, and the controller) |

### Consumption guides

**Execution-state tinting** (run replay / execution feedback): the `nodeStates` prop reaches the rendering layer directly; open-set keys (`^[A-Za-z0-9_-]+$`) land as `data-fl-state-{key}` attributes plus `--fl-state-{key}` inline variables on the node root — the host stylesheet colors by attribute selectors, effects via keyframes:

```svelte
<CanvasView {controller} nodeStates={states} />
```

```js
// states: Record<nodeId, { data: key-value bag, vars: key-value bag }> — live updates replace the bag object
const states = { [nodeId]: { data: { status: 'running' }, vars: { progress: 0.4 } } };
```

```css
/* Host stylesheet (file-level — do not write inside a Svelte component <style>, see the
   note at the end of this section) */
.fl-node[data-fl-state-status='running'] { border-color: var(--fl-selection); }
.fl-node[data-fl-state-status='error'] { border-color: #ef4444; }
.fl-node[data-fl-state-status='running'] .fl-node-badge { animation: fl-pulse 1.2s infinite; }
@keyframes fl-pulse { 50% { opacity: 0.35; } }
```

**The `data-fl-node` deterministic selector** (per-node-id tinting/highlighting/dual-canvas isolation): the node root always carries `data-fl-node="{id}"` (stable, mount-independent). Select nodes by id with `.fl-node[data-fl-node="n1"]`; isolate same-page dual canvases by container scope (`.canvas-a .fl-node[data-fl-node="n1"]`). Port dots also carry `data-fl-node`/`data-fl-type` (hosts hide invisible ports per type), so always scope node styling with `.fl-node`. Note the DOM `id` attribute carries a per-mount random prefix (`fl-{random6}-{nodeId}`, the a11y `aria-activedescendant` anti-collision design), and `idPrefix` is not a public prop: never use DOM ids as selectors — `data-fl-node` is the stable selection surface.

**Port hit-zone geometry** (the measured recipe for automated tests / Playwright drags): hitting is coordinate-based — the port dot is SVG (`pointer-events:none`), the port label doesn't respond; dragging the label center does nothing. Expanded-state anchor formula (kernel `portPositions` single source): input ports x = node left edge, output ports x = node right edge, y = `node.y + 24 (title bar) + i×20 (row height) + 10 (row center)` — the first row is `y+34`; hit radius 8px (screen coordinates). Collapsed ports distribute `(i+1)/(n+1)` along the collapsed strip; content-chrome ports distribute `24 + (i+1)/(n+1)×(height−24)` along the content area. Compute coordinates with the kernel pure functions, not pixel formulas: `import { portPositions, nodeSize } from 'flowloom/kernel'`, or judge hits directly with `hitTestPort`.

**subscribe teardown** (Svelte hosts, leak-proofing): subscribe inside `$effect` and return the unsubscribe function — component unmount cleans up automatically; for "current selection" following, use `createSelectionStore` (no manual teardown):

```svelte
<script>
  $effect(() => {
    const off = controller.subscribe(() => {
      /* follow graph changes (read getState etc.) */
    });
    return off; // cleanup fn = unsubscribe
  });
</script>
```

**Host integration note — a Svelte template `<style>` is a raw-text context**: CSS literals containing `</script>` or `<` make svelte-check report mispositioned errors. Dynamic styles (runtime-assembled keyframes etc.) go through DOM `createElement('style')` injection or a host global stylesheet — never string-build inside a component `<style>`.

## Local demo pages

`npm run play` starts the playground (vite, port 5199); `playground/hub.html` is the tour hub (full capability list with direct links + light/dark linkage). What each page demonstrates:

| Page | Demonstrates |
|---|---|
| `index.html` | main drill: the eight basic capabilities lit one by one |
| `hub.html` | tour hub: full capability navigation + nested three-lens deep links |
| `nested.html` | nested subgraphs: conversion / boundary proxies / breadcrumb navigation |
| `layout.html` | data-driven layout: coordinate-free declaration → auto layout + readability readouts |
| `widgets.html` | on-node widgets: three-band shape + width-policy comparison |
| `theme.html` | theme and node chrome: light/dark switching + title-band tint, three tiers |
| `contextmenu.html` | context menu: five hit paths + selection-change modes + yielding |
| `dblclick.html` | the double-click diversion hook |
| `status.html` | node state display: dual-track passthrough / structural slots / live graph, compared |
| `arrows.html` | directed arrows: screen-constant + back-edge flipping |
| `locks.html` | structural locks: predicate / id-set / unlocked, three tiers |
| `integration.html` | integration demo I: six faces on one canvas (context menu / diversion / state / ingestion / arrows / locks) |
| `selection.html` | host reactive wiring: $selection sidebar following + emission discipline |
| `custom-widget.html` | custom widgets for complex structures: register → render → edit write-back |
| `content-nodes.html` | rich content nodes: fixed-size image preview + grid view resized via applyExternal |
| `a11y.html` | the a11y keyboard face + aria readouts + Tab traversal switch + pointer pan/box modes |
| `edge-shapes.html` | the four edge shapes compared + registry per-type override |
| `edge-jump.html` | cross-over bridges: crossing arcs + switch comparison |
| `cull.html` | viewport-culling pressure page: 5000 nodes + cull switch + keep-ring slider + zoom + mounted/frame-time readouts |
| `lod.html` | zoom-tier LOD pressure page: 5000 nodes + two presets + cull/LOD switches + threshold sliders + per-tier/accessory/DOM/frame-p95/reduction/round-trip readouts |
| `connection-rules.html` | connection validation: matrix example + predicate example + readouts |
| `export.html` | PNG·SVG export: both themes + transparent background + pixelRatio |
| `dist.html` | the dist distribution face: a whole page importing via the dist entry |
| `integration2.html` | integration demo II: an approval flow, six faces on one canvas (the README screenshots) |
| `observation.html` | observation-window acceptance carrier: a fake manifest live stream with all eight capabilities on one canvas (rich content / animation / focus / read-only / culling / incremental layout / zoom tiers / lift peek) plus assertion and probe readouts |
| `ai-canvas.html` | 1.35.0 composition acceptance page (hub entry): one AI-pipeline graph combining rich content nodes, `nodeStates` progress, entry animation, focus/dim, lift, read-only, snapping, group collapse, edge data/custom labels, history timeline, minimap, zoom control, background, world overlay, 2D edge layer, and low-tier content; every capability has an on/off toggle, a readout, and a checklist item, all assets local with zero network requests |

## dist entry and source consumption

The library is not yet published to npm (`private: true`); the official private distribution channel is the prebuilt `dist` committed in-repo. The `exports` map has two faces:

- **Source four keys** `flowloom` / `flowloom/kernel` / `flowloom/svelte` / `flowloom/tokens.css` → the `./src` tree (consumed directly by this repo's playground and tests).
- **dist four sub-keys** `flowloom/dist` / `flowloom/dist/kernel` / `flowloom/dist/svelte` / `flowloom/dist/tokens.css` → the committed artifacts.

The artifacts are three single-file ESM bundles (one per entry) plus tokens.css as-is (`dist/{index,kernel,svelte}.js`): all `.svelte`/TS pre-compiled, component css `'injected'` (self-contained JS, zero CSS files), `svelte` always external (the peerDependency is host-supplied). **Why prefer dist**: the artifacts are pure browser ESM — the host build pipeline needs zero Svelte compilation knowledge; the externalized specifier means a single instance, naturally immune to "dual Svelte runtime" host pitfalls. Consumption = copy the four dist files + keep the `svelte` specifier external (or vendor-rewrite to a host-supplied path); rebuild = `npm run dist:build` (on every version bump). v1 ships no .d.ts: TS hosts use the source keys for types.

Three commonly missed host items:

1. **Container sizes are host-fed everywhere (except Minimap)**: kernel/controller is headless, zero DOM — `fitView(width, height)` for whole-graph fitting and `enterSubgraph(id, { width, height })` as the fallback without viewport memory are host-fed; Minimap self-measures when `viewportSize` isn't passed (an explicit reader always overrides — and must really read the canvas element; a constant leaves the viewport rectangle permanently wrong).
2. **tokens.css import and `data-fl-theme`**: dist path = `<flowloom>/dist/tokens.css` (source path = `src/svelte/tokens.css`) + the theme attribute on `<html>`. Pipelines without a CSS import channel (e.g. browser extensions) inject it themselves.
3. **The source fallback path — `.svelte.[tj]s` runes modules must pass the Svelte compiler**: the in-package `src/svelte/{placement,hover-tooltip,title-edit}.svelte.ts` modules use `$state` and other runes; esbuild/swc default TS transpilation leaves bare `$state` calls, which crash at runtime with `ReferenceError: $state is not defined` (component render dies; zero hint from the library — every source consumer hits this; the dist path is pre-compiled and immune). The fix is a two-track onLoad in the build pipeline: `.svelte` components go through `compile`; `.svelte.[tj]s` strips TS first, then `compileModule`:

```js
// esbuild onLoad two-track (esbuild-wasm in plugin environments; esbuild in Node builds, same API):
import fs from 'node:fs';

function svelteLoader() {
  return {
    name: 'flowloom-svelte',
    setup(build) {
      // .svelte components: compile (css:'injected' — scoped styles injected at runtime)
      build.onLoad({ filter: /\.svelte$/ }, async (args) => {
        const compiler = await import('svelte/compiler');
        const source = fs.readFileSync(args.path, 'utf8');
        const result = compiler.compile(source, { generate: 'client', dev: false, css: 'injected' });
        return { contents: result.js.code, loader: 'js' };
      });
      // runes modules .svelte.ts/.svelte.js: strip TS → compileModule (bare $state crashes at runtime)
      build.onLoad({ filter: /\.svelte\.[tj]s$/ }, async (args) => {
        const compiler = await import('svelte/compiler');
        const { transform } = await import('esbuild-wasm');
        const source = fs.readFileSync(args.path, 'utf8');
        const loader = args.path.endsWith('.ts') ? 'ts' : 'js';
        const stripped = (await transform(source, { loader, format: 'esm' })).code;
        const result = compiler.compileModule(stripped, { generate: 'client' });
        return { contents: result.js.code, loader: 'js' };
      });
    },
  };
}
// One bundle per entry (same face as exports; svelte external — the host supplies the single runtime):
// entryPoints: ['<flowloom-src>/src/index.ts', '<flowloom-src>/src/kernel/index.ts',
//               '<flowloom-src>/src/svelte/index.ts'],
// bundle: true, format: 'esm', external: ['svelte', 'svelte/*'], plugins: [svelteLoader()]
```
