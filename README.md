# NetMap.js

A JavaScript library for visualizing network topologies. Built on D3.js, NetMap.js provides network-centric abstractions for devices, links, paths, and groups with support for real-time updates, theming, and interactive features.

<p align="center">
  <img src="docs/netstudio-map-light.png" alt="An EVPN fabric drawn by NetMap.js in NetStudio: two spines, two leaves, a firewall and three servers, with interface labels and live node status" width="49%">
  <img src="docs/netstudio-map-dark.png" alt="The same fabric in the dark theme" width="49%">
</p>
<p align="center"><em>NetMap.js draws the lab maps of <a href="https://github.com/Arolo-Solutions/netstudio">NetStudio</a>, a lab manager for containerlab: device icons, interface labels, live status, light and dark themes.</em></p>

## Quick Start

```html
<!DOCTYPE html>
<html>
<head>
  <link rel="stylesheet" href="dist/netmap.css">
</head>
<body>
  <div id="topology" style="width: 100%; height: 600px;"></div>

  <script src="vendor/d3.min.js"></script>
  <script src="dist/netmap.js"></script>
  <script>
    const topo = new NetMap.NetMap({
      container: '#topology',
      theme: 'light',
      layout: 'force'
    });

    topo.load({
      devices: [
        { id: 'r1', name: 'Router-1', type: 'router', status: 'up' },
        { id: 'r2', name: 'Router-2', type: 'router', status: 'up' },
        { id: 'sw1', name: 'Switch-1', type: 'switch', status: 'up' }
      ],
      links: [
        { id: 'l1', source: { device: 'r1', interface: 'Gi0/0' }, target: { device: 'r2', interface: 'Gi0/0' }, status: 'up' },
        { id: 'l2', source: { device: 'r2', interface: 'Gi0/1' }, target: { device: 'sw1', interface: 'Et1' }, status: 'up' }
      ]
    });

    topo.on('device:click', ({ device }) => {
      console.log('Clicked:', device.name);
    });
  </script>
</body>
</html>
```

## Installation

### Script Tags

```html
<!-- Required: D3.js v7+ -->
<script src="vendor/d3.min.js"></script>

<!-- NetMap.js -->
<link rel="stylesheet" href="dist/netmap.css">
<script src="dist/netmap.js"></script>
```

### ES Modules

```javascript
import { NetMap } from './src/index.js';
```

## Configuration Options

| Option | Type | Default | Description |
|--------|------|---------|-------------|
| `container` | `string \| HTMLElement` | Required | CSS selector or DOM element for the visualization |
| `theme` | `string` | `'light'` | Color theme: `'light'` or `'dark'` |
| `layout` | `string` | `'force'` | Layout algorithm: `'force'`, `'auto'`, or `'manual'` |
| `animated` | `boolean` | `true` | Animate force layout simulation |
| `zoom` | `number` | `1` | Initial zoom level |
| `controls` | `boolean` | `true` | Show built-in control bar |
| `draggable` | `boolean` | `true` | Devices and groups can be dragged; `false` starts read-only (see `setDraggable`) |
| `interfaceLabels` | `string` | `'hover'` | Interface names at the link ends: `'hover'` (only while the pointer is on the link) or `'always'` (see `setInterfaceLabels`) |
| `controlsPosition` | `string` | `'top-left'` | Control bar position: `'top-left'`, `'top-right'`, `'bottom-left'`, `'bottom-right'` (see `setControlsPosition`) |
| `legend` | `boolean \| Object` | `true` | Legend of the link kinds, shown while a link has a `kind`: `false` never shows it, `{position, labels}` sets its corner (default `'bottom-left'`, `'bottom-right'` when the control bar is bottom-left) and the labels of the kinds (`{kind: 'Label'}`). See Link kinds |
| `annotationMinScale` | `number` | text at 9 px | Smallest scale the annotation badges are drawn at on screen, from 0 (excluded) to 1: below zoom 1 the badges follow the map down to this scale; `1` keeps them at their full size at any zoom out. By default, the scale that keeps the badge text drawn at 9 px (9/11 with the 11 px font of `netmap.css`, read from the drawn font size). See Annotation Methods |
| `autoFit` | `boolean` | `false` | Fit the map without animation once the container has a size, and again whenever it changes size (see `fitToView`) |
| `status` | `Object` | Built-in colors | Custom status color configuration |
| `metrics` | `Object` | `{}` | Metrics display configuration |
| `metricBox` | `boolean` | `false` | Show background box behind metric labels |
| `defaultMetric` | `string` | `null` | Default metric to display on links |
| `curveFactor` | `number` | `5` | Curve intensity for parallel links (0 = straight) |
| `tooltips` | `Object` | Built-in | Tooltip customization (tooltips are drawn above the control bar and the legend) |
| `contextMenu` | `Object` | `undefined` | Context menu configuration |
| `htmx` | `Object` | `undefined` | HTMX integration for server-side events |

### Layout Options

- **`force`**: Force-directed layout using D3-force. Nodes repel each other and links act as springs.
- **`auto`**: Force layout that respects existing positions. Devices with `position` are fixed; others are positioned by the simulation.
- **`manual`**: No automatic positioning. All devices must have `position` specified.

### Status Colors

```javascript
const topo = new NetMap.NetMap({
  container: '#topology',
  status: {
    up: { color: '#00cc00' },
    down: { color: '#ff0000' },
    degraded: { color: '#ff9900' },
    maintenance: { color: '#0066cc' },
    unknown: { color: '#999999' }
  }
});
```

### Metrics Configuration

```javascript
const topo = new NetMap.NetMap({
  container: '#topology',
  metrics: {
    delay: {
      threshold: 10,    // Show single value if difference < 10%
      case: 'capitalize' // 'upper', 'lower', or 'capitalize'
    },
    igp: {
      case: 'upper'
    }
  },
  metricBox: true,      // Show background box
  defaultMetric: 'igp'  // Display IGP metric by default
});
```

### Context Menu Configuration

```javascript
const topo = new NetMap.NetMap({
  container: '#topology',
  contextMenu: {
    device: [
      { type: 'title', label: 'Device Actions' },
      { id: 'details', label: 'View Details', icon: '<svg>...</svg>' },
      { id: 'ping', label: 'Ping Device' },
      { type: 'divider' },
      { id: 'delete', label: 'Delete', disabled: (device) => device.status === 'up' }
    ],
    link: [
      { id: 'show-details', label: 'Show Details' },
      { id: 'disable', label: 'Disable Link', disabled: (link) => link.status === 'down' }
    ],
    // Dynamic menu based on element state
    path: (path) => [
      { id: 'toggle', label: path.hidden ? 'Show Path' : 'Hide Path' }
    ],
    group: [
      { id: 'collapse', label: 'Toggle Collapse' }
    ]
  }
});
```

### HTMX Integration

```javascript
const topo = new NetMap.NetMap({
  container: '#topology',
  htmx: {
    url: '/api/netmap/events',
    method: 'POST',
    target: '#details-panel',
    swap: 'innerHTML',
    events: {
      'device:click': { url: '/api/devices/details' },
      'link:click': { url: '/api/links/details' }
    }
  }
});
```

## Data Format

### Topology Data Structure

```javascript
{
  metadata: {
    name: "Network Name",
    description: "Optional description"
  },
  devices: [...],
  links: [...],
  paths: [...],   // Optional
  groups: [...]   // Optional
}
```

### Device

