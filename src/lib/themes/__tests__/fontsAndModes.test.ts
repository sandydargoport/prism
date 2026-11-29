/**
 * The two theme axes that are not colours and not numbers.
 *
 * A font is a *role* chosen from a list here, never a family name from the
 * payload — a family name is a string that would reach a CSS declaration, and
 * a face has to be in the image to work at all.
 *
 * A mode is the safest thing a theme can set: it picks a name, and what the
 * name means is decided in this repository. So the tests worth having are
 * about what happens to a name that is not on the list, and about a theme that
 * says nothing still rendering exactly as it did before either axis existed.
 */
import {
  isValidFont, normalizeFont, isValidModes, normalizeModes,
  isInstallableTheme, THEME_FONTS, THEME_MODES, type Theme, type ThemeTokens,
} from '../tokens';
import { themeCss } from '../applyTheme';
import { THEME_TOKENS } from '../tokens';
import { readFileSync } from 'fs';
import { join } from 'path';
import { getBuiltinTheme } from '../appThemes';
import { checkThemeContrast } from '../contrast';

const tokens = (): ThemeTokens =>
  Object.fromEntries(THEME_TOKENS.map((t) => [t, '210 40% 50%'])) as ThemeTokens;

const theme = (extra: Partial<Theme> = {}): Theme => ({
  id: 't', name: 'T', description: 'd', light: tokens(), dark: tokens(), ...extra,
});

describe('font role', () => {
  it('accepts every role it offers', () => {
    for (const role of Object.keys(THEME_FONTS)) expect(isValidFont(role)).toBe(true);
  });

  it('refuses a family name', () => {
    expect(isValidFont('Comic Sans MS')).toBe(false);
    expect(isValidFont('Inter')).toBe(false);
  });

  it('refuses an inherited property masquerading as a role', () => {
    expect(isValidFont('constructor')).toBe(false);
    expect(isValidFont('__proto__')).toBe(false);
    expect(isValidFont('toString')).toBe(false);
  });

  it('falls back to sans rather than rejecting', () => {
    expect(normalizeFont('nonsense')).toBe('sans');
    expect(normalizeFont(undefined)).toBe('sans');
    expect(normalizeFont('serif')).toBe('serif');
  });

  it('never puts a submitted string into the stylesheet', () => {
    // Cast through unknown deliberately: the type forbids this, and the point
    // of the test is what happens when something that is not type-checked —
    // a parsed submission — carries it anyway.
    const css = themeCss(theme({ font: 'attack"; } body { display: none' } as unknown as Partial<Theme>));
    expect(css).not.toContain('display: none');
    expect(css).toContain('--theme-font:var(--font-inter)');
  });

  it('emits the variable for the role it was given', () => {
    expect(themeCss(theme({ font: 'mono' }))).toContain('var(--font-mono-theme)');
  });
});

// Clock digits (#800): a numeral face of their own, or the theme's face.
describe('numeral font role', () => {
  it('sets the clock digits in the numeral role a theme names', () => {
    expect(themeCss(theme({ font: 'sans', numeralFont: 'rounded' }))).toContain('--theme-font-numeral:var(--font-rounded)');
  });

  it('follows the theme face when no numeral role is named', () => {
    expect(themeCss(theme({ font: 'serif' }))).toContain('--theme-font-numeral:var(--font-serif)');
  });

  it('refuses a theme whose numeral role is a family name, and never emits it', () => {
    expect(isInstallableTheme(theme({ numeralFont: 'Comic Sans MS' } as unknown as Partial<Theme>))).toBe(false);
    const css = themeCss(theme({ numeralFont: 'x"; } body { display: none' } as unknown as Partial<Theme>));
    expect(css).not.toContain('display: none');
  });

  it('is the face the clock draws its digits in', () => {
    const css = readFileSync(join(__dirname, '../../../styles/globals.css'), 'utf8');
    expect(css).toMatch(/--font-numeral: var\(--theme-font-numeral, var\(--font-sans\)\);/);
  });
});

// The display face (#800): Literata for the clock, the temperature and titles,
// unless a theme names a numeral face of its own.
describe('display face role', () => {
  it('is Literata when the theme names no numeral face', () => {
    expect(themeCss(theme({ font: 'sans' }))).toContain('--theme-font-display:var(--font-serif)');
  });

  it('keeps the numeral face a theme names', () => {
    expect(themeCss(theme({ font: 'sans', numeralFont: 'mono' }))).toContain('--theme-font-display:var(--font-mono-theme), var(--font-serif)');
  });

  it('keeps emoji fallback ahead of generic serif faces', () => {
    const css = readFileSync(join(__dirname, '../../../styles/globals.css'), 'utf8');
    expect(css).toMatch(
      /--font-display:\s*var\(--theme-font-display, var\(--font-serif, Literata\)\),\s*var\(--font-emoji\),\s*Georgia,/,
    );
  });
});

