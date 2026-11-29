#!/usr/bin/env python3
"""Build Prism's bundled colour emoji font: src/styles/emoji/*.woff2 and
src/styles/emoji-font.css.

The bundle is Google's COLRv1 build of Noto Color Emoji, the colour format
Chromium draws. (The OT-SVG build that @fontsource ships has empty outlines
under its SVG glyphs, and Chromium, which does not draw OT-SVG, paints those
outlines: blank emoji.)

It is split by unicode-range, so a browser downloads only the pieces for the
emoji on screen, and every piece tries the device's own emoji font first, so a
device that has one downloads nothing.

Usage (needs fonttools and brotli, e.g. in a throwaway venv):
    python3 -m venv /tmp/fontenv && /tmp/fontenv/bin/pip install fonttools brotli
    /tmp/fontenv/bin/python scripts/build-emoji-font.py
"""
import os
import subprocess
import sys
import tempfile
import urllib.request

from fontTools.subset import Options, Subsetter
from fontTools.ttLib import TTFont

# Pinned upstream release. Bump the tag (and NOTICE) to pick up new emoji.
TAG = 'v2026-09-24-unicode18_0'
URL = f'https://raw.githubusercontent.com/googlefonts/noto-emoji/{TAG}/2D/fonts/Noto-COLRv1.ttf'

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT_DIR = os.path.join(ROOT, 'src', 'styles', 'emoji')
CSS = os.path.join(ROOT, 'src', 'styles', 'emoji-font.css')

# Only emoji codepoints. The emoji fonts also carry ASCII glyphs ('0'-'9', '#'
# and '*' for keycaps); a face that claimed them would draw the clock's figures
# with the emoji font whenever a text font failed to load. Never add a range
# that includes ASCII or Latin-1.
ALLOW = [
    (0x200D, 0x200D), (0x203C, 0x203C), (0x2049, 0x2049), (0x20E3, 0x20E3),
    (0x2300, 0x23FF), (0x2600, 0x27BF), (0x2B00, 0x2BFF), (0xFE0F, 0xFE0F),
    (0x1F000, 0x1FAFF), (0xE0020, 0xE007F),
]

