/**
 * TopologyView - D3-based topology visualization
 */

import { DeviceRenderer } from '../renderers/DeviceRenderer.js';
import { LinkRenderer } from '../renderers/LinkRenderer.js';
import { PathRenderer } from '../renderers/PathRenderer.js';
import { GroupRenderer } from '../renderers/GroupRenderer.js';
import { AnnotationRenderer } from '../renderers/AnnotationRenderer.js';
import { ForceLayout } from '../layouts/ForceLayout.js';
import { ManualLayout } from '../layouts/ManualLayout.js';
import { ZoomPan } from '../interactions/ZoomPan.js';
import { Tooltip } from '../interactions/Tooltip.js';
import { Drag } from '../interactions/Drag.js';
import { ContextMenu } from '../interactions/ContextMenu.js';
import { CanvasEvents } from '../interactions/CanvasEvents.js';
import { AutoFit } from '../interactions/AutoFit.js';
import { ControlBar } from '../ui/ControlBar.js';
import { Legend } from '../ui/Legend.js';
import { Selection } from '../core/Selection.js';
import { LinkPreview } from '../core/LinkPreview.js';
import { PathHighlights } from '../core/PathHighlights.js';
import { Annotations } from '../core/Annotations.js';
import { screenToGraph, graphToScreen } from '../utils/coordinates.js';
import { hitTestGraph } from '../utils/hitTest.js';
import { panTargetBox } from '../utils/pan.js';

export class TopologyView {
  constructor(container, model, events, options = {}) {
    this.container = container;
    this.model = model;
    this.events = events;
    this.options = options;
    this.selection = options.selection || new Selection();
    this.linkPreview = options.linkPreview || new LinkPreview();
    this.pathHighlights = options.pathHighlights || new PathHighlights();
    this.annotations = options.annotations || new Annotations();
    this.previewLine = null;

    this.svg = null;
    this.content = null;
    this.linkRenderer = null;
    this.pathRenderer = null;
    this.groupRenderer = null;
    this.deviceRenderer = null;
    this.layout = null;
    this.zoomPan = null;
    this.tooltip = null;
    this.drag = null;
    this.contextMenu = null;
    this.controlBar = null;
    this.legend = null;
    this.canvasEvents = null;
    this.autoFit = null;

    this.init();
  }

