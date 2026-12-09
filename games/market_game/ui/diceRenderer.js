// Renders a dice.js Unit ({ pips: 1-6, hidden }) as a die face using the
// Unicode die-face glyphs (⚀-⚅) centered, with the numeral in the corners.

const DICE_GLYPHS = ["", "⚀", "⚁", "⚂", "⚃", "⚄", "⚅"]; // index by pip count 1-6

export const diceRenderer = {
  faceHTML(unit) {
    const glyph = DICE_GLYPHS[unit.pips] || String(unit.pips);
    return `
      <div class="face black">
        <span class="corner tl"><span class="rank">${unit.pips}</span></span>
        <span class="center-pip">${glyph}</span>
        <span class="corner br"><span class="rank">${unit.pips}</span></span>
      </div>`;
  },
  backHTML() {
    return `<div class="face"><span class="glyph"></span></div>`;
  },
};
