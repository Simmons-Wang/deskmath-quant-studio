import { $ } from "./dom.js";
import { createTimerBar } from "./timer.js";
import { CATALOG, rendererFor } from "./gameCatalog.js";
import { getRandomizer } from "../engine/randomizer.js";
import {
  dealRound,
  applyMarketEvent,
  quoteAround,
  takingPnl,
  simulateCounterparty,
  isResponsiveMove,
  round2,
} from "../engine/roundEngine.js";
import { createSession, applyPnl, takingResults, makingResults } from "../engine/scoring.js";

const rng = Math.random;

const DIFF_PRESETS = {
  easy: { cards: 3, rounds: 5, time: 0 },
  medium: { cards: 4, rounds: 8, time: 30 },
  hard: { cards: 6, rounds: 10, time: 15 },
};

export function initApp() {
  const el = collectElements();
  const state = {
    mode: "taking", // 'taking' | 'making'
    gameId: "cards",
    difficulty: "custom",
    numUnits: 4,
    numRounds: 6,
    timeLimit: 0,
    showBalance: true,
    marketEvents: false,

    round: 0,
    hand: [],
    trueValue: 0,
    estimate: 0,
    lastEventShock: 0,
    session: null,

    fvAtQuote: 0,
    currentQuote: { bid: 0, ask: 0 },
    orderAmt: 1,
    pendingFill: null,

    lastBid: null,
    lastAsk: null,
  };

  const ctx = { el, state, timerBar: createTimerBar(el.timerFill) };

  buildGamePicker(ctx);
  wireModeSwitch(ctx);
  wireSettings(ctx);
  wireTakingControls(ctx);
  wireMakingControls(ctx);
  wireResults(ctx);

  syncCardsSliderBounds(ctx);
}

// ---------------------------------------------------------------
// Element collection
// ---------------------------------------------------------------
function collectElements() {
  return {
    gamePicker: $("gamePicker"),
    modeSwitch: $("modeSwitch"),
    settingsScreen: $("settingsScreen"),
    gameScreen: $("gameScreen"),
    resultsScreen: $("resultsScreen"),
    settingsTitle: $("settingsTitle"),
    diffGrid: $("diffGrid"),
    unitsLabel: $("unitsLabel"),
    cardsSlider: $("cardsSlider"),
    roundsSlider: $("roundsSlider"),
    timeSlider: $("timeSlider"),
    cardsVal: $("cardsVal"),
    roundsVal: $("roundsVal"),
    timeVal: $("timeVal"),
    showBalance: $("showBalance"),
    marketEvents: $("marketEvents"),
    startBtn: $("startBtn"),

    gameEyebrow: $("gameEyebrow"),
    roundNum: $("roundNum"),
    roundTotal: $("roundTotal"),
    budgetBadge: $("budgetBadge"),
    budgetVal: $("budgetVal"),
    cardStrip: $("cardStrip"),
    timerFill: $("timerFill"),

    takingTrade: $("takingTrade"),
    handContext: $("handContext"),
    eventBanner: $("eventBanner"),
    quoteBid: $("quoteBid"),
    quoteAsk: $("quoteAsk"),
    amountRow: $("amountRow"),
    customAmt: $("customAmt"),
    buyBtn: $("buyBtn"),
    sellBtn: $("sellBtn"),
    skipBtn: $("skipBtn"),

    takingPnl: $("takingPnl"),
    pnlContext: $("pnlContext"),
    pnlInput: $("pnlInput"),
    pnlSubmit: $("pnlSubmit"),
    pnlFeedback: $("pnlFeedback"),

    makingQuote: $("makingQuote"),
    handContextMaking: $("handContextMaking"),
    eventBannerMaking: $("eventBannerMaking"),
    makingContext: $("makingContext"),
    bidInput: $("bidInput"),
    askInput: $("askInput"),
    submitQuoteBtn: $("submitQuoteBtn"),
    makingFeedback: $("makingFeedback"),

    resultsTitle: $("resultsTitle"),
    resultsSub: $("resultsSub"),
    statGrid: $("statGrid"),
    playAgainBtn: $("playAgainBtn"),
  };
}