  init() {
    // Create SVG
    this.svg = d3.select(this.container)
      .append('svg')
      .attr('class', 'netmap-topology')
      .attr('width', '100%')
      .attr('height', '100%');

    // Content group for zoom/pan
    this.content = this.svg.append('g').attr('class', 'netmap-content');

    // Renderers (links first, then groups, then paths, then devices on top of the paths)
    this.linkRenderer = new LinkRenderer(this.content, this.model, this.events, {
      metrics: this.options.metrics,
      metricBox: this.options.metricBox,
      curveFactor: this.options.curveFactor,
      defaultMetric: this.options.defaultMetric,
      selection: this.selection,
      highlights: this.pathHighlights
    });
    this.deviceRenderer = new DeviceRenderer(this.content, this.model, this.events, this.selection, this.pathHighlights);
    this.groupRenderer = new GroupRenderer(this.content, this.model, this.events);
    this.pathRenderer = new PathRenderer(this.content, this.model, this.events, this.pathHighlights);
    // Annotations: their layer is kept on top of the content
    this.annotationRenderer = new AnnotationRenderer(this.content, this.model, this.annotations, {
      linkRenderer: this.linkRenderer,
      deviceRenderer: this.deviceRenderer,
      groupRenderer: this.groupRenderer
    }, this.container, () => (this.zoomPan ? this.zoomPan.getTransform().k : 1), {
      minScale: this.options.annotationMinScale,
      // The control bar and legend over the map are obstacles (screen to graph units)
      getTransform: () => (this.zoomPan ? this.zoomPan.getTransform() : { x: 0, y: 0, k: 1 })
    });
    // Metric labels are placed clear of the device, group, link and interface
    // labels (the annotation obstacles, metric labels excepted)
    this.linkRenderer.obstacleSource = () => this.annotationRenderer.collectObstacles({ metrics: false });

    // Link preview line: above links and groups, under the devices
    this.previewLine = this.content.insert('g', '.netmap-devices')
      .attr('class', 'netmap-link-preview-layer')
      .append('line')
      .attr('class', 'netmap-link-preview')
      .style('display', 'none');

    // Interactions
    this.zoomPan = new ZoomPan(this.svg, this.content, this.events, {
      initialZoom: this.options.zoom || 1
    });
    this.tooltip = new Tooltip(this.container, this.options.tooltips, this.options.status, this.options.metrics);
    this.drag = new Drag(this.deviceRenderer, this.events);
    this.setDraggable(this.options.draggable !== false);
    this.canvasEvents = new CanvasEvents(this.svg, this.events, (point) => this.screenToGraph(point));
    if (this.options.autoFit) {
      this.autoFit = new AutoFit(this.container, () => this.fitToView({ animate: false }));
    }

    // Control bar
    if (this.options.controls !== false && this.options.netmap) {
      this.controlBar = new ControlBar(this.container, this.options.netmap, {
        position: this.options.controlsPosition,
        metrics: this.options.metrics
      });
    }

    // Legend of the link kinds (shown only while a link has a kind)
    if (this.options.legend?.show !== false) {
      this.legend = new Legend(this.container, this.model, {
        position: this.options.legend?.position,
        labels: this.options.legend?.labels
      });
    }

    // Connect tooltip
    this.events.on('device:hover', ({ device, event }) => {
      this.tooltip.show(this.tooltip.deviceContent(device), event.clientX, event.clientY);
    });
    this.events.on('device:hoverout', () => this.tooltip.hide());
    this.events.on('device:dragstart', () => this.tooltip.hide());
    this.events.on('device:drag', () => {
      this.tooltip.hide();
      // Re-render links, paths, and groups to follow the dragged device; the
      // metric labels are placed once the group labels have moved
      this.linkRenderer.render({ placeMetrics: false });
      this.pathRenderer.render();
      this.groupRenderer.render();
      this.linkRenderer.placeMetrics();
      this.renderLinkPreview();
      this.renderAnnotations();
    });
    this.events.on('group:dragstart', () => this.tooltip.hide());
    this.events.on('group:drag', () => {
      // Re-render everything to follow the dragged group's devices
      this.linkRenderer.render({ placeMetrics: false });
      this.pathRenderer.render();
      this.groupRenderer.render();
      this.deviceRenderer.render();
      this.linkRenderer.placeMetrics();
      this.renderLinkPreview();
      this.renderAnnotations();
    });
    // Annotations: placed again on a zoom that changes their size in graph
    // units, or a pan that moves the map under the control bar or the legend
    this.events.on('view:zoom', () => this.annotationRenderer.zoomed());
    this.events.on('link:hover', ({ link, event }) => {
      this.tooltip.show(this.tooltip.linkContent(link), event.clientX, event.clientY);
    });
    this.events.on('link:hoverout', () => this.tooltip.hide());
    this.events.on('path:hover', ({ path, event }) => {
      this.tooltip.show(this.tooltip.pathContent(path), event.clientX, event.clientY);
    });
    this.events.on('path:hoverout', () => this.tooltip.hide());

    // Context menu
    if (this.options.contextMenu) {
      this.contextMenu = new ContextMenu(this.container, this.events, this.options.contextMenu, this.options.csrfToken);
      this.setupContextMenuHandlers();
    }

    // Initialize layout
    this.initLayout(this.options.layout || 'auto');
  }

  initLayout(type) {
    if (this.layout?.stop) this.layout.stop();

    if (type === 'manual') {
      this.layout = new ManualLayout(this.model);
    } else {
      // 'force' or 'auto' - both use ForceLayout
      this.layout = new ForceLayout(this.model, {
        fixExisting: type === 'auto',
        animated: this.options.animated !== false
      });
      this.layout.onTick = () => this.render();
      this.layout.onEnd = () => this.events.emit('layout:end');
      if (this.drag) this.drag.setLayout(this.layout);
    }
  }

  setLayout(type) {
    this.initLayout(type);
    this.start();
  }

  setupContextMenuHandlers() {
    this.events.on('device:contextmenu', ({ device, event }) => {
      this.tooltip.hide();
      this.contextMenu.show('device', device, event);
    });
    this.events.on('link:contextmenu', ({ link, event }) => {
      this.tooltip.hide();
      this.contextMenu.show('link', link, event);
    });
    this.events.on('path:contextmenu', ({ path, event }) => {
      this.tooltip.hide();
      this.contextMenu.show('path', path, event);
    });
    this.events.on('group:contextmenu', ({ group, event }) => {
      this.contextMenu.show('group', group, event);
    });
  }

  render() {
    // Metric labels are placed after the device and group labels they avoid
    this.linkRenderer.render({ placeMetrics: false });
    this.pathRenderer.render();
    this.groupRenderer.render();
    this.deviceRenderer.render();
    this.linkRenderer.placeMetrics();
    this.renderLinkPreview();
    // The legend first: shown or resized, it is an obstacle of the annotations
    if (this.legend) this.legend.update();
    this.renderAnnotations();
    if (this.drag) this.drag.update();
  }

