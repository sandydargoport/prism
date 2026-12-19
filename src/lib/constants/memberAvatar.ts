/**
 * What a member's avatarUrl may hold (#1535): nothing, an emoji picked in the
 * member editor (`emoji:` and a short emoji), or the path the avatar upload
 * route stores (`/api/family/<id>/avatar`). Any other address is refused, so
 * a member's picture never loads from somewhere else.
 */
const AVATAR_PATH = /^\/api\/family\/[A-Za-z0-9-]{1,64}\/avatar$/;
const EMOJI_AVATAR = /^emoji:[^\s<>"'`]{1,16}$/u;

export function isMemberAvatarUrl(value: unknown): value is string | null {
  if (value === null || value === '') return true;
  if (typeof value !== 'string') return false;
  return AVATAR_PATH.test(value) || EMOJI_AVATAR.test(value);
}

export const AVATAR_URL_ERROR = 'avatarUrl must be an uploaded avatar or an emoji';
