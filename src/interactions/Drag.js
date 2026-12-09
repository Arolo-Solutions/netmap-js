/**
 * Drag - Handles device dragging
 *
 * Dragging can be switched off (read-only map, link drawing) with setEnabled(false):
 * the d3 drag filter then lets the mousedown through, so a press on a device pans the
 * canvas like a press on the empty canvas, and clicks still reach the device.
 *
 * The device is raised (moved last in the DOM, drawn on top) on the first move, not on
 * mousedown: re-inserting the element between mousedown and mouseup makes the browser
 * drop the click, so a plain click on a device that is not last would be lost.
 */

/** d3 drag filter: the d3 default (main button, no ctrl) plus the on/off switch. */
export function dragFilter(isEnabled) {
  return (event) => isEnabled() && !event.ctrlKey && !event.button;
}

export class Drag {
  constructor(deviceRenderer, events, options = {}) {
    this.deviceRenderer = deviceRenderer;
    this.events = events;
    this.layout = null;
    this.enabled = options.enabled !== false;

    const self = this;
    this.drag = d3.drag()
      .filter(dragFilter(() => this.enabled))
      .on('start', function(event, d) {
        d._dragMoved = false;
        d3.select(this).classed('netmap-device-dragging', true);
        // Fix the node position
        d.fx = d.x;
        d.fy = d.y;
        self.events.emit('device:dragstart', { device: d, event });
      })
      .on('drag', function(event, d) {
        // Switched off during the gesture: ignore the rest of it.
        if (!self.enabled) return;
        if (!d._dragMoved) {
          d._dragMoved = true;
          d3.select(this).raise();
        }
        // Update position
        d.fx = event.x;
        d.fy = event.y;
        d.x = event.x;
        d.y = event.y;
        d3.select(this).attr('transform', `translate(${event.x}, ${event.y})`);
        // Emit event to trigger re-render (links need to follow)
        self.events.emit('device:drag', { device: d, event });
      })
      .on('end', function(event, d) {
        d3.select(this).classed('netmap-device-dragging', false);
        delete d._dragMoved;
        // Keep the node fixed where it is (its last position if the drag was switched off).
        d.fx = d.x;
        d.fy = d.y;
        self.events.emit('device:dragend', { device: d, x: d.x, y: d.y });
      });

    this.update();
  }

  setLayout(layout) {
    this.layout = layout;
  }

  setEnabled(enabled) {
    this.enabled = !!enabled;
  }

  update() {
    this.deviceRenderer.getDeviceGroup().selectAll('.netmap-device').call(this.drag);
  }
}
