import { AbsoluteFill, Audio, Img, Video, useCurrentFrame, useVideoConfig } from "remotion";
import { getBooleanChildren, getBooleanPathParts, itemRectPath } from "@/lib/editor/boolean-geometry";
import { fontFamilyStack } from "@/lib/editor/fonts";
import { getEffectiveAudioVolume, getSelectedFrame } from "@/lib/editor/project";
import type { CanvasItem, EditorAsset, EditorProject } from "@/lib/editor/types";

type Props = {
  project: EditorProject;
};

function AssetLayer({
  item,
  asset,
  project,
}: {
  item: CanvasItem;
  asset?: EditorAsset;
  project: EditorProject;
}) {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const time = frame / fps;
  const track = project.tracks.find((candidate) => candidate.itemIds.includes(item.id));
  const volume = getEffectiveAudioVolume(project, item);

  if (item.visible === false || track?.visible === false || time < item.start || time > item.start + item.duration) {
    return null;
  }

  const commonStyle: React.CSSProperties = {
    position: "absolute",
    left: item.x,
    top: item.y,
    width: item.width,
    height: item.height,
    opacity: item.opacity,
    transform: `rotate(${item.rotation}deg)`,
    transformOrigin: "center",
    overflow: "hidden",
    borderRadius: item.radius ?? 0,
  };

  if (item.kind === "section" || item.kind === "group") {
    return (
      <div style={{ ...commonStyle, overflow: "visible", background: "transparent" }}>
        <RenderTree project={project} parentId={item.id} />
      </div>
    );
  }

  if (item.kind === "boolean") {
    const children = getBooleanChildren(project, item);
    const paths = getBooleanPathParts(project, item);
    const intersection = (() => {
      if (!children.length) return "";
      const left = Math.max(...children.map((child) => child.x));
      const top = Math.max(...children.map((child) => child.y));
      const right = Math.min(...children.map((child) => child.x + child.width));
      const bottom = Math.min(...children.map((child) => child.y + child.height));
      return right <= left || bottom <= top ? "" : `M ${left} ${top} H ${right} V ${bottom} H ${left} Z`;
    })();

    return (
      <svg
        style={{ ...commonStyle, overflow: "visible" }}
        viewBox={`0 0 ${item.width} ${item.height}`}
      >
        <defs>
          <mask id={`remotion-bool-mask-${item.id}`}>
            <rect width={item.width} height={item.height} fill="black" />
            <path d={paths[0] ?? ""} fill="white" />
            {paths.slice(1).map((path, index) => (
              <path key={index} d={path} fill="black" />
            ))}
          </mask>
        </defs>
        {item.booleanOperation === "subtract" ? (
          <rect width={item.width} height={item.height} fill={item.fill ?? "#38bdf8"} mask={`url(#remotion-bool-mask-${item.id})`} />
        ) : item.booleanOperation === "exclude" ? (
          <path d={paths.join(" ")} fill={item.fill ?? "#38bdf8"} fillRule="evenodd" />
        ) : item.booleanOperation === "intersect" ? (
          <path d={intersection} fill={item.fill ?? "#38bdf8"} />
        ) : (
          children.map((child) => (
            <path key={child.id} d={itemRectPath(child)} fill={item.fill ?? child.fill ?? "#38bdf8"} />
          ))
        )}
      </svg>
    );
  }

  if (item.kind === "text") {
    return (
      <div
        style={{
          ...commonStyle,
          background: item.backgroundColor && item.backgroundColor !== "transparent" ? item.backgroundColor : undefined,
          color: item.color,
          fontFamily: fontFamilyStack(item.fontFamily),
          fontSize: item.fontSize,
          fontStyle: item.fontStyle ?? "normal",
          fontWeight: item.fontWeight,
          lineHeight: item.lineHeight ?? 1.05,
          letterSpacing: item.letterSpacing,
          textAlign: item.textAlign ?? "left",
          textDecoration: item.textDecoration ?? "none",
          textShadow: item.textShadow === "soft" ? "0 6px 18px rgba(0,0,0,.38)" : item.textShadow ?? "none",
          textTransform: item.textTransform ?? "none",
          display: "flex",
          alignItems: "center",
          justifyContent:
            item.textAlign === "center"
              ? "center"
              : item.textAlign === "right"
                ? "flex-end"
                : undefined,
          padding: 12,
          whiteSpace: "pre-wrap",
        }}
      >
        {item.text}
      </div>
    );
  }

  if (item.kind === "shape") {
    if (item.vectorPath) {
      return (
        <svg style={{ ...commonStyle, overflow: "visible" }} viewBox={`0 0 ${item.width} ${item.height}`}>
          <path d={item.vectorPath} fill={item.fill ?? "#38bdf8"} />
        </svg>
      );
    }
    return <div style={{ ...commonStyle, background: item.fill ?? "#38bdf8" }} />;
  }

  if (!asset?.objectUrl) return null;

  if (item.kind === "image") {
    return <Img src={asset.objectUrl} style={{ ...commonStyle, objectFit: item.fit ?? "cover" }} />;
  }

  if (item.kind === "video") {
    return (
      <Video
        src={asset.objectUrl}
        muted={item.muted || track?.muted}
        volume={volume}
        startFrom={Math.round(item.trimStart * fps)}
        style={{ ...commonStyle, objectFit: item.fit ?? "cover" }}
      />
    );
  }

  if (item.kind === "audio") {
    return <Audio src={asset.objectUrl} muted={item.muted || track?.muted} volume={volume} startFrom={Math.round(item.trimStart * fps)} />;
  }

  return null;
}

