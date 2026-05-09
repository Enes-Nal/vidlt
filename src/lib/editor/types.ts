export type AssetKind = "video" | "image" | "audio";
export type ShapeBooleanOperation = "union" | "subtract" | "intersect" | "exclude";
export type CanvasItemKind = "video" | "image" | "audio" | "text" | "frame" | "shape" | "boolean" | "section" | "group";
export type CanvasItemFit = "cover" | "contain" | "fill";
export type AssetFilter = "all" | AssetKind;
export type TimelineTrackType = "video" | "audio" | "mixed";
export type TimelineTool =
  | "selection"
  | "track-select-forward"
  | "track-select-backward"
  | "ripple"
  | "rolling"
  | "rate-stretch"
  | "razor"
  | "slip"
  | "slide"
  | "hand";
export type TimelineEditEdge = "in" | "out";
export type HorizontalFrameConstraint = "left" | "right" | "stretch" | "center" | "scale";
export type VerticalFrameConstraint = "top" | "bottom" | "stretch" | "center" | "scale";
export type FrameLayoutMode = "none" | "horizontal" | "vertical" | "grid";

export type EditorAsset = {
  id: string;
  name: string;
  kind: AssetKind;
  mimeType: string;
  blobKey: string;
  objectUrl?: string;
  duration: number;
  width: number;
  height: number;
  poster?: string;
  waveform?: number[];
};

export type CanvasItem = {
  id: string;
  kind: CanvasItemKind;
  name?: string;
  parentFrameId?: string;
  assetId?: string;
  text?: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation: number;
  zIndex: number;
  start: number;
  duration: number;
  trimStart: number;
  opacity: number;
  volume?: number;
  fit?: CanvasItemFit;
  radius?: number;
  aspectLocked?: boolean;
  muted?: boolean;
  locked?: boolean;
  visible?: boolean;
  clipContent?: boolean;
  stroke?: {
    enabled: boolean;
    color: string;
    width: number;
    style?: "solid" | "dashed";
  };
  constraints?: {
    horizontal: HorizontalFrameConstraint;
    vertical: VerticalFrameConstraint;
  };
  layoutMode?: FrameLayoutMode;
  padding?: { top: number; right: number; bottom: number; left: number };
  gap?: number;
  exportSettings?: {
    enabled: boolean;
    format?: "mp4" | "webm" | "png" | "jpeg";
  };
  fill?: string;
  vectorPath?: string;
  booleanOperation?: ShapeBooleanOperation;
  color?: string;
  backgroundColor?: string;
  fontSize?: number;
  fontWeight?: number;
  fontFamily?: string;
  fontStyle?: "normal" | "italic";
  textAlign?: "left" | "center" | "right" | "justify";
  textDecoration?: "none" | "underline" | "line-through";
  textTransform?: "none" | "uppercase" | "lowercase" | "capitalize";
  lineHeight?: number;
  letterSpacing?: number;
  textShadow?: string;
};

export type TimelineTrack = {
  id: string;
  name: string;
  itemIds: string[];
  type: TimelineTrackType;
  targeted: boolean;
  syncLocked: boolean;
  muted: boolean;
  locked: boolean;
  visible: boolean;
  height: number;
  order: number;
};

export type TimelineMarker = {
  id: string;
  time: number;
  label?: string;
  color?: string;
};

export type TimelineEditPoint = {
  itemId: string;
  edge: TimelineEditEdge;
};

export type EditorProject = {
  id: string;
  name: string;
  fps: number;
  duration: number;
  width: number;
  height: number;
  assets: EditorAsset[];
  items: CanvasItem[];
  tracks: TimelineTrack[];
  markers: TimelineMarker[];
  selectedFrameId: string;
  updatedAt: number;
};

export type Viewport = {
  x: number;
  y: number;
  zoom: number;
};

export type ProjectSnapshot = {
  project: EditorProject;
  selectedItemIds: string[];
  playhead: number;
};