```javascript
{
  id: "r1",                    // Required: unique identifier
  name: "Core-Router-1",       // Required: display name
  type: "router",              // Required: icon type
  status: "up",                // Optional: 'up', 'down', 'degraded', 'maintenance', 'unknown'
  color: "#4a90d9",            // Optional: custom icon color
  position: { x: 100, y: 200 },// Optional: fixed position (required for manual layout)
  vendor: "Cisco",             // Optional: displayed in tooltip
  model: "ASR9001",            // Optional: displayed in tooltip
  routerId: "1.1.1.1",         // Optional: displayed in tooltip
  managementIp: "10.0.0.1",    // Optional: displayed in tooltip
  state: "pruned",             // Optional: 'pruned' or 'excluded' (see State Methods), independent from status
  stateReason: "Not in algo 128", // Optional: shown in the tooltip with the state
  tooltip: {                   // Optional: custom tooltip
    title: "Custom Title",
    rows: [
      { key: "Status", value: "Active", isStatus: true },
      { divider: true },
      { header: "Section Header" },
      { key: "Custom Field", value: "Custom Value" }
    ]
  }
}
```

**Device Types:**

| Type | Description |
|------|-------------|
| `router` | L3 routing device |
| `switch` | L2 switching device |
| `firewall` | Security/firewall device |
| `load-balancer` | Load balancer / ADC |
| `server` | Compute node |
| `storage` | SAN/NAS device |
| `wireless` | Wireless access point |
| `cloud` | Cloud provider / internet |
| `wan` | WAN / globe icon |
| `office` | Office building |
| `cpe` | Customer premises equipment |
| `generic` | Generic circle |
| `unknown` | Unknown device (question mark) |

**Custom icons:** `NetMap.registerIcon(name, svg)` adds an icon usable as a device `type` or a
group `icon` (a logo, for instance). `svg` is one `<svg viewBox="0 0 40 40">` string; use
`currentColor` to follow the node colour, or fixed fills. Register before `load()`. A built-in
name is refused, and an SVG holding a script, a `foreignObject` or an event handler throws.
`NetMap.hasIcon(name)` tells whether a name is known.

```javascript
NetMap.registerIcon('my-app', '<svg viewBox="0 0 174 174" width="40" height="40">…</svg>');
topo.load({ devices: [...], groups: [{ id: 'g', devices: ['r1'], icon: 'my-app', collapsed: true }] });
```

### Link

```javascript
{
  id: "l1",                    // Required: unique identifier
  source: {                    // Required: source endpoint
    device: "r1",              // Device ID
    interface: "Gi0/0/0",      // Optional: interface name
    utilization: 75,           // Optional: TX utilization percentage
    metrics: {                 // Optional: per-interface metrics
      igp: 10,
      delay: 5000
    }
  },
  target: {                    // Required: target endpoint
    device: "r2",
    interface: "Gi0/0/1",
    utilization: 45,
    metrics: {
      igp: 10,
      delay: 5200
    }
  },
  status: "up",                // Optional: 'up', 'down', 'degraded', 'maintenance', 'unknown'
  capacity: 10000,             // Optional: capacity in Mbps
  dashed: true,                // Optional: true for '4, 4' dash, or custom pattern string
  color: "#ff6600",            // Optional: custom link color
  state: "pruned",             // Optional: 'pruned' or 'excluded' (see State Methods), independent from status
  stateReason: "exclude-any bit 2", // Optional: shown in the tooltip with the state
  kind: "inter-as",            // Optional: link kind, styled by the theme (see Link kinds)
  metricLabel: false,          // Optional: false draws no metric label on this link (metrics stay in the tooltip)
  tooltip: {...}               // Optional: custom tooltip (same format as device)
}
```

### Link kinds

`kind` styles a family of links through theme variables instead of one by one. Two kinds are
built into the light and dark themes:

| Kind | Drawn as | Use |
|------|----------|-----|
| `inter-as` | Double stroke (5px with a 1.5px gap), own color | Link between two ASes, e.g. learned by BGP-LS EPE |
| `exit` | Single 2px stroke, own color, the target half dashed | Stub towards an AS the map does not manage: the `target` is the external-AS device (e.g. a `cloud` device placed next to the ASBR) |

Each kind reads the variables `--netmap-link-<kind>-color`, `-width`, `-gap` (a gap above 0
draws a double stroke: an SVG mask cuts the middle out of the line, so group tints and links
underneath show through), `-dash` (stroke-dasharray)
and `-target-dash` (the target half of the line, default `-dash`). Any other kind, lower-case
words joined by dashes, works the same once the page defines its variables; an undefined
variable falls back to the plain link style:

```css
#map { --netmap-link-backup-color: #0d9488; --netmap-link-backup-dash: 2, 3; }
```

A link without `kind` is drawn as before. The kind keeps the rest of the link behavior:
parallel links drawn as curves (a bundle with a kind is spread twice as wide), path highlights
and the selection color the kind's line and keep its double stroke, hover widens it by 1px, a
`down` status still draws it red and dashed, a `pruned` or `excluded` state draws it in the
state color and dashes (double stroke kept), the arrow of a `directional` link takes the kind
color, `dashed` and the utilization colors override the
kind's dash and color. `updateLink(id, {kind})` changes it, `kind: null` removes it. A kind
that is not lower-case words joined by dashes makes `load()`, `addLink()` and `updateLink()`
throw.

The legend (option `legend`) lists the kinds on the map, built-in kinds first, each with a
swatch drawn with the same variables: `Inter-AS link` and `Exit link` by default, the kind
name otherwise, or the label given in `legend.labels`. It is hidden while no link has a kind.
Without an explicit `legend.position` it follows the control bar: `setControlsPosition`
moves it to the other bottom corner when the bar goes bottom-left.
To put the tooltip of a kind link to use (the EPE SID of an inter-AS link, for instance), give
the link a `tooltip`.

### Path

```javascript
{
  id: "path-1",                // Required: unique identifier
  name: "Core to Customer",    // Optional: display name
  links: ["l1", "l2", "-l3"],  // Required: ordered link IDs (prefix '-' for reverse direction)
  color: "#cc0000",            // Optional: any CSS color, var(...) included (default '#ff6600')
  width: 2,                    // Optional: stroke width in px (default 3)
  opacity: 0.6,                // Optional: 0 to 1 (default 1)
  arrow: false,                // Optional: false draws no arrow at the end (default true)
  hidden: true,                // Optional: initially hidden
  status: "up",                // Optional: path status
  tooltip: {...}               // Optional: custom tooltip
}
```

Paths are drawn over the links and under the devices: a path runs through its transit
devices, which stay on top of it, visible and clickable (a click on a router icon is a
`device:click`, not a `path:click`).

`width`, `opacity` and `arrow` style each path on its own; unset (or `null`) means the
default, a 3px opaque line with an arrow at its end. The arrow scales with the width, hovering
widens the path by 2px. A path cut into pieces, such as the segments of a segment routing path
or the equal-cost branches of a segment, draws the arrow only where the whole path really ends:
`arrow: false` on the other pieces. A bad value (`color` not a CSS color string, `width` not a
positive number, `opacity` out of 0 to 1, `arrow` not a boolean) makes `load()` throw. In a
browser, `color` must be a value `CSS.supports('color', ...)` accepts; the path and its end
arrow are drawn in it, `rgb(...)`, color names and `var(...)` included.

### Group

