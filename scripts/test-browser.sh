#!/usr/bin/env bash
# Checks that the browser packed into the image (docker/pack-browser.sh) opens
# a page the way src/lib/utils/browserFetch.ts does, scripts and text included.
#
# Usage: bash scripts/test-browser.sh <image>
set -euo pipefail
docker run --rm -i --entrypoint node "$1" --input-type=module - <<'EOF'
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
const puppeteer = createRequire('/app/')('puppeteer-core');
const page = `<title>Soup</title><h1>Soup</h1><script>setTimeout(() => {
  const s = document.createElement('script'); s.type = 'application/ld+json';
  s.textContent = JSON.stringify({ name: 'Soup', width: document.querySelector('h1').getClientRects()[0].height,
    draws: !!document.createElement('canvas').getContext('2d') });
  document.head.append(s); }, 200)</script>`;
const server = createServer((_, res) => res.setHeader('content-type', 'text/html').end(page)).listen(8099);
const browser = await puppeteer.launch({
  executablePath: process.env.PUPPETEER_EXECUTABLE_PATH, headless: true, timeout: 30000,
  args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage', '--disable-gpu', '--single-process', '--disable-extensions'],
});
const tab = await browser.newPage();
await tab.goto('http://localhost:8099');
await tab.waitForSelector('script[type="application/ld+json"]', { timeout: 10000 });
const found = JSON.parse(await tab.$eval('script[type="application/ld+json"]', (e) => e.textContent));
const picture = await tab.screenshot();
await browser.close();
server.close();
if (found.name !== 'Soup' || !(found.width > 10) || !found.draws || picture.length < 1000) {
  console.error('FAIL: the page did not render', found);
  process.exit(1);
}
console.log('ok: the browser opens a page and runs its scripts');
process.exit(0);
EOF
