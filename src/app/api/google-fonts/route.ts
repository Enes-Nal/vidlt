import { FALLBACK_GOOGLE_FONTS } from "@/lib/editor/fonts";

type GoogleFontsMetadata = {
  familyMetadataList?: Array<{
    family?: string;
    category?: string;
  }>;
};

export async function GET() {
  try {
    const response = await fetch("https://fonts.google.com/metadata/fonts", {
      next: { revalidate: 60 * 60 * 24 },
    });

    if (!response.ok) {
      return Response.json({ fonts: FALLBACK_GOOGLE_FONTS }, { status: 200 });
    }

    const raw = await response.text();
    const metadata = JSON.parse(raw.replace(/^\)\]\}'\n/, "")) as GoogleFontsMetadata;
    const fonts = (metadata.familyMetadataList ?? [])
      .flatMap((font) => (font.family ? [{ family: font.family, category: font.category }] : []))
      .sort((a, b) => a.family.localeCompare(b.family));

    return Response.json({ fonts: fonts.length ? fonts : FALLBACK_GOOGLE_FONTS });
  } catch {
    return Response.json({ fonts: FALLBACK_GOOGLE_FONTS }, { status: 200 });
  }
}
