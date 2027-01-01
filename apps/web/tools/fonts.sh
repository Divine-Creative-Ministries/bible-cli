#!/bin/sh
# The faces that are cut down from the phone app's. The other five in src/fonts are the same files the website has.
# Needs fontTools with brotli: pip install 'fonttools[woff]'
set -e
cd "$(dirname "$0")/.."
from=../../node_modules/@expo-google-fonts
latin='U+0020-007E,U+00A0-00FF,U+0100-017F,U+02B0-02FF,U+0300-036F,U+1E00-1EFF,U+2010-2015,U+2018-201F,U+2026,U+2032,U+2033,U+2190-2193'
cut() { pyftsubset "$from/$1" --unicodes="$2" --layout-features='*' --flavor=woff2 --output-file="src/fonts/$3"; }
cut literata/400Regular_Italic/Literata_400Regular_Italic.ttf "$latin" literata-italic.woff2
cut figtree/400Regular_Italic/Figtree_400Regular_Italic.ttf "$latin" figtree-italic.woff2
# all of it: the notches of the highlights are letters in this one, and the website's copy leaves them out
pyftsubset ../mobile/assets/fonts/PlotMono-Regular.ttf --unicodes='*' --layout-features='*' --flavor=woff2 --output-file=src/fonts/plot-mono.woff2
cut noto-serif-hebrew/400Regular/NotoSerifHebrew_400Regular.ttf 'U+0590-05FF,U+FB1D-FB4F,U+200C-200F,U+25CC' noto-serif-hebrew.woff2
