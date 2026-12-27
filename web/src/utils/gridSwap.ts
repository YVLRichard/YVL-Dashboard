import type { Layout, Layouts } from 'react-grid-layout';

/**
 * Resolves the active breakpoint name from a measured container width.
 */
export function resolveBreakpoint(
  width: number,
  breakpoints: Record<string, number>,
): string {
  const sorted = Object.entries(breakpoints).sort((a, b) => b[1] - a[1]);
  for (const [name, minWidth] of sorted) {
    if (width >= minWidth) return name;
  }
  return sorted[sorted.length - 1]?.[0] || 'lg';
}

/**
 * Finds the tile in `snapshot` targeted by `dragged`:
 * 1. Prefers the tile containing the center point of `dragged`.
 * 2. Falls back to the tile with the largest overlap area.
 */
export function findSwapTarget(snapshot: Layout[], dragged: Layout): Layout | null {
  const cx = dragged.x + dragged.w / 2;
  const cy = dragged.y + dragged.h / 2;

  for (const item of snapshot) {
    if (item.i === dragged.i) continue;
    if (cx >= item.x && cx <= item.x + item.w && cy >= item.y && cy <= item.y + item.h) {
      return item;
    }
  }

  let best: Layout | null = null;
  let bestArea = 0;

  const ax1 = dragged.x;
  const ay1 = dragged.y;
  const ax2 = dragged.x + dragged.w;
  const ay2 = dragged.y + dragged.h;

  for (const item of snapshot) {
    if (item.i === dragged.i) continue;
    const bx1 = item.x;
    const by1 = item.y;
    const bx2 = item.x + item.w;
    const by2 = item.y + item.h;

    const overlapW = Math.min(ax2, bx2) - Math.max(ax1, bx1);
    const overlapH = Math.min(ay2, by2) - Math.max(ay1, by1);
    if (overlapW > 0 && overlapH > 0) {
      const area = overlapW * overlapH;
      if (area > bestArea) {
        bestArea = area;
        best = item;
      }
    }
  }

  return best;
}

/**
 * Returns a new Layout array where `idA` and `idB` exchange exact (x, y, w, h) slots
 * while every other tile remains untouched at its exact pre-drag coordinates.
 */
export function swapLayoutItems(snapshot: Layout[], idA: string, idB: string): Layout[] {
  const itemA = snapshot.find((it) => it.i === idA);
  const itemB = snapshot.find((it) => it.i === idB);
  if (!itemA || !itemB) return snapshot;

  return snapshot.map((it) => {
    if (it.i === idA) {
      return { ...it, x: itemB.x, y: itemB.y, w: itemB.w, h: itemB.h };
    }
    if (it.i === idB) {
      return { ...it, x: itemA.x, y: itemA.y, w: itemA.w, h: itemA.h };
    }
    return { ...it };
  });
}

/**
 * Extracts valid breakpoint arrays (e.g. lg, md, sm) from a raw layout map,
 * ignoring nested objects such as `fleetGrid`, while automatically merging any
 * newly introduced widgets and updated minW/minH constraints from `fallback`.
 */
export function extractBreakpointLayouts(
  raw: Record<string, unknown> | undefined,
  fallback: Layouts,
  breakpoints: readonly string[] = ['lg', 'md', 'sm'],
): Layouts {
  if (!raw) return fallback;
  const result: Layouts = {};
  let hasAny = false;
  for (const bp of breakpoints) {
    const val = raw[bp];
    const fbList = fallback[bp] || [];
    const fbById = new Map(fbList.map((it) => [it.i, it]));

    if (Array.isArray(val) && val.length > 0) {
      const savedList = (val as Layout[]).map((it) => {
        const fb = fbById.get(it.i);
        return fb
          ? { ...it, minW: fb.minW ?? it.minW, minH: fb.minH ?? it.minH }
          : { ...it };
      });
      const seen = new Set(savedList.map((it) => it.i));
      // Append newly added widgets from fallback below existing items so upgrades never break layouts
      const maxY = savedList.reduce((acc, it) => Math.max(acc, (it.y || 0) + (it.h || 1)), 0);
      for (const fbItem of fbList) {
        if (!seen.has(fbItem.i)) {
          savedList.push({ ...fbItem, y: maxY + fbItem.y });
        }
      }
      result[bp] = savedList;
      hasAny = true;
    } else if (fbList.length > 0) {
      result[bp] = fbList.map((it) => ({ ...it }));
    }
  }
  return hasAny ? result : fallback;
}

/**
 * Replaces a single breakpoint's layout inside a Layouts map with fresh object references.
 * Safely ignores any non-array entries.
 */
export function updateBreakpointLayout(
  layouts: Layouts,
  breakpoint: string,
  nextLayout: Layout[],
): Layouts {
  const copy: Layouts = {};
  for (const [k, v] of Object.entries(layouts)) {
    if (Array.isArray(v)) {
      copy[k] = v.map((it) => ({ ...it }));
    }
  }
  const prevList = Array.isArray(copy[breakpoint]) ? copy[breakpoint] : [];
  const nextById = new Map(nextLayout.map((it) => [it.i, { ...it }]));
  const merged: Layout[] = nextLayout.map((it) => ({ ...it }));
  // Preserve saved positions of currently hidden widgets
  for (const prevItem of prevList) {
    if (!nextById.has(prevItem.i)) {
      merged.push({ ...prevItem });
    }
  }
  copy[breakpoint] = merged;
  return copy;
}
