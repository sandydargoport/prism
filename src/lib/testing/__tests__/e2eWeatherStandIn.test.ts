/**
 * Browser tests get a stand-in weather answer by default (#1534). The live
 * service failed CI on an outage or a daily limit. The stand-in comes from the
 * shared `test` in e2e/helpers/test.ts, so a spec that imports `test` straight
 * from '@playwright/test' would quietly reach the live service again.
 */
import { readdirSync, readFileSync } from 'fs';
import { join } from 'path';

const E2E = join(__dirname, '../../../../e2e');

describe('the stand-in weather for browser tests', () => {
  it('is routed by the shared test fixture unless a spec opts in to the live service', () => {
    const fixture = readFileSync(join(E2E, 'helpers/test.ts'), 'utf8');
    expect(fixture).toMatch(/liveWeather: \[false, \{ option: true \}\]/);
    expect(fixture).toMatch(/context\.route\('\*\*\/api\/weather\*'/);
    expect(fixture).toMatch(/if \(!liveWeather\) await routeStandInWeather\(context\)/);
  });

  it('also covers contexts a spec opens itself with browser.newContext()', () => {
    const fixture = readFileSync(join(E2E, 'helpers/test.ts'), 'utf8');
    const wrap = fixture.split('standInForNewContexts: [')[1] ?? '';
    expect(wrap).toMatch(/browser\.newContext = async[\s\S]*await routeStandInWeather\(context\)/);
    expect(wrap).toMatch(/\{ auto: true \}/);
  });

  it('is what every spec gets, because every spec takes `test` from the fixture', () => {
    const specs = readdirSync(E2E).filter((f) => f.endsWith('.spec.ts'));
    expect(specs.length).toBeGreaterThan(0);
    const direct = specs.filter((f) => /import \{[^}]*\btest\b[^}]*\} from '@playwright\/test'/.test(readFileSync(join(E2E, f), 'utf8')));
    expect(direct).toEqual([]);
  });
});
