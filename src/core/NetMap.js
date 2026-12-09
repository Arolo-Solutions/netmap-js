/**
 * NetMap - Main entry point for NetMap.js
 */

import { NetworkModel } from './NetworkModel.js';
import { EventBus } from './EventBus.js';
import { TopologyView } from '../views/TopologyView.js';
import { StyleManager } from '../styles/StyleManager.js';
import { Selection } from './Selection.js';
import { LinkPreview } from './LinkPreview.js';
import { PathHighlights, LINK_HIGHLIGHT, highlightEntry, pathIds } from './PathHighlights.js';
import { Annotations } from './Annotations.js';
import { annotationMinScaleOption } from '../utils/annotations.js';
import { collectPositions } from '../utils/hitTest.js';
import { controlsPosition } from '../utils/controlsPosition.js';
import { fitOptions, autoFitOption } from '../utils/fit.js';
import { panOptions, checkPanTarget } from '../utils/pan.js';
import { validatePathStyle } from '../utils/pathStyle.js';
import { linkKindError, legendOption, defaultLegendPosition } from '../utils/linkKinds.js';
import { interfaceLabelsMode, applyInterfaceLabels, INTERFACE_LABELS_ALWAYS_CLASS } from '../utils/interfaceLabels.js';

export class NetMap {
  constructor(options) {
    this.options = {
      view: 'topology',
      theme: 'light',
      layout: 'force',
      csrfToken: null,
      draggable: true,
      ...options,
    };
    this.options.interfaceLabels = interfaceLabelsMode(this.options.interfaceLabels);
    this.options.controlsPosition = controlsPosition(this.options.controlsPosition);
    this.options.autoFit = autoFitOption(this.options.autoFit);
    this.options.annotationMinScale = annotationMinScaleOption(this.options.annotationMinScale);
    this.options.legend = legendOption(this.options.legend, this.options.controlsPosition);

    this.container = typeof options.container === 'string'
      ? document.querySelector(options.container)
      : options.container;

    if (!this.container) {
      throw new Error(`Container not found: ${options.container}`);
    }

    this.container.classList.add('netmap-container');
    applyInterfaceLabels(this.container, this.options.interfaceLabels);

    this.model = new NetworkModel();
    this.events = new EventBus(options.htmx, options.csrfToken);
    this.styleManager = new StyleManager(this.container);
    this.selection = new Selection();
    this.linkPreview = new LinkPreview();
    this.pathHighlights = new PathHighlights();
    this.annotations = new Annotations();
    this.view = null;

    this.styleManager.setTheme(this.options.theme);

    if (this.options.status) {
      this.styleManager.setStatusColors(this.options.status);
    }
  }

  load(data) {
    this.model.load(data);

    // Register custom statuses from JSON data
    const customStatuses = this.model.getCustomStatuses();
    if (customStatuses) {
      this.styleManager.registerCustomStatuses(customStatuses);
    }

    if (!this.view) {
      this.view = new TopologyView(this.container, this.model, this.events, {
        ...this.options,
        netmap: this,
        selection: this.selection,
        linkPreview: this.linkPreview,
        pathHighlights: this.pathHighlights,
        annotations: this.annotations
      });
    }

    const pruned = this.pruneSelection();
    this.pruneLinkPreview();
    this.refreshPathHighlights();
    this.view.render();
    this.view.start();
    if (pruned) this.emitSelection();
    return this;
  }

  /**
   * Adds a device without reloading the map. Without `position`, the device is
   * placed at the center of the visible area. Emits data:add.
   */
  addDevice(device) {
    let data = device;
    if (device && typeof device === 'object' && !device.position && this.view) {
      data = { ...device, position: this.view.visibleCenter() };
    }
    const stored = this.model.addDevice(data);
    if (this.view) this.view.dataChanged();
    this.events.emit('data:add', { type: 'device', device: stored });
    return this;
  }

  /** Removes a device and the links attached to it. Emits data:remove. */
  removeDevice(id) {
    const { device, links } = this.model.removeDevice(id);
    const pruned = this.pruneSelection();
    this.pruneLinkPreview();
    this.refreshPathHighlights();
    if (this.view) this.view.dataChanged({ devices: [id], links: links.map(l => l.id) });
    this.events.emit('data:remove', { type: 'device', device, links });
    if (pruned) this.emitSelection();
    return this;
  }

