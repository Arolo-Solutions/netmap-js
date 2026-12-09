/**
 * LinkRenderer - Renders network links as SVG lines
 */

import { linkKindStyle, LINK_KIND_PROPERTIES } from '../utils/linkKinds.js';
import { linkPosition } from '../utils/linkPosition.js';
import {
  METRIC_LINE_HEIGHT, METRIC_PADDING, metricLabelSize, metricCandidates, placeMetricLabels,
} from '../utils/metricLabels.js';

// Offset step between parallel links (the curve bends by offset * curveFactor)
const PARALLEL_SPACING = 4;
const KIND_PARALLEL_SPACING = 8;
// Margin of the double stroke mask around the link (wider strokes, highlight shadow)
const KIND_MASK_MARGIN = 24;
let kindMaskCount = 0;

/** Half size of the cross drawn on an excluded link. */
const STATE_MARK_HALF = 5;
/** Distance from the middle of the link to that cross, towards the source. */
const STATE_MARK_SHIFT = 26;

/**
 * State classes of links: netmap-link-pruned (grey, dashed) or
 * netmap-link-excluded (grey, dashed, crossed out at the middle).
 */
function applyLinkState(selection) {
  selection
    .classed('netmap-link-pruned', d => d.state === 'pruned')
    .classed('netmap-link-excluded', d => d.state === 'excluded')
    .attr('data-state', d => d.state || null);
}

export class LinkRenderer {
  constructor(svg, model, events, options = {}) {
    this.svg = svg;
    this.model = model;
    this.events = events;
    this.linkGroup = svg.insert('g', ':first-child').attr('class', 'netmap-links');
    this.metricsLayer = null; // Created lazily to ensure correct z-order
    this.labelsLayer = null;  // Created lazily to ensure correct z-order
    this.selection = options.selection || null;
    this.highlights = options.highlights || null;
    this.showUtilization = true;
    this.metricsConfig = options.metrics || {};
    this.metricBox = options.metricBox || false;
    this.curveFactor = options.curveFactor !== undefined ? options.curveFactor : 5;
    this.defaultMetric = options.defaultMetric || null;
    this.activeMetric = undefined; // Will be initialized on first render (null = none, string = metric key)
    // Rectangles (graph units) the metric labels must not overlap: device, group,
    // link and interface labels (set by TopologyView). None by default.
    this.obstacleSource = options.obstacleSource || null;
    this.metricWidths = new Map();   // drawn metric text widths, by text
    this.metricPlacement = new Map(); // link id -> {x, y, w, h, name, free}
    this.utilizationScale = d3.scaleThreshold().domain([50, 70, 90]).range(['#00cc00', '#0066cc', '#ff9900', '#ff0000']);
  }

  ensureLayers() {
    // Create metrics and labels layers on first render (after other renderers have created their groups)
    // Order matters: later layers appear on top in SVG
    if (!this.linkLabelsLayer) {
      this.linkLabelsLayer = this.svg.append('g').attr('class', 'netmap-link-labels-custom-layer');
    }
    if (!this.metricsLayer) {
      this.metricsLayer = this.svg.append('g').attr('class', 'netmap-link-metrics-layer');
    }
    if (!this.labelsLayer) {
      this.labelsLayer = this.svg.append('g').attr('class', 'netmap-link-labels-layer');
    }
  }

