import { $ } from "./dom.js";
import { resolveDifficulty } from "../engine/difficulty.js";
import { createSession } from "../engine/session.js";
import { renderSettingsScreen, wireSettingsScreen } from "./screens/settings.js";
import { wireRoundScreen, beginRound } from "./screens/round.js";
import { renderSummaryScreen } from "./screens/summary.js";

export function initApp() {
  const domEl = collectElements();
  const state = {
    difficultyKey: "custom",
    marketMakingMode: "rotational",
    difficulty: null,
    session: null,
    roundIndex: 0,
    dealt: null,
    makerId: null,
    roundQuote: null,
    quoteSubmitted: false,
    humanTradeAction: null,
    orderAmt: 1,
    openOutcrySubmissions: [],
    pendingTraders: [],
    traderResults: {},
    lastResult: null,
    pendingSelfReport: null,
    timerHandle: null,
    aiTimeouts: [],
    phaseStartTime: 0,
    gameOver: false,
  };

  const ctx = { el: domEl, domEl, state };
  ctx.startGame = () => startGame(ctx);
  ctx.startNextRound = () => startNextRound(ctx);

  wireSettingsScreen(ctx);
  wireRoundScreen(ctx);
  wireSummaryScreen(ctx);
  renderSettingsScreen(ctx);
}

function collectElements() {
  return {
    settingsScreen: $("settingsScreen"),
    roundScreen: $("roundScreen"),
    summaryScreen: $("summaryScreen"),
    countdownScreen: $("countdownScreen"),

    diffGrid: $("diffGrid"),
    sliderControls: $("sliderControls"),
    marketMakingModeSelect: $("marketMakingModeSelect"),
    numCardsSlider: $("numCardsSlider"),
    numCardsVal: $("numCardsVal"),
    numRoundsSlider: $("numRoundsSlider"),
    numRoundsVal: $("numRoundsVal"),
    timeToAnswerSlider: $("timeToAnswerSlider"),
    timeToAnswerVal: $("timeToAnswerVal"),
    minSpreadSlider: $("minSpreadSlider"),
    minSpreadVal: $("minSpreadVal"),
    maxSpreadSlider: $("maxSpreadSlider"),
    maxSpreadVal: $("maxSpreadVal"),
    showBalanceToggle: $("showBalanceToggle"),
    marketEventsToggle: $("marketEventsToggle"),
    startBtn: $("startBtn"),

    statsSessions: $("statsSessions"),
    statsBest: $("statsBest"),
    statsLatest: $("statsLatest"),

    roundLabel: $("roundLabel"),
    playerRow: $("playerRow"),
    cardRow: $("cardRow"),
    statusBar: $("statusBar"),

    eventModalOverlay: $("eventModalOverlay"),
    eventModalText: $("eventModalText"),
    eventModalStart: $("eventModalStart"),

    quotingControls: $("quotingControls"),
    bidInput: $("bidInput"),
    askInput: $("askInput"),
    spreadHint: $("spreadHint"),
    submitQuoteBtn: $("submitQuoteBtn"),

    tradingControls: $("tradingControls"),
    amountRow: $("amountRow"),
    customAmt: $("customAmt"),
    buyBtn: $("buyBtn"),
    sellBtn: $("sellBtn"),
    skipBtn: $("skipBtn"),
    orderError: $("orderError"),

    resolutionPanel: $("resolutionPanel"),
    makerResolution: $("makerResolution"),
    mrQuote: $("mrQuote"),
    mrTrueValue: $("mrTrueValue"),
    mrDistBid: $("mrDistBid"),
    mrDistAsk: $("mrDistAsk"),
    mrWithin: $("mrWithin"),
    mrPnl: $("mrPnl"),
    mrTrades: $("mrTrades"),
    outcomeBanner: $("outcomeBanner"),
    outcomeBadge: $("outcomeBadge"),
    outcomeTitle: $("outcomeTitle"),
    outcomeBody: $("outcomeBody"),

    selfReportPanel: $("selfReportPanel"),
    selfReportContext: $("selfReportContext"),
    selfReportRow: $("selfReportRow"),
    selfReportInput: $("selfReportInput"),
    selfReportSubmit: $("selfReportSubmit"),
    selfReportFeedback: $("selfReportFeedback"),

    continueBtn: $("continueBtn"),

    timerFill: $("timerFill"),
    budgetVal: $("budgetVal"),

    summaryPnl: $("summaryPnl"),
    summarySub: $("summarySub"),
    statFinalScore: $("statFinalScore"),
    statStartingBudget: $("statStartingBudget"),
    statRounds: $("statRounds"),
    statPlace: $("statPlace"),
    summarySentences: $("summarySentences"),
    rankingsList: $("rankingsList"),
    roundBreakdown: $("roundBreakdown"),
    playAgainBtn: $("playAgainBtn"),
    changeSettingsBtn: $("changeSettingsBtn"),
  };
}

function wireSummaryScreen(ctx) {
  const { domEl } = ctx;
  domEl.playAgainBtn.addEventListener("click", () => startGame(ctx));
  domEl.changeSettingsBtn.addEventListener("click", () => renderSettingsScreen(ctx));
}

function startGame(ctx) {
  const { state, domEl } = ctx;
  state.difficulty = resolveDifficulty(state.difficultyKey, {
    numCards: parseInt(domEl.numCardsSlider.value, 10),
    rounds: parseInt(domEl.numRoundsSlider.value, 10),
    timeToAnswer: parseInt(domEl.timeToAnswerSlider.value, 10),
    minSpread: parseInt(domEl.minSpreadSlider.value, 10),
    maxSpread: parseInt(domEl.maxSpreadSlider.value, 10),
    showBalance: domEl.showBalanceToggle.checked,
    marketEvents: domEl.marketEventsToggle.checked,
    marketMakingMode: domEl.marketMakingModeSelect.value,
  });

  state.session = createSession(state.difficulty);
  state.roundIndex = 0;
  state.gameOver = false;

  showCountdown(ctx, () => beginRound(ctx));
}

function startNextRound(ctx) {
  const { state } = ctx;
  if (state.roundIndex >= state.difficulty.rounds) {
    state.gameOver = true;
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
  $("countdownRoundInfo").textContent =
    `Round ${state.roundIndex + 1} of ${state.difficulty.rounds} · ${state.difficulty.timeToAnswer}s to answer`;
  setTimeout(onDone, 800);
}