  /** Adds a link between two existing devices. Emits data:add. */
  addLink(link) {
    const stored = this.model.addLink(link);
    this.refreshPathHighlights();
    if (this.view) this.view.dataChanged();
    this.events.emit('data:add', { type: 'link', link: stored });
    return this;
  }

  /** Removes a link. Emits data:remove. */
  removeLink(id) {
    const link = this.model.removeLink(id);
    const pruned = this.pruneSelection();
    this.refreshPathHighlights();
    if (this.view) this.view.dataChanged({ links: [id] });
    this.events.emit('data:remove', { type: 'link', link });
    if (pruned) this.emitSelection();
    return this;
  }

  updateDevice(id, changes) {
    const result = this.model.updateDevice(id, changes);
    if (this.view) this.view.updateDevice(id, Object.keys(changes));
    this.events.emit('data:update', { type: 'device', ...result });
    return this;
  }

  /**
   * Changes fields of a group without reloading the map. A new `status` only
   * redraws the status ring of the collapsed group icon. Emits data:update.
   */
  updateGroup(id, changes) {
    const result = this.model.updateGroup(id, changes);
    if (this.view) this.view.updateGroup(id, Object.keys(changes));
    this.events.emit('data:update', { type: 'group', ...result });
    return this;
  }

  /**
   * Updates a link and redraws it. A bad `kind` throws an Error and changes
   * nothing; `kind: null` (or undefined) draws it as a plain link again.
   */
  updateLink(id, changes) {
    const kindError = changes && 'kind' in changes ? linkKindError(changes.kind, `link '${id}'`) : null;
    if (kindError) throw new Error(`Invalid link changes:\n${kindError}`);
    const result = this.model.updateLink(id, changes);
    if (this.view) this.view.updateLink(id);
    this.events.emit('data:update', { type: 'link', ...result });
    return this;
  }

  /**
   * Updates a path: its links, color, style (width, opacity, arrow) or visibility, and
   * redraws it. Invalid style values throw an Error and change nothing. Emits data:update.
   */
  updatePath(id, changes) {
    if (!this.model.getPath(id)) throw new Error(`Path not found: ${id}`);
    const errors = validatePathStyle(changes);
    if (errors.length > 0) throw new Error(`Invalid path changes:\n${errors.join('\n')}`);
    const result = this.model.updatePath(id, changes);
    if (this.view) this.view.updatePath(id);
    this.events.emit('data:update', { type: 'path', ...result });
    return this;
  }

  /**
   * Sets the state of many devices and links at once, without reloading:
   * `{devices: {id: state}, links: {id: state}}`, each state a name
   * ('pruned' or 'excluded'), null (no state) or {state, reason} (reason shown
   * in the tooltip). Unknown ids are ignored. Replaces every state by default:
   * devices and links not listed lose theirs; `{merge: true}` keeps them.
   * Invalid states throw a TypeError and change nothing. Emits state:change
   * when a state changed. Can be called before load() (then does nothing).
   */
  setStates(states = {}, { merge = false } = {}) {
    const changed = this.model.setStates(states, { merge });
    if (changed) {
      if (this.view) this.view.renderStates();
      this.events.emit('state:change', this.getStates());
    }
    return this;
  }

  /** Removes every device and link state. Emits state:change when one was set. */
  clearStates() {
    return this.setStates({});
  }

  /** The states: {devices: {id: {state, reason}}, links: {id: {state, reason}}}. */
  getStates() {
    return this.model.getStates();
  }

  on(event, handler) {
    this.events.on(event, handler);
    return this;
  }

  off(event, handler) {
    this.events.off(event, handler);
    return this;
  }

  once(event, handler) {
    this.events.once(event, handler);
    return this;
  }

  setLayout(layout) {
    if (this.view) this.view.setLayout(layout);
    return this;
  }

  setTheme(theme) {
    this.styleManager.setTheme(theme);
    return this;
  }

