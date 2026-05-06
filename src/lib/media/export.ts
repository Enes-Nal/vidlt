"use client";

import { renderMediaOnWeb } from "@remotion/web-renderer";
import { ProjectComposition } from "@/components/remotion/ProjectComposition";
import { getSelectedFrame, secondsToFrame } from "@/lib/editor/project";
import type { EditorProject } from "@/lib/editor/types";

export async function exportProjectOnWeb(
  project: EditorProject,
  onProgress: (progress: number) => void,
  signal?: AbortSignal,
) {
  const scene = getSelectedFrame(project);
  const width = Math.round(scene?.width ?? project.width);
  const height = Math.round(scene?.height ?? project.height);
  const result = await renderMediaOnWeb({
    composition: {
      id: "vidlt-export",
      component: ProjectComposition,
      width,
      height,
      fps: project.fps,
      durationInFrames: secondsToFrame(project.duration, project.fps),
      defaultProps: { project },
    },
    inputProps: { project },
    container: "mp4",
    videoCodec: "h264",
    audioCodec: "aac",
    signal: signal ?? null,
    allowHtmlInCanvas: true,
    muted: false,
    isProduction: false,
    onProgress: (event) => onProgress(event.progress),
  });

  return result.getBlob();
}
