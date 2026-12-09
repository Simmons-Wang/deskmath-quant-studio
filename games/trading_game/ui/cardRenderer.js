// Renders a deck.js card ({ rank, suit, symbol, color, hidden }) as a
// simplified playing card: corner rank+suit (mirrored bottom-right), suit
// glyphs filling the body. Hidden cards render an abstract dotted pattern
// instead of a value, per the spec.

const PIP_LAYOUTS = {
  2: [[50, 22], [50, 78]],
  3: [[50, 18], [50, 50], [50, 82]],
  4: [[30, 22], [70, 22], [30, 78], [70, 78]],
  5: [[30, 22], [70, 22], [50, 50], [30, 78], [70, 78]],
  6: [[30, 20], [70, 20], [30, 50], [70, 50], [30, 80], [70, 80]],
  7: [[30, 20], [70, 20], [50, 38], [30, 50], [70, 50], [30, 80], [70, 80]],
  8: [[30, 18], [70, 18], [30, 40], [70, 40], [30, 62], [70, 62], [30, 84], [70, 84]],
  9: [[30, 16], [70, 16], [30, 38], [70, 38], [50, 50], [30, 62], [70, 62], [30, 84], [70, 84]],
  10: [[30, 14], [70, 14], [30, 34], [70, 34], [30, 54], [70, 54], [30, 74], [70, 74], [50, 24], [50, 64]],
};

function pipCount(rank) {
  if (rank === "J" || rank === "Q" || rank === "K" || rank === "A") return 1;
  return parseInt(rank, 10);
}

export const cardRenderer = {
  faceHTML(card) {
    if (["J", "Q", "K"].includes(card.rank)) {
      return `
        <div class="face ${card.color} court">
          <span class="corner tl"><span class="crank">${card.rank}</span><span class="cpip">${card.symbol}</span></span>
          <div class="court-figure">${card.symbol}</div>
          <span class="corner br"><span class="crank">${card.rank}</span><span class="cpip">${card.symbol}</span></span>
        </div>`;
    }
    if (card.rank === "A") {
      return `
        <div class="face ${card.color}">
          <span class="corner tl"><span class="crank">A</span><span class="cpip">${card.symbol}</span></span>
          <div class="ace-pip">${card.symbol}</div>
          <span class="corner br"><span class="crank">A</span><span class="cpip">${card.symbol}</span></span>
        </div>`;
    }
    const layout = PIP_LAYOUTS[pipCount(card.rank)] || [];
    const pips = layout.map(([x, y]) => `<span class="pip" style="left:${x}%;top:${y}%;">${card.symbol}</span>`).join("");
    return `
      <div class="face ${card.color}">
        <span class="corner tl"><span class="crank">${card.rank}</span><span class="cpip">${card.symbol}</span></span>
        <div class="pip-field">${pips}</div>
        <span class="corner br"><span class="crank">${card.rank}</span><span class="cpip">${card.symbol}</span></span>
      </div>`;
  },
  backHTML() {
    return `
      <div class="face card-back">
        <svg viewBox="0 0 100 140" class="back-pattern">
          <polyline points="30,20 70,20 30,120 70,120" fill="none" stroke="currentColor" stroke-width="1.5" stroke-dasharray="3,3"/>
          <line x1="50" y1="45" x2="50" y2="95" stroke="currentColor" stroke-width="1.5" stroke-dasharray="3,3"/>
          <circle cx="30" cy="20" r="3"/><circle cx="70" cy="20" r="3"/>
          <circle cx="30" cy="120" r="3"/><circle cx="70" cy="120" r="3"/>
          <circle cx="50" cy="45" r="3"/><circle cx="50" cy="95" r="3"/>
        </svg>
      </div>`;
  },
};
