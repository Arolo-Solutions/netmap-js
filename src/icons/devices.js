/**
 * Device Icons - SVG definitions for each device type (40x40 viewBox)
 * All icons are designed to fit within a 28x28 active area (6-34), centered
 */

export const deviceIcons = {
  router: `<svg viewBox="0 0 40 40" width="40" height="40">
    <circle cx="20" cy="20" r="14" fill="currentColor"/>
    <!-- Arrows pointing to center with triangle heads -->
    <line x1="20" y1="8" x2="20" y2="14" stroke="#fff" stroke-width="2"/>
    <polygon points="20,17 17,12 23,12" fill="#fff"/>
    <line x1="20" y1="32" x2="20" y2="26" stroke="#fff" stroke-width="2"/>
    <polygon points="20,23 17,28 23,28" fill="#fff"/>
    <line x1="8" y1="20" x2="14" y2="20" stroke="#fff" stroke-width="2"/>
    <polygon points="17,20 12,17 12,23" fill="#fff"/>
    <line x1="32" y1="20" x2="26" y2="20" stroke="#fff" stroke-width="2"/>
    <polygon points="23,20 28,17 28,23" fill="#fff"/>
  </svg>`,

  switch: `<svg viewBox="0 0 40 40" width="40" height="40">
    <rect x="6" y="6" width="28" height="28" rx="2" fill="currentColor"/>
    <!-- 2 arrows pointing right (upper) -->
    <line x1="22" y1="13" x2="28" y2="13" stroke="#fff" stroke-width="2"/>
    <polygon points="30,13 26,10 26,16" fill="#fff"/>
    <line x1="22" y1="24" x2="28" y2="24" stroke="#fff" stroke-width="2"/>
    <polygon points="30,24 26,21 26,27" fill="#fff"/>
    <!-- 2 arrows pointing left (lower) -->
    <line x1="18" y1="16" x2="12" y2="16" stroke="#fff" stroke-width="2"/>
    <polygon points="10,16 14,13 14,19" fill="#fff"/>
    <line x1="18" y1="27" x2="12" y2="27" stroke="#fff" stroke-width="2"/>
    <polygon points="10,27 14,24 14,30" fill="#fff"/>
  </svg>`,

  firewall: `<svg viewBox="0 0 40 40" width="40" height="40">
    <!-- White background -->
    <rect x="6" y="6" width="28" height="28" fill="#fff"/>
    <!-- Brick wall -->
    <rect x="6" y="6" width="7" height="6" fill="currentColor"/>
    <rect x="14" y="6" width="7" height="6" fill="currentColor"/>
    <rect x="22" y="6" width="6" height="6" fill="currentColor"/>
    <rect x="29" y="6" width="5" height="6" fill="currentColor"/>
    <rect x="6" y="13" width="4" height="6" fill="currentColor"/>
    <rect x="11" y="13" width="7" height="6" fill="currentColor"/>
    <rect x="19" y="13" width="7" height="6" fill="currentColor"/>
    <rect x="27" y="13" width="7" height="6" fill="currentColor"/>
    <rect x="6" y="20" width="7" height="6" fill="currentColor"/>
    <rect x="14" y="20" width="7" height="6" fill="currentColor"/>
    <rect x="22" y="20" width="6" height="6" fill="currentColor"/>
    <rect x="29" y="20" width="5" height="6" fill="currentColor"/>
    <rect x="6" y="27" width="4" height="7" fill="currentColor"/>
    <rect x="11" y="27" width="7" height="7" fill="currentColor"/>
    <rect x="19" y="27" width="7" height="7" fill="currentColor"/>
    <rect x="27" y="27" width="7" height="7" fill="currentColor"/>
    <!-- Shield overlay (centered on wall) -->
    <path d="M20 9 L27 12 L27 19 Q27 25 20 28 Q13 25 13 19 L13 12 Z" fill="#fff" opacity="0.9"/>
    <path d="M20 12 L24 14 L24 18 Q24 22 20 25 Q16 22 16 18 L16 14 Z" fill="currentColor" opacity="0.7"/>
  </svg>`,

  'load-balancer': `<svg viewBox="0 0 40 40" width="40" height="40">
    <rect x="6" y="6" width="28" height="28" rx="2" fill="currentColor"/>
    <path d="M13 20 L20 13 L27 20 L20 27 Z" fill="#fff" opacity="0.8"/>
  </svg>`,

  server: `<svg viewBox="0 0 40 40" width="40" height="40">
    <rect x="6" y="6" width="28" height="28" fill="#fff"/>
    <rect x="6" y="6" width="28" height="8" rx="1" fill="currentColor"/>
    <rect x="6" y="16" width="28" height="8" rx="1" fill="currentColor"/>
    <rect x="6" y="26" width="28" height="8" rx="1" fill="currentColor"/>
    <circle cx="11" cy="10" r="2" fill="#fff"/>
    <circle cx="11" cy="20" r="2" fill="#fff"/>
    <circle cx="11" cy="30" r="2" fill="#fff"/>
  </svg>`,

  storage: `<svg viewBox="0 0 40 40" width="40" height="40">
    <ellipse cx="20" cy="9" rx="14" ry="4" fill="currentColor"/>
    <path d="M6 9 L6 30 Q6 34 20 34 Q34 34 34 30 L34 9" fill="currentColor"/>
    <ellipse cx="20" cy="17" rx="14" ry="4" fill="none" stroke="#fff" stroke-width="2" opacity="0.3"/>
    <ellipse cx="20" cy="25" rx="14" ry="4" fill="none" stroke="#fff" stroke-width="2" opacity="0.3"/>
  </svg>`,

  wireless: `<svg viewBox="0 0 40 40" width="40" height="40">
    <!-- Access point box -->
    <rect x="6" y="26" width="28" height="8" rx="2" fill="currentColor"/>
    <!-- Signal point (white, center of box) -->
    <circle cx="20" cy="30" r="2" fill="#fff"/>
    <!-- Signal waves -->
    <path d="M14 21 Q20 17 26 21" stroke="currentColor" stroke-width="2" fill="none"/>
    <path d="M10 16 Q20 10 30 16" stroke="currentColor" stroke-width="2" fill="none"/>
    <path d="M6 11 Q20 4 34 11" stroke="currentColor" stroke-width="2" fill="none"/>
  </svg>`,

  cloud: `<svg viewBox="0 0 40 40" width="40" height="40">
    <path d="M10 30 Q4 30 4 23 Q4 16 11 16 Q12 8 20 8 Q28 8 30 16 Q36 16 36 23 Q36 30 29 30 Z" fill="currentColor"/>
  </svg>`,

  wan: `<svg viewBox="0 0 40 40" width="40" height="40">
    <circle cx="20" cy="20" r="14" fill="none" stroke="currentColor" stroke-width="2"/>
    <ellipse cx="20" cy="20" rx="6" ry="14" fill="none" stroke="currentColor" stroke-width="2"/>
    <line x1="6" y1="20" x2="34" y2="20" stroke="currentColor" stroke-width="2"/>
  </svg>`,

  office: `<svg viewBox="0 0 40 40" width="40" height="40">
    <!-- Office building -->
    <rect x="6" y="6" width="28" height="28" fill="currentColor"/>
    <!-- Windows row 1 -->
    <rect x="9" y="9" width="5" height="4" fill="#fff"/>
    <rect x="17" y="9" width="5" height="4" fill="#fff"/>
    <rect x="25" y="9" width="5" height="4" fill="#fff"/>
    <!-- Windows row 2 -->
    <rect x="9" y="16" width="5" height="4" fill="#fff"/>
    <rect x="17" y="16" width="5" height="4" fill="#fff"/>
    <rect x="25" y="16" width="5" height="4" fill="#fff"/>
    <!-- Windows row 3 -->
    <rect x="9" y="23" width="5" height="4" fill="#fff"/>
    <rect x="25" y="23" width="5" height="4" fill="#fff"/>
    <!-- Door -->
    <rect x="16" y="23" width="7" height="9" fill="#fff"/>
  </svg>`,

  cpe: `<svg viewBox="0 0 40 40" width="40" height="40">
    <!-- Home router box -->
    <rect x="6" y="18" width="28" height="12" rx="3" fill="currentColor"/>
    <!-- Antennas -->
    <rect x="11" y="6" width="2" height="14" rx="1" fill="currentColor"/>
    <rect x="27" y="6" width="2" height="14" rx="1" fill="currentColor"/>
    <!-- Indicator lights -->
    <circle cx="12" cy="24" r="2" fill="#fff"/>
    <circle cx="18" cy="24" r="2" fill="#fff"/>
    <circle cx="24" cy="24" r="2" fill="#fff"/>
    <circle cx="30" cy="24" r="2" fill="#fff"/>
  </svg>`,

  'traffic-generator': `<svg viewBox="0 0 40 40" width="40" height="40">
    <!-- 3D Package Box with sending indicator -->
    <!-- Top face (lighter) -->
    <polygon points="20,6 34,12 20,18 6,12" fill="currentColor"/>
    <polygon points="20,6 34,12 20,18 6,12" fill="#fff" opacity="0.3"/>
    <!-- Package opening line -->
    <line x1="13" y1="9" x2="27" y2="15" stroke="#fff" stroke-width="1.5"/>
    <!-- Left face -->
    <polygon points="6,12 20,18 20,34 6,28" fill="currentColor"/>
    <!-- Right face -->
    <polygon points="20,18 34,12 34,28 20,34" fill="currentColor"/>
    <!-- Horizontal arrows centered on bottom -->
    <line x1="14" y1="21" x2="22" y2="21" stroke="#fff" stroke-width="2"/>
    <polygon points="26,21 22,18 22,24" fill="#fff"/>
    <line x1="14" y1="28" x2="22" y2="28" stroke="#fff" stroke-width="2"/>
    <polygon points="26,28 22,25 22,31" fill="#fff"/>
  </svg>`,

  generic: `<svg viewBox="0 0 40 40" width="40" height="40">
    <circle cx="20" cy="20" r="14" fill="currentColor"/>
    <circle cx="20" cy="20" r="6" fill="#fff" opacity="0.5"/>
  </svg>`,

  unknown: `<svg viewBox="0 0 40 40" width="40" height="40">
    <circle cx="20" cy="20" r="14" fill="currentColor"/>
    <text x="20" y="27" text-anchor="middle" fill="#fff" font-size="18" font-weight="bold" font-family="sans-serif">?</text>
  </svg>`
};

