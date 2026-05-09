"use client";

import { useState } from "react";
import { LayerTree } from "./LayerTree";
import { Inspector, ZoomMenu } from "./Inspector";
import { useEditorStore } from "@/lib/editor/store";
import { cn } from "@/lib/utils";

type RightSidebarTab = "design" | "layers";

export function RightSidebar() {
  const [activeTab, setActiveTab] = useState<RightSidebarTab>("design");
  const [zoomOpen, setZoomOpen] = useState(false);
  const viewport = useEditorStore((state) => state.viewport);
  const setViewportZoom = useEditorStore((state) => state.setViewportZoom);

  return (
    <aside className="flex h-full min-h-0 min-w-0 flex-col overflow-hidden border-l border-zinc-800 bg-[#1d1d1d] text-zinc-100">
      <div className="relative z-20 flex h-10 shrink-0 items-center justify-between gap-2 border-b border-zinc-800 px-2">
        <div className="grid h-7 min-w-0 flex-1 grid-cols-2 rounded-md bg-[#252525] p-0.5">
          {([
            ["design", "Design"],
            ["layers", "Layers"],
          ] as const).map(([tab, label]) => (
            <button
              key={tab}
              type="button"
              className={cn(
                "min-w-0 rounded px-2 text-[11px] font-semibold",
                activeTab === tab ? "bg-[#3a3a3a] text-zinc-50 shadow-sm" : "text-zinc-400 hover:text-zinc-100",
              )}
              aria-pressed={activeTab === tab}
              onClick={() => setActiveTab(tab)}
            >
              {label}
            </button>
          ))}
        </div>
        <ZoomMenu zoom={viewport.zoom} open={zoomOpen} setOpen={setZoomOpen} setViewportZoom={setViewportZoom} />
      </div>

      <div className="min-h-0 flex-1">
        {activeTab === "design" ? <Inspector showHeader={false} /> : <LayerTree />}
      </div>
    </aside>
  );
}