  /**
   * Draws the links and their labels. The metric labels are placed clear of
   * the other labels at the end (placeMetrics), unless `placeMetrics` is false:
   * the caller then calls placeMetrics() itself once the device and group
   * labels it reads are placed.
   */
  render({ placeMetrics = true } = {}) {
    this.ensureLayers();

    if (this.activeMetric === undefined) {
      this.initializeActiveMetric();
    }

    // Process links for collapsed groups
    const allLinks = Array.from(this.model.links.values());
    const processedLinks = [];
    const seenGroupPairs = new Set();

    for (const link of allLinks) {
      const srcEp = this.getEffectiveEndpoint(link.sourceDevice);
      const tgtEp = this.getEffectiveEndpoint(link.targetDevice);

      // Skip internal links (both in same collapsed group)
      if (srcEp.type === 'group' && tgtEp.type === 'group' &&
          srcEp.group.id === tgtEp.group.id) continue;

      // Dedupe links to same group pair
      const srcId = srcEp.type === 'group' ? `g:${srcEp.group.id}` : `d:${srcEp.device.id}`;
      const tgtId = tgtEp.type === 'group' ? `g:${tgtEp.group.id}` : `d:${tgtEp.device.id}`;
      const pairKey = [srcId, tgtId].sort().join('::');

      if (srcEp.type === 'group' || tgtEp.type === 'group') {
        if (seenGroupPairs.has(pairKey)) continue;
        seenGroupPairs.add(pairKey);
      }

      processedLinks.push({ ...link, _srcEp: srcEp, _tgtEp: tgtEp });
    }

    this.calculateOffsets(processedLinks);
    const self = this;

    const lines = this.linkGroup.selectAll('.netmap-link').data(processedLinks, d => d.id);

    const enter = lines.enter()
      .append('g')
      .attr('class', 'netmap-link')
      .attr('data-id', d => d.id);

    enter.append('path').attr('class', 'netmap-link-line netmap-link-line-source');
    enter.append('path').attr('class', 'netmap-link-line netmap-link-line-target');
    enter.append('path').attr('class', 'netmap-link-hover').attr('stroke', 'transparent').attr('stroke-width', 12);
    enter.append('path').attr('class', 'netmap-link-arrow');
    enter.append('path').attr('class', 'netmap-link-state-mark');

    enter.select('.netmap-link-hover')
      .on('click', (event, d) => { event.stopPropagation(); self.events.emit('link:click', { link: d, event, ...self.clickPosition(d, event) }); })
      .on('contextmenu', (event, d) => { event.preventDefault(); self.events.emit('link:contextmenu', { link: d, event, ...self.clickPosition(d, event) }); })
      .on('mouseenter', function(event, d) {
        self.events.emit('link:hover', { link: d, event });
        d3.select(this.parentNode).classed('netmap-link-hovered', true);
        self.labelsLayer.selectAll(`.netmap-link-label-group[data-link="${d.id}"]`).classed('netmap-link-label-visible', true);
      })
      .on('mouseleave', function(event, d) {
        self.events.emit('link:hoverout', { link: d, event });
        d3.select(this.parentNode).classed('netmap-link-hovered', false);
        self.labelsLayer.selectAll(`.netmap-link-label-group[data-link="${d.id}"]`).classed('netmap-link-label-visible', false);
      });

    const all = lines.merge(enter);
    const metricsData = [];

    all.each(function(d) {
      const g = d3.select(this);

      // Use effective endpoints for position
      const srcX = d._srcEp?.x ?? d.sourceDevice.x;
      const srcY = d._srcEp?.y ?? d.sourceDevice.y;
      const tgtX = d._tgtEp?.x ?? d.targetDevice.x;
      const tgtY = d._tgtEp?.y ?? d.targetDevice.y;

      // Ensure consistent curve direction for parallel links regardless of source/target order
      // Negate offset if link direction is "reversed" (source ID > target ID alphabetically)
      const srcId = d._srcEp?.type === 'group' ? d._srcEp.group.id : d.source.device;
      const tgtId = d._tgtEp?.type === 'group' ? d._tgtEp.group.id : d.target.device;
      const isReversed = srcId > tgtId;
      const curveOffset = isReversed ? -(d._offset || 0) : (d._offset || 0);

      const paths = self.calcCurvePaths(srcX, srcY, tgtX, tgtY, curveOffset);

      // Store paths data for use by PathRenderer (on both processed and original link)
      d._paths = paths;
      const originalLink = self.model.links.get(d.id);
      if (originalLink) originalLink._paths = paths;

      const statusClass = d.status === 'down' ? 'netmap-link-status-down' : '';
      const dashArray = d.dashed ? (d.dashed === true ? '4, 4' : d.dashed) : null;

      g.select('.netmap-link-line-source')
        .attr('d', paths.source)
        .attr('class', `netmap-link-line netmap-link-line-source ${statusClass}`)
        .style('stroke', self.getColorForSide(d, 'source'))
        .style('stroke-dasharray', dashArray);

      // For directional links, shorten target line to stop at arrowhead (with slight overlap)
      let targetPath = paths.target;
      if (d.directional) {
        const angle = paths.targetAngle;
        // Arrow tip is 16px from device, arrow body is 12px long, overlap by 2px to avoid glitch
        const shortenedX = paths.targetX - Math.cos(angle) * 26;
        const shortenedY = paths.targetY - Math.sin(angle) * 26;
        // Rebuild target path with shortened endpoint
        targetPath = paths.target.replace(
          /(-?\d+\.?\d*)\s+(-?\d+\.?\d*)$/,
          `${shortenedX} ${shortenedY}`
        );
      }

      g.select('.netmap-link-line-target')
        .attr('d', targetPath)
        .attr('class', `netmap-link-line netmap-link-line-target ${statusClass}`)
        .style('stroke', self.getColorForSide(d, 'target'))
        .style('stroke-dasharray', dashArray);

      self.applyKind(this, d.kind, paths, targetPath, dashArray);

      g.select('.netmap-link-hover')
        .attr('d', paths.full);

      // Cross on the drawn link, shown for state 'excluded': a little before the
      // middle (towards the source) so the metric label at the middle stays clear
      const mark = self.stateMarkPoint(paths.curve);
      const m = STATE_MARK_HALF;
      g.select('.netmap-link-state-mark')
        .attr('d', `M ${mark.x - m} ${mark.y - m} L ${mark.x + m} ${mark.y + m} ` +
          `M ${mark.x + m} ${mark.y - m} L ${mark.x - m} ${mark.y + m}`);

      // Handle directional arrow (points source → target, positioned 16px from device center)
      const arrowPath = g.select('.netmap-link-arrow');
      if (d.directional) {
        const angle = paths.targetAngle;
        const rotation = angle * 180 / Math.PI;
        const arrowColor = self.getColorForSide(d, 'target');

        // Position arrow tip 16px from device center along the curve tangent
        const arrowX = paths.targetX - Math.cos(angle) * 16;
        const arrowY = paths.targetY - Math.sin(angle) * 16;

        arrowPath
          .attr('d', 'M -12 -4 L 0 0 L -12 4 z')
          .attr('transform', `translate(${arrowX}, ${arrowY}) rotate(${rotation})`)
          .style('fill', arrowColor)
          .style('display', null);
      } else {
        arrowPath.style('display', 'none');
      }

      // Use actual link start/end points (includes parallel offset)
      const labelAngle = Math.atan2(paths.endY - paths.startY, paths.endX - paths.startX);

      // Collect interface label data
      const srcLabel = d._srcEp?.type === 'group' ? '' : d.source.interface;
      const tgtLabel = d._tgtEp?.type === 'group' ? '' : d.target.interface;

      // Calculate label dimensions (same formula as renderAllLabels)
      const labelPadding = 1;
      const labelHeight = 10;
      const srcLabelWidth = srcLabel ? srcLabel.length * 4 + labelPadding * 2 : 0;
      const tgtLabelWidth = tgtLabel ? tgtLabel.length * 4 + labelPadding * 2 : 0;

      // Fixed margin from device to label edge
      const labelMargin = 20;

      // Calculate distance from label center to closest edge along link direction
      // Label is always horizontal, so we need to find where a ray from center
      // in the link direction intersects the label rectangle
      const absCos = Math.abs(Math.cos(labelAngle));
      const absSin = Math.abs(Math.sin(labelAngle));

      let srcEdgeDist = 0;
      if (srcLabel) {
        if (absCos < 0.001) {
          srcEdgeDist = labelHeight / 2;
        } else if (absSin < 0.001) {
          srcEdgeDist = srcLabelWidth / 2;
        } else {
          srcEdgeDist = Math.min(srcLabelWidth / (2 * absCos), labelHeight / (2 * absSin));
        }
      }

      let tgtEdgeDist = 0;
      if (tgtLabel) {
        if (absCos < 0.001) {
          tgtEdgeDist = labelHeight / 2;
        } else if (absSin < 0.001) {
          tgtEdgeDist = tgtLabelWidth / 2;
        } else {
          tgtEdgeDist = Math.min(tgtLabelWidth / (2 * absCos), labelHeight / (2 * absSin));
        }
      }

      // Position label center so that the edge closest to device is at labelMargin
      const srcLabelX = paths.startX + Math.cos(labelAngle) * (labelMargin + srcEdgeDist);
      const srcLabelY = paths.startY + Math.sin(labelAngle) * (labelMargin + srcEdgeDist);
      const tgtLabelX = paths.endX - Math.cos(labelAngle) * (labelMargin + tgtEdgeDist);
      const tgtLabelY = paths.endY - Math.sin(labelAngle) * (labelMargin + tgtEdgeDist);

      // Collect metrics data for rendering in separate layer
      metricsData.push({ link: d, midX: paths.midX, midY: paths.midY, curve: paths.curve, angle: labelAngle, offset: d._offset || 0 });

      // Store label data on link for rendering in separate layer
      d._labelData = { srcLabel, tgtLabel, srcLabelX, srcLabelY, tgtLabelX, tgtLabelY };
    });

    all.classed('netmap-link-highlighted', d => !!this.highlights?.hasLink(d.id));
    applyLinkState(all);
    lines.exit().remove();
    this.applySelection();

    // Render all metrics in separate layer (on top of all links)
    this.renderAllMetrics(metricsData);

    // Render custom link labels (on top of metrics)
    this.renderLinkLabels(metricsData);

    // Render all interface labels in separate layer (on top of everything)
    this.renderAllLabels(processedLinks);

    // Move the metric labels off the other labels (all drawn above)
    if (placeMetrics) this.placeMetrics();
  }

