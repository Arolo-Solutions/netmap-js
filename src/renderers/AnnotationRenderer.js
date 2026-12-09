/**
 * AnnotationRenderer - Draws the annotations (setAnnotations) in the zoomed
 * content, above everything else, and places them where they overlap no label.
 *
 * Badges are scaled by annotationUnit (zoom k): they follow the map from the
 * minimum scale (option annotationMinScale) up to zoom 1, and keep their size on
 * screen past either end. A full render() reads the other renderers' drawn data
 * (device labels as placed by their LabelPositioner, metric and link labels,
 * group labels and icons) as obstacles, in graph units; a zoom only places the
 * badges again against those cached obstacles (zoomed()) when their size in
 * graph units changed. The HTML overlays of the container (control bar, legend)
 * are obstacles too, read at each placement: as they stay put on screen, a pan
 * places the badges again when an overlay is, or was, within their reach. The
 * layer never takes the pointer.
 */

import {
  ANNOTATION_ICONS, ANNOTATION_ICON_SIZE, ANNOTATION_ICON_GAP, ANNOTATION_CHAR_WIDTH, GROUP_ICON_HALF, DEVICE_HALF,
  annotationSize, deviceCandidates, hugCandidates, linkCandidates, curvePoint, placeAnnotations, centeredRect,
  annotationUnit, overlayObstacles, overlapArea, legibleObstacles, minScaleForFont, ANNOTATION_MIN_SCALE,
  deviceObstacles, metricObstacles, linkLabelObstacles, interfaceLabelObstacles,
  groupLabelObstacles, groupIconObstacles, stateMarkObstacles,
} from '../utils/annotations.js';
import { INTERFACE_LABELS_ALWAYS_CLASS } from '../utils/interfaceLabels.js';

function translateOf(el) {
  const m = /translate\(\s*(-?[\d.e+-]+)[\s,]+(-?[\d.e+-]+)\s*\)/.exec(el.getAttribute('transform') || '');
  return m ? { x: +m[1], y: +m[2] } : null;
}

/** The box every candidate (or the forced position) of a placement item covers. */
function reachOf(it) {
  const points = it.forced ? [it.forced] : it.candidates;
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  for (const c of points) {
    if (c.x < left) left = c.x;
    if (c.x > right) right = c.x;
    if (c.y < top) top = c.y;
    if (c.y > bottom) bottom = c.y;
  }
  return { left: left - it.w / 2, top: top - it.h / 2, right: right + it.w / 2, bottom: bottom + it.h / 2 };
}

export class AnnotationRenderer {
  /**
   * `getScale` gives the current zoom scale (graph units to screen pixels).
   * options: minScale (the smallest scale of a badge on screen, already
   * checked; null: the scale that keeps the drawn text at 9 px, read from the
   * badge font size at each render), getTransform () => {x, y, k} (the zoom, for the overlays; without
   * it the overlays are not obstacles).
   */
  constructor(content, model, annotations, renderers, container, getScale = () => 1, options = {}) {
    this.content = content;
    this.model = model;
    this.annotations = annotations;
    this.linkRenderer = renderers.linkRenderer;
    this.deviceRenderer = renderers.deviceRenderer;
    this.groupRenderer = renderers.groupRenderer;
    this.container = container;
    this.getScale = getScale;
    this.minScaleOption = options.minScale ?? null;
    this.minScale = this.minScaleOption ?? ANNOTATION_MIN_SCALE;
    this.getTransform = options.getTransform || null;
    this.layer = null;
    this.nodes = null;
    this.widths = new Map();   // measured text widths (pixels), by text
    this.labelWidths = new Map();   // drawn device label widths, by name
    this.metricWidths = new Map();  // drawn metric label widths, by text
    this.shown = [];           // [{a, anchor, size, tw}] of the last render
    this.obstacles = [];
    this.placedUnit = null;
    this.placedScale = null;
    this.reaches = [];         // reach box of each placed badge (graph units)
    this.overlayInReach = false;
    this.placement = new Map();
  }

  /** Size of a badge pixel in graph units at the current zoom. */
  unit() {
    return annotationUnit(this.getScale() || 1, this.minScale);
  }