const REGISTERED = new Set();

/**
 * Register a custom icon, usable as a device `type` or a group `icon`.
 * `svg` is one `<svg viewBox="0 0 40 40" ...>` string; colour it with `currentColor` to follow
 * the node colour, or give it fixed fills (a logo). Register before `load()`: a device already
 * drawn keeps the icon it was drawn with. A built-in icon cannot be replaced.
 */
export function registerIcon(name, svg) {
  if (typeof name !== 'string' || !/^[a-z0-9][a-z0-9_-]*$/i.test(name)) {
    throw new TypeError('registerIcon: name must be a non-empty string of letters, digits, - or _');
  }
  if (typeof svg !== 'string' || !/^\s*<svg[\s>]/i.test(svg)) {
    throw new TypeError('registerIcon: svg must be an <svg> string');
  }
  if (/<script|<foreignObject|\son[a-z]+\s*=|javascript:/i.test(svg)) {
    throw new TypeError('registerIcon: svg must not hold scripts or event handlers');
  }
  if (deviceIcons[name] && !REGISTERED.has(name)) {
    throw new Error(`registerIcon: "${name}" is a built-in icon`);
  }
  deviceIcons[name] = svg;
  REGISTERED.add(name);
}

/** True when `name` is a built-in or registered icon. */
export function hasIcon(name) {
  return Object.prototype.hasOwnProperty.call(deviceIcons, name);
}