  /**
   * Highlights one path alone: replaces every other path highlight (and the
   * highlightLink one). Emits path:highlight. Unknown ids do nothing.
   */
  highlightPath(pathId, options = {}) {
    if (!this.model.getPath(pathId)) return this;
    this.pathHighlights.clear();
    return this.highlightPaths([{ id: pathId, color: options.color }]);
  }

  /**
   * Adds or replaces highlights, [{id, color}] (or ids), without touching the
   * other highlighted paths. The last one is on top: a link shared by several
   * highlights takes its color. Emits path:highlight for each. Unknown ids are
   * ignored.
   */
  highlightPaths(list) {
    const added = [];
    const items = list && typeof list === 'object' && !(Symbol.iterator in list) ? [list] : pathIds(list);
    for (const value of items) {
      const entry = highlightEntry(value);
      const found = entry && this.resolvePath(entry.id);
      if (!found) continue;
      this.pathHighlights.set(entry.id, { color: entry.color, ...found });
      added.push(this.model.getPath(entry.id));
    }
    if (this.view) this.view.renderHighlights();
    for (const path of added) this.events.emit('path:highlight', { path });
    return this;
  }

  /** Removes one path highlight; the others stay. */
  unhighlightPath(pathId) {
    if (this.pathHighlights.delete(pathId) && this.view) this.view.renderHighlights();
    return this;
  }

  /** Removes every path highlight, and the highlightLink one. */
  clearPathHighlights() {
    if (this.pathHighlights.clear() && this.view) this.view.renderHighlights();
    return this;
  }

  /** The highlighted paths, bottom to top: [{id, color}]. */
  getPathHighlights() {
    return this.pathHighlights.toJSON();
  }

  /** Highlights one link, on top of the path highlights; replaces the previous one. */
  highlightLink(linkId, options = {}) {
    if (!this.model.getLink(linkId)) return this;
    this.pathHighlights.set(LINK_HIGHLIGHT, { color: options.color || '#4a90d9', links: [linkId] });
    if (this.view) this.view.renderHighlights();
    return this;
  }

  /** Removes the highlightLink highlight; the path highlights stay. */
  clearLinkHighlights() {
    if (this.pathHighlights.delete(LINK_HIGHLIGHT) && this.view) this.view.renderHighlights();
    return this;
  }

  /**
   * Draws these paths (one id or several, e.g. the ECMP branches of a segment) in
   * the hovered style, as the pointer would; replaces the previous ones. No
   * event and no tooltip. Unknown ids are ignored.
   */
  hoverPath(pathIdOrIds) {
    const ids = pathIds(pathIdOrIds).filter(id => this.model.getPath(id));
    if (this.pathHighlights.hover(ids) && this.view) this.view.renderPathHover();
    return this;
  }

  /** Ends the hover set by hoverPath. The pointer hover is not affected. */
  clearHoverPath() {
    if (this.pathHighlights.clearHover() && this.view) this.view.renderPathHover();
    return this;
  }

  /** The paths hovered through hoverPath. */
  getHoveredPaths() {
    return [...this.pathHighlights.hovered];
  }

  /** The links and devices of a path on the map, or null for an unknown path. */
  resolvePath(pathId) {
    const path = this.model.getPath(pathId);
    if (!path) return null;
    const links = [];
    const devices = new Set();
    for (const ref of path.links || []) {
      const link = this.model.getLink(String(ref).replace(/^-/, ''));
      if (!link) continue;
      links.push(link.id);
      devices.add(link.source.device);
      devices.add(link.target.device);
    }
    return { links, devices: [...devices] };
  }

  /** Makes the highlights and the hover follow the model after a data change. */
  refreshPathHighlights() {
    this.pathHighlights.refresh((id) => this.resolvePath(id), (id) => !!this.model.getLink(id));
  }

  showPath(pathId, visible) {
    if (this.view) this.view.showPath(pathId, visible);
    return this;
  }

  highlightGroup(groupId) {
    if (this.view) this.view.highlightGroup(groupId);
    return this;
  }

  unhighlightGroup(groupId) {
    if (this.view) this.view.unhighlightGroup(groupId);
    return this;
  }