  /** The visible HTML overlays over the map (control bar, legend), as obstacles in graph units. */
  overlays() {
    if (!this.getTransform || !this.container) return [];
    const svg = this.content.node().ownerSVGElement;
    if (!svg) return [];
    const origin = svg.getBoundingClientRect();
    const rects = [];
    for (const el of this.container.children) {
      if (!el.classList || !(el.classList.contains('netmap-controls') || el.classList.contains('netmap-legend'))) continue;
      if (el.style.display === 'none') continue;
      const r = el.getBoundingClientRect();
      // Only the part over the map counts.
      const clip = {
        left: Math.max(r.left, origin.left), top: Math.max(r.top, origin.top),
        right: Math.min(r.right, origin.right), bottom: Math.min(r.bottom, origin.bottom),
      };
      rects.push(clip);
    }
    return overlayObstacles(rects, origin, this.getTransform());
  }

  ensureLayer() {
    if (!this.layer) {
      this.layer = this.content.append('g')
        .attr('class', 'netmap-annotations')
        .attr('aria-hidden', 'true')
        .style('pointer-events', 'none');
    }
    // Stay on top of the layers the other renderers create lazily.
    const node = this.layer.node();
    if (node.nextSibling) this.layer.raise();
  }

  /** Where an annotation's target is drawn now, or null when it is not on the map. */
  resolve(a, drawnLinks) {
    if (a.on.device !== undefined) {
      const device = this.model.devices.get(a.on.device);
      if (!device || !Number.isFinite(device.x) || !Number.isFinite(device.y)) return null;
      const ep = this.linkRenderer.getEffectiveEndpoint(device);
      return ep.type === 'group'
        ? { kind: 'device', x: ep.x, y: ep.y, half: GROUP_ICON_HALF, group: true }
        : { kind: 'device', x: device.x, y: device.y, half: DEVICE_HALF, id: device.id };
    }
    const link = drawnLinks.get(a.on.link);
    if (!link) return null;
    const p = curvePoint(link.curve, a.on.at);
    return { kind: 'link', x: p.x, y: p.y, curve: link.curve, ends: link.ends };
  }

  /**
   * The labels and icons drawn by the other renderers, as rectangles in graph
   * units. `metrics: false` leaves out the link metric labels: the obstacles
   * LinkRenderer places those labels against.
   */
  collectObstacles({ metrics = true } = {}) {
    const lr = this.linkRenderer, gr = this.groupRenderer;
    const dr = this.deviceRenderer;
    const out = deviceObstacles(dr.deviceGroup.selectAll('.netmap-device').data(), dr.labelPositioner,
      this.measurer(dr.deviceGroup, '.netmap-device-label', this.labelWidths));
    if (metrics && lr.metricsLayer) {
      out.push(...metricObstacles(lr.metricsLayer.selectAll('.netmap-link-metrics').data(),
        this.measurer(lr.metricsLayer, '.netmap-link-metric', this.metricWidths)));
    }
    // The cross drawn on an excluded link (N6)
    if (lr.stateMarkPoint) {
      const marks = lr.linkGroup.selectAll('.netmap-link').data()
        .filter(d => d.state === 'excluded' && d._paths?.curve)
        .map(d => ({ id: d.id, ...lr.stateMarkPoint(d._paths.curve) }));
      out.push(...stateMarkObstacles(marks));
    }
    if (lr.linkLabelsLayer) out.push(...linkLabelObstacles(lr.linkLabelsLayer.selectAll('.netmap-link-label-custom').data()));
    if (lr.labelsLayer && this.container.classList.contains(INTERFACE_LABELS_ALWAYS_CLASS)) {
      out.push(...interfaceLabelObstacles(lr.labelsLayer.selectAll('.netmap-link-label-group').data()));
    }
    const labels = [];
    gr.groupLabelLayer.selectAll('.netmap-group-label').each(function(d) {
      const t = translateOf(this);
      if (t) labels.push({ id: d.id, name: d.name || d.id, x: t.x, y: t.y, collapsible: !!d.collapsible, box: d._labelBox || null });
    });
    out.push(...groupLabelObstacles(labels));
    const icons = [];
    gr.groupIconLayer.selectAll('.netmap-group-icon').each(function(d) {
      const t = translateOf(this);
      if (!t) return;
      const name = this.querySelector('.netmap-group-icon-name');
      let label = null;
      if (name && name.style.display !== 'none' && name.textContent) {
        label = {
          text: name.textContent,
          dx: +(name.getAttribute('x') || 0),
          dy: +(name.getAttribute('y') || 0),
          anchor: name.getAttribute('text-anchor') || 'middle',
        };
      }
      icons.push({ id: d.id, x: t.x, y: t.y, label });
    });
    out.push(...groupIconObstacles(icons));
    return out;
  }

