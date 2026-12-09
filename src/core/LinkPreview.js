/**
 * LinkPreview - The line drawn from a source device to the pointer (or to the
 * device under it) while the application draws a new link. Pure state and
 * geometry (no DOM): the view draws what `resolve()` returns.
 *
 * Target: a graph point `{x, y}` (the pointer, see screenToGraph) or a device id
 * (the line snaps to that device's center). `valid: false` marks the target as
 * one the application refuses; a target on the source device is always invalid.
 */

function isPoint(value) {
  return !!value && typeof value === 'object'
    && Number.isFinite(value.x) && Number.isFinite(value.y);
}

export class LinkPreview {
  constructor() {
    this.stop();
  }

  /** Starts (or restarts) from a device: no target yet, nothing drawn. */
  start(fromDeviceId) {
    this.from = fromDeviceId;
    this.target = null;
    this.valid = true;
  }

  /**
   * Sets the target: a device id, a graph point, or null (pointer off the map:
   * nothing drawn, the preview stays active). Throws a TypeError for anything else.
   */
  update(target, { valid = true } = {}) {
    if (target === null || target === undefined) {
      this.target = null;
    } else if (typeof target === 'string') {
      this.target = { device: target };
    } else if (isPoint(target)) {
      this.target = { point: { x: target.x, y: target.y } };
    } else {
      throw new TypeError('NetMap: updateLinkPreview expects a device id or a point {x, y} with finite numbers');
    }
    this.valid = valid !== false;
  }

  stop() {
    this.from = null;
    this.target = null;
    this.valid = true;
  }

  isActive() {
    return this.from !== null;
  }

  /**
   * After devices were removed: a missing source stops the preview, a missing
   * target device drops the target. `exists(id)` tells which devices are on the
   * map. Returns true when the preview stopped.
   */
  prune(exists) {
    if (!this.isActive()) return false;
    if (!exists(this.from)) {
      this.stop();
      return true;
    }
    if (this.target?.device && !exists(this.target.device)) this.target = null;
    return false;
  }

  /**
   * What to draw. `endpoint(id)` gives a device's drawn center `{x, y}` (null when
   * unknown). Returns null when nothing is drawn, else
   * `{ from, to, x1, y1, x2, y2, state }`: `to` is the snapped device id or null,
   * `state` is 'free' (pointer), 'snap' (on a device) or 'invalid'.
   */
  resolve(endpoint) {
    if (!this.isActive() || !this.target) return null;
    const src = endpoint(this.from);
    if (!src) return null;
    const to = this.target.device || null;
    const end = to ? endpoint(to) : this.target.point;
    if (!end) return null;
    const invalid = !this.valid || to === this.from;
    return {
      from: this.from,
      to,
      x1: src.x,
      y1: src.y,
      x2: end.x,
      y2: end.y,
      state: invalid ? 'invalid' : (to ? 'snap' : 'free'),
    };
  }

  /** Plain copy for getLinkPreview(): null when inactive. */
  toJSON() {
    if (!this.isActive()) return null;
    return {
      from: this.from,
      to: this.target?.device || null,
      point: this.target?.point ? { ...this.target.point } : null,
      valid: this.valid && this.target?.device !== this.from,
    };
  }
}
