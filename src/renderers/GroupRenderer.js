/**
 * GroupRenderer - Renders group backgrounds behind devices using convex hull
 * with proper edge offset for consistent padding.
 *
 * A device may be in several groups: each hull includes it. Groups may nest
 * (`parent`): a parent hull has one nest margin of padding per level of child
 * groups, so it encloses its children's hulls; parents are drawn first, children
 * on top. A collapsed group hides its descendants in its icon.
 */

import { deviceIcons } from '../icons/devices.js';
import { LabelPositioner } from '../utils/LabelPositioner.js';
import { dragFilter } from '../interactions/Drag.js';
import { statusColor } from '../utils/status.js';
import { GROUP_PADDING, GROUP_NEST_MARGIN, groupPadding, placeGroupLabels } from '../utils/groupLayout.js';

export class GroupRenderer {
  constructor(svg, model, events, options = {}) {
    this.svg = svg;
    this.model = model;
    this.events = events;
    // Insert as first child so groups render behind everything (links, paths, devices)
    this.groupLayer = svg.insert('g', ':first-child').attr('class', 'netmap-groups');
    // Group labels layer (rendered after backgrounds, before devices)
    this.groupLabelLayer = svg.insert('g', '.netmap-devices').attr('class', 'netmap-group-labels');
    // Group icons layer (rendered with devices, on top)
    this.groupIconLayer = svg.append('g').attr('class', 'netmap-group-icons');
    this.padding = options.padding || GROUP_PADDING;
    this.nestMargin = options.nestMargin || GROUP_NEST_MARGIN;
    // Group labels prefer bottom center first
    this.labelPositioner = new LabelPositioner({
      centeredPositions: [
        { dx: 0, dy: 28, anchor: 'middle' },     // bottom center
        { dx: 0, dy: -22, anchor: 'middle' },    // top center
        { dx: -24, dy: 4, anchor: 'end' },       // left center
        { dx: 24, dy: 4, anchor: 'start' },      // right center
      ],
      cornerPositions: [
        { dx: 22, dy: 20, anchor: 'start' },     // bottom-right
        { dx: -22, dy: 20, anchor: 'end' },      // bottom-left
        { dx: 22, dy: -14, anchor: 'start' },    // top-right
        { dx: -22, dy: -14, anchor: 'end' },     // top-left
      ]
    });

    // Setup group drag behavior (switched off with setDraggable(false))
    this.draggable = true;
    this.setupGroupDrag();
  }

  setupGroupDrag() {
    const self = this;
    this.groupDrag = d3.drag()
      .filter(dragFilter(() => this.draggable))
      .on('start', function(event, d) {
        d3.select(this).classed('netmap-group-dragging', true);
        // Store initial positions of the devices that belong to this group alone
        // (with its child groups): devices shared with another group stay put
        const devices = self.model.getGroupDragDevices(d.id);
        d._dragOffsets = devices.map(device => ({
          device,
          offsetX: device.x - event.x,
          offsetY: device.y - event.y
        }));
        self.events.emit('group:dragstart', { group: d, event });
      })
      .on('drag', function(event, d) {
        // Move all devices by the drag delta
        if (self.draggable && d._dragOffsets) {
          for (const { device, offsetX, offsetY } of d._dragOffsets) {
            device.x = event.x + offsetX;
            device.y = event.y + offsetY;
            device.fx = device.x;
            device.fy = device.y;
          }
        }
        self.events.emit('group:drag', { group: d, event });
      })
      .on('end', function(event, d) {
        d3.select(this).classed('netmap-group-dragging', false);
        delete d._dragOffsets;
        self.events.emit('group:dragend', { group: d, event });
      });
  }

  setDraggable(draggable) {
    this.draggable = !!draggable;
  }

  render() {
    this.renderBackgrounds();
    this.renderBackgroundLabels();
    this.renderCollapsedIcons();
  }

