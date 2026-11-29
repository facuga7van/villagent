// The chrome's pixels at a Windows scale (devicePixelRatio d), in whole DEVICE px: layout.js sets them as literal CSS
// lengths (n / d px), never CSS round() on fractions (that put a glyph a row off at 125 %).
// art    = one sprite pixel: 2 CSS px, rounded to whole device px (125 %: 3, never 2.5)
// letter = one Pixel Operator pixel: 1 device px up to 199 %, then the scale's whole part (200 %: 2, 300 %: 3)
// glyph  = one pixel of a 7x7 glyph: `glyphLetters` letter pixels
// the rows were laid out on 7 art px bands (m5x7's caps): Pixel Operator's 9 letter px caps sit centered in one,
// capIn over them and capOut under (the odd pixel goes under); a glyph the same, glyphTop / glyphBottom. line = the
// pitch of wrapped text, 15 letter px up to the next whole art px. capTight: the caps rounded up to whole art px
// (Opciones' names and notes: no 7 px band of air around them)
export function scaleMetrics(d, glyphLetters = 1) {
  const art = Math.max(1, Math.round(2 * d)), letter = Math.max(1, Math.floor(d + 1e-9)), glyph = glyphLetters * letter;
  const capSpace = 7 * art - 9 * letter, capIn = Math.floor(capSpace / 2);
  const glyphSpace = 7 * (art - glyph), glyphTop = Math.floor(glyphSpace / 2);
  const tightSpace = Math.ceil((9 * letter) / art) * art - 9 * letter, capTightIn = Math.floor(tightSpace / 2);
  return { art, letter, glyph, capIn, capOut: capSpace - capIn, capTightIn, capTightOut: tightSpace - capTightIn, line: Math.ceil((15 * letter) / art) * art, glyphTop, glyphBottom: glyphSpace - glyphTop };
}
