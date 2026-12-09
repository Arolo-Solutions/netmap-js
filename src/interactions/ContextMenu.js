/**
 * ContextMenu - Configurable right-click context menu for devices, links, paths, and groups
 */

export class ContextMenu {
  constructor(container, events, config = {}, csrfToken = null) {
    this.container = container;
    this.events = events;
    this.config = config;
    this.csrfToken = csrfToken;
    this.element = null;
    this.currentElement = null;
    this.currentType = null;

    this.init();
    this.setupGlobalListeners();
  }

  init() {
    this.element = document.createElement('div');
    this.element.className = 'netmap-contextmenu';
    this.element.style.display = 'none';
    this.container.appendChild(this.element);
  }

  setupGlobalListeners() {
    this.handleClick = () => this.hide();
    this.handleWheel = () => this.hide();
    this.handleKeydown = (event) => {
      if (event.key === 'Escape') this.hide();
    };

    document.addEventListener('click', this.handleClick);
    document.addEventListener('wheel', this.handleWheel);
    document.addEventListener('keydown', this.handleKeydown);
  }

  show(type, element, event) {
    const menuConfig = this.config[type];
    if (!menuConfig) {
      this.hide();
      return;
    }

    // Get menu items - support both static array and dynamic function
    const items = typeof menuConfig === 'function' ? menuConfig(element) : menuConfig;
    if (!items || items.length === 0) {
      this.hide();
      return;
    }

    this.currentElement = element;
    this.currentType = type;

    // Build menu HTML
    this.element.innerHTML = this.buildMenuHTML(items, element);
    this.element.style.display = 'block';

    // Position menu
    this.positionMenu(event.clientX, event.clientY);

    // Attach click listeners
    this.attachItemListeners(items, element, type);
  }

  hide() {
    this.element.style.display = 'none';
    this.element.innerHTML = '';
    this.currentElement = null;
    this.currentType = null;
  }

  buildMenuHTML(items, element) {
    let html = '';

    for (const item of items) {
      if (item.type === 'divider') {
        html += '<div class="netmap-contextmenu-divider"></div>';
      } else if (item.type === 'title') {
        html += `<div class="netmap-contextmenu-title">${this.escapeHTML(item.label)}</div>`;
      } else {
        // Action item
        const isDisabled = typeof item.disabled === 'function' ? item.disabled(element) : item.disabled;
        const disabledClass = isDisabled ? ' netmap-contextmenu-item-disabled' : '';
        const iconHTML = item.icon ? `<span class="netmap-contextmenu-icon">${item.icon}</span>` : '';

        html += `<div class="netmap-contextmenu-item${disabledClass}" data-id="${this.escapeHTML(item.id)}">${iconHTML}<span>${this.escapeHTML(item.label)}</span></div>`;
      }
    }

    return html;
  }

  positionMenu(x, y) {
    const containerRect = this.container.getBoundingClientRect();
    const menuRect = this.element.getBoundingClientRect();

    // Calculate position relative to container
    let left = x - containerRect.left;
    let top = y - containerRect.top;

    // Keep menu within container bounds
    if (left + menuRect.width > containerRect.width) {
      left = containerRect.width - menuRect.width - 5;
    }
    if (top + menuRect.height > containerRect.height) {
      top = containerRect.height - menuRect.height - 5;
    }

    // Ensure minimum bounds
    left = Math.max(5, left);
    top = Math.max(5, top);

    this.element.style.left = `${left}px`;
    this.element.style.top = `${top}px`;
  }

  attachItemListeners(items, element, type) {
    const actionItems = items.filter(item => item.id && item.type !== 'divider' && item.type !== 'title');

    for (const item of actionItems) {
      const itemElement = this.element.querySelector(`[data-id="${item.id}"]`);
      if (!itemElement) continue;

      itemElement.addEventListener('click', (event) => {
        event.stopPropagation();

        // Check if disabled
        const isDisabled = typeof item.disabled === 'function' ? item.disabled(element) : item.disabled;
        if (isDisabled) return;

        // Fire HTMX request if configured
        if (item.htmx) {
          this.fireHTMX(item.htmx, element, type);
        }

        // Emit specific event: {type}:contextmenu:{actionId}
        const specificEventPayload = { [type]: element, action: item, event };
        this.events.emit(`${type}:contextmenu:${item.id}`, specificEventPayload);

        // Emit generic event: contextmenu:action
        this.events.emit('contextmenu:action', { type, element, action: item, event });

        this.hide();
      });
    }
  }

  fireHTMX(htmxConfig, element, type) {
    if (typeof htmx === 'undefined') {
      console.warn('NetMap: HTMX library not loaded, skipping context menu request');
      return;
    }

    const method = htmxConfig.method || 'POST';
    const swap = htmxConfig.swap || 'innerHTML';
    const target = htmxConfig.target;

    // Replace placeholders in URL
    let url = htmxConfig.url;
    if (url) {
      url = url.replace(/\{id\}/g, element.id || '');
      url = url.replace(/\{name\}/g, element.name || '');
    }

    // Build headers
    const headers = { ...htmxConfig.headers };
    if (this.csrfToken) {
      headers['X-CSRF-Token'] = this.csrfToken;
    }

    // Make the request using htmx.ajax
    htmx.ajax(method, url, {
      target: target || null,
      swap: swap,
      headers: headers,
      values: {
        type: type,
        element: JSON.stringify(element)
      }
    });
  }

  escapeHTML(str) {
    if (!str) return '';
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  destroy() {
    document.removeEventListener('click', this.handleClick);
    document.removeEventListener('wheel', this.handleWheel);
    document.removeEventListener('keydown', this.handleKeydown);

    if (this.element && this.element.parentNode) {
      this.element.parentNode.removeChild(this.element);
    }
  }
}
