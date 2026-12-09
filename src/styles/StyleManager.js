/**
 * StyleManager - Theme management
 */

export class StyleManager {
  constructor(container) {
    this.container = container;
    this.currentTheme = 'light';
  }

  setTheme(theme) {
    this.container.classList.remove(`netmap-theme-${this.currentTheme}`);
    this.container.classList.add(`netmap-theme-${theme}`);
    this.currentTheme = theme;
  }

  getTheme() {
    return this.currentTheme;
  }

  toggleTheme() {
    const newTheme = this.currentTheme === 'light' ? 'dark' : 'light';
    this.setTheme(newTheme);
    return newTheme;
  }

  setStatusColors(statusConfig) {
    if (!statusConfig) return;
    for (const status of Object.keys(statusConfig)) {
      const config = statusConfig[status];
      if (config?.color) {
        this.container.style.setProperty(`--netmap-status-${status}`, config.color);
      }
    }
  }

  registerCustomStatuses(customStatuses) {
    if (!customStatuses) return;
    for (const status of Object.keys(customStatuses)) {
      const config = customStatuses[status];
      if (config?.color) {
        this.container.style.setProperty(`--netmap-status-${status}`, config.color);
      }
    }
  }
}