  /** Places the metric labels and the annotations again (an obstacle shown or hidden). */
  placeLabels() {
    this.linkRenderer.placeMetrics();
    this.renderAnnotations();
  }

  /** Draws and places the annotations again (setAnnotations, labels moved). */
  renderAnnotations() {
    if (this.annotationRenderer) this.annotationRenderer.render();
  }

  /**
   * Draws the link preview line from the source device's drawn center (its
   * collapsed group's center when hidden in one) to the target, or hides it.
   */
  renderLinkPreview() {
    if (!this.previewLine) return;
    const shape = this.linkPreview.resolve((id) => {
      const device = this.model.devices.get(id);
      return device ? this.linkRenderer.getEffectiveEndpoint(device) : null;
    });
    if (!shape) {
      this.previewLine.style('display', 'none');
      return;
    }
    this.previewLine
      .style('display', null)
      .attr('x1', shape.x1)
      .attr('y1', shape.y1)
      .attr('x2', shape.x2)
      .attr('y2', shape.y2)
      .attr('data-from', shape.from)
      .attr('data-to', shape.to)
      .classed('netmap-link-preview-snap', shape.state === 'snap')
      .classed('netmap-link-preview-invalid', shape.state === 'invalid');
  }

  start() {
    const rect = this.container.getBoundingClientRect();
    if (this.layout.start) {
      // Force layout - apply initial zoom after first frame
      this.layout.start(rect.width, rect.height);
      requestAnimationFrame(() => {
        if (this.zoomPan) this.zoomPan.applyInitialZoom();
      });
    } else if (this.layout.apply) {
      // Manual layout - apply initial zoom immediately
      this.layout.apply();
      this.render();
      if (this.zoomPan) this.zoomPan.applyInitialZoom();
    }
  }

  /**
   * Turns device and group dragging on or off. Off, a press on a device pans the
   * canvas and clicks still work; the container gets the netmap-drag-off class.
   */
  setDraggable(draggable) {
    this.draggable = !!draggable;
    this.drag.setEnabled(this.draggable);
    this.groupRenderer.setDraggable(this.draggable);
    this.container.classList.toggle('netmap-drag-off', !this.draggable);
  }

  isDraggable() {
    return this.draggable;
  }

  /**
   * Re-renders one device. Status, color and state only touch that device; any
   * other change (name, type, position) re-renders the map so labels and links
   * follow.
   */
  updateDevice(id, keys = []) {
    if (keys.every(k => ['status', 'color', 'state', 'stateReason'].includes(k))) {
      this.deviceRenderer.updateSingle(id);
    } else {
      this.render();
    }
  }

  /**
   * Re-renders one group. A status change only redraws its status ring; any
   * other change (name, color, icon, devices) re-renders the map.
   */
  updateGroup(id, keys = []) {
    if (keys.every(k => k === 'status')) {
      this.groupRenderer.updateStatus(id);
    } else {
      this.render();
    }
  }

  /** Devices or links were added or removed: re-render (NetMap refreshed the highlights). */
  dataChanged(removed = {}) {
    if (removed.devices?.length || removed.links?.length) this.tooltip.hide();
    this.render();
  }

  /** Graph point at the center of the SVG, through the current zoom and pan. */
  visibleCenter() {
    const rect = this.svg.node().getBoundingClientRect();
    return this.screenToGraph({ x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 });
  }

  updateLink(id) {
    this.linkRenderer.updateSingle(id);
    if (this.legend) this.legend.update();
    this.renderAnnotations();
  }

  /** A path changed (links, color, style or visibility): redraw the paths. */
  updatePath() {
    this.pathRenderer.render();
  }

  /** Redraws the device and link states after setStates (links re-render for their colors). */
  renderStates() {
    this.deviceRenderer.applyStates();
    this.linkRenderer.render();
    // The cross of an excluded link may have moved a metric label
    this.renderAnnotations();
  }

  /** Redraws the selection marks only (classes and colors, no re-render). */
  renderSelection() {
    this.deviceRenderer.applySelection();
    this.linkRenderer.applySelection();
  }

  /** Redraws the path highlights (link colors, highlighted devices). */
  renderHighlights() {
    this.linkRenderer.render();
    this.deviceRenderer.render();
  }

  /** Redraws the hovered style of the paths (hoverPath). */
  renderPathHover() {
    this.pathRenderer.applyHover();
  }

