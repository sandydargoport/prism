#!/bin/sh
# Gathers Chromium and only what it loads into /browser, to copy into the image.
#
# Prism opens Chromium for one thing: a recipe page that refuses a plain
# download (src/lib/utils/browserFetch.ts). Alpine's package brings 600 MB of
# graphics, video and desktop libraries with it that a browser without a screen
# never opens. Its own libraries go in its own folder, so they cannot replace
# the ones the rest of the image uses.
#
# scripts/test-browser.sh checks that the result still opens a page.
set -eu
FROM=/usr/lib/chromium
TO=/browser$FROM
mkdir -p "$TO/lib" /browser/usr/bin /browser/usr/share /browser/etc

# Everything it links to, plus the security modules it opens by name and what
# those link to.
MODULES="/usr/lib/libsoftokn3.so /usr/lib/libfreebl3.so /usr/lib/libfreeblpriv3.so /usr/lib/libnssckbi.so"
for file in "$FROM/chromium" $MODULES; do
  ldd "$file" | awk '$3 ~ /^\// && $3 !~ /ld-musl/ { print $3 }'
  case "$file" in *.so) echo "$file" ;; esac
done | sort -u | while read -r lib; do
  cp -L "$lib" "$TO/lib/"
done

for part in "$FROM"/*; do
  case "$part" in */locales | */ui_test.pak) ;; *) cp -a "$part" "$TO/" ;; esac
done
mkdir "$TO/locales" && cp "$FROM/locales/en-US.pak" "$TO/locales/"
cp -a /usr/bin/chromium-browser /browser/usr/bin/
cp -a /etc/chromium /etc/fonts /browser/etc/
cp -a /usr/share/fonts /usr/share/fontconfig /browser/usr/share/
# It quits without the desktop's settings file, though it reads nothing from it.
mkdir -p /browser/usr/share/glib-2.0/schemas
cp /usr/share/glib-2.0/schemas/gschemas.compiled /browser/usr/share/glib-2.0/schemas/
echo "export LD_LIBRARY_PATH=$FROM/lib" >> /browser/etc/chromium/chromium.conf