  /**
   * measure(text) for the obstacles: the drawn width of the texts matching
   * `selector` under `layer`, measured once per text (cached in `cache`), 0 when
   * it cannot be measured (hidden map).
   */
  measurer(layer, selector, cache) {
    const missing = new Map();
    return (text) => {
      if (cache.has(text)) return cache.get(text);
      if (!missing.size) {
        layer.selectAll(selector).each(function() {
          const t = this.textContent;
          if (t && !cache.has(t) && !missing.has(t)) missing.set(t, this);
        });
      }
      const el = missing.get(text);
      const w = el && el.getComputedTextLength ? el.getComputedTextLength() : 0;
      if (w > 0) cache.set(text, w);
      return w;
    };
  }

  textWidth(el, text) {
    if (!text) return 0;
    if (this.widths.has(text)) return this.widths.get(text);
    const w = el.getComputedTextLength ? el.getComputedTextLength() : 0;
    if (w > 0) this.widths.set(text, w);
    return w;
  }

  /** Full render: badges, their content and the obstacles, then the placement. */
  render() {
    this.ensureLayer();

    const drawnLinks = new Map();
    for (const d of this.linkRenderer.linkGroup.selectAll('.netmap-link').data()) {
      if (d._paths?.curve) drawnLinks.set(d.id, { curve: d._paths.curve, ends: [d.sourceDevice?.id, d.targetDevice?.id] });
    }
    const shown = [];
    for (const a of this.annotations.items) {
      const anchor = this.resolve(a, drawnLinks);
      if (anchor) shown.push({ a, anchor });
    }

    const nodes = this.layer.selectAll('.netmap-annotation').data(shown, d => d.a.id);
    nodes.exit().remove();
    const enter = nodes.enter().append('g')
      .attr('class', 'netmap-annotation')
      .attr('data-id', d => d.a.id);
    enter.append('rect').attr('class', 'netmap-annotation-bg');
    enter.append('path').attr('class', 'netmap-annotation-icon');
    enter.append('text').attr('class', 'netmap-annotation-text');
    this.nodes = nodes.merge(enter).order();

    // Content, in pixels (the badge is counter-scaled).
    const self = this;
    this.nodes.each(function(d) {
      const text = this.querySelector('.netmap-annotation-text');
      if (text.textContent !== d.a.text) text.textContent = d.a.text;
      text.style.display = d.a.text ? '' : 'none';   // shown before it is measured
      d.tw = d.a.text ? (self.textWidth(text, d.a.text) || d.a.text.length * ANNOTATION_CHAR_WIDTH) : 0;
      d.size = annotationSize(d.a, d.tw);
      const { w, h } = d.size;

      const g = d3.select(this)
        .attr('data-target', d.a.on.device !== undefined ? `device:${d.a.on.device}` : `link:${d.a.on.link}`)
        .style('color', d.a.textColor || (d.a.color ? '#ffffff' : null));
      g.select('.netmap-annotation-bg')
        .attr('x', -w / 2).attr('y', -h / 2)
        .attr('width', w).attr('height', h)
        .attr('rx', h / 2)
        .style('fill', d.a.color || null);

      // Icon then text, centered in the badge.
      const iw = d.a.icon ? ANNOTATION_ICON_SIZE : 0;
      const gap = iw && d.tw ? ANNOTATION_ICON_GAP : 0;
      const x0 = -(iw + gap + d.tw) / 2;
      g.select('.netmap-annotation-icon')
        .attr('d', d.a.icon ? ANNOTATION_ICONS[d.a.icon] : null)
        .attr('transform', d.a.icon ? `translate(${x0}, ${-iw / 2}) scale(${iw / 24})` : null)
        .style('display', d.a.icon ? null : 'none');
      g.select('.netmap-annotation-text')
        .attr('x', x0 + iw + gap)
        .attr('y', 0);
    });

    // Default minimum scale: the text of the badges never under 9 px on screen,
    // whatever font size the CSS gives them
    if (this.minScaleOption === null) {
      const text = this.layer.node().querySelector('.netmap-annotation-text');
      const size = text && typeof getComputedStyle === 'function' ? parseFloat(getComputedStyle(text).fontSize) : NaN;
      this.minScale = minScaleForFont(size);
    }

    this.shown = shown;
    this.obstacles = this.collectObstacles();
    this.place();
  }