// ---------------------------------------------------------------
// Game picker (Cards / Coin / Dice)
// ---------------------------------------------------------------
function buildGamePicker(ctx) {
  const { el } = ctx;
  el.gamePicker.innerHTML = "";
  CATALOG.forEach((entry, i) => {
    const btn = document.createElement("button");
    btn.textContent = entry.randomizer.label;
    btn.dataset.gameId = entry.randomizer.id;
    if (i === 0) btn.classList.add("active");
    el.gamePicker.appendChild(btn);
  });
  el.gamePicker.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-game-id]");
    if (!btn) return;
    if (el.gameScreen.classList.contains("hidden") === false) return; // no switching mid-round
    ctx.state.gameId = btn.dataset.gameId;
    [...el.gamePicker.children].forEach((b) => b.classList.toggle("active", b === btn));
    syncCardsSliderBounds(ctx);
  });
}

function syncCardsSliderBounds(ctx) {
  const { el, state } = ctx;
  const randomizer = getRandomizer(state.gameId);
  el.cardsSlider.min = randomizer.minUnits;
  el.cardsSlider.max = randomizer.maxUnits;
  if (+el.cardsSlider.value < randomizer.minUnits) el.cardsSlider.value = randomizer.minUnits;
  if (+el.cardsSlider.value > randomizer.maxUnits) el.cardsSlider.value = randomizer.maxUnits;
  el.unitsLabel.firstElementChild.textContent = `Number of ${randomizer.unitLabel}`;
  syncSliderLabels(el);
}

// ---------------------------------------------------------------
// Mode switch (Taking / Making)
// ---------------------------------------------------------------
function wireModeSwitch(ctx) {
  const { el, state } = ctx;
  el.modeSwitch.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-mode]");
    if (!btn) return;
    if (el.gameScreen.classList.contains("hidden") === false) return;
    state.mode = btn.dataset.mode;
    [...el.modeSwitch.children].forEach((b) => b.classList.toggle("active", b === btn));
    el.settingsTitle.textContent = state.mode === "taking" ? "Market Taking — Settings" : "Market Making — Settings";
  });
}

// ---------------------------------------------------------------
// Settings
// ---------------------------------------------------------------
function wireSettings(ctx) {
  const { el, state } = ctx;

  el.diffGrid.addEventListener("click", (e) => {
    const opt = e.target.closest(".diff-option");
    if (!opt) return;
    [...el.diffGrid.children].forEach((o) => o.classList.toggle("active", o === opt));
    state.difficulty = opt.dataset.diff;
    if (state.difficulty !== "custom") {
      const p = DIFF_PRESETS[state.difficulty];
      el.cardsSlider.value = clampToSlider(el.cardsSlider, p.cards);
      el.roundsSlider.value = p.rounds;
      el.timeSlider.value = p.time;
      syncSliderLabels(el);
    }
  });

  function markCustom() {
    state.difficulty = "custom";
    [...el.diffGrid.children].forEach((o) => o.classList.toggle("active", o.dataset.diff === "custom"));
  }

  [el.cardsSlider, el.roundsSlider, el.timeSlider].forEach((slider) => {
    slider.addEventListener("input", () => { syncSliderLabels(el); markCustom(); });
  });

  el.startBtn.addEventListener("click", () => startGame(ctx));
}

function clampToSlider(slider, value) {
  return Math.min(+slider.max, Math.max(+slider.min, value));
}

function syncSliderLabels(el) {
  el.cardsVal.textContent = el.cardsSlider.value;
  el.roundsVal.textContent = el.roundsSlider.value;
  const t = parseInt(el.timeSlider.value, 10);
  el.timeVal.textContent = t === 0 ? "No limit" : t + "s";
}