  renderAllLabels(links) {
    const padding = 1;
    const labelHeight = 10;

    // Build label data
    const labelData = [];
    for (const link of links) {
      const d = link._labelData;
      if (!d) continue;
      if (d.srcLabel) {
        labelData.push({
          id: link.id + '-src',
          linkId: link.id,
          text: d.srcLabel,
          x: d.srcLabelX,
          y: d.srcLabelY,
          width: d.srcLabel.length * 4 + padding * 2
        });
      }
      if (d.tgtLabel) {
        labelData.push({
          id: link.id + '-tgt',
          linkId: link.id,
          text: d.tgtLabel,
          x: d.tgtLabelX,
          y: d.tgtLabelY,
          width: d.tgtLabel.length * 4 + padding * 2
        });
      }
    }

    // Data join for label groups
    const groups = this.labelsLayer.selectAll('.netmap-link-label-group')
      .data(labelData, d => d.id);

    groups.exit().remove();

    const enter = groups.enter()
      .append('g')
      .attr('class', 'netmap-link-label-group')
      .attr('data-link', d => d.linkId);

    enter.append('rect').attr('class', 'netmap-link-label-bg');
    enter.append('text').attr('class', 'netmap-link-label');

    groups.merge(enter).each(function(d) {
      const g = d3.select(this);

      g.select('.netmap-link-label-bg')
        .attr('x', d.x - d.width / 2)
        .attr('y', d.y - labelHeight / 2)
        .attr('width', d.width)
        .attr('height', labelHeight)
        .attr('rx', 2);

      g.select('.netmap-link-label')
        .attr('x', d.x)
        .attr('y', d.y)
        .text(d.text);
    });
  }