```javascript
{
  id: "core",                  // Required: unique identifier
  name: "Core Network",        // Optional: display name
  devices: ["r1", "r2", "r3"], // Optional: device IDs in this group (default [])
  parent: "domain-1",          // Optional: id of the group this one is nested in
  color: "#4a90d9",            // Optional: group background/border color
  icon: "cloud",               // Optional: device icon type for collapsed state
  collapsible: true,           // Optional: allow collapse/expand
  collapsed: false,            // Optional: initial collapsed state
  highlighted: false,          // Optional: show group background
  status: "up"                 // Optional: status of the collapsed group (see below)
}
```

A collapsed group with a `status` draws a status dot at the top right of its icon, like a device, in the color of that status:
the same colors as the device status dot, so the `status` option and custom statuses
(`statuses` in the data) apply too. The icon (`.netmap-group-icon`) gets a `data-status`
attribute and the dot is the `.netmap-group-icon-status` circle. No status (absent or
`null`): no dot, no attribute. An expanded group shows no status. Change it at runtime
with `updateGroup(id, { status })`.

#### Overlapping and nested groups

A device may be listed by several groups, and a group may be nested in another with
`parent` (any depth). Typical use: IGP scopes and domains. An ISIS L1/L2 router (or an
OSPF ABR) is in its Level 1 area and in Level 2 (area 0); a border node shared by two
domains is in a group of each; each domain is a group whose children are its scopes.

```javascript
groups: [
  { id: "core", name: "ISIS core", collapsible: true },
  { id: "l2", name: "Level 2", parent: "core", devices: ["p1", "abr1", "bn1"] },
  { id: "area1", name: "Area 49.0001", parent: "core", devices: ["abr1", "pe1"] },
  { id: "access", name: "OSPF access", devices: ["bn1", "ar1"] }
]
```

- **Members**: a group holds its own `devices` and every device of its descendants. Each
  hull goes around all of them, so a shared device is inside every hull it belongs to.
- **Hulls**: a parent hull is wider by one nest margin (34) per level of child groups,
  so it encloses its children's hulls with that margin. Parents are drawn first, children
  above them. Group labels are placed above their hull, moved sideways or below it when
  they would overlap another group label or a device, so parent and child labels stay
  readable.
- **Drag**: dragging a group moves the devices that belong to it alone: its own and its
  descendants' devices that are in no other group (its ancestors do not count). Dragging
  an area leaves the L1/L2 router shared with Level 2; dragging a domain moves its scopes
  but not the border node shared with another domain.
- **Collapse**: two groups overlap when they share a device and neither is nested in
  the other. `collapseGroup` is refused for a group that overlaps another one (nothing
  changes, no `group:collapse` event), and its collapse button is not drawn; a
  `collapsed: true` in the data is ignored for it. Collapsing a parent folds its child
  groups into its one icon; a child keeps its own collapsed state for when the parent is
  expanded again.
- **Validation**: `load()` throws on a group without `id`, a duplicate id, `devices`
  that is not an array, an unknown `parent` or a parent cycle. Unknown device ids are left
  out silently, as before.

A device in a single group of a flat list behaves as before. Demo:
`examples/nested-groups.html`.

## Public API Methods

### Data Methods

#### `load(data)`
Load topology data into the visualization.

```javascript
topo.load({
  devices: [...],
  links: [...],
  paths: [...],
  groups: [...]
});
```

#### `updateDevice(id, changes)`
Update properties of a specific device. A new `name` re-renders the label, a new `type` the
icon, a new `position` moves the device and its links. The `id` cannot change.

```javascript
topo.updateDevice('r1', { status: 'down' });
topo.updateDevice('r1', { name: 'New Name', color: '#ff0000' });
topo.updateDevice('r1', { position: { x: 120, y: 80 } });
```

#### `updateGroup(id, changes)`
Update properties of a specific group, like `updateDevice`. A new `status` only redraws the
status dot of the collapsed group icon (no re-render); any other change (`name`, `color`,
`icon`, `devices`) re-renders the map. The `id` cannot change, and the collapsed state is
changed with `collapseGroup` / `expandGroup`. Emits `data:update` with `type: 'group'`.

```javascript
topo.updateGroup('core', { status: 'booting' });
topo.updateGroup('core', { status: null });   // no status
```

#### Incremental edits: `addDevice`, `removeDevice`, `addLink`, `removeLink`
Add or remove one device or link after `load()`, without reloading the map: the zoom, the
pan and the other devices stay as they are. The objects take the same fields as in `load()`
and are validated the same way: invalid data, an unknown device or an id already in use
throws an `Error` and changes nothing.

```javascript
// At a graph point (here the canvas click point); without position, at the center of the view.
topo.on('canvas:click', ({ point }) => {
  topo.addDevice({ id: 'r3', name: 'Router-3', type: 'router', position: point });
});
topo.addLink({ id: 'l3', source: { device: 'r1', interface: 'eth3' }, target: { device: 'r3', interface: 'eth1' } });
topo.removeLink('l3');
topo.removeDevice('r3');   // also removes every link attached to r3
```

`removeDevice` removes the links of the device, takes the device out of its groups and the
removed links out of their paths. Each call emits `data:add` or `data:remove` (see Data Events).
A later `load()` replaces everything, edits included. Demo: `examples/incremental-edits.html`.

#### `updateLink(id, changes)`
Update properties of a specific link. A bad `kind` throws and changes nothing.

```javascript
topo.updateLink('l1', { status: 'down' });
topo.updateLink('l1', { kind: 'inter-as' });   // kind: null back to a plain link
topo.updateLink('l1', {
  source: { ...existingSource, utilization: 85 }
});
```

#### `exportJSON()`
Export the current topology as JSON, including device positions.

```javascript
const data = topo.exportJSON();
// Save to file or send to server
```

#### `exportSVG()`
Export the visualization as an SVG string.

```javascript
const svg = topo.exportSVG();
// Create download or embed
```

### Event Methods

#### `on(event, handler)`
Register an event listener.

```javascript
topo.on('device:click', ({ device, event }) => {
  console.log('Clicked:', device.name);
});
```

#### `off(event, handler)`
Remove an event listener.

```javascript
const handler = ({ device }) => console.log(device.name);
topo.on('device:click', handler);
// Later...
topo.off('device:click', handler);
```

#### `once(event, handler)`
Register a one-time event listener.

```javascript
topo.once('layout:end', () => {
  console.log('Layout complete');
  topo.fitToView();
});
```

### View Methods

#### `setLayout(layout)`
Change the layout algorithm.

```javascript
topo.setLayout('force');   // Force-directed layout
topo.setLayout('auto');    // Force with fixed positions honored
topo.setLayout('manual');  // Manual positioning only
```

#### `setTheme(theme)`
Change the color theme.

```javascript
topo.setTheme('dark');
topo.setTheme('light');
```

#### `fitToView(options)`
Zoom and pan to fit all elements in the viewport.

| Option | Default | Description |
|--------|---------|-------------|
| `animate` | `true` | `false` applies the fitted transform at once, with no transition (a running zoom transition is interrupted), so the next frame already shows the fitted map |
| `padding` | `50` | Space left on each side, in px |
| `duration` | `500` | Length of the transition in ms, when animated |

Bad values (`animate` not a boolean, `padding` or `duration` not a number >= 0) throw a
`TypeError`. Does nothing before `load()`, on an empty map or in a zero-size (hidden)
container.

```javascript
topo.fitToView();                    // animated, as the control bar button
topo.fitToView({ animate: false });  // at once
```

With the option `autoFit: true`, NetMap watches the container (`ResizeObserver`) and calls
`fitToView({ animate: false })` when the container first has a size and whenever its size
changes: window resize, a grid or panel settling, full screen, a hidden tab shown again
(fitted again even at the same size). A map created in a hidden container is fitted when it
is shown. The refit replaces the user's zoom and pan. With the `force` or `auto` layout the
devices keep moving after the first fit; call `fitToView({ animate: false })` on
`layout:end` if needed. `destroy()` stops the watching; without `ResizeObserver` the option
does nothing. A bad `autoFit` value (not a boolean) throws a `TypeError`.

