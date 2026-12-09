/**
 * CanvasEvents - click and right-click on the empty canvas.
 *
 * Emits `canvas:click` and `canvas:contextmenu` with `{point, event}`, where
 * `point` is the graph point under the pointer. Only events whose target is
 * the SVG element itself count: devices, links, paths and groups sit above it.
 * A pan (drag on the canvas) does not end with a click: d3-zoom swallows it.
 * The native context menu is suppressed only when a `canvas:contextmenu`
 * handler is registered.
 */

export class CanvasEvents {
  constructor(svg, events, toGraph) {
    this.svg = svg;
    this.events = events;
    this.toGraph = toGraph;

    svg.on('click.netmap-canvas', (event) => this.handle('canvas:click', event));
    svg.on('contextmenu.netmap-canvas', (event) => this.handle('canvas:contextmenu', event));
  }

  handle(name, event) {
    if (event.target !== this.svg.node()) return false;
    if (name === 'canvas:contextmenu' && this.events.hasHandlers(name)) {
      event.preventDefault();
    }
    const point = this.toGraph({ x: event.clientX, y: event.clientY });
    this.events.emit(name, { point, event });
    return true;
  }

  destroy() {
    this.svg.on('click.netmap-canvas', null);
    this.svg.on('contextmenu.netmap-canvas', null);
  }
}