  calculateOffsets(links) {
    const pairMap = new Map();
    for (const link of links) {
      const key = [link.source.device, link.target.device].sort().join('::');
      if (!pairMap.has(key)) pairMap.set(key, []);
      pairMap.get(key).push(link);
    }
    for (const parallel of pairMap.values()) {
      // Links with a kind are drawn wider (double stroke): spread their bundle more
      const spacing = parallel.some(link => link.kind) ? KIND_PARALLEL_SPACING : PARALLEL_SPACING;
      parallel.forEach((link, i) => {
        link._offset = parallel.length === 1 ? 0 : (i - (parallel.length - 1) / 2) * spacing;
      });
    }
  }

  calcPosition(x1, y1, x2, y2, offset) {
    if (offset === 0) return { x1, y1, x2, y2 };
    const dx = x2 - x1, dy = y2 - y1, len = Math.sqrt(dx * dx + dy * dy);
    if (len === 0) return { x1, y1, x2, y2 };
    const px = -dy / len, py = dx / len;
    return { x1: x1 + px * offset, y1: y1 + py * offset, x2: x2 + px * offset, y2: y2 + py * offset };
  }

  calcCurvePaths(x1, y1, x2, y2, offset) {
    // Straight lines when curveFactor is 0 (but still apply parallel offset)
    if (this.curveFactor === 0 || offset === 0) {
      const dx = x2 - x1, dy = y2 - y1;
      const len = Math.sqrt(dx * dx + dy * dy);
      if (len > 0 && offset !== 0) {
        const perpX = -dy / len;
        const perpY = dx / len;
        x1 += perpX * offset; y1 += perpY * offset;
        x2 += perpX * offset; y2 += perpY * offset;
      }
      const midX = (x1 + x2) / 2;
      const midY = (y1 + y2) / 2;
      const angle = Math.atan2(y2 - y1, x2 - x1);
      return {
        source: `M ${x1} ${y1} L ${midX} ${midY}`,
        target: `M ${midX} ${midY} L ${x2} ${y2}`,
        full: `M ${x1} ${y1} L ${x2} ${y2}`,
        curve: { x1, y1, cx: midX, cy: midY, x2, y2 },
        midX, midY,
        startX: x1, startY: y1, endX: x2, endY: y2,
        targetX: x2, targetY: y2, targetAngle: angle
      };
    }

    const midX = (x1 + x2) / 2;
    const midY = (y1 + y2) / 2;

    // Calculate control point offset perpendicular to line
    const dx = x2 - x1, dy = y2 - y1;
    const len = Math.sqrt(dx * dx + dy * dy);
    if (len === 0) {
      return {
        source: `M ${x1} ${y1} L ${midX} ${midY}`,
        target: `M ${midX} ${midY} L ${x2} ${y2}`,
        full: `M ${x1} ${y1} L ${x2} ${y2}`,
        curve: { x1, y1, cx: midX, cy: midY, x2, y2 },
        midX, midY,
        startX: x1, startY: y1, endX: x2, endY: y2,
        targetX: x2, targetY: y2, targetAngle: 0
      };
    }

    const perpX = -dy / len;
    const perpY = dx / len;
    const ctrlOffset = offset * this.curveFactor;
    const ctrlX = midX + perpX * ctrlOffset;
    const ctrlY = midY + perpY * ctrlOffset;

    // Split quadratic bezier at t=0.5
    // For Q(P0, C, P1), point at t=0.5 is (P0 + 2*C + P1) / 4
    const curveMidX = (x1 + 2 * ctrlX + x2) / 4;
    const curveMidY = (y1 + 2 * ctrlY + y2) / 4;

    // Control points for split curves
    const ctrl1X = (x1 + ctrlX) / 2;
    const ctrl1Y = (y1 + ctrlY) / 2;
    const ctrl2X = (ctrlX + x2) / 2;
    const ctrl2Y = (ctrlY + y2) / 2;

    // Tangent angle at target (direction from control point to end point)
    const targetAngle = Math.atan2(y2 - ctrlY, x2 - ctrlX);

    // Apply perpendicular offset to start/end for label positioning
    const labelOffset = offset * 2;
    return {
      source: `M ${x1} ${y1} Q ${ctrl1X} ${ctrl1Y} ${curveMidX} ${curveMidY}`,
      target: `M ${curveMidX} ${curveMidY} Q ${ctrl2X} ${ctrl2Y} ${x2} ${y2}`,
      full: `M ${x1} ${y1} Q ${ctrlX} ${ctrlY} ${x2} ${y2}`,
      curve: { x1, y1, cx: ctrlX, cy: ctrlY, x2, y2 },
      midX: curveMidX,
      midY: curveMidY,
      startX: x1 + perpX * labelOffset, startY: y1 + perpY * labelOffset,
      endX: x2 + perpX * labelOffset, endY: y2 + perpY * labelOffset,
      targetX: x2, targetY: y2, targetAngle
    };
  }