describe('emoji font delivery', () => {
  const styles = join(__dirname, '../../../styles');
  const emojiCss = () => readFileSync(join(styles, 'emoji-font.css'), 'utf8');
  const faces = () => [...emojiCss().matchAll(/@font-face\s*{[^}]*}/g)].map((m) => m[0]);

  // Table tags in a WOFF2 file's directory (known-tag indices from the WOFF2
  // spec), enough to tell a COLR colour font from an OT-SVG one.
  const KNOWN = ['cmap', 'head', 'hhea', 'hmtx', 'maxp', 'name', 'OS/2', 'post', 'cvt ', 'fpgm',
    'glyf', 'loca', 'prep', 'CFF ', 'VORG', 'EBDT', 'EBLC', 'gasp', 'hdmx', 'kern', 'LTSH',
    'PCLT', 'VDMX', 'vhea', 'vmtx', 'BASE', 'GDEF', 'GPOS', 'GSUB', 'EBSC', 'JSTF', 'MATH',
    'CBDT', 'CBLC', 'COLR', 'CPAL', 'SVG '];
  function woff2Tables(file: string): string[] {
    const b = readFileSync(file);
    expect(b.toString('latin1', 0, 4)).toBe('wOF2');
    const tags: string[] = [];
    let at = 48;
    const base128 = () => { let v = 0; for (;;) { const x = b[at++]!; v = v * 128 + (x & 0x7f); if (!(x & 0x80)) return v; } };
    for (let n = b.readUInt16BE(12); n > 0; n--) {
      const flags = b[at++]!;
      let tag = KNOWN[flags & 0x3f] ?? '';
      if ((flags & 0x3f) === 63) { tag = b.toString('latin1', at, at + 4); at += 4; }
      base128();
      const version = flags >> 6;
      const nullTransform = tag === 'glyf' || tag === 'loca' ? version === 3 : version === 0;
      if (!nullTransform) base128();
      tags.push(tag);
    }
    return tags;
  }

  it('is not the fontsource face registered under the platform font name', () => {
    const layout = readFileSync(join(__dirname, '../../../app/layout.tsx'), 'utf8');
    expect(layout).not.toContain('@fontsource/noto-color-emoji');
    expect(layout).toContain("import '@/styles/emoji-font.css'");
    expect(readFileSync(join(styles, 'globals.css'), 'utf8')).toMatch(/--font-emoji: 'Prism Emoji', emoji;/);
    expect(faces().length).toBeGreaterThan(0);
    for (const face of faces()) expect(face).toMatch(/font-family: 'Prism Emoji';/);
  });

  // A device with its own emoji font (a Raspberry Pi) must use it and download
  // nothing; a device with none must still get colour emoji from the bundle.
  it('tries the device emoji font first and the bundled piece last', () => {
    for (const face of faces()) {
      const src = face.match(/src:([^;]*);/)![1]!;
      const local = src.indexOf("local('Noto Color Emoji')");
      const url = src.indexOf('url(');
      expect(local).toBeGreaterThan(-1);
      expect(src.indexOf("local('Apple Color Emoji')")).toBeGreaterThan(-1);
      expect(url).toBeGreaterThan(local);
    }
  });

  // Chromium does not draw OT-SVG glyphs: it paints the empty outlines under
  // them, so an SVG emoji font renders blank. The bundle has to be COLR.
  it('bundles a colour format Chromium draws', () => {
    for (const face of faces()) {
      const file = join(styles, face.match(/url\('\.\/([^']+)'\)/)![1]!);
      const tables = woff2Tables(file);
      expect(tables).toEqual(expect.arrayContaining(['COLR', 'CPAL']));
      expect(tables).not.toContain('SVG ');
    }
  });

  // The emoji fonts carry ASCII glyphs (Noto Color Emoji has the keycap
  // '0'-'9'), so a face that claimed them would hand the clock's figures to
  // the emoji font whenever a text face failed to load.
  it('limits every face to emoji codepoints', () => {
    for (const face of faces()) {
      const ranges = face.match(/unicode-range:([^;]*);/)![1]!.split(',').map((r) => r.trim());
      expect(ranges.join(',')).toMatch(/u\+/);
      for (const r of ranges) {
        const lo = parseInt(r.replace(/^u\+/, '').split('-')[0]!, 16);
        expect(lo).toBeGreaterThanOrEqual(0x200d);
      }
    }
  });
});

