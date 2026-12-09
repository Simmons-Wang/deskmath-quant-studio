import { $, fmtMoney, pnlClass } from "../dom.js";
import { getSummary } from "../stats.js";

const DIFF_META = {
  easy: { rounds: 6, time: 40 },
  medium: { rounds: 6, time: 30 },
  hard: { rounds: 8, time: 19 },
};

export function renderSettingsScreen(ctx) {
  const { el } = ctx;
  el.settingsScreen.classList.remove("hidden");
  el.roundScreen.classList.add("hidden");
  el.summaryScreen.classList.add("hidden");
  el.countdownScreen.classList.add("hidden");

  syncCustomVisibility(ctx);
  renderStats(ctx);
}

export function wireSettingsScreen(ctx) {
  const { el, state } = ctx;

  el.diffGrid.addEventListener("click", (e) => {
    const opt = e.target.closest(".diff-option");
    if (!opt) return;
    [...el.diffGrid.children].forEach((o) => o.classList.toggle("active", o === opt));
    state.difficultyKey = opt.dataset.diff;
    syncCustomVisibility(ctx);
  });

  [el.roundsSlider, el.timeSlider].forEach((slider) => {
    slider.addEventListener("input", () => syncSliderLabels(ctx));
  });

  el.marketEventsToggle.addEventListener("change", () => {
    state.customMarketEvents = el.marketEventsToggle.checked;
  });

  el.startBtn.addEventListener("click", () => ctx.startGame());
}

function syncCustomVisibility(ctx) {
  const { el, state } = ctx;
  const isCustom = state.difficultyKey === "custom";
  el.customControls.classList.toggle("hidden", !isCustom);
  syncSliderLabels(ctx);
}

function syncSliderLabels(ctx) {
  const { el } = ctx;
  el.roundsVal.textContent = el.roundsSlider.value;
  el.timeVal.textContent = el.timeSlider.value + "s";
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
    el.statsChart.innerHTML = `<div class="empty-state">Play a session to see your stats here.</div>`;
    return;
  }

  el.statsSessions.textContent = summary.sessions;
  el.statsBest.textContent = fmtMoney(summary.best, { sign: true });
  el.statsBest.className = "num " + pnlClass(summary.best);
  el.statsLatest.textContent = fmtMoney(summary.latest, { sign: true });
  el.statsLatest.className = "num " + pnlClass(summary.latest);
  el.statsChart.innerHTML = "";
}