// ---------------------------------------------------------------
// Game lifecycle
// ---------------------------------------------------------------
function startGame(ctx) {
  const { el, state } = ctx;
  state.numUnits = parseInt(el.cardsSlider.value, 10);
  state.numRounds = parseInt(el.roundsSlider.value, 10);
  state.timeLimit = parseInt(el.timeSlider.value, 10);
  state.showBalance = el.showBalance.checked;
  state.marketEvents = el.marketEvents.checked;

  state.round = 0;
  state.session = createSession(500);
  state.orderAmt = 1;
  state.pendingFill = null;
  state.lastBid = null;
  state.lastAsk = null;

  el.settingsScreen.classList.add("hidden");
  el.resultsScreen.classList.add("hidden");
  el.gameScreen.classList.remove("hidden");

  el.roundTotal.textContent = state.numRounds;
  el.gameEyebrow.textContent = state.mode === "taking" ? "MARKET TAKING" : "MARKET MAKING";
  el.budgetBadge.classList.toggle("hidden", !state.showBalance);

  nextRound(ctx);
}

function nextRound(ctx) {
  const { el, state } = ctx;
  state.round++;
  if (state.round > state.numRounds) { endGame(ctx); return; }

  el.roundNum.textContent = state.round;
  updateBudgetBadge(ctx);

  dealAndRenderHand(ctx);

  if (state.mode === "taking") {
    setupTakingTrade(ctx);
  } else {
    setupMakingQuote(ctx);
  }
}

function endGame(ctx) {
  const { el } = ctx;
  el.gameScreen.classList.add("hidden");
  el.resultsScreen.classList.remove("hidden");
  renderResults(ctx);
}

function updateBudgetBadge(ctx) {
  const { el, state } = ctx;
  el.budgetVal.textContent = fmt(state.session.budget);
  el.budgetBadge.classList.toggle("pos", state.session.budget > state.session.startBudget);
  el.budgetBadge.classList.toggle("neg", state.session.budget < state.session.startBudget);
}

// ---------------------------------------------------------------
// Dealing + rendering the hand
// ---------------------------------------------------------------
function dealAndRenderHand(ctx) {
  const { state } = ctx;
  const randomizer = getRandomizer(state.gameId);
  const dealt = dealRound(randomizer, state.numUnits, rng);
  state.hand = dealt.hand;

  const shocked = applyMarketEvent(dealt.trueValue, {
    enabled: state.marketEvents,
    isFirstRound: state.round === 1,
    rng,
  });
  state.trueValue = shocked.trueValue;
  state.lastEventShock = shocked.shock;
  state.estimate = round2(dealt.estimate + shocked.shock);

  renderHand(ctx, randomizer);
}

function renderHand(ctx, randomizer) {
  const { el, state } = ctx;
  const renderer = rendererFor(state.gameId);
  el.cardStrip.innerHTML = "";
  state.hand.forEach((unit) => {
    const c = document.createElement("div");
    c.className = "card " + (unit.hidden ? "down" : "up flipping");
    c.innerHTML = unit.hidden ? renderer.backHTML() : renderer.faceHTML(unit);
    el.cardStrip.appendChild(c);
    if (!unit.hidden) setTimeout(() => c.classList.remove("flipping"), 500);
  });
}

// Flips every still-hidden unit face-up in both state and the DOM. Called
// after the player has acted (traded, or submitted a quote) so they can see
// exactly what the true value was — required for Taking mode, where the
// player must state an exact P&L that depends on the hidden units' values.
function revealHiddenCards(ctx) {
  const { el, state } = ctx;
  const renderer = rendererFor(state.gameId);
  const cardEls = [...el.cardStrip.children];
  state.hand.forEach((unit, i) => {
    if (!unit.hidden) return;
    unit.hidden = false;
    const c = cardEls[i];
    if (!c) return;
    c.classList.remove("down");
    c.classList.add("up", "flipping");
    c.innerHTML = renderer.faceHTML(unit);
    setTimeout(() => c.classList.remove("flipping"), 500);
  });
}

