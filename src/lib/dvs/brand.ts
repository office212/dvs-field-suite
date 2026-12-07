import type { Settings } from "./types";

/**
 * The real Dryer Vent Services identity: navy body, burnt-orange flame and
 * fan, "Cleaning • Repairs • Installations" underneath. A tech running a
 * different company can upload their own logo in Setup; everything that draws
 * a logo goes through here so the swap is one setting.
 */
export const BRAND = {
  navy: "#1B365D",
  orange: "#C2570B",
  cream: "#FDF8F0",
  tagline: "Cleaning • Repairs • Installations",
  logo: "./brand/logo.webp",
  logoDark: "./brand/logo-dark.webp",
  mark: "./brand/mark.webp",
} as const;

export function logoSrc(settings: Pick<Settings, "logo">, dark = false) {
  return settings.logo || (dark ? BRAND.logoDark : BRAND.logo);
}

/** The square-ish icon (just the dryer) for tight spots like the header. */
export function markSrc(settings: Pick<Settings, "logo">) {
  return settings.logo || BRAND.mark;
}

const imageCache = new Map<string, Promise<HTMLImageElement | null>>();

/** Load the logo for canvas drawing (share cards). Resolves null when it can't load. */
export function loadImage(src: string): Promise<HTMLImageElement | null> {
  let hit = imageCache.get(src);
  if (!hit) {
    hit = new Promise((resolve) => {
      const img = new Image();
      img.decoding = "async";
      img.onload = () => resolve(img);
      img.onerror = () => resolve(null);
      img.src = src;
    });
    imageCache.set(src, hit);
  }
  return hit;
}

/**
 * Shrink an uploaded logo to at most 800px wide WebP/PNG so it doesn't bloat
 * every backup and certificate link. Keeps transparency.
 */
export async function prepareLogo(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await loadFresh(url);
    const scale = Math.min(1, 800 / img.naturalWidth, 480 / img.naturalHeight);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(img.naturalWidth * scale));
    canvas.height = Math.max(1, Math.round(img.naturalHeight * scale));
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
    const webp = canvas.toDataURL("image/webp", 0.9);
    return webp.startsWith("data:image/webp") ? webp : canvas.toDataURL("image/png");
  } finally {
    URL.revokeObjectURL(url);
  }
}

function loadFresh(src: string) {
  return new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not read that image"));
    img.src = src;
  });
}
