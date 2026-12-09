/**
 * Tooltip - Hover tooltip for devices and links
 */

import { statusColor } from '../utils/status.js';
import { stateTooltipRows } from '../utils/elementState.js';

export class Tooltip {
  // Default tooltip configurations
  static defaultDeviceTooltip = {
    title: (device) => device.name,
    rows: (device) => {
      const result = [
        { key: 'Status', value: device.status, isStatus: true },
        { key: 'Router ID', value: device.routerId || null },
        { key: 'Management IP', value: device.managementIp || null }
      ];

      // Add vendor/model section if either exists
      if (device.vendor || device.model) {
        result.push({ divider: true });
        if (device.vendor) {
          result.push({ key: 'Vendor', value: device.vendor });
        }
        if (device.model) {
          result.push({ key: 'Model', value: device.model });
        }
      }

      return result;
    }
  };

  static defaultLinkTooltip = {
    title: (link) => {
      const src = link.sourceDevice?.name || link.source.device;
      const tgt = link.targetDevice?.name || link.target.device;
      const arrow = link.directional ? '→' : '↔';
      return `${src} ${arrow} ${tgt}`;
    },
    rows: (link) => {
      const srcName = link.sourceDevice?.name || link.source.device;
      const tgtName = link.targetDevice?.name || link.target.device;
      const sourceMetrics = link.source.metrics || {};
      const targetMetrics = link.target.metrics || {};

      const result = [
        { key: 'Status', value: link.status, isStatus: true }
      ];

      // Utilization section
      const hasUtilization = link.source.utilization !== undefined || link.target.utilization !== undefined || link.capacity;
      if (hasUtilization) {
        result.push({ divider: true });
        if (link.directional) {
          // Directional link: only show source Tx (the direction of the link)
          if (link.source.utilization !== undefined) {
            result.push({ key: 'Tx', value: `${link.source.utilization}%` });
          }
        } else {
          // Bidirectional link: show both directions
          if (link.source.utilization !== undefined) {
            result.push({ key: `Tx ${srcName}`, value: `${link.source.utilization}%` });
          }
          if (link.target.utilization !== undefined) {
            result.push({ key: `Tx ${tgtName}`, value: `${link.target.utilization}%` });
          }
        }
        if (link.capacity) {
          result.push({ key: 'Capacity', value: `${link.capacity} Mbps` });
        }
      }

      // Source interface metrics section
      const srcMetricKeys = Object.keys(sourceMetrics);
      if (srcMetricKeys.length > 0) {
        result.push({ divider: true });
        result.push({ header: `${srcName} - ${link.source.interface}` });
        for (const metricKey of srcMetricKeys) {
          result.push({ key: metricKey, value: String(sourceMetrics[metricKey]), isMetricKey: true });
        }
      }

      // Target interface metrics section
      const tgtMetricKeys = Object.keys(targetMetrics);
      if (tgtMetricKeys.length > 0) {
        result.push({ divider: true });
        result.push({ header: `${tgtName} - ${link.target.interface}` });
        for (const metricKey of tgtMetricKeys) {
          result.push({ key: metricKey, value: String(targetMetrics[metricKey]), isMetricKey: true });
        }
      }

      return result;
    }
  };

  static defaultPathTooltip = {
    title: (path) => path.name || path.id,
    rows: [
      { key: 'Status', value: (path) => path.status, isStatus: true }
    ]
  };

  constructor(container, config = {}, statusConfig = {}, metricsConfig = {}) {
    this.container = container;
    this.config = config;
    this.statusConfig = statusConfig;
    this.metricsConfig = metricsConfig;
    this.element = document.createElement('div');
    this.element.className = 'netmap-tooltip';
    this.element.style.display = 'none';
    container.appendChild(this.element);
  }

  formatMetricKey(key) {
    const config = this.metricsConfig[key] || {};
    const caseType = config.case || 'upper';

    switch (caseType) {
      case 'lower': return key.toLowerCase();
      case 'capitalize': return key.charAt(0).toUpperCase() + key.slice(1).toLowerCase();
      case 'upper': default: return key.toUpperCase();
    }
  }

  formatStatus(status) {
    if (!status) return { text: '', color: null };
    const config = this.statusConfig?.[status] || {};
    const caseType = config.case || 'upper';
    const color = config.color || null;

    let text;
    switch (caseType) {
      case 'lower': text = status.toLowerCase(); break;
      case 'capitalize': text = status.charAt(0).toUpperCase() + status.slice(1).toLowerCase(); break;
      case 'upper': default: text = status.toUpperCase(); break;
    }
    return { text, color };
  }

  setConfig(config) {
    this.config = config;
  }