  /**
   * Highlighted groups drawn expanded (not collapsed, not inside a collapsed
   * ancestor), outermost first so children are drawn and hit on top of parents.
   */
  expandedGroups() {
    return Array.from(this.model.groups.values())
      .filter(g => g.highlighted && !this.model.isGroupCollapsed(g.id) && !this.model.isGroupHidden(g.id))
      .sort((a, b) => (a._depth || 0) - (b._depth || 0));
  }

  /** Hull padding of a group: wider by one nest margin per level of child groups. */
  getGroupPadding(group) {
    return groupPadding(group, this.padding, this.nestMargin);
  }

  /**
   * Points the hull of an expanded group goes around: its visible devices, and the
   * icon center of each collapsed descendant instead of the devices hidden in it.
   */
  getGroupPoints(group) {
    const points = [];
    const seen = new Set();
    for (const device of group.resolvedDevices || []) {
      if (!device || device.x === undefined) continue;
      const collapsed = this.model.getCollapsedGroupForDevice(device.id);
      if (collapsed && collapsed !== group) {
        if (seen.has(collapsed.id)) continue;
        seen.add(collapsed.id);
        const c = this.getGroupCentroid(collapsed);
        points.push([c.x, c.y]);
      } else {
        points.push([device.x, device.y]);
      }
    }
    // Same point twice (devices on top of each other) would give a zero-length hull edge
    const keys = new Set();
    return points.filter(p => {
      const k = `${p[0]},${p[1]}`;
      return !keys.has(k) && keys.add(k);
    });
  }

  renderBackgrounds() {
    // Only show backgrounds for highlighted groups that are NOT collapsed
    const groups = this.expandedGroups();

    const paths = this.groupLayer.selectAll('.netmap-group')
      .data(groups, d => d.id);

    paths.exit().remove();

    const enter = paths.enter()
      .append('path')
      .attr('class', 'netmap-group')
      .attr('data-id', d => d.id);

    const merged = paths.merge(enter);
    merged.order();
    merged.each((d, i, nodes) => {
      const pathData = this.calculateHullPath(d);
      if (!pathData) return;

      d3.select(nodes[i])
        .attr('d', pathData)
        .style('fill', d.color || null)
        .style('pointer-events', 'all')
        .call(this.groupDrag);
    });
  }

  renderBackgroundLabels() {
    const self = this;
    const groups = this.expandedGroups();

    // Calculate bounding boxes and centroids for each group
    groups.forEach(g => {
      g._bounds = this.getGroupBounds(g);
      g._centroid = this.getGroupCentroid(g);
    });

    // Place the labels, outermost first, clear of each other and of the devices
    const obstacles = Array.from(this.model.devices.values())
      .filter(d => d.x !== undefined && !this.model.getCollapsedGroupForDevice(d.id))
      .map(d => ({ minX: d.x - 20, maxX: d.x + 20, minY: d.y - 20, maxY: d.y + 20 }));
    const positions = placeGroupLabels(groups.map(g => ({
      id: g.id,
      text: g.name || g.id,
      toggle: this.showsToggle(g),
      bounds: g._bounds,
      padding: this.getGroupPadding(g),
      cx: g._centroid.x,
    })), obstacles);
    groups.forEach(g => { g._labelBox = positions[g.id].box; });

    // Render labels
    const labels = this.groupLabelLayer.selectAll('.netmap-group-label')
      .data(groups, d => d.id);

    labels.exit().remove();

    const enter = labels.enter()
      .append('g')
      .attr('class', 'netmap-group-label netmap-group-label-expanded');

    enter.append('text')
      .attr('class', 'netmap-group-label-text');

    // Toggle button
    const toggleEnter = enter.append('g')
      .attr('class', 'netmap-group-toggle');

    toggleEnter.append('circle')
      .attr('r', 8)
      .attr('class', 'netmap-group-toggle-bg');

    toggleEnter.append('line')
      .attr('x1', -4).attr('x2', 4).attr('y1', 0).attr('y2', 0)
      .attr('class', 'netmap-group-toggle-icon');

    toggleEnter.on('click', function(event, d) {
      event.stopPropagation();
      self.events.emit('group:click', { group: d, event });
    }).on('contextmenu', function(event, d) {
      event.preventDefault();
      self.events.emit('group:contextmenu', { group: d, event });
    });

    const mergedLabels = labels.merge(enter);
    mergedLabels.order();
    mergedLabels.each(function(d) {
      const g = d3.select(this);
      g.attr('data-id', d.id);

      // Position label above the group (or where placeGroupLabels found room)
      const { x: labelX, y: labelY } = positions[d.id];

      g.attr('transform', `translate(${labelX}, ${labelY})`);

      // Update text (centered)
      g.select('.netmap-group-label-text')
        .attr('text-anchor', 'middle')
        .style('fill', d.color || null)
        .text(d.name || d.id);

      // Position and show/hide toggle button
      const toggle = g.select('.netmap-group-toggle');
      if (self.showsToggle(d)) {
        const textWidth = (d.name || d.id).length * 11;

        toggle.attr('transform', `translate(${textWidth / 2 + 20}, -6)`)
          .style('display', null);

        toggle.select('.netmap-group-toggle-bg')
          .style('fill', d.color || null);
      } else {
        toggle.style('display', 'none');
      }
    });
  }

