import { editingOnPhone } from '@/lib/hooks/useEditingOnPhone';

/**
 * A photo drawn over a whole screen: the wallpaper and the photo frame. In a
 * phone's editor that screen is a small picture, so it gets a smaller copy
 * (#1557): full-size photos could use up the memory an iPhone gives a tab.
 */
export function screenPhotoSrc(id: string): string {
  return `/api/photos/${id}/file${editingOnPhone() ? '?preview=1' : ''}`;
}
