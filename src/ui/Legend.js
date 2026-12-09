/**
 * Legend - the link kinds on the map (link.kind), in a corner of the container.
 * Each entry is a short line drawn with the same theme variables as the links of
 * that kind, and its label. Hidden while no link has a kind, so a map without
 * kinds looks as before. Never takes the pointer.
 */

import { linkKindLegend, linkKindStyle } from '../utils/linkKinds.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

export class Legend {
  /**
   * options: position (a corner, already checked) and labels ({kind: label} or
   * {kind: {label}}, see linkKindLegend).
   */
  constructor(container, model, options = {}) {
    this.container = container;
    this.model = model;
    this.labels = options.labels || {};
    this.signature = null;

    this.element = document.createElement('div');
    this.element.className = 'netmap-legend';
    this.element.setAttribute('data-position', options.position || 'bottom-left');
    this.element.style.display = 'none';
    container.appendChild(this.element);
  }

  /** Moves the legend to a corner of the container (already checked). */
  setPosition(position) {
    this.element.setAttribute('data-position', position);
  }

  /** Redraws the entries when the kinds on the map changed. */
  update() {
    const entries = linkKindLegend(this.model.links.values(), this.labels);
    const signature = JSON.stringify(entries);
    if (signature === this.signature) return;
    this.signature = signature;

    this.element.replaceChildren(...entries.map(entry => this.entry(entry)));
    this.element.style.display = entries.length ? '' : 'none';
  }

  entry({ kind, label }) {
    const item = document.createElement('div');
    item.className = 'netmap-legend-item';
    item.setAttribute('data-kind', kind);

    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('class', 'netmap-legend-swatch');
    svg.setAttribute('width', '28');
    svg.setAttribute('height', '10');
    svg.setAttribute('viewBox', '0 0 28 10');
    const g = document.createElementNS(SVG_NS, 'g');
    for (const [name, value] of Object.entries(linkKindStyle(kind))) g.style.setProperty(name, value);
    const path = (cls, d) => {
      const p = document.createElementNS(SVG_NS, 'path');
      p.setAttribute('class', cls);
      p.setAttribute('d', d);
      g.appendChild(p);
    };
    path('netmap-legend-line netmap-legend-line-source', 'M 1 5 L 14 5');
    path('netmap-legend-line netmap-legend-line-target', 'M 14 5 L 27 5');
    path('netmap-legend-gap', 'M 1 5 L 27 5');
    svg.appendChild(g);

    const text = document.createElement('span');
    text.className = 'netmap-legend-label';
    text.textContent = label;

    item.append(svg, text);
    return item;
  }

  destroy() {
    this.element.remove();
  }
}