```javascript
const topo = new NetMap({ container: '#map', layout: 'manual', autoFit: true });
topo.load(data);   // no fitToView() call needed
```

#### `panTo(target, options)`
Pan the view, at the same zoom, so that a target is visible in the part of the container
not covered by your overlays (a side panel, a toolbar). By default the view does not move
when the target is already visible, and otherwise moves by the smallest amount that brings
it in: it is not centered.

`target` is one of:

- a device id: its 46 x 46 frame (the hit area of `hitTest`); a device hidden in a
  collapsed group gives the icon of that group;
- a link id: the middle of the line between its two drawn ends (a long link may not fit
  whole);
- a group id: the icon of a collapsed group, the center of an expanded one;
- a graph point `{x, y}`.

An id is looked up as a device, then a link, then a group.

| Option | Default | Description |
|--------|---------|-------------|
| `insets` | `{}` | `{top, right, bottom, left}`: px of each side of the container hidden by overlays; a missing side is `0` |
| `margin` | `24` | Space kept between the target and the edges of the visible area, in px |
| `onlyIfHidden` | `true` | `false` centers the target in the visible area even when it is already visible |
| `animate` | `true` | `false` applies the move at once, with no transition (a running zoom transition is interrupted) |
| `duration` | `300` | Length of the transition in ms, when animated |

When the target and its margins are larger than the visible area on one axis, the target is
centered on that axis. The zoom never changes. Bad values (a target that is not a non-empty
string or a point with finite `x` and `y`, `animate` or `onlyIfHidden` not a boolean,
`duration`, `margin` or a side of `insets` not a number >= 0) throw a `TypeError`; an id
that is not on the map throws an `Error`. Does nothing before `load()` (the target is not
looked up then), before the layout has placed the target, in a zero-size (hidden) container,
or when the insets cover the whole container.

The move fires `view:zoom` like `fitToView`: once without animation, on each frame with it.
It does not change `autoFit`: the next size change of the container still refits the whole
map. A press or a wheel turn on the map during the transition stops it, as for `fitToView`.

```javascript
// A details panel 320 px wide, 16 px from the left edge of the map, opens on a click.
topo.on('device:click', ({ device }) => {
  openPanel(device.id);
  topo.panTo(device.id, { insets: { left: 336 } });
});
topo.on('link:click', ({ link }) => topo.panTo(link.id, { insets: { left: 336 } }));
```

#### `setDraggable(draggable)` / `isDraggable()`
Turn device and group dragging on or off, for a read-only map or while drawing a link.
Off, a press on a device or a group pans the canvas like a press on the empty canvas;
clicks, double-clicks, hover, tooltips and context menus still work, and no `device:drag*`
or `group:drag*` event is emitted. The container gets the class `netmap-drag-off`. Can be
called before `load()`; the `draggable` option sets the starting state.

```javascript
topo.setDraggable(false);   // read-only
topo.isDraggable();         // false
topo.setDraggable(true);
```

#### `setInterfaceLabels(mode)` / `getInterfaceLabels()`
When the interface names at each end of a link (`source.interface`, `target.interface`) are
shown: `'hover'` (default) only while the pointer is on the link, `'always'` on every link.
In `'always'` mode the container gets the class `netmap-interface-labels-always`; links
without interface names, and the group end of a link to a collapsed group, show no label in
either mode. Any other value throws a `TypeError` (the option too, at construction). Can be
called before `load()`; the `interfaceLabels` option sets the starting mode.

```javascript
const topo = new NetMap({ container: '#topology', interfaceLabels: 'always' });
topo.setInterfaceLabels('hover');
topo.getInterfaceLabels();   // 'hover'
```

#### `setControlsPosition(position)` / `getControlsPosition()`
Moves the built-in control bar to a corner of the container: `'top-left'` (default),
`'top-right'`, `'bottom-left'` or `'bottom-right'`. The bar sits 10px from the two edges of
that corner (attribute `data-position` on `.netmap-controls`), and its metric dropdown opens
towards the inside of the container (to the left on the right side, upwards at the bottom),
so the container never clips it. Any other value throws a `TypeError` (the option too, at
construction). Can be called before `load()` and with `controls: false` (the position then
applies to no bar); the `controlsPosition` option sets the starting corner.

```javascript
const topo = new NetMap({ container: '#topology', controlsPosition: 'top-right' });
topo.setControlsPosition('bottom-left');
topo.getControlsPosition();   // 'bottom-left'
```

### Selection Methods

The application keeps its own selection logic (what a click selects, multi-select); NetMap
draws it and keeps it valid. Selected devices get a frame and a colored label (class
`netmap-device-selected`), selected links are drawn thicker in the selection color, arrow
and down links included (class `netmap-link-selected`). The selection is independent from
path and link highlights, and survives re-renders and incremental edits.

#### `select({devices, links}, {color})`
Replace the selection with these device and link ids (arrays, a `Set` or one id string).
`color` is any CSS color, `var(...)` included; without it the theme's
`--netmap-selection-color` is used. Ids not on the map are ignored, so a selection made
before `load()` stays empty. Emits `selection:change` when the ids or the color changed.

```javascript
topo.on('device:click', ({ device }) => topo.select({ devices: [device.id] }));
topo.on('link:click', ({ link }) => topo.select({ links: [link.id] }, { color: '#2f6fde' }));
topo.on('canvas:click', () => topo.clearSelection());
```

#### `clearSelection()`
Empty the selection. Emits `selection:change` when something was selected.

#### `getSelection()`
The selected ids, a copy: `{ devices: [ids], links: [ids] }`.

`removeDevice`, `removeLink` and `load()` drop the removed devices and links from the
selection (a removed device takes its links with it) and then emit `selection:change`,
after `data:remove`.

### State Methods

A `state` marks what an algorithm or a request cannot use, without hiding it: the whole
topology stays drawn. It is independent from `status` (a pruned device keeps its status dot)
and from the selection and highlights.

| State | Device | Link |
|-------|--------|------|
| `pruned` | grey icon, faded (class `netmap-device-pruned`) | grey and dashed (class `netmap-link-pruned`) |
| `excluded` | grey and crossed out (class `netmap-device-excluded`) | grey, dashed and crossed out a little before its middle (class `netmap-link-excluded`) |

The drawn element also gets a `data-state` attribute. `stateReason` is shown at the end of
the tooltip (`Pruned` / `Excluded` and the reason), after its own rows, whatever the tooltip
configuration. A pruned color replaces the utilization colors, but a selected or highlighted
link keeps its color and is drawn solid, so a highlighted path stays readable on a pruned
link; paths (`showPath`) are drawn above links and are not affected. Colors, fading and
dashes come from theme variables (see Theming).

`state` and `stateReason` can be given in `load()`, `addDevice`, `addLink`, or changed one
element at a time with `updateDevice` / `updateLink`, without reloading the map (a device
state only redraws that device). An unknown state or a non-string reason throws an `Error` and changes nothing.

```javascript
topo.updateDevice('P7', { state: 'excluded', stateReason: 'By the request (exclude-nodes)' });
topo.updateLink('P1-P2', { state: null, stateReason: null });   // back to normal
```