function handContextText(state, randomizer) {
  const hiddenCount = state.hand.filter((u) => u.hidden).length;
  const revealedCount = state.numUnits - hiddenCount;
  const revealedSum = state.hand.filter((u) => !u.hidden).reduce((s, u) => s + u.value, 0);
  return `${revealedCount} revealed (sum ${revealedSum}), ${hiddenCount} hidden `
    + `(unknown — ${hiddenCount}× EV≈${randomizer.evPerUnit} each).`;
}

function showEventBanner(bannerEl, state) {
  if (state.marketEvents && state.lastEventShock) {
    const dir = state.lastEventShock > 0 ? "up" : "down";
    bannerEl.textContent = `⚡ Market event: fair value jumped ${dir} ${fmt(Math.abs(state.lastEventShock))}.`;
    bannerEl.classList.remove("hidden");
  } else {
    bannerEl.classList.add("hidden");
  }
}

// ---------------------------------------------------------------
// MARKET TAKING MODE
// ---------------------------------------------------------------
function setupTakingTrade(ctx) {
  const { el, state, timerBar } = ctx;
  el.takingTrade.classList.remove("hidden");
  el.takingPnl.classList.add("hidden");

  const randomizer = getRandomizer(state.gameId);
  state.currentQuote = quoteAround(state.trueValue, rng);
  state.fvAtQuote = state.trueValue;

  el.handContext.textContent = handContextText(state, randomizer);
  el.quoteBid.textContent = fmt(state.currentQuote.bid);
  el.quoteAsk.textContent = fmt(state.currentQuote.ask);
  showEventBanner(el.eventBanner, state);

  state.orderAmt = 1;
  [...el.amountRow.querySelectorAll(".amount-pill[data-amt]")].forEach((p) =>
    p.classList.toggle("active", p.dataset.amt === "1")
  );
  el.customAmt.value = "";

  timerBar.start(state.timeLimit, () => tradeAction(ctx, "skip"));
}

function wireTakingControls(ctx) {
  const { el, state } = ctx;

  el.amountRow.addEventListener("click", (e) => {
    const pill = e.target.closest(".amount-pill[data-amt]");
    if (!pill) return;
    state.orderAmt = parseInt(pill.dataset.amt, 10);
    [...el.amountRow.querySelectorAll(".amount-pill[data-amt]")].forEach((p) => p.classList.toggle("active", p === pill));
    el.customAmt.value = "";
  });
  el.customAmt.addEventListener("input", () => {
    const v = parseInt(el.customAmt.value, 10);
    if (v > 0) {
      state.orderAmt = v;
      [...el.amountRow.querySelectorAll(".amount-pill[data-amt]")].forEach((p) => p.classList.remove("active"));
    }
  });

  el.buyBtn.addEventListener("click", () => tradeAction(ctx, "buy"));
  el.sellBtn.addEventListener("click", () => tradeAction(ctx, "sell"));
  el.skipBtn.addEventListener("click", () => tradeAction(ctx, "skip"));

  el.pnlSubmit.addEventListener("click", () => submitPnl(ctx));
  el.pnlInput.addEventListener("keydown", (e) => { if (e.key === "Enter") submitPnl(ctx); });
}

function tradeAction(ctx, side) {
  const { state, timerBar } = ctx;
  timerBar.clear();
  if (side === "skip") {
    state.session.history.push({ round: state.round, side: "skip", amt: 0, price: null, pnlCorrect: true, pnlGiven: 0, pnlActual: 0 });
    afterTakingStep(ctx);
    return;
  }
  const amt = state.orderAmt;
  const price = side === "buy" ? state.currentQuote.ask : state.currentQuote.bid;
  recordFill(ctx, side, amt, price);
}