  /**
   * The zoom or pan changed: place the badges again on every zoom step (their
   * size and their attribution gap depend on it), and on a pan when an overlay
   * is, or was at the last placement, within reach of a badge (the map moved
   * under it). Nothing else moved.
   */
  zoomed() {
    if (!this.nodes) return;
    const overlays = this.overlays();
    const k = this.getScale();
    // The attribution gap is in screen pixels: any zoom step may change a placement
    const scaleMatters = k !== this.placedScale;
    if (this.unit() === this.placedUnit && !scaleMatters && !this.overlayInReach && !this.touchesReach(overlays)) return;
    this.place(overlays);
  }

  /** Whether one of the rectangles is within reach of a placed badge. */
  touchesReach(rects) {
    if (!rects.length) return false;
    return rects.some(o => this.reaches.some(r => overlapArea(o, r) > 0));
  }

  /** Places the badges at the current zoom, clear of the overlays, and moves them there. */
  place(overlays = this.overlays()) {
    const unit = this.unit();
    const pixel = 1 / (this.getScale() || 1);   // offsets are in screen pixels
    const items = this.shown.map(({ a, anchor, size }) => {
      const w = size.w * unit, h = size.h * unit;
      return {
        id: a.id,
        w,
        h,
        forced: a.offset ? { x: anchor.x + a.offset.x * pixel, y: anchor.y + a.offset.y * pixel } : null,
        candidates: anchor.kind === 'device'
          ? deviceCandidates(anchor.x, anchor.y, w, h, anchor.half, unit)
          : linkCandidates(anchor.curve, a.on.at, w, h, unit),
        // Attribution: never nearer another device than its own device or link
        target: anchor.group ? null : anchor.kind === 'device'
          ? { kind: 'device', id: anchor.id, box: centeredRect(anchor.x, anchor.y, anchor.half * 2, anchor.half * 2) }
          : { kind: 'link', curve: anchor.curve, ends: anchor.ends },
        adjacent: anchor.kind === 'device' ? 8 : 2,
        hug: anchor.kind === 'device' && !anchor.group ? hugCandidates(anchor.x, anchor.y, w, h, anchor.half, unit) : null,
        // Nearer its target than any other device by 2 screen pixels at least
        attributionGap: 2 * pixel,
        point: { x: anchor.x, y: anchor.y },
        // The wider search of a spot with a leader line (only when needed)
        far: (heights, from) => deviceCandidates(anchor.x, anchor.y, w, h, anchor.kind === 'device' ? anchor.half : 0, unit, true, heights, from).slice(8),
      };
    });
    this.reaches = items.map(reachOf);
    // Labels too small to be read at this zoom may be covered (LEGIBLE_TEXT_PX)
    const obstacles = legibleObstacles(this.obstacles, this.getScale() || 1);
    this.placement = placeAnnotations(items, overlays.length ? obstacles.concat(overlays) : obstacles, unit);
    this.placedUnit = unit;
    this.placedScale = this.getScale();
    this.overlayInReach = this.touchesReach(overlays);

    const placement = this.placement;
    this.drawLeaders();
    this.nodes.each(function(d) {
      const p = placement.get(d.a.id);
      this.setAttribute('transform', `translate(${p.x}, ${p.y}) scale(${unit})`);
      this.setAttribute('data-placement', p.name);
      this.classList.toggle('netmap-annotation-crowded', !p.free);
    });
  }

  /**
   * Leader lines (a badge placed away from its target): 1 px lines in the badge
   * colour, from the badge to its device icon or link point, under the badges.
   */
  drawLeaders() {
    if (!this.leaders) {
      this.leaders = this.layer.insert('g', ':first-child').attr('class', 'netmap-annotation-leaders');
    }
    const list = this.shown
      .map(({ a }) => ({ a, l: this.placement.get(a.id)?.leader }))
      .filter(d => d.l);
    const lines = this.leaders.selectAll('.netmap-annotation-leader').data(list, d => d.a.id);
    lines.exit().remove();
    lines.enter().append('line').attr('class', 'netmap-annotation-leader')
      .merge(lines)
      .attr('data-id', d => d.a.id)
      .attr('x1', d => d.l.x1).attr('y1', d => d.l.y1)
      .attr('x2', d => d.l.x2).attr('y2', d => d.l.y2)
      .style('stroke', d => d.a.color || null);
  }

  /** The current placement of an annotation: {x, y, w, h, name, free, leader} (graph units), or null. */
  getPlacement(id) {
    const p = this.placement.get(id);
    return p ? { ...p, leader: p.leader ? { ...p.leader } : null } : null;
  }
}