#### `setStates({devices, links}, {merge})`
Set many states at once, one redraw: `devices` and `links` map ids to a state name, `null`
(no state) or `{ state, reason }`. Ids not on the map are ignored. By default the call
replaces every state: devices and links not listed lose theirs (the algorithm view of a new
result). `{ merge: true }` keeps them and only changes the listed ones. Everything is checked
first: an invalid entry throws a `TypeError` and changes nothing. Emits `state:change` when a
state or a reason changed.

```javascript
topo.setStates({
  devices: { P8: { state: 'pruned', reason: 'Does not advertise algo 128' }, P7: 'excluded' },
  links: { 'P1-P2': { state: 'pruned', reason: 'exclude-any bit 2' } }
});
topo.setStates({ links: { 'P3-P4': 'excluded' } }, { merge: true });
```

#### `clearStates()`
Remove every state (`setStates({})`). Emits `state:change` when one was set.

#### `getStates()`
The states, a copy: `{ devices: { id: { state, reason } }, links: { id: { state, reason } } }`
(`reason` is `null` when none was given). `exportJSON()` keeps `state` and `stateReason`.

Demo: `examples/element-states.html`.

### Link Preview Methods

The line the user sees while drawing a new link: from the source device to the pointer,
snapped on the device under it. The application drives it from its own events (link mode,
`mousemove`, Escape) and decides which targets it refuses; NetMap draws the line in the
zoomed content, above links and groups and under the devices, so it follows zoom, pan,
drags and re-renders. The line never takes the pointer: hover, clicks and `device:click`
still reach the device or canvas under it. Class `netmap-link-preview`, plus
`netmap-link-preview-snap` (solid) on a device and `netmap-link-preview-invalid` (red) for
a refused target; colors `--netmap-link-preview-color` and
`--netmap-link-preview-invalid-color`. No event is emitted.

#### `startLinkPreview(fromDeviceId)`
Start (or restart) from a device. Nothing is drawn until the first `updateLinkPreview`.
Throws when the device is not on the map.

#### `updateLinkPreview(target, {valid})`
Move the end of the line. `target` is a graph point `{x, y}` (see `screenToGraph`, dashed
line to that point) or a device id (snaps to its center). `{valid: false}` draws a target
the application refuses; the source device itself is always refused. `null` hides the line
(pointer off the map) and keeps the preview. Throws for an unknown device id or a point
without finite numbers; does nothing when no preview is started.

#### `stopLinkPreview()`
Remove the line.

#### `getLinkPreview()`
`null` when no preview is started, else a copy `{ from, to, point, valid }` (`to` is the
snapped device id, `point` the graph point, one of them or both `null`).

```javascript
topo.setDraggable(false);                       // link mode: a press must not move a device
topo.on('device:click', ({ device }) => {
  const p = topo.getLinkPreview();
  if (!p) return topo.startLinkPreview(device.id);
  if (device.id !== p.from) topo.addLink({ id: newId(), source: { device: p.from }, target: { device: device.id } });
  topo.stopLinkPreview();
});
container.addEventListener('mousemove', (e) => {
  const el = e.target.closest('.netmap-device');
  topo.updateLinkPreview(el ? el.dataset.id : topo.screenToGraph({ x: e.clientX, y: e.clientY }));
});
container.addEventListener('mouseleave', () => topo.updateLinkPreview(null));
```

`removeDevice` and `load()` stop the preview when its source device is gone, and drop a
snapped target device that is gone.

### Coordinate Methods

Screen coordinates are viewport coordinates, the space of `event.clientX` / `event.clientY`
and `getBoundingClientRect()`. Graph coordinates are device coordinates (`position`, and
`x` / `y` in `device:dragend`), before zoom and pan. Results are not rounded. Both methods
return `null` before `load()` and throw a `TypeError` when `x` or `y` is not a finite number.

#### `screenToGraph({x, y})`
Graph point under a screen point, through the current zoom and pan.

```javascript
container.addEventListener('drop', (e) => {
  const { x, y } = topo.screenToGraph({ x: e.clientX, y: e.clientY });
});
```

#### `graphToScreen({x, y})`
Screen point of a graph point, for example to place an HTML overlay over the map.

#### `hitTest({x, y})`
What is drawn under a screen point: `{ type: 'device' | 'group' | 'link', id }`, or `null`
on the empty canvas, outside the map's SVG, or before `load()`. Throws a `TypeError` like
`screenToGraph`. It works from geometry, not from the DOM, so it is the same during a drag
or under an HTML overlay (the control bar, a tooltip, a dragged palette item). Hit areas, in
graph units (they follow the zoom like the drawing):

- device: the 46 x 46 square of its selection frame, centered on it (icon and status dot,
  not the label);
- collapsed group (`type: 'group'`): the circle of its icon, radius 24;
- link: within 6 of its line or curve (its 12 wide hover stroke); arrows and labels are not
  part of it.

The topmost shape wins: a collapsed group above a device, a device above a link, and among
devices (or links) the one drawn last, such as the device just dragged. Devices hidden in a
collapsed group are not hit.

```javascript
container.addEventListener('drop', (e) => {
  const hit = topo.hitTest({ x: e.clientX, y: e.clientY });
  if (hit?.type === 'device') attachTo(hit.id);
});
```

#### `getPositions()`
Every device position at once, in graph coordinates: `{ id: { x, y } }`, copies, not
rounded. Devices hidden in a collapsed group keep their own position; a device with no
position yet (force layout not started) is left out. `{}` before `load()`.

```javascript
save(topo.getPositions());   // { r1: { x: 0, y: 0 }, sw1: { x: 150, y: 200 } }
```

### Path Methods

Several paths can be highlighted at once, each in its own color: their links are drawn in
that color (4px, class `netmap-link-highlighted`) and their devices are marked (class
`netmap-device-highlighted`). Highlights are stacked in order: a link shared by several
highlights takes the color of the last one, and gets the color of the one below back when
it is removed. Highlights follow the map: a removed link or device leaves them, and a path
gone after `load()` leaves the list. They are independent from the selection, and survive
re-renders. Paths with `hidden: true` can be highlighted: only their links are colored.

#### `highlightPaths([{id, color}])`
Add or replace highlights without touching the others. Each entry is `{id, color}` (or an
id string; `color` defaults to `#ff6600`), and highlighting a path again moves it on top
with its new color. Unknown ids are ignored. Emits `path:highlight` for each path.

```javascript
// One color per segment, every ECMP branch of a segment in the segment's color.
topo.highlightPaths([
  { id: 's1', color: '#e8590c' },
  { id: 's2-upper', color: '#2f9e44' },
  { id: 's2-lower', color: '#2f9e44' },
]);
```

#### `unhighlightPath(pathId)`
Remove one highlight; the others keep their links and colors.

```javascript
topo.unhighlightPath('s2-upper');
```

#### `highlightPath(pathId, options)`
Highlight one path alone, with optional custom color (default `#ff6600`): replaces every
other highlight. An unknown id does nothing. Emits `path:highlight`.

```javascript
topo.highlightPath('path-1');
topo.highlightPath('path-1', { color: '#ff6600' });
```

#### `clearPathHighlights()`
Remove all path highlights (and the `highlightLink` one).

```javascript
topo.clearPathHighlights();
```

#### `getPathHighlights()`
The highlighted paths, bottom to top: `[{ id, color }]`.

#### `highlightLink(linkId, options)` / `clearLinkHighlights()`
Highlight one link (default color `#4a90d9`) on top of the path highlights; a new call
replaces the previous one. `clearLinkHighlights()` removes it and leaves the path
highlights.

