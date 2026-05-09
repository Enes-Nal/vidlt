import { beforeEach, describe, expect, it, vi } from "vitest";
import { addItemToProject, createDefaultProject, createItemForAsset, createShapeItem, createTextItem, getItemGlobalBounds } from "./project";
import { SCENE_PRESETS } from "./scene-presets";
import { useEditorStore } from "./store";
import type { EditorAsset } from "./types";

vi.mock("./db", () => ({
  loadBlob: vi.fn(),
  loadLatestProject: vi.fn(),
  saveProject: vi.fn().mockResolvedValue(undefined),
}));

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

describe("editor store shortcuts", () => {
  beforeEach(() => {
    useEditorStore.setState({
      project: createDefaultProject(),
      selectedItemIds: [],
      clipboardItems: [],
      assetFilter: "all",
      assetSearch: "",
      selectedAssetId: null,
      selectedTrackId: null,
      timelineTool: "selection",
      timelineSnapping: true,
      timelineZoom: 1,
      timelineScrollLeft: 0,
      selectedEditPoints: [],
      inOutRange: { in: null, out: null },
      workArea: null,
      gridVisible: false,
      viewport: { x: 260, y: 120, zoom: 0.55 },
      playhead: 0,
      playing: false,
      history: [],
      future: [],
      hydrated: false,
    });
  });

  it("selects every non-frame item", () => {
    const text = createTextItem();
    useEditorStore.setState((state) => ({
      project: addItemToProject(state.project, text),
    }));

    useEditorStore.getState().selectAllItems();

    expect(useEditorStore.getState().selectedItemIds).toEqual([text.id]);
  });

  it("cuts selected items, leaves frames, and restores with undo", () => {
    const text = createTextItem();
    useEditorStore.setState((state) => ({
      project: addItemToProject(state.project, text),
      selectedItemIds: [state.project.selectedFrameId, text.id],
    }));

    useEditorStore.getState().cutSelected();

    let state = useEditorStore.getState();
    expect(state.clipboardItems.map((item) => item.id)).toEqual([text.id]);
    expect(state.project.items.some((item) => item.id === text.id)).toBe(false);
    expect(state.project.items.some((item) => item.id === state.project.selectedFrameId)).toBe(true);

    useEditorStore.getState().undo();

    state = useEditorStore.getState();
    expect(state.project.items.some((item) => item.id === text.id)).toBe(true);
    expect(state.selectedItemIds).toEqual([state.project.selectedFrameId, text.id]);
  });

  it("pastes copied items with new ids and selects the pasted copies", () => {
    const text = createTextItem({ x: 10, y: 20, zIndex: 2 });
    useEditorStore.setState((state) => ({
      project: addItemToProject(state.project, text),
      selectedItemIds: [text.id],
    }));

    useEditorStore.getState().copySelected();
    useEditorStore.getState().pasteClipboard();

    const state = useEditorStore.getState();
    const textItems = state.project.items.filter((item) => item.kind === "text");
    const pasted = textItems.find((item) => item.id !== text.id)!;

    expect(textItems).toHaveLength(2);
    expect(pasted.x).toBe(text.x + 24);
    expect(pasted.y).toBe(text.y + 24);
    expect(pasted.zIndex).toBeGreaterThan(text.zIndex);
    expect(state.selectedItemIds).toEqual([pasted.id]);
  });

  it("duplicates selected items as an undoable mutation", () => {
    const text = createTextItem();
    useEditorStore.setState((state) => ({
      project: addItemToProject(state.project, text),
      selectedItemIds: [text.id],
    }));

    useEditorStore.getState().duplicateSelected();
    expect(useEditorStore.getState().project.items.filter((item) => item.kind === "text")).toHaveLength(2);

    useEditorStore.getState().undo();
    expect(useEditorStore.getState().project.items.filter((item) => item.kind === "text")).toHaveLength(1);
  });

  it("deletes a selected frame and restores it with undo", () => {
    const frameId = useEditorStore.getState().project.selectedFrameId;
    useEditorStore.setState({ selectedItemIds: [frameId] });

    useEditorStore.getState().deleteSelected();
    expect(useEditorStore.getState().project.items.some((item) => item.id === frameId)).toBe(false);

    useEditorStore.getState().undo();
    expect(useEditorStore.getState().project.items.some((item) => item.id === frameId)).toBe(true);
    expect(useEditorStore.getState().selectedItemIds).toEqual([frameId]);
  });

  it("deletes an asset, its canvas items, and restores them with undo", () => {
    const image = createItemForAsset(imageAsset.id, imageAsset.kind);
    useEditorStore.setState((state) => ({
      project: addItemToProject({ ...state.project, assets: [imageAsset] }, image),
      selectedAssetId: imageAsset.id,
      selectedItemIds: [image.id],
      clipboardItems: [image],
    }));

    useEditorStore.getState().deleteAsset(imageAsset.id);

    let state = useEditorStore.getState();
    expect(state.project.assets).toHaveLength(0);
    expect(state.project.items.some((item) => item.id === image.id)).toBe(false);
    expect(state.selectedAssetId).toBeNull();
    expect(state.selectedItemIds).toEqual([]);
    expect(state.clipboardItems).toEqual([]);

    useEditorStore.getState().undo();

    state = useEditorStore.getState();
    expect(state.project.assets.map((asset) => asset.id)).toEqual([imageAsset.id]);
    expect(state.project.items.some((item) => item.id === image.id)).toBe(true);
    expect(state.selectedItemIds).toEqual([image.id]);
  });

  it("adds preset scenes and makes them the export scene", () => {
    const preset = SCENE_PRESETS.find((candidate) => candidate.id === "vertical-4-5")!;

    useEditorStore.getState().addSceneFromPreset(preset);

    const state = useEditorStore.getState();
    const frame = state.project.items.find((item) => item.id === state.project.selectedFrameId)!;
    expect(frame.kind).toBe("frame");
    expect(frame.name).toBe("Vertical post 4:5");
    expect(state.selectedItemIds).toEqual([frame.id]);
    expect(state.project.width).toBe(1080);
    expect(state.project.height).toBe(1350);
  });

  it("places imported assets inside the active scene", () => {
    const preset = SCENE_PRESETS.find((candidate) => candidate.id === "square-1-1")!;
    useEditorStore.getState().addSceneFromPreset(preset);
    const frame = useEditorStore.getState().project.items.find((item) => item.id === useEditorStore.getState().project.selectedFrameId)!;

    useEditorStore.getState().addAssetWithItem(imageAsset);

    const item = useEditorStore.getState().project.items.find((candidate) => candidate.assetId === imageAsset.id)!;
    const bounds = getItemGlobalBounds(useEditorStore.getState().project, item);
    expect(item.parentFrameId).toBe(frame.id);
    expect(item.x).toBeGreaterThanOrEqual(0);
    expect(item.y).toBeGreaterThanOrEqual(0);
    expect(bounds.x).toBeGreaterThanOrEqual(frame.x);
    expect(bounds.y).toBeGreaterThanOrEqual(frame.y);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(frame.x + frame.width);
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(frame.y + frame.height);
  });

  it("stores asset filter, search, grid, and zoom state", () => {
    useEditorStore.getState().setAssetFilter("image");
    useEditorStore.getState().setAssetSearch("poster");
    useEditorStore.getState().setGridVisible(true);
    useEditorStore.getState().setViewportZoom(1.5);

    const state = useEditorStore.getState();
    expect(state.assetFilter).toBe("image");
    expect(state.assetSearch).toBe("poster");
    expect(state.gridVisible).toBe(true);
    expect(state.viewport.zoom).toBe(1.5);
  });

  it("updates track flags", () => {
    const trackId = useEditorStore.getState().project.tracks[0]!.id;

    useEditorStore.getState().updateTrack(trackId, { visible: false, locked: true, muted: true });

    const track = useEditorStore.getState().project.tracks[0]!;
    expect(track.visible).toBe(false);
    expect(track.locked).toBe(true);
    expect(track.muted).toBe(true);
    expect(track.syncLocked).toBe(true);
    expect(useEditorStore.getState().selectedTrackId).toBe(trackId);
  });

  it("runs timeline tool commands as undoable mutations", () => {
    const first = createTextItem({ start: 0, duration: 3 });
    const second = createTextItem({ start: 3, duration: 2 });
    useEditorStore.setState((state) => ({
      project: addItemToProject(addItemToProject(state.project, first), second),
      selectedItemIds: [first.id],
      playhead: 1,
    }));

    useEditorStore.getState().splitSelected();
    expect(useEditorStore.getState().project.items.filter((item) => item.kind === "text")).toHaveLength(3);

    useEditorStore.getState().rippleDeleteSelected();
    const shifted = useEditorStore.getState().project.items.find((item) => item.id === second.id)!;
    expect(shifted.start).toBe(2);

    useEditorStore.getState().undo();
    expect(useEditorStore.getState().project.items.find((item) => item.id === second.id)?.start).toBe(3);
  });

  it("stores timeline tools, marks, and track targeting state", () => {
    const trackId = useEditorStore.getState().project.tracks[0]!.id;

    useEditorStore.getState().setTimelineTool("razor");
    useEditorStore.getState().setTimelineSnapping(false);
    useEditorStore.getState().toggleTrackTarget(trackId, false);
    useEditorStore.getState().addMarker(2, "Beat");
    useEditorStore.getState().setInPoint(1);
    useEditorStore.getState().setOutPoint(4);

    const state = useEditorStore.getState();
    expect(state.timelineTool).toBe("razor");
    expect(state.timelineSnapping).toBe(false);
    expect(state.project.tracks[0]?.targeted).toBe(false);
    expect(state.project.markers[0]?.label).toBe("Beat");
    expect(state.inOutRange).toEqual({ in: 1, out: 4 });
  });

  it("updates selected item fit, radius, aspect lock, speed, and upscale", () => {
    const shape = createShapeItem({ width: 100, height: 50, duration: 4 });
    useEditorStore.setState((state) => ({
      project: addItemToProject(state.project, shape),
      selectedItemIds: [shape.id],
    }));

    useEditorStore.getState().setSelectedFit("contain");
    useEditorStore.getState().setSelectedRadius(18);
    useEditorStore.getState().toggleSelectedAspectLock();
    useEditorStore.getState().adjustSelectedSpeed(2);
    useEditorStore.getState().upscaleSelected();

    const item = useEditorStore.getState().project.items.find((candidate) => candidate.id === shape.id)!;
    expect(item.fit).toBe("contain");
    expect(item.radius).toBe(18);
    expect(item.aspectLocked).toBe(true);
    expect(item.duration).toBe(2);
    expect(item.width).toBe(200);
    expect(item.height).toBe(100);
  });

  it("reorders the selected layer and restores the order with undo", () => {
    const lower = createShapeItem({ zIndex: 2 });
    const upper = createTextItem({ zIndex: 3 });
    useEditorStore.setState((state) => ({
      project: addItemToProject(addItemToProject(state.project, lower), upper),
      selectedItemIds: [lower.id],
    }));

    useEditorStore.getState().reorderSelectedLayer("front");

    let state = useEditorStore.getState();
    expect(state.project.items.find((item) => item.id === lower.id)?.zIndex).toBeGreaterThan(
      state.project.items.find((item) => item.id === upper.id)?.zIndex ?? 0,
    );

    useEditorStore.getState().undo();

    state = useEditorStore.getState();
    expect(state.project.items.find((item) => item.id === lower.id)?.zIndex).toBe(2);
    expect(state.selectedItemIds).toEqual([lower.id]);
  });

  it("renames layers and toggles layer visibility and lock state", () => {
    const text = createTextItem({ text: "Old title" });
    useEditorStore.setState((state) => ({
      project: addItemToProject(state.project, text),
    }));

    useEditorStore.getState().renameItem(text.id, "New title");
    useEditorStore.getState().toggleItemVisible(text.id);
    useEditorStore.getState().toggleItemLocked(text.id);

    const item = useEditorStore.getState().project.items.find((candidate) => candidate.id === text.id)!;
    expect(item.text).toBe("New title");
    expect(item.visible).toBe(false);
    expect(item.locked).toBe(true);
    expect(useEditorStore.getState().history.length).toBe(3);
  });

  it("combines selected shapes into a live boolean container", () => {
    const first = createShapeItem({ x: 10, y: 20, width: 100, height: 80, zIndex: 2, fill: "#ff0000" });
    const second = createShapeItem({ x: 80, y: 60, width: 120, height: 90, zIndex: 3 });
    useEditorStore.setState((state) => ({
      project: addItemToProject(addItemToProject(state.project, first), second),
      selectedItemIds: [first.id, second.id],
    }));

    useEditorStore.getState().combineSelectedShapes("union");

    const state = useEditorStore.getState();
    const composite = state.project.items.find((item) => state.selectedItemIds.includes(item.id))!;
    expect(composite.kind).toBe("boolean");
    expect(composite.booleanOperation).toBe("union");
    expect(composite.x).toBe(10);
    expect(composite.y).toBe(20);
    expect(composite.width).toBe(190);
    expect(composite.height).toBe(130);
    expect(composite.fill).toBe("#ff0000");
    expect(state.project.items.find((item) => item.id === first.id)?.parentFrameId).toBe(composite.id);
    expect(state.project.items.find((item) => item.id === second.id)?.parentFrameId).toBe(composite.id);

    useEditorStore.getState().undo();
    expect(useEditorStore.getState().selectedItemIds).toEqual([first.id, second.id]);
    expect(useEditorStore.getState().project.items.some((item) => item.id === first.id)).toBe(true);
  });

  it("wraps selected items in a new section", () => {
    const shape = createShapeItem({ x: 50, y: 70, width: 100, height: 80, zIndex: 4 });
    useEditorStore.setState((state) => ({
      project: addItemToProject(state.project, shape),
      selectedItemIds: [shape.id],
    }));

    useEditorStore.getState().wrapSelectionInSection();

    const state = useEditorStore.getState();
    const section = state.project.items.find((item) => item.kind === "section")!;
    expect(section.x).toBe(18);
    expect(section.y).toBe(38);
    expect(section.width).toBe(164);
    expect(section.height).toBe(144);
    expect(state.project.items.find((item) => item.id === shape.id)?.parentFrameId).toBe(section.id);
    expect(state.selectedItemIds).toEqual([section.id, shape.id]);
  });

  it("groups selected items under a movable container", () => {
    const first = createShapeItem({ x: 50, y: 70, width: 100, height: 80, zIndex: 4 });
    const second = createTextItem({ x: 180, y: 100, width: 160, height: 60, zIndex: 5 });
    useEditorStore.setState((state) => ({
      project: addItemToProject(addItemToProject(state.project, first), second),
      selectedItemIds: [first.id, second.id],
    }));

    useEditorStore.getState().groupSelected();

    const state = useEditorStore.getState();
    const group = state.project.items.find((item) => item.kind === "group")!;
    expect(group.x).toBe(50);
    expect(group.y).toBe(70);
    expect(group.width).toBe(290);
    expect(group.height).toBe(90);
    expect(state.project.items.find((item) => item.id === first.id)?.parentFrameId).toBe(group.id);
    expect(state.project.items.find((item) => item.id === first.id)?.x).toBe(0);
    expect(state.project.items.find((item) => item.id === second.id)?.x).toBe(130);
    expect(state.selectedItemIds).toEqual([group.id]);
  });
});
