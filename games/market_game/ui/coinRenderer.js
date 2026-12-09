// Renders a coin.js Unit ({ face: "H"|"T", hidden }) as a coin face showing
// H or T large and centered, plus the numeric value (1 or 0) as a caption.

export const coinRenderer = {
  faceHTML(unit) {
    return `
      <div class="face black">
        <span class="corner tl"><span class="rank">${unit.face}</span></span>
        <span class="center-pip text">${unit.face}</span>
        <span class="corner br"><span class="rank">${unit.face}</span></span>
      </div>`;
  },
  backHTML() {
    return `<div class="face"><span class="glyph"></span></div>`;
  },
};
