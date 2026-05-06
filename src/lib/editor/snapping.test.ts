import { describe, expect, it } from "vitest";
import { addItemToProject, createDefaultProject, createShapeItem } from "./project";
import { snapMove, snapResize, snapRotation } from "./snapping";

describe("snapping", () => {
  it("snaps moving item edges to nearby item edges", () => {
    const target = createShapeItem({ x: 100, y: 80, width: 120, height: 90 });
    const moving = createShapeItem({ x: 225, y: 220, width: 80, height: 60 });
    const project = addItemToProject(addItemToProject(createDefaultProject(), target), moving);

    const snapped = snapMove(project, moving, { x: 222, y: 220 }, { gridEnabled: false });

    expect(snapped.x).toBe(220);
    expect(snapped.guides.some((guide) => guide.axis === "x" && guide.label === "Edge")).toBe(true);
  });

  it("prefers center alignment over grid snapping", () => {
    const target = createShapeItem({ x: 100, y: 80, width: 120, height: 90 });
    const moving = createShapeItem({ x: 20, y: 20, width: 80, height: 60 });
    const project = addItemToProject(addItemToProject(createDefaultProject(), target), moving);

    const snapped = snapMove(project, moving, { x: 118, y: 20 }, { gridEnabled: true });

    expect(snapped.x + moving.width / 2).toBe(target.x + target.width / 2);
    expect(snapped.guides.some((guide) => guide.label === "Center")).toBe(true);
  });

  it("snaps resized east edges without moving the left edge", () => {
    const target = createShapeItem({ x: 200, y: 80, width: 120, height: 90 });
    const moving = createShapeItem({ x: 60, y: 80, width: 132, height: 60 });
    const project = addItemToProject(addItemToProject(createDefaultProject(), target), moving);

    const snapped = snapResize(
      project,
      moving,
      { x: moving.x, y: moving.y, width: 137, height: moving.height },
      { gridEnabled: false, handle: "e" },
    );

    expect(snapped.x).toBe(60);
    expect(snapped.width).toBe(140);
    expect(snapped.x + snapped.width).toBe(target.x);
  });

  it("snaps child items to their scene corners", () => {
    const project = createDefaultProject();
    const scene = project.items.find((item) => item.id === project.selectedFrameId)!;
    const moving = createShapeItem({ parentFrameId: scene.id, x: 20, y: 20, width: 80, height: 60 });
    const withMoving = addItemToProject(project, moving);

    const snapped = snapMove(withMoving, moving, { x: 5, y: 7 }, { gridEnabled: false });

    expect(snapped.x).toBe(0);
    expect(snapped.y).toBe(0);
    expect(snapped.guides.map((guide) => guide.axis).sort()).toEqual(["x", "y"]);
  });

  it("snaps child items to scene padding edges", () => {
    const project = createDefaultProject();
    const scene = project.items.find((item) => item.id === project.selectedFrameId)!;
    const paddedProject = {
      ...project,
      items: project.items.map((item) =>
        item.id === scene.id
          ? { ...item, padding: { top: 32, right: 40, bottom: 48, left: 24 } }
          : item,
      ),
    };
    const moving = createShapeItem({ parentFrameId: scene.id, x: 80, y: 80, width: 80, height: 60 });
    const withMoving = addItemToProject(paddedProject, moving);

    const snapped = snapMove(withMoving, moving, { x: 29, y: 35 }, { gridEnabled: false });

    expect(snapped.x).toBe(24);
    expect(snapped.y).toBe(32);
  });

  it("can be disabled and still rounds final coordinates to pixels", () => {
    const target = createShapeItem({ x: 100, y: 80, width: 120, height: 90 });
    const moving = createShapeItem({ x: 225, y: 220, width: 80, height: 60 });
    const project = addItemToProject(addItemToProject(createDefaultProject(), target), moving);

    const snapped = snapMove(project, moving, { x: 222.4, y: 219.6 }, { gridEnabled: true, disabled: true });

    expect(snapped).toMatchObject({ x: 222, y: 220, guides: [] });
  });

  it("snaps rotation to common 45 degree increments", () => {
    expect(snapRotation(44)).toBe(45);
    expect(snapRotation(136)).toBe(135);
  });
});
