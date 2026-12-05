/**
 * Full-page navigation. A function of its own so a component test can see
 * where a click sends the browser; jsdom cannot stub window.location.
 */
export function navigateTo(url: string): void {
  window.location.assign(url);
}
