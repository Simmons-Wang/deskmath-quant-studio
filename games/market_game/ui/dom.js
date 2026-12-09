export const $ = (id) => document.getElementById(id);

export function setPos(el, isPos, isNeg) {
  el.classList.toggle("pos", isPos);
  el.classList.toggle("neg", isNeg);
}