  /** The collapse button is shown on groups that can collapse (collapsible, no overlap). */
  showsToggle(group) {
    return this.model.canCollapseGroup(group.id);
  }

  getGroupBounds(group) {
    const points = this.getGroupPoints(group);
    if (!points.length) return { minX: 0, minY: 0, maxX: 0, maxY: 0 };

    return {
      minX: Math.min(...points.map(p => p[0])),
      minY: Math.min(...points.map(p => p[1])),
      maxX: Math.max(...points.map(p => p[0])),
      maxY: Math.max(...points.map(p => p[1]))
    };
  }

  renderCollapsedIcons() {
    const self = this;
    const collapsed = Array.from(this.model.collapsedGroups)
      .map(id => this.model.getGroup(id))
      .filter(g => g && g.collapsible && !this.model.isGroupHidden(g.id));

    const icons = this.groupIconLayer.selectAll('.netmap-group-icon')
      .data(collapsed, d => d.id);

    icons.exit().remove();

    const enter = icons.enter()
      .append('g')
      .attr('class', 'netmap-group-icon')
      .attr('data-id', d => d.id)
      .style('cursor', 'pointer');

    enter.append('circle')
      .attr('r', 24)
      .attr('class', 'netmap-group-icon-bg');

    enter.append('g')
      .attr('class', 'netmap-group-icon-svg')
      .attr('transform', 'translate(-20, -20)');

    // Status dot at the top right of the icon, like the status dot of a device (hidden
    // without status): drawn after the icon so the icon does not cover it.
    enter.append('circle')
      .attr('class', 'netmap-group-icon-status')
      .attr('cx', 17)
      .attr('cy', -17)
      .attr('r', 6);

    enter.append('text')
      .attr('class', 'netmap-group-icon-label')
      .attr('text-anchor', 'middle')
      .attr('dy', '0.35em');

    enter.append('text')
      .attr('class', 'netmap-group-icon-name')
      .attr('text-anchor', 'middle')
      .attr('y', 30);

    // Expand toggle button
    const expandToggle = enter.append('g')
      .attr('class', 'netmap-group-expand');

    expandToggle.append('circle')
      .attr('r', 8)
      .attr('class', 'netmap-group-toggle-bg');

    expandToggle.append('line')
      .attr('x1', -4).attr('x2', 4).attr('y1', 0).attr('y2', 0)
      .attr('class', 'netmap-group-toggle-icon');

    expandToggle.append('line')
      .attr('x1', 0).attr('x2', 0).attr('y1', -4).attr('y2', 4)
      .attr('class', 'netmap-group-toggle-icon');

    // Apply event handlers and drag to both new and existing elements
    const merged = icons.merge(enter);
    merged.on('click', function(event, d) {
      event.stopPropagation();
      self.events.emit('group:click', { group: d, event });
    }).on('contextmenu', function(event, d) {
      event.preventDefault();
      self.events.emit('group:contextmenu', { group: d, event });
    }).call(this.groupDrag);

    merged.each(function(d) {
      const centroid = self.getGroupCentroid(d);
      // Store centroid for label positioning
      d._centroid = centroid;
      const group = d3.select(this);
      group.attr('transform', `translate(${centroid.x}, ${centroid.y})`);

      const hasIcon = d.icon && deviceIcons[d.icon];
      const iconSvg = group.select('.netmap-group-icon-svg');
      const textLabel = group.select('.netmap-group-icon-label');
      const nameLabel = group.select('.netmap-group-icon-name');
      const circleBg = group.select('.netmap-group-icon-bg');

      const expandBtn = group.select('.netmap-group-expand');

      if (hasIcon) {
        iconSvg.html(deviceIcons[d.icon]).style('display', null).style('color', d.color || null);
        textLabel.style('display', 'none');
        // Keep circle as invisible hit area for drag (don't use display:none)
        circleBg.style('display', null).style('fill', 'transparent').style('stroke', 'none');
        nameLabel.text(d.name || d.id).style('display', null);
        // Position expand button next to name label (same line)
        const textWidth = (d.name || d.id).length * 7;
        expandBtn.attr('transform', `translate(${textWidth / 2 + 12}, 26)`)
          .select('.netmap-group-toggle-bg').style('fill', d.color || null);
      } else {
        iconSvg.style('display', 'none');
        textLabel.text(d.name || d.id).style('display', null);
        // Reset circle to visible with proper styling
        circleBg.style('display', null).style('fill', d.color || null).style('stroke', null);
        nameLabel.style('display', 'none');
        // Position expand button at top-right corner
        expandBtn.attr('transform', 'translate(24, -24)')
          .select('.netmap-group-toggle-bg').style('fill', d.color || null);
      }
    });

    this.applyStatus(merged);

    // Position labels for groups with custom icons
    this.positionGroupLabels(collapsed);
  }

