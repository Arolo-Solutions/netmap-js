/**
 * ControlBar - Built-in UI controls for NetMap
 */

import { controlIcons } from './icons.js';
import { controlsPosition } from '../utils/controlsPosition.js';

export class ControlBar {
  constructor(container, netmap, options = {}) {
    this.container = container;
    this.netmap = netmap;
    this.metricsConfig = options.metrics || {};
    this.openDropdown = null;

    this.element = document.createElement('div');
    this.element.className = 'netmap-controls';

    // Corner of the container (data-position, see netmap.css); the dropdowns
    // open towards the inside of the container.
    this.setPosition(options.position);

    // Fit View button
    this.addButton(controlIcons.fitView, 'Fit to view', () => netmap.fitToView());

    // Theme toggle button
    this.addButton(controlIcons.theme, 'Toggle theme', () => netmap.styleManager.toggleTheme());

    // Utilization toggle button
    this.addButton(controlIcons.utilization, 'Toggle link utilization', () => netmap.toggleUtilization());

    // Metrics selection dropdown (radio buttons)
    this.metricsDropdown = this.addMetricsDropdown(
      controlIcons.metrics,
      'Select metric',
      () => this.getMetricItems(),
      (key) => netmap.setActiveMetric(key)
    );

    container.appendChild(this.element);

    // Close dropdown when clicking outside
    this.onDocumentClick = (e) => {
      if (this.openDropdown && !this.element.contains(e.target)) {
        this.closeDropdown();
      }
    };
    document.addEventListener('click', this.onDocumentClick);
  }

  /** Moves the bar to a corner; any other value than the four corners throws a TypeError. */
  setPosition(position) {
    this.position = controlsPosition(position);
    this.element.setAttribute('data-position', this.position);
  }

  addButton(icon, title, onClick) {
    const btn = document.createElement('button');
    btn.className = 'netmap-control-btn';
    btn.innerHTML = icon;
    btn.title = title;
    btn.addEventListener('click', onClick);
    this.element.appendChild(btn);
    return btn;
  }

  addDropdownButton(icon, title, getItems, onToggle) {
    const wrapper = document.createElement('div');
    wrapper.className = 'netmap-control-dropdown';

    const btn = document.createElement('button');
    btn.className = 'netmap-control-btn';
    btn.innerHTML = icon;
    btn.title = title;

    const dropdown = document.createElement('div');
    dropdown.className = 'netmap-dropdown';

    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (this.openDropdown === dropdown) {
        this.closeDropdown();
      } else {
        this.closeDropdown();
        this.populateDropdown(dropdown, getItems(), onToggle);
        dropdown.classList.add('open');
        this.openDropdown = dropdown;
      }
    });

    wrapper.appendChild(btn);
    wrapper.appendChild(dropdown);
    this.element.appendChild(wrapper);

    return { wrapper, btn, dropdown, getItems, onToggle };
  }

  populateDropdown(dropdown, items, onToggle) {
    dropdown.innerHTML = '';
    items.forEach(item => {
      const label = document.createElement('label');
      label.className = 'netmap-dropdown-item';
      const checkbox = document.createElement('input');
      checkbox.type = 'checkbox';
      checkbox.checked = item.checked;
      checkbox.addEventListener('change', () => onToggle(item.key, checkbox.checked));
      label.appendChild(checkbox);
      label.appendChild(document.createTextNode(' ' + item.label));
      dropdown.appendChild(label);
    });
  }

  addMetricsDropdown(icon, title, getItems, onSelect) {
    const wrapper = document.createElement('div');
    wrapper.className = 'netmap-control-dropdown';

    const btn = document.createElement('button');
    btn.className = 'netmap-control-btn';
    btn.innerHTML = icon;
    btn.title = title;

    const dropdown = document.createElement('div');
    dropdown.className = 'netmap-dropdown';

    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (this.openDropdown === dropdown) {
        this.closeDropdown();
      } else {
        this.closeDropdown();
        this.populateMetricsDropdown(dropdown, getItems(), onSelect);
        dropdown.classList.add('open');
        this.openDropdown = dropdown;
      }
    });

    wrapper.appendChild(btn);
    wrapper.appendChild(dropdown);
    this.element.appendChild(wrapper);

    return { wrapper, btn, dropdown, getItems, onSelect };
  }

  populateMetricsDropdown(dropdown, items, onSelect) {
    dropdown.innerHTML = '';

    // Add "None" option first
    const noneLabel = document.createElement('label');
    noneLabel.className = 'netmap-dropdown-item';
    const noneRadio = document.createElement('input');
    noneRadio.type = 'radio';
    noneRadio.name = 'netmap-metric-select';
    noneRadio.value = '';
    noneRadio.checked = items.activeMetric === null;
    noneRadio.addEventListener('change', () => onSelect(null));
    noneLabel.appendChild(noneRadio);
    noneLabel.appendChild(document.createTextNode(' None'));
    dropdown.appendChild(noneLabel);

    // Add each metric as radio option
    items.metrics.forEach(item => {
      const label = document.createElement('label');
      label.className = 'netmap-dropdown-item';
      const radio = document.createElement('input');
      radio.type = 'radio';
      radio.name = 'netmap-metric-select';
      radio.value = item.key;
      radio.checked = item.key === items.activeMetric;
      radio.addEventListener('change', () => onSelect(item.key));
      label.appendChild(radio);
      label.appendChild(document.createTextNode(' ' + item.label));
      dropdown.appendChild(label);
    });
  }

  closeDropdown() {
    if (this.openDropdown) {
      this.openDropdown.classList.remove('open');
      this.openDropdown = null;
    }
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

  getMetricItems() {
    const activeMetric = this.netmap.getActiveMetric();
    const allKeys = this.netmap.getAllMetricKeys();
    return {
      activeMetric,
      metrics: allKeys.map(key => ({
        key,
        label: this.formatMetricKey(key)
      }))
    };
  }

  destroy() {
    document.removeEventListener('click', this.onDocumentClick);
    if (this.element.parentNode) {
      this.element.parentNode.removeChild(this.element);
    }
  }
}
