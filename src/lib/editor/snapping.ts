import { getDescendantIds } from "./project";
import type { CanvasItem, EditorProject } from "./types";

export type SnapAxis = "x" | "y";
export type SnapGuide = {
  axis: SnapAxis;
  position: number;
  start: number;
  end: number;
  label?: string;
};

type Rect = Pick<CanvasItem, "x" | "y" | "width" | "height">;
type SnapKind = "edge" | "center" | "grid";
type SnapTarget = Rect & { source: "item" | "parent" | "parent-padding" };

type SnapCandidate = {
  delta: number;
  distance: number;
  priority: number;
  guide: SnapGuide;
};

export const SNAP_DISTANCE = 8;
export const GRID_SIZE = 8;
export const ROTATION_SNAP_DEGREES = 45;

function roundPixel(value: number) {
  return Math.round(value);
}

function snapToGrid(value: number, gridSize = GRID_SIZE) {
  return Math.round(value / gridSize) * gridSize;
}

function axisPoints(rect: Rect, axis: SnapAxis) {
  if (axis === "x") {
    return [
      { value: rect.x, kind: "edge" as SnapKind },
      { value: rect.x + rect.width / 2, kind: "center" as SnapKind },
      { value: rect.x + rect.width, kind: "edge" as SnapKind },
    ];
  }

  return [
    { value: rect.y, kind: "edge" as SnapKind },
    { value: rect.y + rect.height / 2, kind: "center" as SnapKind },
    { value: rect.y + rect.height, kind: "edge" as SnapKind },
  ];
}

function perpendicularRange(a: Rect, b: Rect, axis: SnapAxis) {
  if (axis === "x") {
    return {
      start: Math.min(a.y, b.y),
      end: Math.max(a.y + a.height, b.y + b.height),
    };
  }

  return {
    start: Math.min(a.x, b.x),
    end: Math.max(a.x + a.width, b.x + b.width),
  };
}

function priorityFor(kind: SnapKind) {
  if (kind === "edge") return 3;
  if (kind === "center") return 2;
  return 1;
}

function betterCandidate(current: SnapCandidate | null, next: SnapCandidate | null) {
  if (!next) return current;
  if (!current) return next;
  if (next.priority !== current.priority) return next.priority > current.priority ? next : current;
  return next.distance < current.distance ? next : current;
}

function candidateTargets(project: EditorProject, movingItem: CanvasItem): SnapTarget[] {
  const ignoredIds = getDescendantIds(project, [movingItem.id]);
  const siblingTargets: SnapTarget[] = project.items
    .filter(
      (item) =>
      item.id !== movingItem.id &&
      !ignoredIds.has(item.id) &&
      item.visible !== false &&
      item.parentFrameId === movingItem.parentFrameId,
    )
    .map((item) => ({ ...item, source: "item" as const }));

  const parent = movingItem.parentFrameId
    ? project.items.find((item) => item.id === movingItem.parentFrameId && item.visible !== false)
    : undefined;
  if (!parent) return siblingTargets;

  const parentTargets: SnapTarget[] = [
    {
      source: "parent",
      x: 0,
      y: 0,
      width: parent.width,
      height: parent.height,
    },
  ];

  if (parent.padding) {
    const x = parent.padding.left;
    const y = parent.padding.top;
    const width = parent.width - parent.padding.left - parent.padding.right;
    const height = parent.height - parent.padding.top - parent.padding.bottom;

    if (width > 0 && height > 0) {
      parentTargets.push({
        source: "parent-padding",
        x,
        y,
        width,
        height,
      });
    }
  }

  return [...siblingTargets, ...parentTargets];
}

function objectSnapCandidate(movingRect: Rect, targetRect: Rect, axis: SnapAxis): SnapCandidate | null {
  let best: SnapCandidate | null = null;
  const movingPoints = axisPoints(movingRect, axis);
  const targetPoints = axisPoints(targetRect, axis);

  for (const movingPoint of movingPoints) {
    for (const targetPoint of targetPoints) {
      const delta = targetPoint.value - movingPoint.value;
      const distance = Math.abs(delta);
      if (distance > SNAP_DISTANCE) continue;

      const range = perpendicularRange(movingRect, targetRect, axis);
      best = betterCandidate(best, {
        delta,
        distance,
        priority: priorityFor(targetPoint.kind),
        guide: {
          axis,
          position: targetPoint.value,
          start: range.start,
          end: range.end,
          label: targetPoint.kind === "center" ? "Center" : "Edge",
        },
      });
    }
  }

  return best;
}

function edgeSnapCandidate(movingValue: number, movingRect: Rect, targetRect: Rect, axis: SnapAxis): SnapCandidate | null {
  let best: SnapCandidate | null = null;
  const targetPoints = axisPoints(targetRect, axis);

  for (const targetPoint of targetPoints) {
    const delta = targetPoint.value - movingValue;
    const distance = Math.abs(delta);
    if (distance > SNAP_DISTANCE) continue;

    const range = perpendicularRange(movingRect, targetRect, axis);
    best = betterCandidate(best, {
      delta,
      distance,
      priority: priorityFor(targetPoint.kind),
      guide: {
        axis,
        position: targetPoint.value,
        start: range.start,
        end: range.end,
        label: targetPoint.kind === "center" ? "Center" : "Edge",
      },
    });
  }

  return best;
}