describe('display modes', () => {
  it('accepts a listed option', () => {
    expect(isValidModes({ events: 'compact' })).toBe(true);
    expect(isValidModes({ events: 'compact', surface: 'flat' })).toBe(true);
  });

  it('accepts a theme that sets none of them', () => {
    expect(isValidModes(undefined)).toBe(true);
    expect(isValidModes({})).toBe(true);
  });

  it('refuses an option that is not on the list', () => {
    expect(isValidModes({ events: 'cramped' })).toBe(false);
    expect(isValidModes({ surface: 'glass' })).toBe(false);
  });

  it('defaults each key independently, so one bad value keeps the others', () => {
    expect(normalizeModes({ events: 'compact', surface: 'nonsense' }))
      .toEqual({ events: 'compact', surface: 'card' });
  });

  it('resolves to defaults when absent', () => {
    expect(normalizeModes(undefined)).toEqual({ events: 'comfortable', surface: 'card' });
  });

  it('turns a mode into the properties this repo decided it means', () => {
    const comfortable = themeCss(theme({ modes: { events: 'comfortable' } }));
    const compact = themeCss(theme({ modes: { events: 'compact' } }));
    expect(comfortable).toContain('--event-font-size:0.75rem');
    expect(compact).toContain('--event-padding-y:0');
    expect(compact).toContain('--event-gap:0.0625rem');
  });

  it('takes compact out of the chrome, never out of the type', () => {
    // The mistake this pins: shrinking the text along with the padding. This
    // is read from the other side of a kitchen, so density that costs
    // legibility buys nothing — the events nobody can read from the doorway
    // may as well not be on the wall.
    // A zero is emitted unitless, so the rem suffix is optional here.
    const px = (css: string, prop: string) => {
      const m = new RegExp(`${prop}:([0-9.]+)(rem)?`).exec(css)!;
      return Number(m[1]) * (m[2] ? 16 : 1);
    };
    const comfortable = themeCss(theme({ modes: { events: 'comfortable' } }));
    const compact = themeCss(theme({ modes: { events: 'compact' } }));

    expect(px(compact, '--event-font-size')).toBeGreaterThan(px(comfortable, '--event-font-size'));
    expect(px(compact, '--event-padding-y')).toBeLessThan(px(comfortable, '--event-padding-y'));
    expect(px(compact, '--event-gap')).toBeLessThan(px(comfortable, '--event-gap'));
    expect(compact).toContain('--event-font-weight:600');

    // And the row still ends up shorter, which is the claim that makes it
    // compact at all: bigger type at leading-tight, minus the padding.
    const row = (css: string) =>
      px(css, '--event-font-size') * 1.25 + px(css, '--event-padding-y') * 2;
    expect(row(compact)).toBeLessThan(row(comfortable));
  });

  it('opens the gap between the day number and the event text', () => {
    // The ramp is the point, not the absolute size. On a wall the day number is
    // what you find first from the doorway; at a desk it is a label. Asserting
    // the ratio rather than the values leaves the numbers free to be tuned.
    const rem = (css: string, prop: string) =>
      Number(new RegExp(`${prop}:([0-9.]+)rem`).exec(css)![1]);
    const ratio = (css: string) => rem(css, '--daynum-size') / rem(css, '--event-font-size');

    const comfortable = themeCss(theme({ modes: { events: 'comfortable' } }));
    const compact = themeCss(theme({ modes: { events: 'compact' } }));

    expect(ratio(compact)).toBeGreaterThan(ratio(comfortable));
    // The badge has to grow with the number, or it outgrows the circle.
    expect(rem(compact, '--daynum-box')).toBeGreaterThan(rem(comfortable, '--daynum-box'));
    expect(rem(compact, '--daynum-row')).toBeGreaterThan(rem(comfortable, '--daynum-row'));
  });

  it('leaves the comfortable ramp exactly where the hard-coded classes had it', () => {
    // h-7 row, h-5/min-w-5 badge, text-xs number, text-xl in multi-week.
    const css = themeCss(theme());
    expect(css).toContain('--daynum-row:1.75rem');
    expect(css).toContain('--daynum-box:1.25rem');
    expect(css).toContain('--daynum-size:0.75rem');
    expect(css).toContain('--daynum-large:1.25rem');
  });

  it('emits every mode group whatever the theme says, so nothing is left stale', () => {
    // A theme switching from compact back to comfortable has to overwrite the
    // properties the previous one set, not merely stop setting them — a
    // property that stops being emitted keeps its old value on the element.
    const compact = themeCss(theme({ modes: { events: 'compact', surface: 'flat' } }));
    const silent = themeCss(theme());
    for (const prop of ['--event-padding-x', '--event-padding-y', '--event-gap',
                        '--event-font-size', '--surface-shadow']) {
      expect(compact).toContain(prop);
      expect(silent).toContain(prop);
    }
    expect(Object.keys(THEME_MODES)).toEqual(['events', 'surface']);
  });
});

