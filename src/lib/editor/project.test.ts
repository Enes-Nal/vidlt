import { describe, expect, it } from "vitest";
import {
  addItemToProject,
  cloneItemsForProject,
  createDefaultProject,
  createFrameItem,
  createItemForAsset,
  createShapeItem,
  createSceneFromPreset,
  fitAssetInsideFrame,
  getEffectiveAudioVolume,
  getSelectedFrame,
  createTextItem,
  frameToSeconds,
  reorderItemsLayer,
  removeAsset,
  removeItems,
  secondsToFrame,
  splitItem,
  updateItem,
} from "./project";
import { SCENE_PRESETS } from "./scene-presets";
import type { EditorAsset } from "./types";

const imageAsset: EditorAsset = {
  id: "asset-image",
  name: "image.png",
  kind: "image",
  mimeType: "image/png",
  blobKey: "blob-image",
  duration: 5,
  width: 100,
  height: 100,
};

describe("project model", () => {
  it("creates a default project with an export frame", () => {
    const project = createDefaultProject();
    expect(project.items).toHaveLength(1);
    expect(project.items[0]?.kind).toBe("frame");
    expect(project.selectedFrameId).toBe(project.items[0]?.id);
    expect(getSelectedFrame(project)?.width).toBe(project.width);
  });

  it("creates scenes from presets", () => {
    const preset = SCENE_PRESETS.find((candidate) => candidate.id === "instagram-post")!;
    const scene = createSceneFromPreset(preset);

    expect(scene.kind).toBe("frame");
    expect(scene.name).toBe("Instagram post");
    expect(scene.width).toBe(1080);
    expect(scene.height).toBe(1350);
  });

  it("fits imported media inside the selected scene", () => {
    const project = createDefaultProject();
    const frame = getSelectedFrame(project)!;
    const item = fitAssetInsideFrame(imageAsset, frame, 3, 1.5);

    expect(item.parentFrameId).toBe(frame.id);
    expect(item.x).toBeGreaterThanOrEqual(frame.x);
    expect(item.y).toBeGreaterThanOrEqual(frame.y);
    expect(item.x + item.width).toBeLessThanOrEqual(frame.x + frame.width);
    expect(item.y + item.height).toBeLessThanOrEqual(frame.y + frame.height);
    expect(item.zIndex).toBe(3);
    expect(item.start).toBe(1.5);
  });

  it("adds items to the primary timeline track", () => {
    const project = createDefaultProject();
    const text = createTextItem({ duration: 3 });
    const next = addItemToProject(project, text);
    expect(next.items.some((item) => item.id === text.id)).toBe(true);
    expect(next.tracks[0]?.itemIds).toContain(text.id);
  });

  it("updates item timing and project duration", () => {
    const project = addItemToProject(createDefaultProject(), createTextItem({ start: 1, duration: 2 }));
    const text = project.items.find((item) => item.kind === "text");
    const next = updateItem(project, text!.id, { start: 10, duration: 5 });
    expect(next.duration).toBe(15);
  });

  it("combines clip and scene volume and clamps invalid updates", () => {
    const project = createDefaultProject();
    const frame = project.items[0]!;
    const clip = createItemForAsset(imageAsset.id, "video", {
      parentFrameId: frame.id,
      volume: 0.5,
    });
    const withClip = addItemToProject(updateItem(project, frame.id, { volume: 0.8 }), clip);

    expect(getEffectiveAudioVolume(withClip, clip)).toBeCloseTo(0.4);

    const clamped = updateItem(withClip, clip.id, { volume: 4 });
    expect(clamped.items.find((item) => item.id === clip.id)?.volume).toBe(1);
  });

  it("splits an item at the playhead", () => {
    const project = addItemToProject(createDefaultProject(), createTextItem({ start: 0, duration: 10 }));
    const text = project.items.find((item) => item.kind === "text");
    const next = splitItem(project, text!.id, 4);
    const textItems = next.items.filter((item) => item.kind === "text");
    expect(textItems).toHaveLength(2);
    expect(textItems.map((item) => item.duration).sort()).toEqual([4, 6]);
  });

  it("removes frames from items and tracks", () => {
    const project = createDefaultProject();
    const frame = project.items[0]!;
    const next = removeItems(project, [frame.id]);

    expect(next.items).not.toContainEqual(frame);
    expect(next.tracks[0]?.itemIds).not.toContain(frame.id);
    expect(next.selectedFrameId).toBe("");
  });

  it("moves the export selection when the selected frame is removed", () => {
    const firstFrame = createFrameItem();
    const secondFrame = createFrameItem();
    const project = {
      ...addItemToProject(addItemToProject(createDefaultProject(), firstFrame), secondFrame),
      selectedFrameId: firstFrame.id,
    };
    const next = removeItems(project, [firstFrame.id]);

    expect(next.selectedFrameId).toBe(project.items[0]?.id);
    expect(next.items.some((item) => item.id === secondFrame.id)).toBe(true);
  });

  it("removes an asset and the project items that use it", () => {
    const image = createItemForAsset(imageAsset.id, imageAsset.kind);
    const text = createTextItem();
    const project = addItemToProject(addItemToProject(
      { ...createDefaultProject(), assets: [imageAsset] },
      image,
    ), text);

    const next = removeAsset(project, imageAsset.id);

    expect(next.assets).toHaveLength(0);
    expect(next.items.some((item) => item.id === image.id)).toBe(false);
    expect(next.items.some((item) => item.id === text.id)).toBe(true);
    expect(next.tracks[0]?.itemIds).not.toContain(image.id);
  });

  it("clones non-frame items with new ids, offsets, and raised layers", () => {
    const text = createTextItem({ x: 10, y: 20, zIndex: 3, start: 2, duration: 4 });
    const project = addItemToProject(createDefaultProject(), text);
    const result = cloneItemsForProject(project, [project.items[0]!, text]);
    const clone = result.items[0]!;

    expect(result.items).toHaveLength(1);
    expect(clone.id).not.toBe(text.id);
    expect(clone.x).toBe(text.x + 24);
    expect(clone.y).toBe(text.y + 24);
    expect(clone.zIndex).toBeGreaterThan(text.zIndex);
    expect(clone.start).toBe(text.start);
    expect(clone.duration).toBe(text.duration);
    expect(result.project.tracks[0]?.itemIds).toContain(clone.id);
  });

  it("reorders drawable items without moving scene frames into the stack", () => {
    const back = createShapeItem({ zIndex: 4 });
    const middle = createTextItem({ zIndex: 8 });
    const front = createItemForAsset(imageAsset.id, "image", { zIndex: 12 });
    const project = addItemToProject(
      addItemToProject(addItemToProject(createDefaultProject(), back), middle),
      front,
    );

    const backward = reorderItemsLayer(project, [front.id], "backward");
    expect(backward.items.find((item) => item.id === front.id)?.zIndex).toBe(2);
    expect(backward.items.find((item) => item.id === middle.id)?.zIndex).toBe(3);

    const toBack = reorderItemsLayer(backward, [front.id], "back");
    expect(toBack.items.find((item) => item.id === project.selectedFrameId)?.zIndex).toBe(0);
    expect(toBack.items.find((item) => item.id === front.id)?.zIndex).toBe(1);
  });

  it("converts seconds and frames using fps", () => {
    expect(secondsToFrame(1.5, 30)).toBe(45);
    expect(frameToSeconds(45, 30)).toBe(1.5);
  });
});