# Pieces grouped the way @fontsource/noto-color-emoji groups them (by how
# often the emoji are used), so a page fetches few. Codepoints the font has
# that no group lists go in one last piece.
GROUPS = [
    # 0
    'u+1f1e6-1f1ff',
    # 1
    'u+200d,u+2620,u+26a7,u+fe0f,u+1f308,u+1f38c,u+1f3c1,u+1f3f3-1f3f4,u+1f6a9,u+e0062-e0063,u+e0065,u+e0067,u+e006c,u+e006e,u+e0073-e0074,u+e0077,u+e007f',
    # 2
    'u+200d,u+203c,u+2049,u+20e3,u+23cf,u+23e9-23ef,u+23f8-23fa,u+2611,u+2622-2623,u+2626,u+262a,u+262e-262f,u+2638,u+2640,u+2642,u+2648-2653,u+2660,u+2663,u+2665-2666,u+2668,u+267b,u+267e-267f,u+2695,u+269b-269c,u+26a0,u+26a7,u+26aa-26ab,u+26ce,u+26d4,u+2705,u+2714,u+2716,u+271d,u+2721,u+2733-2734,u+2747,u+274c,u+274e,u+2753-2755,u+2757,u+2764,u+2795-2797,u+27a1,u+27b0,u+27bf,u+2b05-2b07,u+2b1b-2b1c,u+2b55,u+fe0f,u+1f170-1f171,u+1f17e-1f17f,u+1f18e,u+1f191-1f19a,u+1f201-1f202,u+1f21a,u+1f22f,u+1f232-1f23a,u+1f250-1f251,u+1f310,u+1f3a6,u+1f3b5-1f3b6,u+1f3bc,u+1f3e7,u+1f441,u+1f499-1f49c,u+1f49f-1f4a0,u+1f4ac-1f4ad,u+1f4b1-1f4b2,u+1f4b9,u+1f4db,u+1f4f2-1f4f6,u+1f500-1f507,u+1f515,u+1f518-1f524,u+1f52f-1f53d,u+1f549,u+1f54e,u+1f5a4,u+1f5e8,u+1f5ef,u+1f6ab,u+1f6ad-1f6b1,u+1f6b3,u+1f6b7-1f6bc,u+1f6be,u+1f6c2-1f6c5,u+1f6d0-1f6d1,u+1f6d7,u+1f6dc,u+1f7e0-1f7eb,u+1f7f0,u+1f90d-1f90e,u+1f9d1-1f9d2,u+1f9e1,u+1fa75-1fa77,u+1faaf',
    # 3
    'u+200d,u+231a-231b,u+2328,u+23f0-23f3,u+2602,u+260e,u+2692,u+2694,u+2696-2697,u+2699,u+26b0-26b1,u+26cf,u+26d1,u+26d3,u+2702,u+2709,u+270f,u+2712,u+fe0f,u+1f302,u+1f321,u+1f392-1f393,u+1f3a9,u+1f3bd,u+1f3ee,u+1f3f7,u+1f3fa,u+1f451-1f462,u+1f484,u+1f489-1f48a,u+1f48c-1f48e,u+1f4a1,u+1f4a3,u+1f4a5,u+1f4b0,u+1f4b3-1f4b8,u+1f4bb-1f4da,u+1f4dc-1f4f1,u+1f4ff,u+1f508-1f514,u+1f516-1f517,u+1f526-1f529,u+1f52c-1f52e,u+1f550-1f567,u+1f56f-1f570,u+1f576,u+1f587,u+1f58a-1f58d,u+1f5a5,u+1f5a8,u+1f5b1-1f5b2,u+1f5c2-1f5c4,u+1f5d1-1f5d3,u+1f5dc-1f5de,u+1f5e1,u+1f5f3,u+1f6aa,u+1f6ac,u+1f6bd,u+1f6bf,u+1f6c1,u+1f6cb,u+1f6cd-1f6cf,u+1f6d2,u+1f6e0-1f6e1,u+1f6f0,u+1f97b-1f97f,u+1f9af,u+1f9ba,u+1f9e2-1f9e6,u+1f9ea-1f9ec,u+1f9ee-1f9f4,u+1f9f7-1f9ff,u+1fa71-1fa74,u+1fa79-1fa7b,u+1fa86,u+1fa8e-1fa8f,u+1fa91-1fa93,u+1fa96,u+1fa99-1faa0,u+1faa2-1faa7,u+1faaa-1faae',
    # 4
    'u+265f,u+26bd-26be,u+26f3,u+26f8,u+fe0f,u+1f004,u+1f0cf,u+1f380-1f384,u+1f386-1f38b,u+1f38d-1f391,u+1f396-1f397,u+1f399-1f39b,u+1f39e-1f39f,u+1f3a3-1f3a5,u+1f3a7-1f3a9,u+1f3ab-1f3b4,u+1f3b7-1f3bb,u+1f3bd-1f3c0,u+1f3c5-1f3c6,u+1f3c8-1f3c9,u+1f3cf-1f3d3,u+1f3f8-1f3f9,u+1f47e,u+1f4e2,u+1f4f7-1f4fd,u+1f52b,u+1f579,u+1f58c-1f58d,u+1f5bc,u+1f6f7,u+1f6f9,u+1f6fc,u+1f93f,u+1f941,u+1f945,u+1f947-1f94f,u+1f9e7-1f9e9,u+1f9f5-1f9f6,u+1fa70-1fa71,u+1fa80-1fa81,u+1fa83-1fa85,u+1fa87-1fa8a,u+1fa94-1fa95,u+1fa97-1fa98,u+1faa1,u+1faa9,u+1fadf',
    # 5
    'u+2693,u+26e9-26ea,u+26f1-26f2,u+26f4-26f5,u+26fa,u+26fd,u+2708,u+fe0f,u+1f301,u+1f303,u+1f306-1f307,u+1f309,u+1f310,u+1f3a0-1f3a2,u+1f3aa,u+1f3cd-1f3ce,u+1f3d5,u+1f3d7-1f3db,u+1f3df-1f3e6,u+1f3e8-1f3ed,u+1f3ef-1f3f0,u+1f488,u+1f492,u+1f4ba,u+1f54b-1f54d,u+1f5fa-1f5ff,u+1f680-1f6a2,u+1f6a4-1f6a8,u+1f6b2,u+1f6d1,u+1f6d5-1f6d6,u+1f6dd-1f6df,u+1f6e2-1f6e5,u+1f6e9,u+1f6eb-1f6ec,u+1f6f3-1f6f6,u+1f6f8,u+1f6fa-1f6fb,u+1f9bc-1f9bd,u+1f9ed,u+1f9f3,u+1fa7c',
    # 6
    'u+200d,u+2615,u+fe0f,u+1f32d-1f330,u+1f336,u+1f33d,u+1f344-1f37f,u+1f382,u+1f52a,u+1f7e9,u+1f7eb,u+1f942-1f944,u+1f950-1f96f,u+1f99e,u+1f9aa,u+1f9c0-1f9cb,u+1fad0-1fadc',
    # 7
    'u+200d,u+2600-2601,u+2603-2604,u+2614,u+2618,u+26a1,u+26c4-26c5,u+26c8,u+26f0,u+2728,u+2744,u+2b1b,u+2b50,u+fe0f,u+1f300,u+1f304-1f305,u+1f308,u+1f30a-1f30f,u+1f311-1f321,u+1f324-1f32c,u+1f331-1f335,u+1f337-1f33c,u+1f33e-1f344,u+1f3d4,u+1f3d6,u+1f3dc-1f3de,u+1f3f5,u+1f400-1f43f,u+1f490,u+1f4a7,u+1f4ae,u+1f525,u+1f54a,u+1f573,u+1f577-1f578,u+1f648-1f64a,u+1f6d8,u+1f940,u+1f980-1f9ae,u+1f9ba,u+1fa90,u+1faa8,u+1fab0-1fabf,u+1facd-1facf,u+1fae7',
    # 8
    'u+200d,u+2640,u+2642,u+2695-2696,u+26f7,u+26f9,u+2708,u+2764,u+27a1,u+fe0f,u+1f33e,u+1f373,u+1f37c,u+1f384-1f385,u+1f393,u+1f3a4,u+1f3a8,u+1f3c2-1f3c4,u+1f3c7,u+1f3ca-1f3cc,u+1f3eb,u+1f3ed,u+1f3fb-1f3ff,u+1f430,u+1f466-1f469,u+1f46b-1f478,u+1f47c,u+1f481-1f483,u+1f486-1f487,u+1f48b,u+1f48f,u+1f491,u+1f4bb-1f4bc,u+1f527,u+1f52c,u+1f574-1f575,u+1f57a,u+1f645-1f647,u+1f64b,u+1f64d-1f64e,u+1f680,u+1f692,u+1f6a3,u+1f6b4-1f6b6,u+1f6c0,u+1f6cc,u+1f91d,u+1f926,u+1f930-1f931,u+1f934-1f93a,u+1f93c-1f93e,u+1f977,u+1f9af-1f9b3,u+1f9b8-1f9b9,u+1f9bc-1f9bd,u+1f9cc-1f9cf,u+1f9d1-1f9df,u+1fa70,u+1fa82,u+1fac3-1fac5,u+1fac8,u+1faef',
    # 9
    'u+200d,u+2603,u+261d,u+2620,u+2639-263a,u+2665,u+26a1,u+26c4,u+270a-270d,u+2728,u+2763-2764,u+2b50,u+fe0f,u+1f31a-1f31f,u+1f32b,u+1f389-1f38a,u+1f3fb-1f3ff,u+1f440-1f450,u+1f463-1f465,u+1f479-1f47b,u+1f47d-1f480,u+1f485,u+1f48b-1f48c,u+1f493-1f49f,u+1f4a2,u+1f4a4-1f4a6,u+1f4a8-1f4ab,u+1f4af,u+1f525,u+1f573,u+1f590,u+1f595-1f596,u+1f5a4,u+1f5e3,u+1f600-1f644,u+1f648-1f64a,u+1f64c,u+1f64f,u+1f90c-1f925,u+1f927-1f92f,u+1f932-1f933,u+1f970-1f976,u+1f978-1f97a,u+1f9a0,u+1f9b4-1f9b7,u+1f9bb,u+1f9be-1f9bf,u+1f9d0,u+1f9e0-1f9e1,u+1fa75-1fa79,u+1fac0-1fac2,u+1fac6,u+1fae0-1fae6,u+1fae8-1faea,u+1faef-1fafa',
    # 10
    'u+1f6d9,u+1fa8b-1fa8d,u+1facc,u+1fadd,u+1faeb',
]