  /**
   * Sets data-kind and the --netmap-kind-* properties of a link element from its
   * kind (see utils/linkKinds.js), or removes them for a plain link.
   */
  applyKind(element, kind, paths, targetPath, dashArray) {
    const style = linkKindStyle(kind);
    if (!style) {
      // A plain link has no kind element at all: nothing to do unless it had a kind.
      if (!element.hasAttribute('data-kind')) return;
      element.removeAttribute('data-kind');
      for (const name of LINK_KIND_PROPERTIES) element.style.removeProperty(name);
      const g = d3.select(element);
      g.selectAll('.netmap-link-line').attr('mask', null);
      g.select('.netmap-link-mask').remove();
      return;
    }
    const g = d3.select(element);
    const lines = g.selectAll('.netmap-link-line');
    element.setAttribute('data-kind', kind);
    for (const [name, value] of Object.entries(style)) element.style.setProperty(name, value);

    // Double stroke: the lines are masked by a white rectangle minus the gap stroke,
    // so the middle of the line stays transparent (group tints and links underneath
    // show through). Created on the first kind, removed with the kind.
    let mask = g.select('.netmap-link-mask');
    if (mask.empty()) {
      mask = g.insert('mask', '.netmap-link-hover')
        .attr('class', 'netmap-link-mask')
        .attr('id', `netmap-link-mask-${++kindMaskCount}`)
        .attr('maskUnits', 'userSpaceOnUse');
      mask.append('rect').attr('class', 'netmap-link-mask-area');
      mask.append('path').attr('class', 'netmap-link-gap');
    }
    mask.select('.netmap-link-gap')
      .attr('d', `${paths.source} ${targetPath}`)
      .style('stroke-dasharray', dashArray);

    // The mask covers the link (its curve's control polygon) with a margin.
    const curve = paths.curve;
    const xs = [curve.x1, curve.cx, curve.x2];
    const ys = [curve.y1, curve.cy, curve.y2];
    const x = Math.min(...xs) - KIND_MASK_MARGIN;
    const y = Math.min(...ys) - KIND_MASK_MARGIN;
    const width = Math.max(...xs) - Math.min(...xs) + 2 * KIND_MASK_MARGIN;
    const height = Math.max(...ys) - Math.min(...ys) + 2 * KIND_MASK_MARGIN;
    mask
      .attr('x', x).attr('y', y).attr('width', width).attr('height', height);
    mask.select('.netmap-link-mask-area')
      .attr('x', x).attr('y', y).attr('width', width).attr('height', height);
    lines.attr('mask', `url(#${mask.attr('id')})`);
  }

