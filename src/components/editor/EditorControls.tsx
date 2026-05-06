"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";

export function ToolButton({
  children,
  active,
  className,
  disabled,
  title,
  onClick,
}: {
  children: React.ReactNode;
  active?: boolean;
  className?: string;
  disabled?: boolean;
  title: string;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      className={cn("tool-button disabled:cursor-not-allowed disabled:opacity-35", active && "bg-sky-500 text-white hover:bg-sky-500", className)}
      disabled={disabled}
      title={title}
      onClick={onClick}
    >
      {children}
    </button>
  );
}

export function Popover({
  align = "left",
  children,
  onClose,
}: {
  align?: "left" | "right";
  children: React.ReactNode;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const anchorRef = useRef<HTMLSpanElement>(null);
  const [position, setPosition] = useState<{ left: number; top: number } | null>(null);

  useEffect(() => {
    function onPointerDown(event: PointerEvent) {
      if (!ref.current?.contains(event.target as Node)) onClose();
    }
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") onClose();
    }
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [onClose]);

  useEffect(() => {
    function updatePosition() {
      const anchor = anchorRef.current;
      const panel = ref.current;
      if (!anchor) return;

      const rect = anchor.getBoundingClientRect();
      const width = panel?.offsetWidth ?? 176;
      const left = align === "right" ? rect.right - width : rect.left;
      setPosition({
        left: Math.max(8, Math.min(left, window.innerWidth - width - 8)),
        top: Math.min(rect.bottom + 8, window.innerHeight - 8),
      });
    }

    updatePosition();
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);
    return () => {
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [align]);

  const panel = (
    <div
      ref={ref}
      className={cn(
        "fixed z-[1000] min-w-44 overflow-hidden rounded-md border border-zinc-700 bg-[#181818] p-1 text-xs text-zinc-100 shadow-2xl",
        !position && "opacity-0",
      )}
      style={position ? { left: position.left, top: position.top } : undefined}
    >
      {children}
    </div>
  );

  return (
    <>
      <span
        ref={anchorRef}
        className={cn("pointer-events-none absolute top-full h-0 w-0", align === "right" ? "right-0" : "left-0")}
      />
      {createPortal(panel, document.body)}
    </>
  );
}

export function MenuItem({
  children,
  active,
  disabled,
  onClick,
}: {
  children: React.ReactNode;
  active?: boolean;
  disabled?: boolean;
  onClick?: () => void;
}) {
  return (
    <button
      type="button"
      className={cn(
        "flex h-8 w-full items-center justify-between gap-3 rounded px-2 text-left text-zinc-200 hover:bg-zinc-800 disabled:cursor-not-allowed disabled:text-zinc-600 disabled:hover:bg-transparent",
        active && "bg-zinc-800 text-sky-200",
      )}
      disabled={disabled}
      onClick={onClick}
    >
      {children}
    </button>
  );
}
