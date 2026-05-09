import { describe, expect, it } from "vitest";
import { addItemToProject, createDefaultProject, createItemForAsset, createTextItem } from "./project";
import {
  addTimelineTrack,
  extractRange,
  moveItemsToTrack,
  nearestSnapTime,
  nudgeItems,
  rippleDeleteItems,
  rippleTrimToPlayhead,
  setTrackTargeted,
  slipItem,
  splitTargetedAtPlayhead,
  trimItemEdge,
} from "./timeline-editing";
import type { EditorAsset } from "./types";

const videoAsset: EditorAsset = {
  id: "video-asset",
  name: "clip.mp4",
  kind: "video",
  mimeType: "video/mp4",
  blobKey: "clip",
  duration: 20,
  width: 1920,
  height: 1080,
};

describe("timeline editing engine", () => {
  it("splits clips on targeted tracks at the playhead", () => {
    const clip = createTextItem({ start: 0, duration: 6 });
    const project = addItemToProject(createDefaultProject(), clip);

    const next = splitTargetedAtPlayhead(project, 2);

    const textItems = next.items.filter((item) => item.kind === "text");
    expect(textItems).toHaveLength(2);
    expect(textItems.map((item) => item.duration).sort()).toEqual([2, 4]);
    expect(next.tracks[0]?.itemIds).toHaveLength(project.tracks[0]!.itemIds.length + 1);
  });

  it("ripple deletes selected clips and shifts sync-locked followers", () => {
    const first = createTextItem({ start: 0, duration: 2 });
    const second = createTextItem({ start: 2, duration: 3 });
    const project = addItemToProject(addItemToProject(createDefaultProject(), first), second);

    const next = rippleDeleteItems(project, [first.id]);

    expect(next.items.some((item) => item.id === first.id)).toBe(false);
    expect(next.items.find((item) => item.id === second.id)?.start).toBe(0);
  });

  it("supports ripple delete left and right around the playhead", () => {
    const clip = createTextItem({ start: 0, duration: 8 });
    const follower = createTextItem({ start: 8, duration: 2 });
    const project = addItemToProject(addItemToProject(createDefaultProject(), clip), follower);

    const left = rippleTrimToPlayhead(project, [clip.id], 3, "left");
    expect(left.items.find((item) => item.id === clip.id)?.duration).toBe(5);
    expect(left.items.find((item) => item.id === follower.id)?.start).toBe(5);

    const right = rippleTrimToPlayhead(project, [clip.id], 3, "right");
    expect(right.items.find((item) => item.id === clip.id)?.duration).toBe(3);
    expect(right.items.find((item) => item.id === follower.id)?.start).toBe(3);
  });

  it("trims, rate stretches, and slips clips frame-accurately", () => {
    const clip = createItemForAsset(videoAsset.id, "video", { start: 0, duration: 5 });
    const project = addItemToProject({ ...createDefaultProject(), assets: [videoAsset] }, clip);

    const trimmed = trimItemEdge(project, clip.id, "in", 1, "normal");
    expect(trimmed.items.find((item) => item.id === clip.id)).toMatchObject({ start: 1, duration: 4, trimStart: 1 });

    const stretched = trimItemEdge(project, clip.id, "out", 10, "rate-stretch");
    expect(stretched.items.find((item) => item.id === clip.id)?.duration).toBe(10);

    const slipped = slipItem(project, clip.id, 4);
    expect(slipped.items.find((item) => item.id === clip.id)?.trimStart).toBe(4);
  });

  it("extracts targeted in/out ranges and closes the gap", () => {
    const first = createTextItem({ start: 0, duration: 2 });
    const second = createTextItem({ start: 2, duration: 2 });
    const third = createTextItem({ start: 4, duration: 2 });
    const project = addItemToProject(addItemToProject(addItemToProject(createDefaultProject(), first), second), third);

    const next = extractRange(project, { in: 2, out: 4 });

    expect(next.items.some((item) => item.id === second.id)).toBe(false);
    expect(next.items.find((item) => item.id === third.id)?.start).toBe(2);
  });

  it("adds tracks, targets tracks, moves items, nudges, and snaps to timeline targets", () => {
    const clip = createTextItem({ start: 1, duration: 2 });
    let project = addItemToProject(createDefaultProject(), clip);
    project = addTimelineTrack(project, "video");
    const newTrack = project.tracks[1]!;

    project = moveItemsToTrack(project, [clip.id], newTrack.id);
    project = setTrackTargeted(project, newTrack.id, true);
    project = nudgeItems(project, [clip.id], 15);

    expect(project.tracks[1]?.itemIds).toContain(clip.id);
    expect(project.tracks[1]?.targeted).toBe(true);
    expect(project.items.find((item) => item.id === clip.id)?.start).toBe(1.5);
    expect(nearestSnapTime({ ...project, markers: [{ id: "m1", time: 3, label: "Beat" }] }, 2.97)).toBe(3);
  });
});
