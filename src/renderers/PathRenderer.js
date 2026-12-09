/**
 * PathRenderer - Renders network paths as SVG polylines
 */

import { resolvePathStyle, pathMarkerId } from '../utils/pathStyle.js';

export class PathRenderer {
  constructor(svg, model, events, highlights = null) {
    this.svg = svg;
    this.model = model;
    this.events = events;
    this.highlights = highlights; // paths hovered from outside (hoverPath)
    this.pointerHover = null;     // path under the pointer

    // Create defs element for markers
    this.defs = svg.select('defs').empty() ? svg.append('defs') : svg.select('defs');
    this.markers = new Map();

    // Path group under the devices: a path runs through its transit
    // devices, and the devices stay on top of it, drawn and clickable (a
    // click on a router icon is a device click, not a path click).
    // Final order: links -> paths -> devices -> metrics -> labels
    const devices = svg.select(':scope > .netmap-devices');
    this.pathGroup = devices.empty()
      ? svg.append('g').attr('class', 'netmap-paths')
      : svg.insert('g', ':scope > .netmap-devices').attr('class', 'netmap-paths');
  }

  getOrCreateMarker(color) {
    const markerId = pathMarkerId(color);
    if (!this.markers.has(markerId)) {
      this.defs.append('marker')
        .attr('id', markerId)
        .attr('viewBox', '0 0 10 10')
        .attr('refX', 5)
        .attr('refY', 5)
        .attr('markerWidth', 4)
        .attr('markerHeight', 4)
        .attr('orient', 'auto')
        .append('path')
        .attr('d', 'M 0 0 L 10 5 L 0 10 z')
        // A style, not the fill attribute: an attribute does not resolve var(...)
        .style('fill', color);
      this.markers.set(markerId, true);
    }
    return `url(#${markerId})`;
  }

  render() {
    const paths = Array.from(this.model.paths.values()).filter(p => p.hidden !== true);
    const self = this;

    const lines = this.pathGroup.selectAll('.netmap-path').data(paths, d => d.id);

    const enter = lines.enter()
      .append('path')
      .attr('class', 'netmap-path')
      .attr('fill', 'none');

    enter
      .on('click', (event, d) => { event.stopPropagation(); self.events.emit('path:click', { path: d, event }); })
      .on('contextmenu', (event, d) => { event.preventDefault(); self.events.emit('path:contextmenu', { path: d, event }); })
      .on('mouseenter', (event, d) => { self.pointerHover = d.id; self.applyHover(); self.events.emit('path:hover', { path: d, event }); })
      .on('mouseleave', (event, d) => {
        if (self.pointerHover === d.id) self.pointerHover = null;
        self.applyHover();
        self.events.emit('path:hoverout', { path: d, event });
      });

    // Width through a CSS variable so the hovered style (wider) still applies on top.
    // The arrow marker scales with the stroke width; arrow: false draws none.
    lines.merge(enter)
      .each(function(d) {
        const style = resolvePathStyle(d);
        d3.select(this)
          .attr('stroke', style.color)
          .style('stroke', style.color) // resolves var(...), which the attribute does not
          .attr('d', self.getPathData(d))
          .style('--netmap-path-width', `${style.width}px`)
          .style('opacity', style.opacity === 1 ? null : style.opacity)
          .attr('marker-end', style.arrow ? self.getOrCreateMarker(style.color) : null);
      });

    lines.exit().remove();
    this.applyHover();
  }

  /** Hovered style on the path under the pointer and on the paths hovered from outside. */
  applyHover() {
    this.pathGroup.selectAll('.netmap-path')
      .classed('netmap-path-hovered', d => d.id === this.pointerHover || !!this.highlights?.isHovered(d.id));
  }