  collapseGroup(groupId) {
    if (this.model.collapseGroup(groupId)) {
      if (this.view) this.view.render();
      this.events.emit('group:collapse', { groupId });
    }
    return this;
  }

  expandGroup(groupId) {
    this.model.expandGroup(groupId);
    if (this.view) this.view.render();
    this.events.emit('group:expand', { groupId });
    return this;
  }

  toggleGroupCollapse(groupId) {
    if (this.model.isGroupCollapsed(groupId)) {
      this.expandGroup(groupId);
    } else {
      this.collapseGroup(groupId);
    }
    return this;
  }

  isGroupCollapsed(groupId) {
    return this.model.isGroupCollapsed(groupId);
  }

  /**
   * Whether collapseGroup would collapse the group: it is collapsible and overlaps no
   * other group (no device shared with a group that is neither nested in it nor one
   * of its parents).
   */
  canCollapseGroup(groupId) {
    return this.model.canCollapseGroup(groupId);
  }

  /**
   * The ids of every group that holds a device, directly or through a child group,
   * in load order; with {direct: true}, only the groups that list it in `devices`.
   */
  getGroupsForDevice(deviceId, options = {}) {
    return this.model.getGroupsForDevice(deviceId, options).map(g => g.id);
  }

  toggleUtilization() {
    if (this.view) return this.view.toggleUtilization();
    return false;
  }

  /**
   * Shows (true) or hides (false) the background box behind the metric labels
   * and places the labels again. Before load(), sets the `metricBox` option.
   */
  setMetricBox(enabled) {
    this.options.metricBox = !!enabled;
    if (this.view) this.view.setMetricBox(!!enabled);
    return this;
  }

  setActiveMetric(key) {
    if (this.view) this.view.setActiveMetric(key);
    return this;
  }

  getActiveMetric() {
    return this.view ? this.view.getActiveMetric() : null;
  }

  /**
   * Where the metric label of a link is drawn: {x, y, w, h} (its center and
   * size in graph units), `placement` ('middle' of the link, 'slide@t' along
   * it, 'side-a@t' or 'side-b@t' beside it, t from 0 at the source) and `free`
   * (false when every position overlapped something). Null when the link shows
   * no metric label.
   */
  getMetricLabelPlacement(linkId) {
    const p = this.view ? this.view.linkRenderer.getMetricPlacement(linkId) : null;
    if (!p) return null;
    return { x: p.x, y: p.y, w: p.w, h: p.h, placement: p.name, free: p.free, leader: p.leader || null };
  }

  getAllMetricKeys() {
    return this.view ? this.view.getAllMetricKeys() : [];
  }

  filter(filters) {
    if (this.view) this.view.filter(filters);
    return this;
  }

  clearFilters() {
    if (this.view) this.view.clearFilters();
    return this;
  }

  /**
   * Zooms and pans so the whole map fits in the view. Options: animate (default
   * true; false applies the transform at once, with no transition), padding
   * (default 50, px on each side) and duration (default 500 ms, when animated).
   * Bad options throw a TypeError. Does nothing before load(), on an empty map
   * or in a zero-size (hidden) container.
   */
  fitToView(options = {}) {
    const checked = fitOptions(options);
    if (this.view) this.view.fitToView(checked);
    return this;
  }

  /**
   * Pans the view, at the same zoom, so a target is visible in the part of the
   * container not covered by overlays. `target`: a device, link or group id
   * (a device hidden in a collapsed group gives the group icon) or a graph
   * point {x, y}. Options: animate (default true), duration (default 300 ms),
   * insets {top, right, bottom, left} (px of the container hidden by overlays,
   * default 0), margin (default 24, px kept between the target and the edges of
   * the visible area) and onlyIfHidden (default true: no move when the target is
   * already visible, else the smallest move; false centers it). Emits view:zoom
   * like fitToView. Bad options or target throw a TypeError, an unknown id an
   * Error. Does nothing before load(), before the layout placed the target, in
   * a zero-size container or when the insets cover it all.
   */
  panTo(target, options = {}) {
    checkPanTarget(target);
    const checked = panOptions(options);
    if (this.view) this.view.panTo(target, checked);
    return this;
  }

