/**
 * EventBus - Dual event system for JS callbacks and HTMX integration
 */

export class EventBus {
  constructor(htmxConfig = null, csrfToken = null) {
    this.handlers = new Map();
    this.htmx = htmxConfig;
    this.csrfToken = csrfToken;
  }

  on(event, handler) {
    if (!this.handlers.has(event)) {
      this.handlers.set(event, new Set());
    }
    this.handlers.get(event).add(handler);
    return this;
  }

  off(event, handler) {
    const handlers = this.handlers.get(event);
    if (handlers) handlers.delete(handler);
    return this;
  }

  hasHandlers(event) {
    const handlers = this.handlers.get(event);
    return !!handlers && handlers.size > 0;
  }

  once(event, handler) {
    const wrappedHandler = (detail) => {
      this.off(event, wrappedHandler);
      handler(detail);
    };
    this.on(event, wrappedHandler);
    return this;
  }

  emit(event, detail) {
    // Fire JS handlers
    const handlers = this.handlers.get(event);
    if (handlers) {
      for (const handler of handlers) {
        try { handler(detail); }
        catch (error) { console.error(`Error in handler for ${event}:`, error); }
      }
    }

    // Fire HTMX request if configured
    this.fireHTMX(event, detail);
  }

  fireHTMX(event, detail) {
    if (!this.htmx) return;

    if (typeof htmx === 'undefined') {
      console.warn('NetMap: HTMX library not loaded, skipping request for event:', event);
      return;
    }

    const eventConfig = this.htmx.events?.[event];
    const url = eventConfig?.url || this.htmx.url;
    if (!url) return;

    const method = eventConfig?.method || this.htmx.method || 'POST';
    const target = eventConfig?.target || this.htmx.target;
    const swap = eventConfig?.swap || this.htmx.swap || 'innerHTML';

    const headers = { ...this.htmx.headers };
    if (this.csrfToken) {
      headers['X-CSRF-Token'] = this.csrfToken;
    }

    htmx.ajax(method, url, {
      target: target || null,
      swap: swap,
      headers: headers,
      values: {
        event: event,
        detail: JSON.stringify(this.serialize(detail)),
        timestamp: new Date().toISOString()
      }
    });
  }

  serialize(obj) {
    const seen = new WeakSet();
    const serialize = (val) => {
      if (val === null || typeof val !== 'object') return val;
      if (val instanceof Event) return { type: val.type, clientX: val.clientX, clientY: val.clientY };
      if (val instanceof Element) return val.id || val.tagName;
      if (seen.has(val)) return '[Circular]';
      seen.add(val);
      if (Array.isArray(val)) return val.map(serialize);
      const result = {};
      for (const [k, v] of Object.entries(val)) {
        if (['vx', 'vy', 'fx', 'fy', 'index', 'sourceDevice', 'targetDevice'].includes(k)) continue;
        result[k] = serialize(v);
      }
      return result;
    };
    return serialize(obj);
  }

  clear() {
    this.handlers.clear();
  }
}
