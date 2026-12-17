#!/bin/sh
# Makes the trip title's italic (web/fonts/fraunces-title-*.woff2) from Fraunces' full italic:
# SOFT, WONK and opsz are fixed at what .trip-title in web/styles.css sets, and weight stays free.
# Needs fonttools and brotli: python3 -m venv /tmp/ft && /tmp/ft/bin/pip install fonttools brotli
# then FONTTOOLS=/tmp/ft/bin/fonttools sh scripts/fonts.sh
# A changed file needs a new name, because phones keep old files cached.
set -e
cd "$(dirname "$0")/.."
FT=${FONTTOOLS:-fonttools}
SRC=node_modules/@fontsource-variable/fraunces/files
for sub in latin latin-ext; do
  "$FT" varLib.instancer "$SRC/fraunces-$sub-full-italic.woff2" wght=300:900 opsz=96 SOFT=100 WONK=1 -o "web/fonts/fraunces-title-$sub.woff2" -q
done
ls -l web/fonts/*.woff2