  show(content, x, y) {
    this.element.innerHTML = content;
    this.element.style.display = 'block';

    const rect = this.container.getBoundingClientRect();
    let left = x - rect.left + 15;
    let top = y - rect.top + 15;

    const tooltipRect = this.element.getBoundingClientRect();
    if (left + tooltipRect.width > rect.width) left = x - rect.left - tooltipRect.width - 15;
    if (top + tooltipRect.height > rect.height) top = y - rect.top - tooltipRect.height - 15;

    this.element.style.left = `${Math.max(0, left)}px`;
    this.element.style.top = `${Math.max(0, top)}px`;
  }

  hide() {
    this.element.style.display = 'none';
  }

  /**
   * Build tooltip content from a configuration object
   * @param {Object} tooltipConfig - Configuration with title and rows
   * @param {Object} element - The data element (device, link, or path)
   * @returns {string} HTML content for the tooltip
   */
  buildContent(tooltipConfig, element, { withTitle = true } = {}) {
    const escape = (value) => {
      const div = document.createElement('div');
      div.textContent = String(value);
      return div.innerHTML;
    };

    // Resolve title (string or function)
    const title = typeof tooltipConfig.title === 'function'
      ? tooltipConfig.title(element)
      : tooltipConfig.title;

    let html = withTitle ? `<div class="netmap-tooltip-title">${escape(title)}</div>` : '';

    // Build rows - support both array and function returning array
    const rows = typeof tooltipConfig.rows === 'function'
      ? tooltipConfig.rows(element)
      : tooltipConfig.rows;

    if (rows && Array.isArray(rows)) {
      for (const row of rows) {
        // Handle divider rows
        if (row.divider) {
          html += `<div class="netmap-tooltip-divider"></div>`;
          continue;
        }

        // Handle section header rows
        if (row.header) {
          const header = typeof row.header === 'function' ? row.header(element) : row.header;
          html += `<div class="netmap-tooltip-header">${escape(header)}</div>`;
          continue;
        }

        // Resolve value (string or function)
        const value = typeof row.value === 'function'
          ? row.value(element)
          : row.value;

        // State row (element.state): the state name, then the reason if any
        if (row.state) {
          html += `<div class="netmap-tooltip-row netmap-tooltip-state netmap-tooltip-state-${escape(row.state)}">`;
          html += `<span class="netmap-tooltip-key">${escape(row.key)}</span>`;
          if (value) html += `<span class="netmap-tooltip-value">${escape(value)}</span>`;
          html += `</div>`;
          continue;
        }

        // Skip rows with null, undefined, or empty values
        if (value === null || value === undefined || value === '') {
          continue;
        }

        // Resolve key (string or function)
        let key = typeof row.key === 'function'
          ? row.key(element)
          : row.key;

        // Format metric keys using case config
        if (row.isMetricKey) {
          key = this.formatMetricKey(key);
        }

        html += `<div class="netmap-tooltip-row">`;
        html += `<span class="netmap-tooltip-key">${escape(key)}</span>`;
        if (row.isStatus && value) {
          const { text, color } = this.formatStatus(value);
          const bgColor = color || statusColor(value);
          html += `<span class="netmap-tooltip-value"><span class="netmap-tooltip-status-badge" style="background-color: ${bgColor};">${escape(text)}</span></span>`;
        } else {
          html += `<span class="netmap-tooltip-value">${escape(value)}</span>`;
        }
        html += `</div>`;
      }
    }

    return html;
  }

  /**
   * Get tooltip configuration with priority: element.tooltip > config.{type} > default
   */
  getTooltipConfig(element, type) {
    // Priority 1: Per-element tooltip configuration
    if (element.tooltip) {
      return element.tooltip;
    }

    // Priority 2: Global config for this type
    if (this.config && this.config[type]) {
      return this.config[type];
    }

    // Priority 3: Default configuration
    switch (type) {
      case 'device':
        return Tooltip.defaultDeviceTooltip;
      case 'link':
        return Tooltip.defaultLinkTooltip;
      case 'path':
        return Tooltip.defaultPathTooltip;
      default:
        return null;
    }
  }

  deviceContent(device) {
    const tooltipConfig = this.getTooltipConfig(device, 'device');
    return this.buildContent(tooltipConfig, device) + this.stateContent(device);
  }

  linkContent(link) {
    const tooltipConfig = this.getTooltipConfig(link, 'link');
    return this.buildContent(tooltipConfig, link) + this.stateContent(link);
  }

  /**
   * The state section of a device or link tooltip (state 'pruned' or
   * 'excluded' and its stateReason), added after the configured rows whatever
   * the tooltip configuration. Empty without a state.
   */
  stateContent(element) {
    const rows = stateTooltipRows(element);
    return rows.length ? this.buildContent({ rows }, element, { withTitle: false }) : '';
  }

  pathContent(path) {
    const tooltipConfig = this.getTooltipConfig(path, 'path');
    return this.buildContent(tooltipConfig, path);
  }

  destroy() {
    if (this.element.parentNode) this.element.parentNode.removeChild(this.element);
  }
}
