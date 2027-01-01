# Bundled font: GNU FreeFont (FreeSans)

`FreeSans.ttf` and `FreeSansBold.ttf` are taken unmodified from the GNU FreeFont
project (https://savannah.gnu.org/projects/freefont/), packaged on Debian/Ubuntu
as `fonts-freefont-ttf`. They're used by the PDF export so expense titles and
notes containing non-Latin scripts (e.g. Devanagari, Cyrillic, Greek, Hebrew,
Arabic) render instead of falling back to PDFKit's built-in Helvetica, which
only covers basic Latin.

License: GNU GPL v3+ with the GNU FreeFont "Font Exception", which allows
embedding these fonts in a generated document (such as our PDF export) without
that document itself being covered by the GPL. Redistributing the font files
themselves, unmodified, as done here, is permitted under the GPL. Full text:
https://www.gnu.org/licenses/gpl-3.0.html and the exception as shipped in
Debian's `fonts-freefont-ttf` package `copyright` file.

Known limitation: FreeSans covers the Devanagari glyph set and most other
scripts, but PDFKit/fontkit map characters to glyphs without full Indic text
shaping (conjunct formation, matra reordering), so complex scripts may render
with correct glyphs but imperfect positioning. It does not include emoji
glyphs; an emoji in an exported title still falls back to the font's
"missing glyph" box rather than rendering as a picture.