  /**
   * Selects devices and links: replaces the current selection and draws it with
   * `color` (any CSS color, default the theme's --netmap-selection-color). Ids
   * not on the map are ignored. Emits selection:change when it changed.
   */
  select({ devices, links } = {}, { color } = {}) {
    const exists = this.selectionExists();
    const changed = this.selection.set({ devices, links }, { color }, exists);
    if (this.view) this.view.renderSelection();
    if (changed) this.emitSelection();
    return this;
  }

  /** Clears the selection. Emits selection:change when something was selected. */
  clearSelection() {
    const changed = this.selection.clear();
    if (this.view) this.view.renderSelection();
    if (changed) this.emitSelection();
    return this;
  }

  /** The selected ids: { devices: [ids], links: [ids] }. */
  getSelection() {
    return this.selection.toJSON();
  }

  selectionExists() {
    return {
      device: (id) => this.model.devices.has(id),
      link: (id) => this.model.links.has(id),
    };
  }

  /** Drops the devices and links no longer on the map from the selection. */
  pruneSelection() {
    return this.selection.prune(this.selectionExists());
  }

  emitSelection() {
    this.events.emit('selection:change', this.getSelection());
  }

  /**
   * Starts a link preview from a device: a line from that device to the target
   * given by updateLinkPreview(), drawn under the devices. Throws when the device
   * is not on the map. Restarting from another device drops the target.
   */
  startLinkPreview(fromDeviceId) {
    if (!this.model.devices.has(fromDeviceId)) {
      throw new Error(`Invalid link preview: device '${fromDeviceId}' not found`);
    }
    this.linkPreview.start(fromDeviceId);
    if (this.view) this.view.renderLinkPreview();
    return this;
  }

  /**
   * Moves the end of the preview: a graph point {x, y} (the pointer, through
   * screenToGraph) or a device id (snaps to its center). `valid: false` draws it
   * as refused; a device id equal to the source is always refused. null hides
   * the line until the next update. Does nothing when no preview is active.
   */
  updateLinkPreview(target, { valid = true } = {}) {
    if (!this.linkPreview.isActive()) return this;
    if (typeof target === 'string' && !this.model.devices.has(target)) {
      throw new Error(`Invalid link preview: device '${target}' not found`);
    }
    this.linkPreview.update(target, { valid });
    if (this.view) this.view.renderLinkPreview();
    return this;
  }

  /** Removes the preview line. */
  stopLinkPreview() {
    this.linkPreview.stop();
    if (this.view) this.view.renderLinkPreview();
    return this;
  }

  /** The preview: null, or { from, to, point, valid } (to: snapped device id). */
  getLinkPreview() {
    return this.linkPreview.toJSON();
  }

  /** Stops the preview when its source device left the map. */
  pruneLinkPreview() {
    return this.linkPreview.prune((id) => this.model.devices.has(id));
  }

  /**
   * Turns device (and group) dragging on or off, for a read-only map or while
   * drawing a link. Off, a press on a device pans the canvas; clicks, hover and
   * context menus still work. Can be called before load().
   */
  setDraggable(draggable) {
    this.options.draggable = !!draggable;
    if (this.view) this.view.setDraggable(this.options.draggable);
    return this;
  }

  isDraggable() {
    return this.options.draggable !== false;
  }

  /**
   * When the interface names at each end of a link are shown: 'hover' (only
   * while the pointer is on the link) or 'always'. Any other value throws a
   * TypeError. Can be called before load().
   */
  setInterfaceLabels(mode) {
    this.options.interfaceLabels = interfaceLabelsMode(mode);
    applyInterfaceLabels(this.container, this.options.interfaceLabels);
    // Interface labels shown at all times are obstacles of the metric labels and annotations
    if (this.view) this.view.placeLabels();
    return this;
  }

  getInterfaceLabels() {
    return this.options.interfaceLabels;
  }