  getColorForSide(link, side) {
    if (this.selection?.hasLink(link.id)) return 'var(--netmap-selection-color)';
    const highlight = this.highlights?.linkColor(link.id);
    if (highlight) return highlight;
    // A pruned or excluded link is drawn in the state color (CSS), not by utilization
    if (link.state) return null;
    if (!this.showUtilization) return null;
    const endpoint = side === 'source' ? link.source : link.target;
    if (endpoint.utilization === undefined || endpoint.utilization === null) return null;
    return this.utilizationScale(endpoint.utilization);
  }

  /**
   * Where a pointer event falls along the drawn link: {at, nearest}, at from 0
   * (source) to 1 (target) along the drawn line or curve, nearest 'source' or
   * 'target'. {} when the position cannot be computed (no drawn shape yet).
   */
  clickPosition(link, event) {
    const node = this.svg?.node?.();
    if (!node || !event || typeof d3 === 'undefined') return {};
    const [x, y] = d3.pointer(event, node);
    const pos = linkPosition({ x, y }, link._paths?.curve);
    return pos ? { at: pos.at, nearest: pos.nearest } : {};
  }

  /**
   * Where the cross of an excluded link goes on its curve: STATE_MARK_SHIFT
   * before the middle, towards the source, but not before 30% of the link.
   */
  stateMarkPoint(curve) {
    const { x1, y1, cx, cy, x2, y2 } = curve;
    const len = Math.hypot(x2 - x1, y2 - y1);
    const t = len > 0 ? Math.max(0.3, 0.5 - STATE_MARK_SHIFT / len) : 0.5;
    const u = 1 - t;
    return { x: u * u * x1 + 2 * u * t * cx + t * t * x2, y: u * u * y1 + 2 * u * t * cy + t * t * y2 };
  }

  setShowUtilization(show) {
    this.showUtilization = show;
    this.render();
  }

  toggleUtilization() {
    this.showUtilization = !this.showUtilization;
    this.render();
    return this.showUtilization;
  }

  getEffectiveEndpoint(device) {
    const group = this.model.getCollapsedGroupForDevice(device.id);
    if (group) {
      const centroid = this.getGroupCentroid(group);
      return { type: 'group', group, x: centroid.x, y: centroid.y };
    }
    return { type: 'device', device, x: device.x, y: device.y };
  }

  getGroupCentroid(group) {
    const devices = group.resolvedDevices?.filter(d => d?.x !== undefined);
    if (!devices?.length) return { x: 0, y: 0 };
    return {
      x: devices.reduce((s, d) => s + d.x, 0) / devices.length,
      y: devices.reduce((s, d) => s + d.y, 0) / devices.length
    };
  }

  initializeActiveMetric() {
    // Use configured default metric, or null (none) if not specified
    this.activeMetric = this.defaultMetric;
  }

  formatMetricKey(key) {
    const config = this.metricsConfig[key] || {};
    const caseType = config.case || 'upper';

    switch (caseType) {
      case 'lower': return key.toLowerCase();
      case 'capitalize': return key.charAt(0).toUpperCase() + key.slice(1).toLowerCase();
      case 'upper': default: return key.toUpperCase();
    }
  }

