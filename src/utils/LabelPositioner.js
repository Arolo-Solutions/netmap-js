/**
 * LabelPositioner - Shared label positioning with collision detection
 */

// Default position sets
const defaultCenteredPositions = [
  { dx: 0, dy: 28, anchor: 'middle' },     // bottom center
  { dx: 0, dy: -22, anchor: 'middle' },    // top center
  { dx: -24, dy: 4, anchor: 'end' },       // left center
  { dx: 24, dy: 4, anchor: 'start' },      // right center
];

const defaultCornerPositions = [
  { dx: 22, dy: 20, anchor: 'start' },     // bottom-right
  { dx: -22, dy: 20, anchor: 'end' },      // bottom-left
  { dx: 22, dy: -14, anchor: 'start' },    // top-right
  { dx: -22, dy: -14, anchor: 'end' },     // top-left
];

export class LabelPositioner {
  constructor(options = {}) {
    this.centeredPositions = options.centeredPositions || defaultCenteredPositions;
    this.cornerPositions = options.cornerPositions || defaultCornerPositions;
    this.labelHeight = options.labelHeight || 14;
    this.charWidth = options.charWidth || 7;
    this.iconSize = options.iconSize || 20;
  }

  /**
   * Position labels for a collection of items using two-pass algorithm
   * @param {Array} items - Items with {id, name, x, y}
   * @param {Array} obstacles - Other items to avoid (icons with x, y positions)
   * @param {Array} links - Links to avoid overlapping (with sourceDevice, targetDevice)
   */
  positionLabels(items, obstacles = [], links = []) {
    // Two-pass: first pass calculates initial positions (ignoring other labels)
    for (const item of items) {
      item._labelPos = this.findBestPosition(item, obstacles, links, []);
    }

    // Second pass: refine considering other labels
    for (const item of items) {
      item._labelPos = this.findBestPosition(item, obstacles, links, items);
    }
  }

  /**
   * Find the best label position for an item
   * @param {Object} item - Item with {id, name, x, y}
   * @param {Array} obstacles - Items whose icons should be avoided
   * @param {Array} links - Links to avoid
   * @param {Array} itemsWithLabels - Items with _labelPos already set
   * @returns {Object} Position with {dx, dy, anchor}
   */
  findBestPosition(item, obstacles, links, itemsWithLabels) {
    const labelWidth = (item.name || item.id || '').length * this.charWidth;
    const labelHeight = this.labelHeight;
    const iconSize = this.iconSize;

    const calcScore = (pos) => {
      const labelCenterX = item.x + pos.dx;
      const labelCenterY = item.y + pos.dy;

      const bounds = this.getLabelBounds(labelCenterX, labelCenterY, labelWidth, pos.anchor);
      const labelTop = labelCenterY - labelHeight * 0.8;
      const labelBottom = labelCenterY + labelHeight * 0.2;

      let score = 100;

      // Check icon overlaps with obstacles
      for (const other of obstacles) {
        if (other.id === item.id) continue;
        if (other.x === undefined || other.y === undefined) continue;

        const iconLeft = other.x - iconSize;
        const iconRight = other.x + iconSize;
        const iconTop = other.y - iconSize;
        const iconBottom = other.y + iconSize;

        if (bounds.right > iconLeft && bounds.left < iconRight &&
            labelBottom > iconTop && labelTop < iconBottom) {
          score -= 100;
        }
      }

      // Check link overlaps
      const labelVisualCenterY = labelCenterY - labelHeight * 0.3;
      for (const link of links) {
        if (!link.sourceDevice || !link.targetDevice) continue;
        const checkPoints = [bounds.left, labelCenterX, bounds.right];
        for (const px of checkPoints) {
          const dist = this.pointToLineDistance(
            px, labelVisualCenterY,
            link.sourceDevice.x, link.sourceDevice.y,
            link.targetDevice.x, link.targetDevice.y
          );
          if (dist < 20) score -= (20 - dist) * 3;
        }
      }

      // Check other label overlaps
      for (const other of itemsWithLabels) {
        if (other.id === item.id || !other._labelPos) continue;
        const otherWidth = (other.name || other.id || '').length * this.charWidth;
        const otherCenterX = other.x + other._labelPos.dx;
        const otherCenterY = other.y + other._labelPos.dy;

        const otherBounds = this.getLabelBounds(otherCenterX, otherCenterY, otherWidth, other._labelPos.anchor);
        const otherTop = otherCenterY - labelHeight * 0.8;
        const otherBottom = otherCenterY + labelHeight * 0.2;

        if (bounds.right > otherBounds.left && bounds.left < otherBounds.right &&
            labelBottom > otherTop && labelTop < otherBottom) {
          score -= 80;
        }
      }

      return score;
    };

    // First try centered positions
    let bestScore = -Infinity;
    let bestPos = this.centeredPositions[0];

    for (const pos of this.centeredPositions) {
      const score = calcScore(pos);
      if (score >= 100) {
        return pos;
      }
      if (score > bestScore) {
        bestScore = score;
        bestPos = pos;
      }
    }

    // No collision-free centered position, try corners
    for (const pos of this.cornerPositions) {
      const score = calcScore(pos);
      if (score >= 100) {
        return pos;
      }
      if (score > bestScore) {
        bestScore = score;
        bestPos = pos;
      }
    }

    return bestPos;
  }

  /**
   * Get label bounding box based on anchor
   */
  getLabelBounds(centerX, centerY, width, anchor) {
    let left, right;
    if (anchor === 'middle') {
      left = centerX - width / 2;
      right = centerX + width / 2;
    } else if (anchor === 'start') {
      left = centerX;
      right = centerX + width;
    } else {
      left = centerX - width;
      right = centerX;
    }
    return { left, right };
  }

  /**
   * Calculate perpendicular distance from point to line segment
   */
  pointToLineDistance(px, py, x1, y1, x2, y2) {
    const A = px - x1, B = py - y1;
    const C = x2 - x1, D = y2 - y1;
    const dot = A * C + B * D;
    const lenSq = C * C + D * D;
    const param = lenSq !== 0 ? dot / lenSq : -1;

    let xx, yy;
    if (param < 0) { xx = x1; yy = y1; }
    else if (param > 1) { xx = x2; yy = y2; }
    else { xx = x1 + param * C; yy = y1 + param * D; }

    return Math.hypot(px - xx, py - yy);
  }
}
