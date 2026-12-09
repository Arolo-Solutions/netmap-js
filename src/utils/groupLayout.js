/**
 * Group layout helpers (pure, no d3): hull padding of nested groups and placement
 * of the expanded group labels.
 */

/** Default hull padding around the devices of a group without child groups. */
export const GROUP_PADDING = 30;
/** Extra padding per level of child groups: the gap between a parent and a child hull. */
export const GROUP_NEST_MARGIN = 34;

/** Estimated size of an expanded group label (18px bold) and of its toggle button. */
const CHAR_WIDTH = 11;
const LABEL_ASCENT = 16;
const LABEL_DESCENT = 4;
const TOGGLE_WIDTH = 28;

/**
 * Hull padding of a group: the base padding plus one nest margin per level of child
 * groups below it, so a parent hull encloses its children's hulls with that margin.
 */
export function groupPadding(group, padding = GROUP_PADDING, nestMargin = GROUP_NEST_MARGIN) {
  return padding + (group?._height || 0) * nestMargin;
}

/** Bounding box of a label of `text` anchored (middle) at x, baseline y. */
export function labelBox(x, y, text, toggle = false) {
  const w = String(text).length * CHAR_WIDTH;
  return {
    minX: x - w / 2,
    maxX: x + w / 2 + (toggle ? TOGGLE_WIDTH : 0),
    minY: y - LABEL_ASCENT,
    maxY: y + LABEL_DESCENT,
  };
}

export function boxesOverlap(a, b) {
  return a.minX < b.maxX && b.minX < a.maxX && a.minY < b.maxY && b.minY < a.maxY;
}

/**
 * Places the labels of expanded groups. Each item: {id, text, toggle, bounds:
 * {minX, minY, maxX, maxY} of its hull points, padding, cx (centroid x)}. Items are
 * placed in order (outermost groups first): each takes the first candidate whose box
 * overlaps neither an obstacle box nor a label already placed: above its hull,
 * centered, then shifted left and right, then below its hull, centered and shifted.
 * When all collide, the first candidate is kept. Returns {id: {x, y, box}}, the
 * label anchor (text-anchor middle, baseline y).
 */
export function placeGroupLabels(items, obstacles = []) {
  const placed = [];
  const out = {};
  for (const item of items) {
    const { bounds, padding, text } = item;
    const w = String(text).length * CHAR_WIDTH;
    const shift = w / 2 + 16;
    const top = bounds.minY - padding - 14;
    const bottom = bounds.maxY + padding + 24;
    const candidates = [
      [item.cx, top], [item.cx - shift, top], [item.cx + shift, top],
      [item.cx, bottom], [item.cx - shift, bottom], [item.cx + shift, bottom],
    ];
    let chosen = null;
    for (const [x, y] of candidates) {
      const box = labelBox(x, y, text, item.toggle);
      if (placed.some(b => boxesOverlap(b, box)) || obstacles.some(b => boxesOverlap(b, box))) continue;
      chosen = { x, y, box };
      break;
    }
    if (!chosen) {
      const [x, y] = candidates[0];
      chosen = { x, y, box: labelBox(x, y, text, item.toggle) };
    }
    placed.push(chosen.box);
    out[item.id] = chosen;
  }
  return out;
}