  renderAllMetrics(metricsData) {
    const self = this;

    // Build data for each link's metrics
    // metricLabel: false draws no metric label on the link (a twin of
    // another link that already shows the same metric, for instance); the
    // metrics stay in its tooltip.
    const linkMetrics = metricsData.filter(({ link }) => link.metricLabel !== false).map(({ link, midX, midY, curve }) => {
      const sourceMetrics = link.source.metrics || {};
      const targetMetrics = link.target.metrics || {};

      const metricKeys = [...new Set([...Object.keys(sourceMetrics), ...Object.keys(targetMetrics)])]
        .filter(key => this.activeMetric !== null && key === this.activeMetric);

      const labels = metricKeys.map((key, index) => {
        const sourceVal = sourceMetrics[key];
        const targetVal = targetMetrics[key];
        const threshold = this.metricsConfig[key]?.threshold || 0;

        let isSame = sourceVal === targetVal;
        let isClose = false;

        if (!isSame && sourceVal !== undefined && targetVal !== undefined && threshold > 0) {
          const maxVal = Math.max(Math.abs(sourceVal), Math.abs(targetVal));
          if (maxVal > 0) {
            const diff = Math.abs(sourceVal - targetVal);
            const diffPercent = (diff / maxVal) * 100;
            isClose = diffPercent <= threshold;
          }
        }

        let label = '';
        const formattedKey = this.formatMetricKey(key);
        if ((isSame || isClose) && sourceVal !== undefined) {
          const suffix = isClose ? '*' : '';
          label = `${formattedKey}: ${sourceVal}${suffix}`;
        } else if (sourceVal !== undefined || targetVal !== undefined) {
          const srcText = sourceVal !== undefined ? sourceVal : '-';
          const tgtText = targetVal !== undefined ? targetVal : '-';
          label = `${formattedKey}: ${srcText}/${tgtText}`;
        }

        return { key, label, index };
      }).filter(d => d.label);

      return { id: link.id, midX, midY, curve: curve || null, labels };
    }).filter(d => d.labels.length > 0);

    // Data join for metric groups
    const groups = this.metricsLayer.selectAll('.netmap-link-metrics')
      .data(linkMetrics, d => d.id);

    groups.exit().remove();

    const enter = groups.enter()
      .append('g')
      .attr('class', 'netmap-link-metrics');

    enter.append('rect').attr('class', 'netmap-link-metric-box');

    groups.merge(enter).each(function(d) {
      const g = d3.select(this).attr('data-link', d.id);

      // Data join for text labels
      const texts = g.selectAll('.netmap-link-metric')
        .data(d.labels, l => l.key);
      // New or removed lines: draw the label again even at the same position
      if (!texts.enter().empty() || !texts.exit().empty()) this._metricDrawn = null;

      texts.exit().remove();

      texts.enter()
        .append('text')
        .attr('class', 'netmap-link-metric')
        .merge(texts)
        .text(l => l.label)
        .each(function(l) { if (!self.metricBox) self.measureMetric(this, l.label); });

      // Size kept clear: the drawn box when shown (5 per character, as before),
      // else the drawn text widths. At the middle of the link until
      // placeMetrics() places and draws it.
      Object.assign(d, metricLabelSize(d.labels, self.metricBox ? null : text => self.metricWidths.get(text)));
      d.x = d.midX;
      d.y = d.midY;
    });
  }

  /** Measures a drawn metric text once per text (0, not cached, when hidden). */
  measureMetric(el, text) {
    if (this.metricWidths.has(text) || !el.getComputedTextLength) return;
    const w = el.getComputedTextLength();
    if (w > 0) this.metricWidths.set(text, w);
  }

  /**
   * Draws one metric label (box and lines) centered at (x, y). Skipped when the
   * label is already drawn there with the same size, lines and box (large maps:
   * most labels do not move during a drag).
   */
  drawMetric(el, d, x, y) {
    d.x = x;
    d.y = y;
    const key = `${x},${y},${d.w},${d.h},${this.metricBox},${d.labels.length}`;
    if (el._metricDrawn === key) return;
    el._metricDrawn = key;
    const boxY = y - d.h / 2;
    const g = d3.select(el);
    const bgRect = g.select('.netmap-link-metric-box');
    if (this.metricBox) {
      bgRect
        .attr('x', x - d.w / 2)
        .attr('y', boxY)
        .attr('width', d.w)
        .attr('height', d.h)
        .attr('rx', 3)
        .classed('netmap-link-metric-bg-visible', true);
    } else {
      bgRect.classed('netmap-link-metric-bg-visible', false);
    }
    g.selectAll('.netmap-link-metric')
      .attr('x', x)
      .attr('y', l => boxY + METRIC_PADDING + 8 + l.index * METRIC_LINE_HEIGHT);
  }