  getPathData(path) {
    if (!path.links || path.links.length === 0) return '';

    const margin = 25;
    const segments = [];

    for (let i = 0; i < path.links.length; i++) {
      let linkId = path.links[i];
      let forceReverse = false;

      // Check for reverse direction prefix (-)
      if (linkId.startsWith('-')) {
        forceReverse = true;
        linkId = linkId.slice(1);
      }

      const link = this.model.links.get(linkId);
      if (!link) continue;

      // Use the pre-calculated path from LinkRenderer if available
      if (link._paths?.full) {
        // Determine direction: use explicit prefix or auto-detect
        let reverse = forceReverse;

        if (!forceReverse) {
          const nextLinkId = i < path.links.length - 1 ? path.links[i + 1].replace(/^-/, '') : null;
          const prevLinkId = i > 0 ? path.links[i - 1].replace(/^-/, '') : null;
          const nextLink = nextLinkId ? this.model.links.get(nextLinkId) : null;
          const prevLink = prevLinkId ? this.model.links.get(prevLinkId) : null;

          if (prevLink) {
            // Check if previous link's target connects to this link's target (need reverse)
            const prevTarget = prevLink.target.device;
            if (prevTarget === link.target.device) reverse = true;
          } else if (nextLink) {
            // First link: check if source connects to next link
            const nextSource = nextLink.source.device;
            const nextTarget = nextLink.target.device;
            if (link.target.device !== nextSource && link.target.device !== nextTarget) reverse = true;
          }
        }

        segments.push({ pathData: link._paths.full, reverse });
      } else {
        // Fallback to straight line
        const src = link.sourceDevice;
        const tgt = link.targetDevice;
        if (src && tgt) {
          segments.push({ pathData: `M ${src.x} ${src.y} L ${tgt.x} ${tgt.y}`, reverse: false });
        }
      }
    }

    if (segments.length === 0) return '';

    // Build combined path with margin at start and end
    return this.buildCombinedPath(segments, margin);
  }

  buildCombinedPath(segments, margin) {
    // Parse and combine path segments
    let combinedPath = '';
    let lastX = null, lastY = null;

    for (let i = 0; i < segments.length; i++) {
      const { pathData, reverse } = segments[i];
      let points = this.parsePathPoints(pathData);

      if (points.length === 0) continue;

      // Reverse points if needed (including shifting control points)
      if (reverse) {
        points = this.reversePoints(points);
      }

      // Apply margin to first and last segments
      if (i === 0 && points.length >= 2) {
        const nextPt = points[1].ctrl || points[1];
        const dx = nextPt.x - points[0].x;
        const dy = nextPt.y - points[0].y;
        const len = Math.sqrt(dx * dx + dy * dy);
        if (len > 0) {
          points[0].x += (dx / len) * margin;
          points[0].y += (dy / len) * margin;
        }
      }
      if (i === segments.length - 1 && points.length >= 2) {
        const last = points.length - 1;
        const prevPt = points[last - 1];
        const dx = points[last].x - prevPt.x;
        const dy = points[last].y - prevPt.y;
        const len = Math.sqrt(dx * dx + dy * dy);
        if (len > 0) {
          points[last].x -= (dx / len) * margin;
          points[last].y -= (dy / len) * margin;
        }
      }

      // Build path string
      for (let j = 0; j < points.length; j++) {
        const pt = points[j];
        if (j === 0) {
          if (lastX === null) {
            combinedPath += `M ${pt.x} ${pt.y}`;
          } else {
            // Connect to the first point of the new segment
            combinedPath += ` L ${pt.x} ${pt.y}`;
          }
        } else {
          if (pt.ctrl) {
            combinedPath += ` Q ${pt.ctrl.x} ${pt.ctrl.y} ${pt.x} ${pt.y}`;
          } else {
            combinedPath += ` L ${pt.x} ${pt.y}`;
          }
        }
        lastX = pt.x;
        lastY = pt.y;
      }
    }

    return combinedPath;
  }

  reversePoints(points) {
    // Reverse points and shift control points correctly
    // Control points belong to the "to" transition, so when reversed they move to the next point
    const reversed = [];
    for (let i = points.length - 1; i >= 0; i--) {
      const pt = { x: points[i].x, y: points[i].y };
      // Get control point from the next point in original array (previous in reversed)
      if (i < points.length - 1 && points[i + 1].ctrl) {
        pt.ctrl = points[i + 1].ctrl;
      }
      reversed.push(pt);
    }
    return reversed;
  }

  parsePathPoints(pathData) {
    // Parse SVG path data into points array
    // Handles M (move), L (line), Q (quadratic curve)
    const points = [];
    const commands = pathData.match(/[MLQ][^MLQ]*/g) || [];

    for (const cmd of commands) {
      const type = cmd[0];
      const nums = cmd.slice(1).trim().split(/[\s,]+/).map(Number);

      if (type === 'M' || type === 'L') {
        points.push({ x: nums[0], y: nums[1] });
      } else if (type === 'Q') {
        // Quadratic curve: control point + end point
        points.push({ x: nums[2], y: nums[3], ctrl: { x: nums[0], y: nums[1] } });
      }
    }

    return points;
  }
}
