import { isContainerItem } from "./project";
import type { CanvasItem, EditorProject } from "./types";

export type LayerTreeRow = {
  item: CanvasItem;
  depth: number;
  hasChildren: boolean;
  ancestorIds: string[];
};

function layerSort(items: CanvasItem[]) {
  const originalIndex = new Map(items.map((item, index) => [item.id, index]));
  return (a: CanvasItem, b: CanvasItem) =>
    b.zIndex - a.zIndex || (originalIndex.get(a.id) ?? 0) - (originalIndex.get(b.id) ?? 0);
}

export function getLayerDisplayName(item: CanvasItem) {
  if (item.name?.trim()) return item.name;
  if (item.kind === "text" && item.text?.trim()) return item.text;
  return item.kind[0]!.toUpperCase() + item.kind.slice(1);
}

export function getLayerRenamePatch(item: CanvasItem, value: string): Partial<CanvasItem> {
  const trimmed = value.trim();
  if (!trimmed) return {};
  if (item.kind === "text" && !item.name) return { text: trimmed };
  return { name: trimmed };
}

export function getSelectedAncestorIds(project: EditorProject, selectedItemIds: string[]) {
  const ancestors = new Set<string>();
  const byId = new Map(project.items.map((item) => [item.id, item]));

  for (const selectedId of selectedItemIds) {
    let parentId = byId.get(selectedId)?.parentFrameId;
    const seen = new Set<string>();
    while (parentId && !seen.has(parentId)) {
      seen.add(parentId);
      ancestors.add(parentId);
      parentId = byId.get(parentId)?.parentFrameId;
    }
  }

  return ancestors;
}

export function buildLayerTreeRows(
  project: EditorProject,
  collapsedIds: ReadonlySet<string>,
): LayerTreeRow[] {
  const childrenByParent = new Map<string, CanvasItem[]>();
  const rootKey = "__root__";
  const sort = layerSort(project.items);

  for (const item of project.items) {
    const key = item.parentFrameId ?? rootKey;
    childrenByParent.set(key, [...(childrenByParent.get(key) ?? []), item]);
  }

  for (const [key, children] of childrenByParent) {
    childrenByParent.set(key, children.slice().sort(sort));
  }

  const rows: LayerTreeRow[] = [];
  const visit = (parentId: string, depth: number, ancestorIds: string[]) => {
    for (const item of childrenByParent.get(parentId) ?? []) {
      const hasChildren = Boolean(childrenByParent.get(item.id)?.length);
      rows.push({ item, depth, hasChildren, ancestorIds });
      if (hasChildren && isContainerItem(item) && !collapsedIds.has(item.id)) {
        visit(item.id, depth + 1, [...ancestorIds, item.id]);
      }
    }
  };

  visit(rootKey, 0, []);
  return rows;
}
