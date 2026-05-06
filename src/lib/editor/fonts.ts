export type GoogleFont = {
  family: string;
  category?: string;
};

export const FALLBACK_GOOGLE_FONTS: GoogleFont[] = [
  { family: "Inter", category: "Sans Serif" },
  { family: "Roboto", category: "Sans Serif" },
  { family: "Open Sans", category: "Sans Serif" },
  { family: "Montserrat", category: "Sans Serif" },
  { family: "Lato", category: "Sans Serif" },
  { family: "Poppins", category: "Sans Serif" },
  { family: "Playfair Display", category: "Serif" },
  { family: "Merriweather", category: "Serif" },
  { family: "Oswald", category: "Sans Serif" },
  { family: "Raleway", category: "Sans Serif" },
  { family: "Source Code Pro", category: "Monospace" },
  { family: "Space Grotesk", category: "Sans Serif" },
  { family: "Bebas Neue", category: "Display" },
  { family: "DM Sans", category: "Sans Serif" },
  { family: "Nunito Sans", category: "Sans Serif" },
  { family: "Libre Baskerville", category: "Serif" },
];

const loadedFamilies = new Set<string>();

export function fontFamilyStack(family?: string) {
  const name = family?.trim() || "Inter";
  return `"${name.replaceAll('"', '\\"')}", "Geist", "Geist Fallback", ui-sans-serif, system-ui, sans-serif`;
}

export function googleFontCssUrl(family: string) {
  const encodedFamily = family.trim().replace(/\s+/g, "+");
  return `https://fonts.googleapis.com/css2?family=${encodedFamily}:ital,wght@0,100..900;1,100..900&display=swap`;
}

export function loadGoogleFont(family?: string) {
  if (typeof document === "undefined") return;
  const name = family?.trim();
  if (!name || loadedFamilies.has(name)) return;

  loadedFamilies.add(name);
  const id = `google-font-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  if (document.getElementById(id)) return;

  const link = document.createElement("link");
  link.id = id;
  link.rel = "stylesheet";
  link.href = googleFontCssUrl(name);
  document.head.appendChild(link);
}

export function loadGoogleFonts(families: Array<string | undefined>) {
  families.forEach(loadGoogleFont);
}