  /**
   * Places the metric labels (see utils/metricLabels.js): each one at the middle
   * of its link, or, when that overlaps another metric label or one of the
   * obstacles (obstacleSource: device, group, link and interface labels), at the
   * first free position sliding along the link, then beside it. Links are taken
   * in drawing order. Sets data-placement on each label, and the class
   * netmap-link-metrics-crowded when no position was free.
   */
  placeMetrics() {
    if (!this.metricsLayer) return;
    const groups = this.metricsLayer.selectAll('.netmap-link-metrics');
    const data = groups.data();
    if (!data.length) {
      this.metricPlacement = new Map();
      return;
    }
    const obstacles = this.obstacleSource ? this.obstacleSource() : [];
    const items = data.map(d => ({
      id: d.id,
      w: d.w,
      h: d.h,
      candidates: d.curve ? metricCandidates(d.curve, d.w, d.h) : [{ name: 'middle', x: d.midX, y: d.midY }],
    }));
    const placement = placeMetricLabels(items, obstacles);
    this.metricPlacement = placement;
    const self = this;
    groups.each(function(d) {
      const p = placement.get(d.id);
      self.drawMetric(this, d, p.x, p.y);
      d.placement = p.name;
      if (this.getAttribute('data-placement') !== p.name) this.setAttribute('data-placement', p.name);
      if (this.classList.contains('netmap-link-metrics-crowded') === p.free) {
        this.classList.toggle('netmap-link-metrics-crowded', !p.free);
      }
    });
  }

  /** Where the metric label of a link is drawn: {x, y, w, h, name, free}, or null. */
  getMetricPlacement(id) {
    const p = this.metricPlacement.get(id);
    return p ? { ...p } : null;
  }

  renderLinkLabels(metricsData) {
    const padding = 2;
    const lineHeight = 11;

    // Filter links that have labels
    const labelData = metricsData
      .filter(({ link }) => link.label && link.labelVisible !== false)
      .map(({ link, midX, midY }) => ({
        id: link.id,
        label: link.label,
        x: midX,
        y: midY,
        width: link.label.length * 5 + padding * 2
      }));

    // Data join
    const groups = this.linkLabelsLayer.selectAll('.netmap-link-label-custom')
      .data(labelData, d => d.id);

    groups.exit().remove();

    const enter = groups.enter()
      .append('g')
      .attr('class', 'netmap-link-label-custom');

    enter.append('rect').attr('class', 'netmap-link-label-custom-bg');
    enter.append('text').attr('class', 'netmap-link-label-custom-text');

    groups.merge(enter).each(function(d) {
      const g = d3.select(this);
      const boxWidth = d.width;
      const boxHeight = lineHeight + padding * 2;

      g.select('.netmap-link-label-custom-bg')
        .attr('x', d.x - boxWidth / 2)
        .attr('y', d.y - boxHeight / 2)
        .attr('width', boxWidth)
        .attr('height', boxHeight)
        .attr('rx', 3);

      g.select('.netmap-link-label-custom-text')
        .attr('x', d.x)
        .attr('y', d.y)
        .attr('text-anchor', 'middle')
        .attr('dominant-baseline', 'middle')
        .text(d.label);
    });
  }

  setMetricStyle(enabled) {
    this.metricBox = enabled;
    this.render();
  }

  getAllMetricKeys() {
    const keys = new Set();
    for (const link of this.model.links.values()) {
      for (const key of Object.keys(link.source.metrics || {})) keys.add(key);
      for (const key of Object.keys(link.target.metrics || {})) keys.add(key);
    }
    return Array.from(keys);
  }

  setActiveMetric(key) {
    // key can be null (none) or a metric key string
    this.activeMetric = key;
    this.render();
  }

  getActiveMetric() {
    if (this.activeMetric === undefined) {
      return this.defaultMetric;
    }
    return this.activeMetric;
  }

  updateSingle(id) {
    const link = this.model.getLink(id);
    if (link) this.render();
  }

  /**
   * Marks the selected links: class netmap-link-selected, lines and arrow in the
   * selection color (--netmap-selection-color, set on the link when given).
   */
  applySelection() {
    const self = this;
    const sel = this.selection;
    const color = sel?.color || null;
    this.linkGroup.selectAll('.netmap-link').each(function(d) {
      const selected = !!sel && sel.hasLink(d.id);
      this.classList.toggle('netmap-link-selected', selected);
      if (selected && color) this.style.setProperty('--netmap-selection-color', color);
      else this.style.removeProperty('--netmap-selection-color');
      const g = d3.select(this);
      g.select('.netmap-link-line-source').style('stroke', self.getColorForSide(d, 'source'));
      g.select('.netmap-link-line-target').style('stroke', self.getColorForSide(d, 'target'));
      if (d.directional) g.select('.netmap-link-arrow').style('fill', self.getColorForSide(d, 'target'));
    });
  }
}
