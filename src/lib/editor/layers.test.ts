import { describe, expect, it } from "vitest";
import { addItemToProject, createDefaultProject, createGroupItem, createShapeItem, createTextItem } from "./project";
import { buildLayerTreeRows, getLayerRenamePatch, getSelectedAncestorIds } from "./layers";

describe("layer tree helpers", () => {
  it("builds a top-down nested layer tree", () => {
    let project = createDefaultProject();
    const frame = project.items.find((item) => item.kind === "frame")!;
    const lower = createShapeItem({ name: "Lower", parentFrameId: frame.id, zIndex: 2 });
    const group = createGroupItem({ name: "Group", parentFrameId: frame.id, zIndex: 4 });
    const child = createTextItem({ text: "Child text", parentFrameId: group.id, zIndex: 3 });
    project = addItemToProject(addItemToProject(addItemToProject(project, lower), group), child);

    const rows = buildLayerTreeRows(project, new Set()).map((row) => ({
      name: row.item.name ?? row.item.text,
      depth: row.depth,
      hasChildren: row.hasChildren,
    }));

    expect(rows).toEqual([
      { name: frame.name, depth: 0, hasChildren: true },
      { name: "Group", depth: 1, hasChildren: true },
      { name: "Child text", depth: 2, hasChildren: false },
      { name: "Lower", depth: 1, hasChildren: false },
    ]);
  });

  it("honors collapsed containers and selected ancestors", () => {
    let project = createDefaultProject();
    const frame = project.items.find((item) => item.kind === "frame")!;
    const group = createGroupItem({ parentFrameId: frame.id, zIndex: 2 });
    const child = createShapeItem({ parentFrameId: group.id, zIndex: 3 });
    project = addItemToProject(addItemToProject(project, group), child);

    expect(buildLayerTreeRows(project, new Set([frame.id])).map((row) => row.item.id)).toEqual([frame.id]);
    expect([...getSelectedAncestorIds(project, [child.id])]).toEqual([group.id, frame.id]);
  });

  it("renames unnamed text by text content and named layers by name", () => {
    const text = createTextItem({ text: "Old" });
    const namedText = createTextItem({ name: "Title", text: "Old" });
    const shape = createShapeItem({ name: "Shape" });

    expect(getLayerRenamePatch(text, "New")).toEqual({ text: "New" });
    expect(getLayerRenamePatch(namedText, "New")).toEqual({ name: "New" });
    expect(getLayerRenamePatch(shape, "New")).toEqual({ name: "New" });
    expect(getLayerRenamePatch(shape, "   ")).toEqual({});
  });
});