  /**
   * Draws the status of collapsed group icons: the dot color (same colors as
   * the device status, custom statuses included) and the data-status attribute.
   * No status: no dot, no attribute.
   */
  applyStatus(icons) {
    icons.attr('data-status', d => d.status || null);
    icons.select('.netmap-group-icon-status')
      .style('fill', d => statusColor(d.status))
      .style('display', d => d.status ? null : 'none');
  }

  /** Redraws the status of one collapsed group icon (no-op when expanded). */
  updateStatus(id) {
    this.applyStatus(this.groupIconLayer.selectAll('.netmap-group-icon').filter(d => d.id === id));
  }

  positionGroupLabels(collapsed) {
    // Only position labels for groups with custom icons
    const groupsWithIcons = collapsed.filter(g => g.icon && deviceIcons[g.icon]);
    if (!groupsWithIcons.length) return;

    // Create virtual items with centroid positions for label positioning
    const items = groupsWithIcons.map(g => ({
      id: g.id,
      name: g.name || g.id,
      x: g._centroid?.x || 0,
      y: g._centroid?.y || 0,
      _group: g
    }));

    // Get visible devices as obstacles
    const devices = Array.from(this.model.devices.values())
      .filter(d => !this.model.getCollapsedGroupForDevice(d.id));
    const links = Array.from(this.model.links.values());

    // Combine devices and group icons as obstacles
    const obstacles = [...devices, ...items];

    this.labelPositioner.positionLabels(items, obstacles, links);

    // Apply positions to name labels and expand buttons
    this.groupIconLayer.selectAll('.netmap-group-icon').each(function(d) {
      const item = items.find(i => i.id === d.id);
      if (item && item._labelPos) {
        const pos = item._labelPos;
        const g = d3.select(this);

        g.select('.netmap-group-icon-name')
          .attr('x', pos.dx)
          .attr('y', pos.dy)
          .attr('text-anchor', pos.anchor);

        // Position expand button next to the repositioned label
        const textWidth = (d.name || d.id).length * 7;
        let buttonX = pos.dx;
        if (pos.anchor === 'middle') buttonX += textWidth / 2 + 12;
        else if (pos.anchor === 'start') buttonX += textWidth + 12;
        else buttonX += 12;

        g.select('.netmap-group-expand')
          .attr('transform', `translate(${buttonX}, ${pos.dy - 4})`);
      }
    });
  }

