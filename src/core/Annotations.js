/**
 * Annotations - the annotations the application has set (setAnnotations), in
 * order. Pure state (no DOM): the AnnotationRenderer reads it.
 */

import { normalizeAnnotations, copyAnnotation } from '../utils/annotations.js';

export class Annotations {
  constructor() {
    this.items = [];
  }

  /** Replaces every annotation. Throws a TypeError (and keeps the old ones) on bad input. */
  set(list) {
    this.items = normalizeAnnotations(list);
  }

  /** Removes one annotation; true when it existed. */
  remove(id) {
    const n = this.items.length;
    this.items = this.items.filter(a => a.id !== id);
    return this.items.length !== n;
  }

  /** Removes every annotation; true when there was one. */
  clear() {
    const had = this.items.length > 0;
    this.items = [];
    return had;
  }

  /** The annotations, as normalized copies. */
  toJSON() {
    return this.items.map(copyAnnotation);
  }
}