#### `hoverPath(pathId)` / `clearHoverPath()`
Draw paths in the hovered style, exactly as the pointer does (class `netmap-path-hovered`),
from outside the map: a row of a table, a list item. `hoverPath` takes one id or an array
of ids (all the ECMP branches of a segment) and replaces the previous ones;
`clearHoverPath()` ends it. Unknown ids are ignored. No event is emitted and no tooltip is
shown. The pointer hover is kept apart: `clearHoverPath()` does not unhover the path under
the pointer. The hover survives re-renders. `getHoveredPaths()` returns the ids.

```javascript
row.addEventListener('mouseenter', () => topo.hoverPath(['s2-upper', 's2-lower']));
row.addEventListener('mouseleave', () => topo.clearHoverPath());
// The pointer on one branch hovers the whole segment.
topo.on('path:hover', ({ path }) => topo.hoverPath(branchesOf(path.id)));
topo.on('path:hoverout', () => topo.clearHoverPath());
```

#### `updatePath(id, changes)`
Update properties of a path and redraw it: `links`, `color`, `width`, `opacity`, `arrow`,
`hidden`. `undefined` or `null` sets a style field back to its default. An unknown path or a
bad style value throws an `Error` and changes nothing. Emits `data:update` with `type: 'path'`.
Demo: `examples/path-style.html`.

```javascript
// ECMP branches of a segment: thinner, lighter, no arrow at the joint with the next segment.
topo.updatePath('s1-branch-2', { width: 2, opacity: 0.7, arrow: false });
topo.updatePath('s1-branch-2', { width: undefined, opacity: undefined, arrow: undefined }); // defaults
```

#### `showPath(pathId, visible)`
Toggle or set path visibility.

```javascript
topo.showPath('path-1', true);   // Show path
topo.showPath('path-1', false);  // Hide path
topo.showPath('path-1');         // Toggle visibility
```

### Annotation Methods

Annotations are small labelled badges attached to a device or to a point along a link
(segment numbers, waypoints, path ends, a failure marker). They are drawn in the map itself,
above everything, follow pan, drags and re-renders, and never take the pointer: clicks, hover
and drags go to what is under them. A badge is 18 px high with 11 px bold text at zoom 1 and
above (it keeps that size on screen when zooming in); zoomed out, it scales with the map down to
`annotationMinScale` (by default the scale where the text is drawn at 9 px: 9/11, a badge
14.7 px high) and keeps that size beyond: the text is never drawn under 9 px (a page CSS
that sets the badge font under 9 px gets badges drawn larger than that at every zoom), so a map fitted on a phone is not covered by badges much larger than its devices.

#### `setAnnotations(annotations)`
Replaces every annotation. Can be called before `load()`; annotations survive `load()`.

```javascript
topo.setAnnotations([
  { id: 'src', on: { device: 'PE1' }, text: 'SRC', color: '#dcfce7', textColor: '#166534' },
  { id: 's1',  on: { device: 'P3' }, text: 'S1', color: '#7c3aed' },
  { id: 's2',  on: { link: 'P3-P4', at: 0.5 }, text: 'S2', color: '#0d9488' },
  { id: 'wp1', on: { device: 'P1' }, text: 'WP1', icon: 'pin' },
  { id: 'err', on: { device: 'P4' }, text: 'S2', icon: 'cross', color: '#e11d48' },
  { id: 'dst', on: { device: 'PE9' }, text: 'DST', offset: { x: 0, y: 40 } }
]);
```