function recordFill(ctx, side, amt, price) {
  const { el, state, timerBar } = ctx;
  state.pendingFill = { side, amt, price, fvAtFill: state.fvAtQuote };
  revealHiddenCards(ctx);
  el.takingTrade.classList.add("hidden");
  el.takingPnl.classList.remove("hidden");
  el.pnlContext.textContent = `You ${side === "buy" ? "bought" : "sold"} ${amt} unit${amt === 1 ? "" : "s"} `
    + `at ${fmt(price)}. Revealed true value: ${fmt(state.fvAtQuote)}.`;
  el.pnlInput.value = "";
  el.pnlFeedback.textContent = "";
  el.pnlFeedback.className = "fill-log";
  el.pnlInput.focus();

  timerBar.start(state.timeLimit, () => finishPnlStep(ctx, null));
}

function submitPnl(ctx) {
  const { el } = ctx;
  const given = parseFloat(el.pnlInput.value);
  if (isNaN(given)) { el.pnlInput.focus(); return; }
  finishPnlStep(ctx, given);
}

function finishPnlStep(ctx, given) {
  const { el, state, timerBar } = ctx;
  timerBar.clear();
  const f = state.pendingFill;
  const actual = f ? takingPnl(f) : 0;
  const correct = given != null && Math.abs(given - actual) < 0.01;

  applyPnl(state.session, actual);

  state.session.history.push({
    round: state.round, side: f ? f.side : "skip", amt: f ? f.amt : 0,
    price: f ? f.price : null, pnlGiven: given, pnlActual: actual, pnlCorrect: correct,
    timedOut: given == null,
  });

  el.pnlFeedback.className = "fill-log " + (correct ? "pos" : "neg");
  el.pnlFeedback.textContent = correct ? "Correct!" : `Actual P&L was ${fmt(actual)}.`;

  state.pendingFill = null;
  setTimeout(() => afterTakingStep(ctx), correct ? 500 : 1400);
}

function afterTakingStep(ctx) {
  updateBudgetBadge(ctx);
  nextRound(ctx);
}

// ---------------------------------------------------------------
// MARKET MAKING MODE
// ---------------------------------------------------------------
function setupMakingQuote(ctx) {
  const { el, state, timerBar } = ctx;
  el.makingQuote.classList.remove("hidden");
  const randomizer = getRandomizer(state.gameId);
  const spreadHint = state.round === 1
    ? "Set your two-way market for this instrument."
    : `Position: ${state.session.position >= 0 ? "+" : ""}${state.session.position} units.`;
  el.makingContext.textContent = spreadHint;
  el.handContextMaking.textContent = handContextText(state, randomizer);
  showEventBanner(el.eventBannerMaking, state);
  el.bidInput.value = "";
  el.askInput.value = "";
  el.makingFeedback.textContent = "";
  el.makingFeedback.className = "fill-log";
  el.bidInput.focus();

  timerBar.start(state.timeLimit, () => skipMakingRound(ctx));
}

function skipMakingRound(ctx) {
  const { el, state } = ctx;
  revealHiddenCards(ctx);
  state.session.history.push({ round: state.round, bid: null, ask: null, fillSide: "none", pnl: 0, timedOut: true });
  el.makingFeedback.className = "fill-log neg";
  el.makingFeedback.textContent = "Time's up — no quote submitted.";
  setTimeout(() => {
    updateBudgetBadge(ctx);
    nextRound(ctx);
  }, 900);
}

function wireMakingControls(ctx) {
  const { el } = ctx;
  el.submitQuoteBtn.addEventListener("click", () => submitQuote(ctx));
  el.askInput.addEventListener("keydown", (e) => { if (e.key === "Enter") submitQuote(ctx); });
  el.bidInput.addEventListener("keydown", (e) => { if (e.key === "Enter") el.askInput.focus(); });
}

