import { fmtMoney, pnlClass } from "../dom.js";
import { getSummary } from "../stats.js";
import { DIFFICULTIES } from "../../engine/difficulty.js";

export function renderSettingsScreen(ctx) {
  const { el } = ctx;
  el.settingsScreen.classList.remove("hidden");
  el.roundScreen.classList.add("hidden");
  el.summaryScreen.classList.add("hidden");
  el.countdownScreen.classList.add("hidden");

  syncDifficultyVisibility(ctx);
  renderStats(ctx);
}

export function wireSettingsScreen(ctx) {
  const { el, state } = ctx;

  el.diffGrid.addEventListener("click", (e) => {
    const opt = e.target.closest(".diff-option");
    if (!opt) return;
    [...el.diffGrid.children].forEach((o) => o.classList.toggle("active", o === opt));
    state.difficultyKey = opt.dataset.diff;
    if (state.difficultyKey !== "custom") applyPresetToSliders(ctx, DIFFICULTIES[state.difficultyKey]);
    syncDifficultyVisibility(ctx);
  });

  [el.numCardsSlider, el.numRoundsSlider, el.timeToAnswerSlider, el.minSpreadSlider, el.maxSpreadSlider].forEach((slider) => {
    slider.addEventListener("input", () => syncSliderLabels(ctx));
  });

  el.marketMakingModeSelect.addEventListener("change", () => {
    state.marketMakingMode = el.marketMakingModeSelect.value;
  });

  el.startBtn.addEventListener("click", () => ctx.startGame());
}

function applyPresetToSliders(ctx, preset) {
  const { el } = ctx;
  el.numCardsSlider.value = preset.numCards;
  el.numRoundsSlider.value = preset.rounds;
  el.timeToAnswerSlider.value = preset.timeToAnswer;
  el.minSpreadSlider.value = preset.minSpread;
  el.maxSpreadSlider.value = preset.maxSpread;
  el.showBalanceToggle.checked = preset.showBalance;
  el.marketEventsToggle.checked = preset.marketEvents;
  syncSliderLabels(ctx);
}

function syncDifficultyVisibility(ctx) {
  const { el, state } = ctx;
  const isCustom = state.difficultyKey === "custom";
  el.sliderControls.classList.toggle("locked", !isCustom);
  [el.numCardsSlider, el.numRoundsSlider, el.timeToAnswerSlider, el.minSpreadSlider, el.maxSpreadSlider,
   el.showBalanceToggle, el.marketEventsToggle].forEach((input) => { input.disabled = !isCustom; });
  syncSliderLabels(ctx);
}

function syncSliderLabels(ctx) {
  const { el } = ctx;
  el.numCardsVal.textContent = el.numCardsSlider.value;
  el.numRoundsVal.textContent = el.numRoundsSlider.value;
  el.timeToAnswerVal.textContent = el.timeToAnswerSlider.value + "s";
  el.minSpreadVal.textContent = el.minSpreadSlider.value;
  el.maxSpreadVal.textContent = el.maxSpreadSlider.value;
  // keep max spread from dropping below min spread as sliders move
  if (+el.maxSpreadSlider.value < +el.minSpreadSlider.value) {
    el.maxSpreadSlider.value = el.minSpreadSlider.value;
    el.maxSpreadVal.textContent = el.maxSpreadSlider.value;
  }
}

function renderStats(ctx) {
  const { el } = ctx;
  const summary = getSummary();

  if (summary.sessions === 0) {
    el.statsSessions.textContent = "0";
    el.statsBest.textContent = "--";
    el.statsBest.className = "num";
    el.statsLatest.textContent = "--";
    el.statsLatest.className = "num";
    return;
  }

  el.statsSessions.textContent = summary.sessions;
  el.statsBest.textContent = fmtMoney(summary.best, { sign: true });
  el.statsBest.className = "num " + pnlClass(summary.best);
  el.statsLatest.textContent = fmtMoney(summary.latest, { sign: true });
  el.statsLatest.className = "num " + pnlClass(summary.latest);
}
