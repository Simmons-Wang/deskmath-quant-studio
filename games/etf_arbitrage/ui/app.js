import { $ } from "./dom.js";
import { resolveDifficulty } from "../engine/difficulty.js";
import { createBasket } from "../engine/basket.js";
import { createSession } from "../engine/session.js";
import { renderSettingsScreen, wireSettingsScreen } from "./screens/settings.js";
import { wireRoundScreen, beginRound } from "./screens/round.js";
import { renderSummaryScreen } from "./screens/summary.js";

export function initApp() {
  const domEl = collectElements();
  const state = {
    difficultyKey: "custom",
    customMarketEvents: false,
    difficulty: null,
    basket: null,
    prevStocks: null,
    session: null,
    roundNum: 0,
    currentRound: null,
    aiDecisions: [],
    aiRevealed: [],
    aiTimeouts: [],
    playerAction: null,
    lastResults: null,
    timerHandle: null,
    prevRoundForDisplay: null,
  };

  const ctx = { el: domEl, domEl, state };
  ctx.startGame = () => startGame(ctx);
  ctx.startNextRound = () => startNextRound(ctx);
  ctx.quitToSettings = () => quitToSettings(ctx);

  wireSettingsScreen(ctx);
  wireRoundScreen(ctx);
  wireSummaryScreen(ctx);
  renderSettingsScreen(ctx);
}

function wireSummaryScreen(ctx) {
  const { domEl } = ctx;
  domEl.playAgainBtn.addEventListener("click", () => startGame(ctx));
  domEl.changeSettingsBtn.addEventListener("click", () => renderSettingsScreen(ctx));
}

function collectElements() {
  return {
    settingsScreen: $("settingsScreen"),
    roundScreen: $("roundScreen"),
    summaryScreen: $("summaryScreen"),
    countdownScreen: $("countdownScreen"),

    diffGrid: $("diffGrid"),
    customControls: $("customControls"),
    roundsSlider: $("roundsSlider"),
    roundsVal: $("roundsVal"),
    timeSlider: $("timeSlider"),
    timeVal: $("timeVal"),
    marketEventsToggle: $("marketEventsToggle"),
    startBtn: $("startBtn"),

    statsSessions: $("statsSessions"),
    statsBest: $("statsBest"),
    statsLatest: $("statsLatest"),
    statsChart: $("statsChart"),

    roundNum: $("roundNum"),
    roundTotal: $("roundTotal"),
    pnlReadout: $("pnlReadout"),
    quitBtn: $("quitBtn"),
    timerFill: $("timerFill"),
    eventBanner: $("eventBanner"),
    roundStatusLine: $("roundStatusLine"),
    basketBody: $("basketBody"),
    navPill: $("navPill"),
    quoteBid: $("quoteBid"),
    quoteAsk: $("quoteAsk"),
    unitsSlider: $("unitsSlider"),
    unitsVal: $("unitsVal"),
    buyBtn: $("buyBtn"),
    sellBtn: $("sellBtn"),
    skipBtn: $("skipBtn"),
    tradeControls: $("tradeControls"),
    resultPanel: $("resultPanel"),
    opponentList: $("opponentList"),
    nextBtn: $("nextBtn"),

    countdownRoundInfo: $("countdownRoundInfo"),

    summaryPnl: $("summaryPnl"),
    summarySub: $("summarySub"),
    statCorrect: $("statCorrect"),
    statSpeed: $("statSpeed"),
    statSkipped: $("statSkipped"),
    statPlace: $("statPlace"),
    rankingsList: $("rankingsList"),
    roundBreakdown: $("roundBreakdown"),
    playAgainBtn: $("playAgainBtn"),
    changeSettingsBtn: $("changeSettingsBtn"),
  };
}

function startGame(ctx) {
  const { state, domEl } = ctx;
  state.difficulty = resolveDifficulty(state.difficultyKey, {
    rounds: parseInt(domEl.roundsSlider.value, 10),
    timePerRound: parseInt(domEl.timeSlider.value, 10),
    marketEvents: domEl.marketEventsToggle.checked,
  });

  state.basket = createBasket(Math.random, null, state.difficulty.numStocks);
  state.prevStocks = state.basket.stocks;
  state.session = createSession(state.difficulty);
  state.roundNum = 0;

  showCountdown(ctx, () => beginRound(ctx));
}

function startNextRound(ctx) {
  const { state } = ctx;
  if (state.roundNum >= state.difficulty.rounds) {
    renderSummaryScreen(ctx);
    return;
  }
  showCountdown(ctx, () => beginRound(ctx));
}

function showCountdown(ctx, onDone) {
  const { domEl, state } = ctx;
  domEl.settingsScreen.classList.add("hidden");
  domEl.roundScreen.classList.add("hidden");
  domEl.summaryScreen.classList.add("hidden");
  domEl.countdownScreen.classList.remove("hidden");
  domEl.countdownRoundInfo.textContent =
    `Round ${state.roundNum + 1} of ${state.difficulty.rounds} · ${state.difficulty.timePerRound}s per round`;
  setTimeout(onDone, 900);
}

function quitToSettings(ctx) {
  const { domEl, state } = ctx;
  if (state.timerHandle) { clearInterval(state.timerHandle); state.timerHandle = null; }
  state.aiTimeouts.forEach(clearTimeout);
  domEl.roundScreen.classList.add("hidden");
  domEl.summaryScreen.classList.add("hidden");
  renderSettingsScreen(ctx);
}
