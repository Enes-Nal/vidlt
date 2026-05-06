export type RgbaColor = {
  r: number;
  g: number;
  b: number;
  a: number;
};

export type HsvColor = {
  h: number;
  s: number;
  v: number;
};

export type HslColor = {
  h: number;
  s: number;
  l: number;
};

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value));
const clampByte = (value: number) => Math.round(clamp(value, 0, 255));
const clampUnit = (value: number) => clamp(value, 0, 1);
const toHexByte = (value: number) => clampByte(value).toString(16).padStart(2, "0").toUpperCase();

export function normalizeRgba(color: RgbaColor): RgbaColor {
  return {
    r: clampByte(color.r),
    g: clampByte(color.g),
    b: clampByte(color.b),
    a: Math.round(clampUnit(color.a) * 1000) / 1000,
  };
}

export function rgbaToHex(color: RgbaColor, includeAlpha = color.a < 1) {
  const rgba = normalizeRgba(color);
  const alpha = includeAlpha ? toHexByte(rgba.a * 255) : "";
  return `#${toHexByte(rgba.r)}${toHexByte(rgba.g)}${toHexByte(rgba.b)}${alpha}`;
}

export function rgbaToCss(color: RgbaColor) {
  const rgba = normalizeRgba(color);
  if (rgba.a >= 1) return rgbaToHex(rgba, false);
  return `rgba(${rgba.r}, ${rgba.g}, ${rgba.b}, ${Number(rgba.a.toFixed(3))})`;
}

export function rgbaToRgbString(color: RgbaColor) {
  const rgba = normalizeRgba(color);
  return rgba.a >= 1
    ? `rgb(${rgba.r}, ${rgba.g}, ${rgba.b})`
    : `rgba(${rgba.r}, ${rgba.g}, ${rgba.b}, ${Number(rgba.a.toFixed(3))})`;
}

export function rgbaToHsl(color: RgbaColor): HslColor {
  const rgba = normalizeRgba(color);
  const r = rgba.r / 255;
  const g = rgba.g / 255;
  const b = rgba.b / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  const l = (max + min) / 2;
  let h = 0;
  let s = 0;

  if (delta) {
    s = delta / (1 - Math.abs(2 * l - 1));
    if (max === r) h = ((g - b) / delta) % 6;
    else if (max === g) h = (b - r) / delta + 2;
    else h = (r - g) / delta + 4;
    h = Math.round(h * 60);
    if (h < 0) h += 360;
  }

  return { h, s, l };
}

export function rgbaToHslString(color: RgbaColor) {
  const hsl = rgbaToHsl(color);
  const alpha = normalizeRgba(color).a;
  const h = Math.round(hsl.h);
  const s = Math.round(hsl.s * 100);
  const l = Math.round(hsl.l * 100);
  return alpha >= 1
    ? `hsl(${h}, ${s}%, ${l}%)`
    : `hsla(${h}, ${s}%, ${l}%, ${Number(alpha.toFixed(3))})`;
}

export function rgbaToHsv(color: RgbaColor): HsvColor {
  const rgba = normalizeRgba(color);
  const r = rgba.r / 255;
  const g = rgba.g / 255;
  const b = rgba.b / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  let h = 0;

  if (delta) {
    if (max === r) h = ((g - b) / delta) % 6;
    else if (max === g) h = (b - r) / delta + 2;
    else h = (r - g) / delta + 4;
    h *= 60;
    if (h < 0) h += 360;
  }

  return { h, s: max === 0 ? 0 : delta / max, v: max };
}

export function hsvToRgba(hsv: HsvColor, alpha: number): RgbaColor {
  const h = ((hsv.h % 360) + 360) % 360;
  const s = clampUnit(hsv.s);
  const v = clampUnit(hsv.v);
  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;
  let r = 0;
  let g = 0;
  let b = 0;

  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];

  return normalizeRgba({
    r: (r + m) * 255,
    g: (g + m) * 255,
    b: (b + m) * 255,
    a: alpha,
  });
}

export function parseColorString(value: string | undefined | null): RgbaColor | null {
  if (!value || value === "transparent") return value === "transparent" ? { r: 0, g: 0, b: 0, a: 0 } : null;
  const trimmed = value.trim();
  const hex = trimmed.match(/^#?([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})$/i)?.[1];

  if (hex) {
    const expanded = hex.length === 3 || hex.length === 4
      ? hex.split("").map((char) => char + char).join("")
      : hex;
    return normalizeRgba({
      r: Number.parseInt(expanded.slice(0, 2), 16),
      g: Number.parseInt(expanded.slice(2, 4), 16),
      b: Number.parseInt(expanded.slice(4, 6), 16),
      a: expanded.length === 8 ? Number.parseInt(expanded.slice(6, 8), 16) / 255 : 1,
    });
  }

  const rgb = trimmed.match(/^rgba?\(([^)]+)\)$/i);
  if (rgb) {
    const parts = rgb[1]!.split(",").map((part) => part.trim());
    if (parts.length >= 3) {
      return normalizeRgba({
        r: Number(parts[0]),
        g: Number(parts[1]),
        b: Number(parts[2]),
        a: parts[3] === undefined ? 1 : Number(parts[3]),
      });
    }
  }

  const hsl = trimmed.match(/^hsla?\(([^)]+)\)$/i);
  if (hsl) {
    const parts = hsl[1]!.split(",").map((part) => part.trim().replace("%", ""));
    if (parts.length >= 3) {
      return hslToRgba({
        h: Number(parts[0]),
        s: Number(parts[1]) / 100,
        l: Number(parts[2]) / 100,
      }, parts[3] === undefined ? 1 : Number(parts[3]));
    }
  }

  return null;
}

export function hslToRgba(hsl: HslColor, alpha: number): RgbaColor {
  const h = ((hsl.h % 360) + 360) % 360;
  const s = clampUnit(hsl.s);
  const l = clampUnit(hsl.l);
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let r = 0;
  let g = 0;
  let b = 0;

  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];

  return normalizeRgba({
    r: (r + m) * 255,
    g: (g + m) * 255,
    b: (b + m) * 255,
    a: alpha,
  });
}

export function colorsEqual(a: RgbaColor | null, b: RgbaColor | null) {
  if (!a || !b) return a === b;
  const left = normalizeRgba(a);
  const right = normalizeRgba(b);
  return left.r === right.r && left.g === right.g && left.b === right.b && Math.abs(left.a - right.a) < 0.001;
}

export function normalizeColorKey(value: string | undefined | null) {
  const color = parseColorString(value);
  return color ? rgbaToCss(color) : null;
}
