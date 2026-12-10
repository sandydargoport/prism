/**
 * Read a response body as text, refusing one larger than `maxBytes`.
 *
 * `response.text()` holds whatever the server sends. A feed or page from
 * outside can be any size, so the body is read in chunks and the read stops,
 * with an error, as soon as it passes the limit.
 */
export class BodyTooLargeError extends Error {
  constructor(maxBytes: number) {
    super(`The response is larger than ${Math.round(maxBytes / (1024 * 1024))} MB`);
    this.name = 'BodyTooLargeError';
  }
}

export async function readTextCapped(res: Response, maxBytes: number): Promise<string> {
  const declared = Number(res.headers.get('content-length'));
  if (Number.isFinite(declared) && declared > maxBytes) {
    await res.body?.cancel().catch(() => {});
    throw new BodyTooLargeError(maxBytes);
  }

  if (!res.body) return '';
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let received = 0;
  let text = '';
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    received += value.byteLength;
    if (received > maxBytes) {
      await reader.cancel().catch(() => {});
      throw new BodyTooLargeError(maxBytes);
    }
    text += decoder.decode(value, { stream: true });
  }
  return text + decoder.decode();
}
