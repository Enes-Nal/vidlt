import type { CanvasItem, EditorProject } from "./types";

export function itemRectPath(item: CanvasItem, offset = { x: 0, y: 0 }) {
  const x = item.x - offset.x;
  const y = item.y - offset.y;
  const width = Math.max(0, item.width);
  const height = Math.max(0, item.height);
  const radius = Math.max(0, Math.min(item.radius ?? 0, width / 2, height / 2));

  if (item.vectorPath) return item.vectorPath;
  if (!radius) return `M ${x} ${y} H ${x + width} V ${y + height} H ${x} Z`;

  return [
    `M ${x + radius} ${y}`,
    `H ${x + width - radius}`,
    `Q ${x + width} ${y} ${x + width} ${y + radius}`,
    `V ${y + height - radius}`,
    `Q ${x + width} ${y + height} ${x + width - radius} ${y + height}`,
    `H ${x + radius}`,
    `Q ${x} ${y + height} ${x} ${y + height - radius}`,
    `V ${y + radius}`,
    `Q ${x} ${y} ${x + radius} ${y}`,
    "Z",
  ].join(" ");
}

export function getBooleanChildren(project: EditorProject, item: CanvasItem) {
  return project.items
    .filter((candidate) => candidate.parentFrameId === item.id && (candidate.kind === "shape" || candidate.kind === "boolean"))
    .sort((a, b) => a.zIndex - b.zIndex);
}

export function getBooleanPathParts(project: EditorProject, item: CanvasItem) {
  return getBooleanChildren(project, item).map((child) => itemRectPath(child));
}

export function getFlattenedDisplayPath(project: EditorProject, items: CanvasItem[]) {
  return items
    .sort((a, b) => a.zIndex - b.zIndex)
    .map((item) => {
      if (item.kind === "boolean") {
        return getBooleanPathParts(project, item).join(" ");
      }
      return itemRectPath(item);
    })
    .join(" ");
}
