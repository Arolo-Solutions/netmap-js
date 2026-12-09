/**
 * ZoomPan - Handles zoom and pan interactions
 */

import { fitTransform, DEFAULT_FIT_PADDING, DEFAULT_FIT_DURATION } from '../utils/fit.js';
import { panTransform, DEFAULT_PAN_DURATION } from '../utils/pan.js';

export class ZoomPan {
  constructor(svg, content, events, options = {}) {
    this.svg = svg;
    this.content = content;
    this.events = events;
    this.options = { minScale: 0.1, maxScale: 4, initialZoom: 1, ...options };
    this.currentTransform = d3.zoomIdentity.scale(this.options.initialZoom);

    this.zoom = d3.zoom()
      .scaleExtent([this.options.minScale, this.options.maxScale])
      .on('zoom', (event) => {
        this.currentTransform = event.transform;
        this.content.attr('transform', event.transform);
        this.events.emit('view:zoom', { scale: event.transform.k, center: { x: event.transform.x, y: event.transform.y } });
      });

    svg.call(this.zoom);
    svg.on('dblclick.zoom', null);
    this.pendingInitialZoom = this.options.initialZoom !== 1 ? this.options.initialZoom : null;
  }

  /** Current zoom transform {x, y, k}, as applied to the content. */
  getTransform() {
    return d3.zoomTransform(this.svg.node());
  }

  /**
   * Bounding box of the map content in graph units, without the annotation
   * badges: they keep their size on screen, so their size in graph units
   * depends on the zoom, and a fit must not.
   */
  contentBBox() {
    const node = this.content.node();
    const layer = node.querySelector ? node.querySelector(':scope > .netmap-annotations') : null;
    if (!layer || layer.style.display === 'none') return node.getBBox();
    layer.style.display = 'none';
    try {
      return node.getBBox();
    } finally {
      layer.style.display = '';
    }
  }

  applyInitialZoom() {
    if (!this.pendingInitialZoom) return;

    const bounds = this.contentBBox();
    if (bounds.width === 0 || bounds.height === 0) return;

    const svgNode = this.svg.node();
    const width = svgNode.clientWidth || svgNode.parentNode.clientWidth;
    const height = svgNode.clientHeight || svgNode.parentNode.clientHeight;
    const scale = this.pendingInitialZoom;

    // Center the content at the specified zoom level
    this.currentTransform = d3.zoomIdentity
      .translate(
        width / 2 - (bounds.x + bounds.width / 2) * scale,
        height / 2 - (bounds.y + bounds.height / 2) * scale
      )
      .scale(scale);

    this.svg.call(this.zoom.transform, this.currentTransform);
    this.pendingInitialZoom = null;
  }

  /**
   * Zooms and pans so the whole content fits in the view. With animate: false the
   * transform is applied at once (any running zoom transition is interrupted), so
   * the next frame already shows the fitted map. Returns false when there was
   * nothing to fit (empty content or a zero-size view).
   */
  fitToView({ animate = true, padding = DEFAULT_FIT_PADDING, duration = DEFAULT_FIT_DURATION } = {}) {
    const svgNode = this.svg.node();
    const width = svgNode.clientWidth || svgNode.parentNode.clientWidth;
    const height = svgNode.clientHeight || svgNode.parentNode.clientHeight;
    const t = fitTransform(this.contentBBox(), width, height, { padding, maxScale: this.options.maxScale });
    if (!t) return false;

    const transform = d3.zoomIdentity.translate(t.x, t.y).scale(t.k);
    if (animate) {
      this.svg.transition().duration(duration).call(this.zoom.transform, transform);
    } else {
      this.svg.interrupt().call(this.zoom.transform, transform);
    }
    return true;
  }

  /**
   * Pans, at the same zoom, so `box` (graph units) is inside the view minus
   * `insets` (see panTransform). Applied like fitToView: a transition, or at once
   * with animate: false. Returns false when nothing moved (already visible, no
   * box, a zero-size view).
   */
  panTo(box, { animate = true, duration = DEFAULT_PAN_DURATION, insets, margin, onlyIfHidden } = {}) {
    const svgNode = this.svg.node();
    const width = svgNode.clientWidth || svgNode.parentNode.clientWidth;
    const height = svgNode.clientHeight || svgNode.parentNode.clientHeight;
    const t = panTransform(box, this.getTransform(), width, height, { insets, margin, onlyIfHidden });
    if (!t) return false;

    const transform = d3.zoomIdentity.translate(t.x, t.y).scale(t.k);
    if (animate) {
      this.svg.transition().duration(duration).call(this.zoom.transform, transform);
    } else {
      this.svg.interrupt().call(this.zoom.transform, transform);
    }
    return true;
  }

  zoomIn(factor = 1.5) { this.svg.transition().duration(300).call(this.zoom.scaleBy, factor); }
  zoomOut(factor = 1.5) { this.svg.transition().duration(300).call(this.zoom.scaleBy, 1 / factor); }
  reset() { this.svg.transition().duration(500).call(this.zoom.transform, d3.zoomIdentity); }
}
