/**
 * AutoFit - refits the map without animation whenever its container changes
 * size (option autoFit). Also fits once the container first has a size, so a
 * map created in a hidden tab or a settling grid never shows unfitted.
 */

export class AutoFit {
  /**
   * @param {Element} element the container to watch
   * @param {() => boolean} fit fits the map, returns false when nothing was fitted
   *   (no content yet, zero size): the next resize tries again
   * @param {typeof ResizeObserver} [Observer] defaults to the global ResizeObserver
   */
  constructor(element, fit, Observer = globalThis.ResizeObserver) {
    this.element = element;
    this.fit = fit;
    this.lastSize = null;
    this.observer = null;
    if (typeof Observer !== 'function') return;
    this.observer = new Observer((entries) => this.resized(entries));
    this.observer.observe(element);
  }

  resized(entries) {
    const entry = entries[entries.length - 1];
    if (!entry) return;
    const { width, height } = entry.contentRect;
    if (!(width > 0) || !(height > 0)) {
      // Hidden (display: none): refit when shown again, even at the same size.
      this.lastSize = null;
      return;
    }
    if (this.lastSize && this.lastSize.width === width && this.lastSize.height === height) return;
    if (this.fit() !== false) this.lastSize = { width, height };
  }

  destroy() {
    if (this.observer) this.observer.disconnect();
    this.observer = null;
  }
}
