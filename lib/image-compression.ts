const CONVERTIBLE_EXTENSIONS = [".jpg", ".jpeg", ".png", ".webp"];
const CONVERTIBLE_MIME_TYPES = ["image/jpeg", "image/png", "image/webp"];

/**
 * Returns true if the file is a raster image that can be compressed and converted to WebP.
 * Skips SVG and GIF to preserve vector graphics and animations.
 */
export function isConvertibleImage(file: { name: string; type: string }): boolean {
  const lowerName = file.name.toLowerCase();
  return (
    CONVERTIBLE_MIME_TYPES.includes(file.type) ||
    CONVERTIBLE_EXTENSIONS.some((ext) => lowerName.endsWith(ext))
  );
}

/**
 * Replaces a raster image extension (.jpg, .jpeg, .png, .webp) with .webp.
 * Appends .webp if no matching extension is found.
 */
export function replaceExtensionWithWebp(name: string): string {
  if (/\.(jpe?g|png|webp)$/i.test(name)) {
    return name.replace(/\.(jpe?g|png|webp)$/i, ".webp");
  }
  return `${name}.webp`;
}

/**
 * Compresses and converts a raster image File to WebP using an offscreen HTML5 Canvas.
 */
export async function compressAndConvertToWebp(
  file: File,
  options: { quality?: number; maxDimension?: number } = {}
): Promise<File> {
  const quality = options.quality ?? 0.82;
  const maxDimension = options.maxDimension ?? 2560;

  const bitmap = await createImageBitmap(file);
  try {
    let { width, height } = bitmap;

    if (width > maxDimension || height > maxDimension) {
      const scale = Math.min(maxDimension / width, maxDimension / height);
      width = Math.round(width * scale);
      height = Math.round(height * scale);
    }

    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;

    const ctx = canvas.getContext("2d");
    if (!ctx) {
      throw new Error("Canvas 2D context is not available");
    }

    ctx.drawImage(bitmap, 0, 0, width, height);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/webp", quality)
    );

    if (!blob) {
      throw new Error(`Failed to convert ${file.name} to WebP`);
    }

    return new File([blob], replaceExtensionWithWebp(file.name), {
      type: "image/webp",
      lastModified: file.lastModified,
    });
  } finally {
    bitmap.close();
  }
}
