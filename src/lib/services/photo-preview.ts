import sharp from 'sharp';

/** Wide enough for a phone's picture of a whole screen, at 3 device pixels each. */
export const PREVIEW_WIDTH = 1080;

/**
 * A smaller copy of a photo, for the picture in a phone's editor (#1557): a
 * 12 megapixel photo takes about 49 MB once decoded, this one about 4 MB.
 * Upright as its EXIF says. A video, or a photo that cannot be read here
 * (HEIC on some builds), comes back as it is.
 */
export async function previewOf(photo: { buffer: Uint8Array; contentType: string }): Promise<{ buffer: Uint8Array; contentType: string }> {
  if (!photo.contentType.toLowerCase().startsWith('image/')) return photo;
  try {
    const buffer = await sharp(photo.buffer)
      .rotate()
      .resize(PREVIEW_WIDTH, undefined, { withoutEnlargement: true })
      .jpeg({ quality: 80 })
      .toBuffer();
    return { buffer, contentType: 'image/jpeg' };
  } catch {
    return photo;
  }
}