  getGroupCentroid(group) {
    const devices = group.resolvedDevices?.filter(d => d?.x !== undefined);
    if (!devices?.length) return { x: 0, y: 0 };
    return {
      x: devices.reduce((s, d) => s + d.x, 0) / devices.length,
      y: devices.reduce((s, d) => s + d.y, 0) / devices.length
    };
  }

  calculateHullPath(group) {
    const points = this.getGroupPoints(group);
    if (!points.length) return null;
    const padding = this.getGroupPadding(group);

    if (points.length === 1) {
      const [x, y] = points[0];
      return this.circlePath(x, y, padding);
    }

    if (points.length === 2) {
      return this.capsulePath(points[0], points[1], padding);
    }

    const hull = d3.polygonHull(points);
    if (!hull) {
      // Collinear points: the capsule around the two extreme ones
      const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
      return this.capsulePath(sorted[0], sorted[sorted.length - 1], padding);
    }

    // Use rounded offset path with circular arcs at corners
    return this.roundedOffsetPath(hull, padding);
  }

  roundedOffsetPath(hull, offset) {
    const n = hull.length;

    // Calculate outward normals for each edge
    // D3 polygonHull returns CCW order, but in SVG coords (Y down) we need to adjust
    const normals = [];
    for (let i = 0; i < n; i++) {
      const p1 = hull[i];
      const p2 = hull[(i + 1) % n];
      const dx = p2[0] - p1[0];
      const dy = p2[1] - p1[1];
      const len = Math.sqrt(dx * dx + dy * dy);
      // Outward normal for CCW hull in SVG coordinates
      normals.push([-dy / len, dx / len]);
    }

    let path = '';

    for (let i = 0; i < n; i++) {
      const prevIdx = (i - 1 + n) % n;
      const p = hull[i];
      const n1 = normals[prevIdx]; // normal of incoming edge
      const n2 = normals[i];       // normal of outgoing edge

      // Offset points along each edge at this corner
      const p1 = [p[0] + n1[0] * offset, p[1] + n1[1] * offset];
      const p2 = [p[0] + n2[0] * offset, p[1] + n2[1] * offset];

      if (i === 0) {
        path = `M ${p1[0]} ${p1[1]}`;
      } else {
        path += ` L ${p1[0]} ${p1[1]}`;
      }

      // Arc at corner - sweep flag 0 for CCW arc in SVG
      path += ` A ${offset} ${offset} 0 0 0 ${p2[0]} ${p2[1]}`;
    }

    return path + ' Z';
  }

  circlePath(x, y, r) {
    return `M ${x - r} ${y} A ${r} ${r} 0 1 0 ${x + r} ${y} A ${r} ${r} 0 1 0 ${x - r} ${y}`;
  }

  capsulePath(p1, p2, r) {
    const dx = p2[0] - p1[0];
    const dy = p2[1] - p1[1];
    const len = Math.sqrt(dx * dx + dy * dy);
    if (len === 0) return this.circlePath(p1[0], p1[1], r);

    const nx = -dy / len * r;
    const ny = dx / len * r;

    // Both arcs always use sweep=0 (counter-clockwise) to bulge outward from the capsule center
    // With normal n = (-dy, dx), CCW arcs curve away from the other endpoint
    return `M ${p1[0] + nx} ${p1[1] + ny} L ${p2[0] + nx} ${p2[1] + ny} A ${r} ${r} 0 0 0 ${p2[0] - nx} ${p2[1] - ny} L ${p1[0] - nx} ${p1[1] - ny} A ${r} ${r} 0 0 0 ${p1[0] + nx} ${p1[1] + ny} Z`;
  }

  highlightGroup(id) {
    const group = this.model.getGroup(id);
    if (group) {
      group.highlighted = true;
      this.render();
    }
  }

  unhighlightGroup(id) {
    const group = this.model.getGroup(id);
    if (group) {
      group.highlighted = false;
      this.render();
    }
  }
}