function gridSnapCandidate(movingRect: Rect, axis: SnapAxis): SnapCandidate | null {
  const value = axis === "x" ? movingRect.x : movingRect.y;
  const snapped = snapToGrid(value);
  const delta = snapped - value;
  const distance = Math.abs(delta);
  if (distance > SNAP_DISTANCE) return null;

  return {
    delta,
    distance,
    priority: priorityFor("grid"),
    guide: {
      axis,
      position: snapped,
      start: axis === "x" ? movingRect.y : movingRect.x,
      end: axis === "x" ? movingRect.y + movingRect.height : movingRect.x + movingRect.width,
      label: "Grid",
    },
  };
}

function gridEdgeSnapCandidate(movingValue: number, movingRect: Rect, axis: SnapAxis): SnapCandidate | null {
  const snapped = snapToGrid(movingValue);
  const delta = snapped - movingValue;
  const distance = Math.abs(delta);
  if (distance > SNAP_DISTANCE) return null;

  return {
    delta,
    distance,
    priority: priorityFor("grid"),
    guide: {
      axis,
      position: snapped,
      start: axis === "x" ? movingRect.y : movingRect.x,
      end: axis === "x" ? movingRect.y + movingRect.height : movingRect.x + movingRect.width,
      label: "Grid",
    },
  };
}

function snapAxis(project: EditorProject, movingItem: CanvasItem, movingRect: Rect, axis: SnapAxis, gridEnabled: boolean) {
  let best: SnapCandidate | null = null;
  for (const target of candidateTargets(project, movingItem)) {
    best = betterCandidate(best, objectSnapCandidate(movingRect, target, axis));
  }
  if (gridEnabled) best = betterCandidate(best, gridSnapCandidate(movingRect, axis));
  return best;
}

export function snapMove(
  project: EditorProject,
  movingItem: CanvasItem,
  proposed: { x: number; y: number },
  options: { gridEnabled: boolean; disabled?: boolean },
) {
  if (options.disabled) {
    return { x: roundPixel(proposed.x), y: roundPixel(proposed.y), guides: [] as SnapGuide[] };
  }

  const rect = { ...movingItem, x: proposed.x, y: proposed.y };
  const xSnap = snapAxis(project, movingItem, rect, "x", options.gridEnabled);
  const rectAfterX = { ...rect, x: rect.x + (xSnap?.delta ?? 0) };
  const ySnap = snapAxis(project, movingItem, rectAfterX, "y", options.gridEnabled);

  return {
    x: roundPixel(rectAfterX.x),
    y: roundPixel(rectAfterX.y + (ySnap?.delta ?? 0)),
    guides: [xSnap?.guide, ySnap?.guide].filter((guide): guide is SnapGuide => Boolean(guide)),
  };
}

export function snapResize(
  project: EditorProject,
  movingItem: CanvasItem,
  proposed: Rect,
  options: { gridEnabled: boolean; disabled?: boolean; handle: string },
) {
  if (options.disabled) {
    return {
      x: roundPixel(proposed.x),
      y: roundPixel(proposed.y),
      width: roundPixel(proposed.width),
      height: roundPixel(proposed.height),
      guides: [] as SnapGuide[],
    };
  }

  let resized = { ...proposed };
  let xSnap: SnapCandidate | null = null;
  let ySnap: SnapCandidate | null = null;

  if (options.handle.includes("w") || options.handle.includes("e")) {
    const movingValue = options.handle.includes("w") ? resized.x : resized.x + resized.width;
    for (const target of candidateTargets(project, movingItem)) {
      xSnap = betterCandidate(xSnap, edgeSnapCandidate(movingValue, resized, target, "x"));
    }
    if (options.gridEnabled) xSnap = betterCandidate(xSnap, gridEdgeSnapCandidate(movingValue, resized, "x"));
    if (xSnap && options.handle.includes("w")) {
      resized = { ...resized, x: resized.x + xSnap.delta, width: Math.max(1, resized.width - xSnap.delta) };
    } else if (xSnap) {
      resized = { ...resized, width: Math.max(1, resized.width + xSnap.delta) };
    }
  }

  if (options.handle.includes("n") || options.handle.includes("s")) {
    const movingValue = options.handle.includes("n") ? resized.y : resized.y + resized.height;
    for (const target of candidateTargets(project, movingItem)) {
      ySnap = betterCandidate(ySnap, edgeSnapCandidate(movingValue, resized, target, "y"));
    }
    if (options.gridEnabled) ySnap = betterCandidate(ySnap, gridEdgeSnapCandidate(movingValue, resized, "y"));
    if (ySnap && options.handle.includes("n")) {
      resized = { ...resized, y: resized.y + ySnap.delta, height: Math.max(1, resized.height - ySnap.delta) };
    } else if (ySnap) {
      resized = { ...resized, height: Math.max(1, resized.height + ySnap.delta) };
    }
  }

  return {
    x: roundPixel(resized.x),
    y: roundPixel(resized.y),
    width: roundPixel(resized.width),
    height: roundPixel(resized.height),
    guides: [xSnap?.guide, ySnap?.guide].filter((guide): guide is SnapGuide => Boolean(guide)),
  };
}

export function snapRotation(angle: number, increment = ROTATION_SNAP_DEGREES) {
  return Math.round(angle / increment) * increment;
}
