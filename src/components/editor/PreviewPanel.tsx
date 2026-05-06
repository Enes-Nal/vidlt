"use client";

import { Player } from "@remotion/player";
import { ProjectComposition } from "@/components/remotion/ProjectComposition";
import { secondsToFrame } from "@/lib/editor/project";
import { useEditorStore } from "@/lib/editor/store";

export function PreviewPanel() {
  const project = useEditorStore((state) => state.project);

  return (
    <section className="flex min-h-0 flex-col border-l border-stone-800 bg-stone-950">
      <div className="flex h-10 shrink-0 items-center justify-between border-b border-stone-800 px-3">
        <h2 className="text-xs font-semibold uppercase tracking-[0.16em] text-stone-500">Preview</h2>
        <span className="font-mono text-[11px] text-stone-500">{project.width}x{project.height}</span>
      </div>
      <div className="flex min-h-0 flex-1 items-center justify-center p-3">
        <div className="w-full overflow-hidden border border-stone-800 bg-black">
          <Player
            component={ProjectComposition}
            inputProps={{ project }}
            durationInFrames={secondsToFrame(project.duration, project.fps)}
            fps={project.fps}
            compositionWidth={project.width}
            compositionHeight={project.height}
            controls
            loop
            style={{ width: "100%", aspectRatio: `${project.width} / ${project.height}` }}
          />
        </div>
      </div>
    </section>
  );
}
