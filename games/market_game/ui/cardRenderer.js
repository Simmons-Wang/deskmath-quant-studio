// Renders a cards.js Unit ({ rank, suit, symbol, color, hidden }) as a
// playing-card face: corner rank+pip top-left, mirrored bottom-right, big
// suit symbol centered.

export const cardRenderer = {
  faceHTML(unit) {
    return `
      <div class="face ${unit.color}">
        <span class="corner tl"><span class="rank">${unit.rank}</span><span class="pip">${unit.symbol}</span></span>
        <span class="center-pip">${unit.symbol}</span>
        <span class="corner br"><span class="rank">${unit.rank}</span><span class="pip">${unit.symbol}</span></span>
      </div>`;
  },
  backHTML() {
    return `<div class="face"><span class="glyph"></span></div>`;
  },
};