def parse(ranges):
    out = set()
    for r in ranges.split(','):
        a, _, b = r.lower().removeprefix('u+').partition('-')
        out.update(range(int(a, 16), int(b or a, 16) + 1))
    return out


def allowed(cp):
    return any(lo <= cp <= hi for lo, hi in ALLOW)


def to_ranges(cps):
    cps = sorted(cps)
    out, start, prev = [], cps[0], cps[0]
    for cp in cps[1:] + [None]:
        if cp is not None and cp == prev + 1:
            prev = cp
            continue
        out.append(f'u+{start:x}' if start == prev else f'u+{start:x}-{prev:x}')
        if cp is not None:
            start = prev = cp
    return ', '.join(out)


def main():
    src = sys.argv[1] if len(sys.argv) > 1 else None
    if not src:
        src = os.path.join(tempfile.mkdtemp(), 'Noto-COLRv1.ttf')
        urllib.request.urlretrieve(URL, src)
    font_cps = {cp for cp in TTFont(src).getBestCmap() if allowed(cp)}

    pieces, seen = [], set()
    for g in GROUPS:
        cps = parse(g) & font_cps
        pieces.append(cps)
        seen |= cps
    # Joiners and selectors appear in many groups; the leftover piece only
    # holds emoji no group named.
    rest = font_cps - seen - {0x200D, 0xFE0F}
    if rest:
        pieces.append(rest | {0x200D, 0xFE0F})

    os.makedirs(OUT_DIR, exist_ok=True)
    for f in os.listdir(OUT_DIR):
        if f.endswith('.woff2'):
            os.remove(os.path.join(OUT_DIR, f))

    faces = []
    for i, cps in enumerate(pieces):
        if not cps:
            continue
        name = f'prism-emoji-{i}.woff2'
        opts = Options()
        opts.flavor = 'woff2'
        opts.layout_features = ['*']
        opts.hinting = False
        font = TTFont(src)
        sub = Subsetter(opts)
        sub.populate(unicodes=cps)
        sub.subset(font)
        font.flavor = 'woff2'
        font.save(os.path.join(OUT_DIR, name))
        faces.append(
            "@font-face {\n"
            "  font-family: 'Prism Emoji';\n"
            "  font-style: normal;\n"
            "  font-display: swap;\n"
            "  font-weight: 400;\n"
            "  src:\n"
            "    local('Apple Color Emoji'), local('Segoe UI Emoji'), local('Noto Color Emoji'),\n"
            f"    url('./emoji/{name}') format('woff2');\n"
            f"  unicode-range: {to_ranges(cps)};\n"
            "}\n"
        )

    with open(CSS, 'w') as f:
        f.write(HEADER + '\n' + '\n'.join(faces))
    print(f'{len(faces)} pieces written to {OUT_DIR}')


HEADER = """/*
 * GENERATED by scripts/build-emoji-font.py. Edit the script, not this file.
 *
 * 'Prism Emoji': the colour emoji face every font stack falls back to
 * (--font-emoji in globals.css).
 *
 * Each face tries the device's own colour emoji font first and downloads the
 * bundled piece only when the device has none:
 *
 * - A device with an emoji font (Raspberry Pi OS, macOS, Windows, phones)
 *   matches a local() source, so the bundle is never fetched. The bundle is
 *   never registered under a platform font's own family name, so it cannot
 *   shadow a working platform font.
 * - A bare kiosk with no emoji font fetches only the pieces for the emoji on
 *   screen. next.config.js keeps them out of the service-worker precache.
 *
 * The bundle is the COLRv1 build of Noto Color Emoji, which Chromium draws.
 * The OT-SVG build painted blank emoji in Chromium.
 *
 * unicode-range is limited to emoji codepoints, so this face never draws a
 * digit, a letter or punctuation.
 */
"""

if __name__ == '__main__':
    main()