  /**
   * Moves the built-in control bar to a corner of the container: 'top-left'
   * (default), 'top-right', 'bottom-left' or 'bottom-right'. Any other value
   * throws a TypeError. Can be called before load() and with controls: false
   * (the position then applies when a bar exists).
   */
  setControlsPosition(position) {
    this.options.controlsPosition = controlsPosition(position);
    if (this.view) this.view.setControlsPosition(this.options.controlsPosition);
    // A legend at its default corner moves out of the bar's way.
    if (this.options.legend.auto) {
      this.options.legend.position = defaultLegendPosition(this.options.controlsPosition);
      this.view?.setLegendPosition?.(this.options.legend.position);
    }
    return this;
  }

  getControlsPosition() {
    return this.options.controlsPosition;
  }

  /**
   * Screen (viewport, as event.clientX/clientY) to graph coordinates, through
   * the current zoom and pan. Returns null before load().
   */
  screenToGraph(point) {
    return this.view ? this.view.screenToGraph(point) : null;
  }

  /** Graph to screen (viewport) coordinates. Returns null before load(). */
  graphToScreen(point) {
    return this.view ? this.view.graphToScreen(point) : null;
  }

  /**
   * The device, collapsed group or link under a screen (viewport) point, as
   * event.clientX/clientY: {type: 'device' | 'group' | 'link', id}, or null on
   * the empty canvas, outside the map, or before load(). Devices are hit on the
   * 46 x 46 square of their selection frame, groups on their icon circle, links
   * within 6 of their line (graph units, they follow the zoom); a device is
   * above a link, a collapsed group above a device.
   */
  hitTest(point) {
    return this.view ? this.view.hitTest(point) : null;
  }

  /**
   * Every device position at once, in graph coordinates: {id: {x, y}} (copies).
   * Devices inside a collapsed group keep their own position. {} before load().
   */
  getPositions() {
    return collectPositions(this.model.devices.values());
  }

  /**
   * Replaces every annotation: small labelled markers drawn in the map, above
   * everything, at a constant size on screen, that never take the pointer. Each
   * one is {id, on: {device} | {link, at}, text, color, textColor, icon, offset}:
   * `at` (0 to 1 from the link source, default 0.5) is where along the link,
   * `icon` one of 'pin', 'cross', 'check', 'warning', `offset` {x, y} (screen
   * pixels from the device center or the point on the link) forces the position.
   * Without offset, NetMap places it on the first free candidate position
   * around the device or along the link, clear of device, group, link metric
   * and link labels, excluded-link crosses and the other annotations, again on
   * every zoom, drag and re-render. The badges are left out of fitToView(). Annotations on a device or link not on the map are not drawn
   * until it is. Bad input throws a TypeError. Can be called before load().
   */
  setAnnotations(list) {
    this.annotations.set(list);
    if (this.view) this.view.renderAnnotations();
    return this;
  }

  /** Removes one annotation (unknown ids are ignored). */
  removeAnnotation(id) {
    if (this.annotations.remove(id) && this.view) this.view.renderAnnotations();
    return this;
  }

  /** Removes every annotation. */
  clearAnnotations() {
    if (this.annotations.clear() && this.view) this.view.renderAnnotations();
    return this;
  }

  /** The annotations, as given (normalized copies: at, null for absent fields). */
  getAnnotations() {
    return this.annotations.toJSON();
  }

  /**
   * Where an annotation is drawn: {x, y, w, h} (its center and size in graph
   * units), `placement` (the candidate used, or 'offset') and `free` (false
   * when every candidate overlapped something). Null when it is not drawn.
   */
  getAnnotationPlacement(id) {
    const p = this.view ? this.view.annotationRenderer.getPlacement(id) : null;
    if (!p) return null;
    return { x: p.x, y: p.y, w: p.w, h: p.h, placement: p.name, free: p.free, leader: p.leader || null };
  }

  exportSVG() {
    return this.view ? this.view.exportSVG() : null;
  }

  exportJSON() {
    return this.model.export();
  }

  destroy() {
    if (this.view) this.view.destroy();
    this.events.clear();
    this.container.classList.remove('netmap-container', INTERFACE_LABELS_ALWAYS_CLASS);
    this.container.innerHTML = '';
  }
}