function submitQuote(ctx) {
  const { el, state, timerBar } = ctx;
  timerBar.clear();
  const bid = parseFloat(el.bidInput.value);
  const ask = parseFloat(el.askInput.value);

  if (isNaN(bid) || isNaN(ask) || bid >= ask) {
    el.makingFeedback.className = "fill-log neg";
    el.makingFeedback.textContent = "Bid must be less than ask.";
    return;
  }

  revealHiddenCards(ctx);
  const fv = state.trueValue;
  const spread = ask - bid;
  state.session.spreadSum += spread;

  const lastRecord = state.session.history[state.session.history.length - 1];
  if (state.lastBid !== null) {
    state.session.responsiveChecks++;
    const responsive = isResponsiveMove({
      prevBid: state.lastBid, prevAsk: state.lastAsk, bid, ask,
      lastFillSide: lastRecord ? lastRecord.fillSide : "none",
    });
    if (responsive) state.session.responsiveHits++;
  }
  state.lastBid = bid;
  state.lastAsk = ask;

  const { fillSide, amt, pnl } = simulateCounterparty({ bid, ask, fv, rng });
  if (fillSide === "hit_bid") state.session.position += amt;
  if (fillSide === "lifted_ask") state.session.position -= amt;
  if (fillSide !== "none") state.session.fills++;

  applyPnl(state.session, pnl);
  state.session.history.push({ round: state.round, bid, ask, fv, fillSide, pnl, spread, timedOut: false });

  let logMsg = "No trade this round — quote held.";
  if (fillSide === "hit_bid") logMsg = `Filled: counterparty sold ${amt} @ ${fmt(bid)} (your bid).`;
  if (fillSide === "lifted_ask") logMsg = `Filled: counterparty bought ${amt} @ ${fmt(ask)} (your ask).`;

  el.makingFeedback.className = "fill-log " + (pnl > 0 ? "pos" : pnl < 0 ? "neg" : "");
  el.makingFeedback.textContent = logMsg + (fillSide !== "none" ? ` P&L: ${fmt(pnl)}` : "");

  setTimeout(() => {
    updateBudgetBadge(ctx);
    nextRound(ctx);
  }, fillSide !== "none" ? 900 : 500);
}

// ---------------------------------------------------------------
// Results
// ---------------------------------------------------------------
function wireResults(ctx) {
  const { el } = ctx;
  el.playAgainBtn.addEventListener("click", () => {
    el.resultsScreen.classList.add("hidden");
    el.settingsScreen.classList.remove("hidden");
  });
}

function renderResults(ctx) {
  const { el, state } = ctx;
  const randomizer = getRandomizer(state.gameId);
  el.resultsTitle.textContent = state.mode === "taking" ? "Market Taking — Complete" : "Market Making — Complete";
  el.resultsSub.textContent = `${state.numRounds} rounds · ${randomizer.label}, ${state.numUnits}/hand, fresh deal each round`;

  el.statGrid.innerHTML = "";

  function stat(num, label, cls) {
    const box = document.createElement("div");
    box.className = "stat-box";
    box.innerHTML = `<div class="num mono ${cls || ""}">${num}</div><div class="lbl">${label}</div>`;
    el.statGrid.appendChild(box);
  }

  if (state.mode === "taking") {
    const r = takingResults(state.session);
    stat(fmt(r.netPnl), "Net P&L", r.netPnl > 0 ? "pos" : r.netPnl < 0 ? "neg" : "");
    stat(r.accuracyPct + "%", "P&L Accuracy");
    stat(r.trades, "Trades Made");
  } else {
    const r = makingResults(state.session);
    stat(fmt(r.netPnl), "Net P&L", r.netPnl > 0 ? "pos" : r.netPnl < 0 ? "neg" : "");
    stat(r.fills, "Fills");
    stat(fmt(r.avgSpread), "Avg Spread");
    stat(r.responsivenessPct + "%", "Responsiveness");
  }
}

// ---------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------
function fmt(n) {
  if (n === null || n === undefined || isNaN(n)) return "--";
  const r = Math.round(n * 100) / 100;
  return (r >= 0 ? "" : "-") + Math.abs(r).toFixed(Math.abs(r % 1) < 0.001 ? 0 : 2);
}