| Field | Type | Description |
|-------|------|-------------|
| `id` | `string` | Required, unique in the list |
| `on` | `{device}` or `{link, at}` | Required: a device id, or a link id and where along it, `at` from 0 (the link's `source` end) to 1 (`target`), default 0.5 |
| `text` | `string` | The badge text; may be empty when an `icon` is given |
| `color` | `string` | Badge background, any CSS color. Default `--netmap-annotation-bg` |
| `textColor` | `string` | Text and icon color. Default white with a `color`, else `--netmap-annotation-text` |
| `icon` | `string` | Icon before the text: `'pin'`, `'cross'`, `'check'` or `'warning'` |
| `offset` | `{x, y}` | Forces the badge center at this offset, in screen pixels, from the device center or the point on the link, with no placement (an overlay may then cover it) |

**Placement.** Without `offset`, NetMap tries candidate positions around the device (top-right,
top-left, right, left, bottom-right, bottom-left, top, bottom, then a grid around it, nearest
first, up to three badge heights away), or beside the link at `at` (upper side first, the
right side of a steep link, then the other side, then sliding along the link by 0.08 up to 0.4,
then up to three badge heights further from the line), and keeps the first one that overlaps
no device icon or label, group label or icon, link metric label, custom link label, interface
label (shown with `interfaceLabels: 'always'`), cross of an excluded link (`state:
'excluded'`), the control bar or the legend over the map, or annotation placed before it, in
list order (annotations with an `offset` first). Device and metric label boxes use the drawn
text width. A device, metric, custom link or interface label drawn smaller than 4 px on
screen (its font size times the zoom) cannot be read and may be covered: on a zoomed-out map
the badges stay next to their device or link instead of searching around the unreadable
labels; zooming in makes those labels obstacles again.

**Badges and attribution.** Two rules hold for every badge on a device or a link (badges
inside a collapsed group keep the plain search above):

1. A badge never overlaps another badge, nor the leader line of another badge. The only
   exception is an overload: when no spot is left within twelve badge heights, the badge takes
   the least overlapping position (another badge counting ten times).
2. A badge reads as the badge of its target. Either it is nearer (box to icon box) its own device
   or link than any other device by at least 2 px on screen (the end devices of its link do not
   count), or it is drawn with a **leader line**.

The badge takes the first of:
- an adjacent position that is free and nearer;
- another free and nearer position at most one badge height from its target;
- an adjacent position that only overlaps its own device's label or icon box, or the cross of
  an excluded link, and is nearer;
- one of the eight positions pulled in over the edge of its own icon (`'top-right-hug'`...),
  under the same conditions;
- the nearest spot, up to twelve badge heights away, that overlaps no badge, no leader line
  and no label of another device, and whose leader line crosses no badge. It is drawn with a
  1 px leader line in the badge colour (`line.netmap-annotation-leader`, under the badges)
  from the badge to the edge of its device icon, or to its point on the link.

`getAnnotationPlacement(id).leader` gives that line (`{x1, y1, x2, y2}`, graph units) or `null`.
A badge on its own label, icon or a cross, or with a leader line, is reported `free: false`.
As the 2 px are on screen, the badges are placed again on every zoom step.

#### `removeAnnotation(id)` / `clearAnnotations()`
Remove one annotation (unknown ids are ignored), or all of them.

#### `getAnnotations()`
The annotations, as copies of what was set (`at` filled in, `null` for absent fields).

#### `getAnnotationPlacement(id)`
Where an annotation is drawn: `{x, y, w, h, placement, free, leader}`, its center and size in graph
units at the current zoom, the candidate it took (`'top-right-0'`, `'side-a-0@0.5'`..., `'offset'`) and `free`
(false when every candidate overlapped something), and `leader` (its leader line or `null`).
`null` when it is not drawn.

The badges are `g.netmap-annotation` elements (`data-id`, `data-target`, `data-placement`) in
the `g.netmap-annotations` layer, the last layer of the zoomed content: they are part of
`exportSVG()`. As their size in graph units depends on the zoom, they are left out of the
bounds `fitToView()` (and `autoFit`) fits, so a fit gives the same view from any zoom.

### Group Methods

#### `collapseGroup(groupId)`
Collapse a group (if collapsible), with its child groups, into one icon. Refused for a
group that overlaps another group (see Overlapping and nested groups).

```javascript
topo.collapseGroup('core');
```

#### `expandGroup(groupId)`
Expand a collapsed group.

```javascript
topo.expandGroup('core');
```

#### `toggleGroupCollapse(groupId)`
Toggle between collapsed and expanded states.

```javascript
topo.toggleGroupCollapse('core');
```

#### `isGroupCollapsed(groupId)`
Check if a group is currently collapsed.

```javascript
if (topo.isGroupCollapsed('core')) {
  console.log('Core group is collapsed');
}
```

#### `canCollapseGroup(groupId)`
Whether `collapseGroup` would collapse the group: it is collapsible and shares no device
with a group that is neither nested in it nor one of its parents.

```javascript
topo.canCollapseGroup('area1');  // false: ABR-1 is also in Level 2
```

#### `getGroupsForDevice(deviceId, options)`
The ids of every group that holds the device, directly or through a child group, in load
order. With `{ direct: true }`, only the groups that list it in their `devices`.

```javascript
topo.getGroupsForDevice('abr1');                    // ['core', 'l2', 'area1']
topo.getGroupsForDevice('abr1', { direct: true });  // ['l2', 'area1']
```

#### `highlightGroup(groupId)`
Show the group's background highlight.

```javascript
topo.highlightGroup('core');
```

#### `unhighlightGroup(groupId)`
Hide the group's background highlight.

```javascript
topo.unhighlightGroup('core');
```

### Metrics Methods

#### `toggleUtilization()`
Toggle link utilization color display.

```javascript
const isEnabled = topo.toggleUtilization();
```

#### `setMetricBox(enabled)`
Show (`true`) or hide (`false`) the background boxes of the metric labels; the labels are
placed again. Before `load()`, sets the `metricBox` option.

```javascript
topo.setMetricBox(true);
```

#### `setActiveMetric(key)`
Set which metric is displayed on links.

```javascript
topo.setActiveMetric('igp');    // Show IGP metric
topo.setActiveMetric('delay');  // Show delay metric
topo.setActiveMetric(null);     // Hide metrics
```

Each link shows one metric label (`TE: 30`, or `TE: 30/40` when its two ends differ),
at the middle of the link. NetMap places these labels so that they do not overlap: when
the middle overlaps another metric label (two links crossing near their middle, the two
directions of a link drawn side by side) or a device label or icon, a group label or icon,
a custom link label (`label`), an interface label shown at all times or the cross of an
excluded link, the label slides along its own link (one label length at a time, up to four
steps each way, towards the link source first, never onto the device icons at its ends),
then goes beside the line (upper side first, right side for a steep link, then one label
height further), and takes the first free position, keeping a 1 unit margin. Links are
placed in drawing order, so of two colliding labels the first one keeps the middle; a
label with no collision stays at the middle, as before. When no position is free, the
label takes the one with the least overlap, another metric label weighing ten times more,
and gets the class `netmap-link-metrics-crowded`.

The placement is computed again on every re-render, metric switch, drag and interface
label mode change. The labels and everything they avoid scale with the map, so a zoom
does not change it. Annotations (`setAnnotations`) are placed after the metric labels and
avoid them where they are drawn. Placing about 3000 labels takes about 20 ms (see
`examples/metric-labels.html`, **Load 3000 links**).

#### `getMetricLabelPlacement(linkId)`
Where the metric label of a link is drawn: `{x, y, w, h, placement, free}`, its center and
size in graph units, the position it took (`'middle'`, `'slide@0.43'` along the link,
`'side-a@0.5'`, `'side-b@0.5'`, `'side-a2@0.5'`... beside it, `t` from 0 at the source) and
`free` (false when every position overlapped something). `null` when the link shows no
metric label (no active metric, or no value for it). The labels are
`g.netmap-link-metrics` elements with `data-link` and `data-placement`.

#### `getActiveMetric()`
Get the currently displayed metric key.

```javascript
const metric = topo.getActiveMetric();
```

#### `getAllMetricKeys()`
Get all available metric keys from the data.

```javascript
const keys = topo.getAllMetricKeys();
// ['igp', 'delay', 'te']
```

### Cleanup

#### `destroy()`
Clean up and remove the visualization.

```javascript
topo.destroy();
```

## Events

### Device Events

| Event | Payload | Description |
|-------|---------|-------------|
| `device:click` | `{ device, event }` | Device clicked |
| `device:dblclick` | `{ device, event }` | Device double-clicked |
| `device:contextmenu` | `{ device, event }` | Device right-clicked |
| `device:hover` | `{ device, event }` | Mouse entered device |
| `device:hoverout` | `{ device, event }` | Mouse left device |
| `device:dragstart` | `{ device, event }` | Started dragging device (also on a press without move, then `device:dragend`) |
| `device:drag` | `{ device, event }` | Dragging device |
| `device:dragend` | `{ device, x, y }` | Finished dragging device (`x`, `y`: graph position) |

### Link Events

| Event | Payload | Description |
|-------|---------|-------------|
| `link:click` | `{ link, event, at, nearest }` | Link clicked (see below) |
| `link:contextmenu` | `{ link, event, at, nearest }` | Link right-clicked |
| `link:hover` | `{ link, event }` | Mouse entered link |
| `link:hoverout` | `{ link, event }` | Mouse left link |

`at` is where the pointer fell along the drawn link, from `0` at `link.source` to `1` at
`link.target`, measured on the length of the drawn line or curve (parallel links are drawn as
curves; `0.5` is the middle of the curve), after zoom and pan. The click point is projected on
the link, so a click on the edge of the hover stroke counts. `nearest` is `'source'` when
`at <= 0.5`, else `'target'`. Both are left out only when the link has not been drawn yet.
Read the modifier keys from `event` (`event.shiftKey`, `event.altKey`):

```javascript
topo.on('link:click', ({ link, event, at, nearest }) => {
  if (event.shiftKey) addLinkWaypoint(link.id, nearest === 'source' ? link.source.device : link.target.device);
});
```

### Path Events

| Event | Payload | Description |
|-------|---------|-------------|
| `path:click` | `{ path, event }` | Path clicked |
| `path:contextmenu` | `{ path, event }` | Path right-clicked |
| `path:hover` | `{ path, event }` | Mouse entered path |
| `path:hoverout` | `{ path, event }` | Mouse left path |
| `path:highlight` | `{ path }` | Path was highlighted (`highlightPath`, `highlightPaths`) |
| `path:visibility` | `{ path, visible }` | Path visibility changed |

### Group Events

| Event | Payload | Description |
|-------|---------|-------------|
| `group:click` | `{ group, event }` | Group clicked |
| `group:contextmenu` | `{ group, event }` | Group right-clicked |
| `group:dragstart` | `{ group, event }` | Started dragging group (moves the devices that belong to it alone) |
| `group:drag` | `{ group, event }` | Dragging group |
| `group:dragend` | `{ group, event }` | Finished dragging group |
| `group:collapse` | `{ groupId }` | Group was collapsed |
| `group:expand` | `{ groupId }` | Group was expanded |

### Canvas Events

Fired only when the empty canvas is the target: a click on a device, a link, a path or a
group is not a canvas event, and a pan (drag on the canvas) does not end with a click.
`point` is the graph point under the pointer (see `screenToGraph`).

| Event | Payload | Description |
|-------|---------|-------------|
| `canvas:click` | `{ point, event }` | Empty canvas clicked |
| `canvas:contextmenu` | `{ point, event }` | Empty canvas right-clicked. The browser menu is suppressed only when a handler is registered |

### Selection Events

| Event | Payload | Description |
|-------|---------|-------------|
| `selection:change` | `{ devices, links }` | `select`, `clearSelection`, or a selected device or link removed |

### State Events

| Event | Payload | Description |
|-------|---------|-------------|
| `state:change` | `{ devices, links }` (as `getStates()`) | `setStates` or `clearStates` changed a state |

### View Events

| Event | Payload | Description |
|-------|---------|-------------|
| `view:zoom` | `{ scale, x, y }` | Zoom level changed |
| `layout:end` | - | Force layout simulation ended |

### Context Menu Events

| Event | Payload | Description |
|-------|---------|-------------|
| `contextmenu:action` | `{ type, element, action, event }` | Any context menu action |
| `device:contextmenu:{actionId}` | `{ device, action, event }` | Specific device action |
| `link:contextmenu:{actionId}` | `{ link, action, event }` | Specific link action |
| `path:contextmenu:{actionId}` | `{ path, action, event }` | Specific path action |
| `group:contextmenu:{actionId}` | `{ group, action, event }` | Specific group action |

### Data Events

| Event | Payload | Description |
|-------|---------|-------------|
| `data:update` | `{ type, ...changes }` | Data was updated via API |
| `data:add` | `{ type: 'device', device }` or `{ type: 'link', link }` | `addDevice` or `addLink` |
| `data:remove` | `{ type: 'device', device, links }` or `{ type: 'link', link }` | `removeDevice` (with the links removed with it) or `removeLink` |

## Theming

NetMap.js supports light and dark themes via CSS classes. The active theme adds a class to the container:

- Light theme: `netmap-theme-light`
- Dark theme: `netmap-theme-dark`

### CSS Variables

The following CSS variables can be customized:

```css
.netmap-container {
  /* Status colors */
  --netmap-status-up: #00cc00;
  --netmap-status-down: #ff0000;
  --netmap-status-degraded: #ff9900;
  --netmap-status-maintenance: #0066cc;
  --netmap-status-unknown: #999999;

  /* Selection (light #2f6fde, dark #6ea2ff) */
  --netmap-selection-color: #2f6fde;

  /* Link preview (light #2f6fde / #d93025, dark #6ea2ff / #ff6b5e) */
  --netmap-link-preview-color: #2f6fde;
  --netmap-link-preview-invalid-color: #d93025;

  /* Element states (light / dark): pruned color #94a3b8 / #5b6578, device fading
     0.45 / 0.5, link dashes 5, 5; color of the excluded cross #64748b / #94a3b8 */
  --netmap-pruned-color: #94a3b8;
  --netmap-pruned-opacity: 0.45;
  --netmap-pruned-dasharray: 5, 5;
  --netmap-excluded-color: #64748b;
  /* Annotation badges (light #1f2937 / #ffffff, dark #e5e7eb / #111827) */
  --netmap-annotation-bg: #1f2937;
  --netmap-annotation-text: #ffffff;

  /* Link kinds (light; dark: colors #facc15) */
  --netmap-link-inter-as-color: #a16207;
  --netmap-link-inter-as-width: 5px;
  --netmap-link-inter-as-gap: 1.5px;
  --netmap-link-inter-as-dash: none;
  --netmap-link-exit-color: #a16207;
  --netmap-link-exit-width: 2px;
  --netmap-link-exit-gap: 0px;
  --netmap-link-exit-dash: none;
  --netmap-link-exit-target-dash: 5, 3;
}
```

## Examples

The `examples/` directory contains working demonstrations:

- **basic.html** - Basic topology with devices and links
- **dev.html** - Advanced features: groups, paths, context menus, metrics
- **device-types.html** - All available device icon types
- **scale-test.html** - Performance testing with many nodes
- **canvas-events.html** - Canvas click and right-click, screen and graph coordinates (loads `src/` as ES modules: serve the repo over HTTP)
- **incremental-edits.html** - Add, remove and rename devices and links without reloading the map (loads `src/` as ES modules: serve the repo over HTTP)
- **drag-control.html** - Drag devices and groups, lock and unlock dragging with `setDraggable` (loads `src/` as ES modules: serve the repo over HTTP)
- **selection.html** - Select devices and links on click, clear on canvas click, custom color and theme color (loads `src/` as ES modules: serve the repo over HTTP)
- **link-preview.html** - Link mode: a preview line from the source device to the pointer, snapped on a device, red on a refused target (loads `src/` as ES modules: serve the repo over HTTP)
- **path-style.html** - Per-path width, opacity and end arrow, ECMP branches and chained segments, `updatePath` (loads `src/` as ES modules: serve the repo over HTTP)
- **nested-groups.html** - Devices in several groups (ISIS L1/L2 routers, a border node of two domains) and nested groups (domains around their IGP scopes): hulls, drag, refused and nested collapse (loads `src/` as ES modules: serve the repo over HTTP)
- **element-states.html** - Algorithm view with pruned devices and links, exclusion by Alt+click, link waypoints by Shift+click with `at` / `nearest`, a highlighted path on a pruned link (loads `src/` as ES modules: serve the repo over HTTP)
- **annotations.html** - Badges on devices and along links (`setAnnotations`): automatic placement clear of the labels, `offset`, icons, following zoom, drags, metric changes and collapsed groups (loads `src/` as ES modules: serve the repo over HTTP)
- **controls-position.html** - Control bar in each corner with `controlsPosition` and `setControlsPosition`, metric dropdown opening inside the map (loads `src/` as ES modules: serve the repo over HTTP)
- **path-highlights.html** - Several path highlights at once, one color per segment (ECMP branches included), added and removed one by one with `highlightPaths` and `unhighlightPath` (loads `src/` as ES modules: serve the repo over HTTP)
- **link-kinds.html** - Link kinds: two ASes joined by two parallel `inter-as` links (double stroke, EPE SID in the tooltip) and an `exit` link to an external AS, the legend, `updateLink(id, {kind})`, a kind defined by the page CSS, a path highlight across an inter-AS link (loads `src/` as ES modules: serve the repo over HTTP)
- **metric-labels.html** - Metric labels placed without overlap: the crossing diagonals of a four-router lab with one link per direction, a metric avoiding a custom link label, metric switch, drag, interface labels, annotations, and a 3000-link grid with timings (loads `src/` as ES modules: serve the repo over HTTP)
- **hover-path.html** - Hover a SID table row to hover the segment's paths with `hoverPath`, and a branch on the map to hover the whole segment (loads `src/` as ES modules: serve the repo over HTTP)

## Tests

`make test` runs the unit tests (`node --test test/unit/*.test.mjs`, no npm) and one
agent-browser script per example page (`test/browser/<page>.sh`, run by
`test/browser/run.sh` against a local static server, `test/serve.mjs`). The browser tests
need `agent-browser` and `vendor/d3.min.js` (`make setup`). They load the sources, not
`dist/`, so no build is needed. `NETMAP_SCREENSHOT=<file.png> test/browser/run.sh
test/browser/<page>.sh` also saves a screenshot.

## Browser Support

- Chrome (latest 2 versions)
- Firefox (latest 2 versions)
- Safari (latest 2 versions)
- Edge (latest 2 versions)

## Dependencies

- **D3.js v7+** (required) - Core visualization library (ISC, license text in `THIRD-PARTY-LICENSES.txt`)

## License

BSD-3-Clause, see `LICENSE`. D3.js, which `make setup` downloads into `vendor/`, is under the ISC license (`THIRD-PARTY-LICENSES.txt`).