describe('a theme that sets neither', () => {
  it('still validates and installs', () => {
    expect(isInstallableTheme(theme())).toBe(true);
  });

  it('renders the same values the hard-coded classes used', () => {
    const css = themeCss(theme());
    expect(css).toContain('--event-padding-x:0.25rem');
    expect(css).toContain('--event-font-size:0.75rem');
    expect(css).toContain('--theme-font:var(--font-inter)');
  });
});

describe('stored themes', () => {
  it('refuses a stored theme carrying an unknown mode', () => {
    expect(isInstallableTheme({ ...theme(), modes: { events: 'cramped' } })).toBe(false);
  });

  it('refuses a stored theme carrying an unknown font role', () => {
    expect(isInstallableTheme({ ...theme(), font: 'Papyrus' })).toBe(false);
  });
});

describe('Notice Board', () => {
  /**
   * The built-in that exists to exercise the two new axes rather than to add
   * another palette. If it stops setting them, they have no worked example in
   * the box and the next theme author has nothing to copy.
   */
  const noticeBoard = getBuiltinTheme('notice-board')!;

  it('is the built-in that uses both new axes', () => {
    expect(noticeBoard.font).toBe('rounded');
    expect(noticeBoard.modes).toEqual({ events: 'compact', surface: 'flat' });
  });

  it('is borderless on purpose', () => {
    expect(noticeBoard.shape?.borderWidth).toBe(0);
  });

  it('has no unreadable text pairs', () => {
    const { errors, warnings } = checkThemeContrast(noticeBoard);
    expect(errors).toEqual([]);
    // Its only warnings are the hairline grid, which is the design. A text
    // warning here would mean the near-white surfaces went too far.
    expect(warnings.every((w) => w.kind === 'edge')).toBe(true);
  });

  it('renders compact spacing rather than the defaults', () => {
    const css = themeCss(noticeBoard);
    expect(css).toContain('--event-padding-y:0');
    expect(css).toContain('--surface-shadow:none');
    expect(css).toContain('var(--font-rounded)');
  });
});

describe('the modes reach real components', () => {
  /**
   * A mode that emits properties nothing reads is dead data dressed as a
   * feature, which is the reason the gallery refuses to adopt a fork's extra
   * tokens. The same standard has to apply to what we add ourselves, so this
   * asserts the consuming classes exist rather than trusting that they do.
   */
  const read = (file: string) => readFileSync(join(process.cwd(), file), 'utf-8');

  it('every property a mode sets is consumed somewhere', () => {
    const sources = [
      'src/components/ui/card.tsx',
      'src/components/calendar/cells/InlineCalendarEvent.tsx',
      'src/components/calendar/MonthView.tsx',
      'src/components/calendar/ThreeMonthView.tsx',
      'src/components/calendar/MultiWeekView.tsx',
      'src/components/calendar/TwoWeekView.tsx',
      'src/components/calendar/AgendaView.tsx',
      // The floored calendar sizes (text-event, text-daynum) read their mode
      // variables in the @theme block (#798).
      'src/styles/globals.css',
    ].map(read).join('\n');

    const emitted = new Set<string>();
    for (const css of [themeCss(theme({ modes: { events: 'compact', surface: 'flat' } })),
                       themeCss(theme())]) {
      for (const m of css.matchAll(/(--(?:event|agenda|surface|daynum)-[a-z-]+):/g)) emitted.add(m[1]!);
    }

    expect(emitted.size).toBeGreaterThan(0);
    const missing: string[] = [];
    for (const prop of emitted) {
      // Two spellings mean the same consumption. Tailwind v4 added a shorthand
      // for a CSS variable in an arbitrary value, so `px-[var(--x)]` is now
      // written `px-(--x)`, with the fallback kept as `px-(--x,0.25rem)`. Both
      // compile to the same `var(--x)` declaration, so accept either rather
      // than failing on the syntax while the property is genuinely consumed.
      // Three spellings mean the same consumption, so match the shape rather
      // than one literal. Tailwind v4 added a shorthand for a CSS variable in
      // an arbitrary value: `px-[var(--x)]` is now `px-(--x)`, a fallback is
      // `px-(--x,0.25rem)`, and a type hint is `text-(length:--x)`. All three
      // compile to the same `var(--x)` declaration.
      const consumed = new RegExp(
        `(?:var\\(|\\((?:[a-z-]+:)?)${prop}[,)]`
      ).test(sources);
      if (!consumed) missing.push(prop);
    }

    // Name the offender. A bare boolean here said only "false", which is the
    // least useful thing a guard like this can say.
    expect(missing).toEqual([]);
  });

  it('leaves the size-driven compact prop alone', () => {
    // The `compact` prop means "this cell is small". The theme mode means "this
    // house likes it tight". Collapsing the two would let a theme override a
    // decision the layout made about available space.
    const chip = read('src/components/calendar/cells/InlineCalendarEvent.tsx');
    expect(chip).toContain("compact ? 'px-0.5 py-px text-4xs'");
  });
});