  showPath(pathId, visible) {
    const path = this.model.getPath(pathId);
    if (!path) return;

    // Toggle if visible not specified, otherwise use provided value
    const newHidden = visible === undefined ? !path.hidden : !visible;
    this.model.updatePath(pathId, { hidden: newHidden });
    this.pathRenderer.render();
    this.events.emit('path:visibility', { path, visible: !newHidden });
  }

  toggleUtilization() {
    return this.linkRenderer.toggleUtilization();
  }

  /** Shows or hides the metric label boxes: the labels are sized and placed again. */
  setMetricBox(enabled) {
    this.linkRenderer.setMetricStyle(enabled);
    this.renderAnnotations();
  }

  /** Former name of setMetricBox, kept for callers of the view. */
  setMetricStyle(enabled) {
    this.setMetricBox(enabled);
  }

  setActiveMetric(key) {
    this.linkRenderer.setActiveMetric(key);
    this.renderAnnotations();
  }

  getActiveMetric() {
    return this.linkRenderer.getActiveMetric();
  }

  getAllMetricKeys() {
    return this.linkRenderer.getAllMetricKeys();
  }

  highlightGroup(groupId) {
    this.groupRenderer.highlightGroup(groupId);
    this.renderAnnotations();
  }

  unhighlightGroup(groupId) {
    this.groupRenderer.unhighlightGroup(groupId);
    this.renderAnnotations();
  }

  filter(filters) { /* TODO Phase 2 */ }
  clearFilters() { /* TODO Phase 2 */ }

  /** Fits the content in the view; false when there was nothing to fit. */
  fitToView(options = {}) {
    return this.zoomPan.fitToView(options);
  }

  /**
   * Pans so a target (checked id or graph point) is in the view minus the
   * insets; false when nothing moved. Throws on an unknown id.
   */
  panTo(target, options = {}) {
    const box = panTargetBox(target, {
      model: this.model,
      endpoint: (device) => this.linkRenderer.getEffectiveEndpoint(device),
      centroid: (group) => this.linkRenderer.getGroupCentroid(group),
    });
    return this.zoomPan.panTo(box, options);
  }

  screenToGraph(point) {
    return screenToGraph(point, this.svg.node().getBoundingClientRect(), this.zoomPan.getTransform());
  }

  graphToScreen(point) {
    return graphToScreen(point, this.svg.node().getBoundingClientRect(), this.zoomPan.getTransform());
  }

  /**
   * The device, collapsed group or link drawn at a screen (viewport) point, as
   * {type, id}, or null (empty canvas or outside the map). Geometric: shapes
   * from the drawn data, in DOM order, so the device raised by a drag wins.
   */
  hitTest(point) {
    const rect = this.svg.node().getBoundingClientRect();
    const g = this.screenToGraph(point);
    if (point.x < rect.left || point.x > rect.right || point.y < rect.top || point.y > rect.bottom) {
      return null;
    }
    const groups = this.groupRenderer.groupIconLayer.selectAll('.netmap-group-icon').data()
      .map(d => ({ id: d.id, x: d._centroid?.x, y: d._centroid?.y }));
    const devices = this.deviceRenderer.deviceGroup.selectAll('.netmap-device').data()
      .map(d => ({ id: d.id, x: d.x, y: d.y }));
    const links = this.linkRenderer.linkGroup.selectAll('.netmap-link').data()
      .map(d => ({ id: d.id, curve: d._paths?.curve }));
    return hitTestGraph(g, { groups, devices, links });
  }

  exportSVG() {
    return new XMLSerializer().serializeToString(this.svg.node());
  }

  setControlsPosition(position) {
    if (this.controlBar) this.controlBar.setPosition(position);
    this.placeAnnotations();
  }

  /** Moves the legend of the link kinds to a corner (already checked). */
  setLegendPosition(position) {
    if (this.legend) this.legend.setPosition(position);
    this.placeAnnotations();
  }

  /** Places the annotations again, an overlay (control bar, legend) having moved. */
  placeAnnotations() {
    if (this.annotationRenderer?.nodes) this.annotationRenderer.place();
  }

  destroy() {
    if (this.layout?.stop) this.layout.stop();
    if (this.canvasEvents) this.canvasEvents.destroy();
    if (this.autoFit) this.autoFit.destroy();
    if (this.svg) this.svg.remove();
    this.container.classList.remove('netmap-drag-off');
    if (this.tooltip) this.tooltip.destroy();
    if (this.contextMenu) this.contextMenu.destroy();
    if (this.controlBar) this.controlBar.destroy();
    if (this.legend) this.legend.destroy();
  }
}
