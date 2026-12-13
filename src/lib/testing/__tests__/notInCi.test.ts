/**
 * e2e/NOT_IN_CI.md lists the browser specs CI's e2e-pages job leaves out.
 * Under "Not in CI", a spec runs nowhere, and new tests kept landing in one
 * (today-view) without ever running (#1521). A test that cannot run yet is
 * marked test.fixme with an issue number inside a spec that does run; the
 * only whole file kept out is the ui-audit diagnostic, which never fails.
 *
 * @jest-environment node
 */
import fs from 'fs';
import path from 'path';

const doc = fs.readFileSync(path.resolve(__dirname, '../../../../e2e/NOT_IN_CI.md'), 'utf8');

function specsUnder(heading: string): string[] {
  const parts = doc.split(new RegExp(`^## ${heading}\\s*$`, 'm'));
  expect(parts).toHaveLength(2);
  const section = parts[1]!.split(/^## /m)[0]!;
  return [...section.matchAll(/`([^`]+\.spec\.ts)`/g)].map((m) => m[1]!);
}

describe('e2e/NOT_IN_CI.md', () => {
  it('keeps no spec out of CI except the ui-audit diagnostic', () => {
    expect(specsUnder('Not in CI')).toEqual(['ui-audit.spec.ts']);
  });

  it('names only specs that exist', () => {
    const named = [...specsUnder('Run by their own CI steps'), ...specsUnder('Not in CI')];
    for (const name of named) {
      expect(fs.existsSync(path.resolve(__dirname, '../../../../e2e', name))).toBe(true);
    }
  });
});