function FrameLayer({
  frame,
  project,
  children,
}: {
  frame: CanvasItem;
  project: EditorProject;
  children: React.ReactNode;
}) {
  const currentFrame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const time = currentFrame / fps;
  const track = project.tracks.find((candidate) => candidate.itemIds.includes(frame.id));

  if (frame.visible === false || track?.visible === false || time < frame.start || time > frame.start + frame.duration) return null;

  return (
    <div
      style={{
        position: "absolute",
        left: frame.x,
        top: frame.y,
        width: frame.width,
        height: frame.height,
        opacity: frame.opacity,
        transform: `rotate(${frame.rotation}deg)`,
        transformOrigin: "center",
        overflow: frame.clipContent === false ? "visible" : "hidden",
        borderRadius: frame.radius ?? 0,
        background: frame.fill ?? "transparent",
        border: frame.stroke?.enabled
          ? `${frame.stroke.width}px ${frame.stroke.style ?? "solid"} ${frame.stroke.color}`
          : undefined,
      }}
    >
      {children}
    </div>
  );
}

function RenderTree({ project, parentId }: { project: EditorProject; parentId: string }) {
  return (
    <>
      {project.items
        .filter((item) => item.parentFrameId === parentId)
        .sort((a, b) => a.zIndex - b.zIndex)
        .map((item) =>
          item.kind === "frame" ? (
            <FrameLayer key={item.id} frame={item} project={project}>
              <RenderTree project={project} parentId={item.id} />
            </FrameLayer>
          ) : item.parentFrameId && project.items.find((parent) => parent.id === item.parentFrameId)?.kind === "boolean" ? (
            null
          ) : (
            <AssetLayer
              key={item.id}
              item={item}
              project={project}
              asset={project.assets.find((asset) => asset.id === item.assetId)}
            />
          ),
        )}
    </>
  );
}

export function ProjectComposition({ project }: Props) {
  const artboard = getSelectedFrame(project);
  const fill = artboard?.fill ?? "#111214";

  return (
    <AbsoluteFill style={{ background: fill }}>
      {artboard ? <RenderTree project={project} parentId={artboard.id} /> : null}
    </AbsoluteFill>
  );
}
