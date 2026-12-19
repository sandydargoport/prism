/**
 * The image address an imported recipe may keep (#1535): an http or https URL,
 * resolved against the page it came from. Anything else (javascript:, file:,
 * a bare path that does not resolve) becomes undefined.
 *
 * A Paprika export carries its photos inline, so that import may also keep a
 * base64 data URL of a common image type.
 */
const DATA_IMAGE = /^data:image\/(png|jpe?g|gif|webp);base64,[A-Za-z0-9+/=\s]+$/i;

export function importedImageUrl(
  value: unknown,
  options: { base?: string; allowDataImage?: boolean } = {},
): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  if (options.allowDataImage && DATA_IMAGE.test(trimmed)) return trimmed;
  try {
    const url = options.base ? new URL(trimmed, options.base) : new URL(trimmed);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return undefined;
    return url.toString();
  } catch {
    return undefined;
  }
}
