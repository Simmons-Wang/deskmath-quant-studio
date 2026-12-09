import { fmtPts, pnlClass } from "../dom.js";
import { dealRound, resolveRound, rotationalMaker, PLAYER_IDS } from "../../engine/roundEngine.js";
import { isValidQuote, isOrderValid, round2 } from "../../engine/scoring.js";
import { botQuote, botTradeDecision, botReactionTime } from "../../engine/bots.js";
import { resolveOpenOutcryWinner } from "../../engine/openOutcry.js";
import { recordRound, isHuman, playerName, HUMAN_ID } from "../../engine/session.js";
import { eventLabel } from "../../engine/marketEvents.js";
import { cardRenderer } from "../cardRenderer.js";

const rng = Math.random;

export function wireRoundScreen(ctx) {
  const { domEl } = ctx;

  domEl.bidInput.addEventListener("input", () => updateSpreadHint(ctx));
  domEl.askInput.addEventListener("input", () => updateSpreadHint(ctx));
  domEl.submitQuoteBtn.addEventListener("click", () => submitHumanQuote(ctx));

  domEl.amountRow.addEventListener("click", (e) => {
    const pill = e.target.closest(".amount-pill[data-amt]");
    if (!pill) return;
    ctx.state.orderAmt = parseInt(pill.dataset.amt, 10);
    [...domEl.amountRow.querySelectorAll(".amount-pill[data-amt]")].forEach((p) => p.classList.toggle("active", p === pill));
    domEl.customAmt.value = "";
  });
  domEl.customAmt.addEventListener("input", () => {
    const v = parseInt(domEl.customAmt.value, 10);
    if (v > 0) {
      ctx.state.orderAmt = v;
      [...domEl.amountRow.querySelectorAll(".amount-pill[data-amt]")].forEach((p) => p.classList.remove("active"));
    }
  });

  domEl.buyBtn.addEventListener("click", () => humanTradeAction(ctx, "buy"));
  domEl.sellBtn.addEventListener("click", () => humanTradeAction(ctx, "sell"));
  domEl.skipBtn.addEventListener("click", () => humanTradeAction(ctx, "skip"));

  domEl.selfReportSubmit.addEventListener("click", () => submitSelfReport(ctx));
  domEl.continueBtn.addEventListener("click", () => ctx.startNextRound());
  domEl.eventModalStart.addEventListener("click", () => {
    domEl.eventModalOverlay.classList.add("hidden");
    proceedAfterEventModal(ctx);
  });
}

// ---------------------------------------------------------------
// Round setup
// ---------------------------------------------------------------
export function beginRound(ctx) {
  const { state, domEl } = ctx;
  state.roundIndex++;
  state.dealt = dealRound(state.difficulty, rng);
  state.quoteSubmitted = false;
  state.humanTradeAction = null;
  state.aiTimeouts = [];
  state.pendingSelfReport = null;

  domEl.roundScreen.classList.remove("hidden");
  domEl.summaryScreen.classList.add("hidden");
  domEl.countdownScreen.classList.add("hidden");

  if (state.dealt.event) {
    showEventModal(ctx);
  } else {
    proceedAfterEventModal(ctx);
  }
}

function showEventModal(ctx) {
  const { domEl, state } = ctx;
  domEl.eventModalOverlay.classList.remove("hidden");
  domEl.eventModalText.textContent = eventLabel(state.dealt.event);
}

function proceedAfterEventModal(ctx) {
  const { state } = ctx;
  if (state.difficulty.marketMakingMode === "rotational") {
    state.makerId = rotationalMaker(state.roundIndex - 1);
    startQuotingPhase(ctx);
  } else {
    startOpenOutcryRace(ctx);
  }
}

// ---------------------------------------------------------------
// Determining the maker
// ---------------------------------------------------------------
function startOpenOutcryRace(ctx) {
  const { state, domEl } = ctx;
  state.phaseStartTime = performance.now();
  renderRoundHeader(ctx);
  renderCards(ctx);
  domEl.statusBar.textContent = "Open Outcry: submit your bid and ask before a bot does.";
  domEl.quotingControls.classList.remove("hidden");
  domEl.tradingControls.classList.add("hidden");
  domEl.resolutionPanel.classList.add("hidden");
  domEl.bidInput.value = "";
  domEl.askInput.value = "";
  updateSpreadHint(ctx);

  const submissions = [];
  const botIds = PLAYER_IDS.filter((id) => !isHuman(id));
  botIds.forEach((id) => {
    const t = botReactionTime(rng, state.difficulty.timeToAnswer);
    const quote = botQuote({
      cards: state.dealt.cards, expectedCardVal: state.dealt.expectedCardVal,
      minSpread: state.difficulty.minSpread, maxSpread: state.difficulty.maxSpread, rng,
    });
    submissions.push({ id, timeSeconds: t, valid: true, quote });
  });
  state.openOutcrySubmissions = submissions;

  startTimer(ctx, () => finalizeOpenOutcry(ctx));
}

function submitHumanQuote(ctx) {
  const { state, domEl } = ctx;
  if (state.quoteSubmitted) return;
  const bid = parseFloat(domEl.bidInput.value);
  const ask = parseFloat(domEl.askInput.value);
  if (!isValidQuote({ bid, ask, minSpread: state.difficulty.minSpread, maxSpread: state.difficulty.maxSpread })) return;

  state.quoteSubmitted = true;
  const decideSeconds = round2((performance.now() - state.phaseStartTime) / 1000);

  if (state.difficulty.marketMakingMode === "rotational") {
    clearTimer(ctx);
    state.roundQuote = { bid, ask };
    startTradingPhase(ctx);
  } else {
    // All bot submission times are already known (computed up front in
    // startOpenOutcryRace), so once the human's own time is in, the race
    // has a determinable winner immediately — no need to wait out the clock.
    state.openOutcrySubmissions.push({ id: HUMAN_ID, timeSeconds: decideSeconds, valid: true, quote: { bid, ask } });
    domEl.submitQuoteBtn.disabled = true;
    domEl.statusBar.textContent = "Quote submitted — waiting to see who was first…";
    finalizeOpenOutcry(ctx);
  }
}

function finalizeOpenOutcry(ctx) {
  const { state } = ctx;
  clearTimer(ctx);
  const winnerId = resolveOpenOutcryWinner(state.openOutcrySubmissions, state.difficulty.timeToAnswer);

  if (!winnerId) {
    // Nobody landed a valid quote in time — forfeit the round with no trades.
    finishRoundWithNoMaker(ctx);
    return;
  }
  state.makerId = winnerId;
  const winnerSubmission = state.openOutcrySubmissions.find((s) => s.id === winnerId);
  state.roundQuote = winnerSubmission.quote;
  startTradingPhase(ctx);
}

function finishRoundWithNoMaker(ctx) {
  const { state, domEl } = ctx;
  domEl.statusBar.textContent = "Nobody submitted a valid quote in time — round forfeited.";
  state.dealt.cards = state.dealt.cards.map((c) => ({ ...c, hidden: false }));
  renderCards(ctx);
  setTimeout(() => ctx.startNextRound(), 1600);
}

// ---------------------------------------------------------------
// Quoting phase (rotational mode, human or bot maker)
// ---------------------------------------------------------------
function startQuotingPhase(ctx) {
  const { state, domEl } = ctx;
  renderRoundHeader(ctx);
  renderCards(ctx);
  state.phaseStartTime = performance.now();

  if (isHuman(state.makerId)) {
    domEl.statusBar.textContent = `You are the market maker for round ${state.roundIndex}. Enter your bid and ask prices.`;
    domEl.quotingControls.classList.remove("hidden");
    domEl.tradingControls.classList.add("hidden");
    domEl.resolutionPanel.classList.add("hidden");
    domEl.bidInput.value = "";
    domEl.askInput.value = "";
    domEl.submitQuoteBtn.disabled = false;
    updateSpreadHint(ctx);
    startTimer(ctx, () => {
      if (!state.quoteSubmitted) autoSubmitFallbackQuote(ctx);
    });
  } else {
    domEl.statusBar.textContent = `${playerName(state.makerId)} is setting the market…`;
    domEl.quotingControls.classList.add("hidden");
    domEl.tradingControls.classList.add("hidden");
    domEl.resolutionPanel.classList.add("hidden");
    const quote = botQuote({
      cards: state.dealt.cards, expectedCardVal: state.dealt.expectedCardVal,
      minSpread: state.difficulty.minSpread, maxSpread: state.difficulty.maxSpread, rng,
    });
    state.roundQuote = quote;
    startTimer(ctx, () => startTradingPhase(ctx));
    setTimeout(() => startTradingPhase(ctx), 700); // bot quotes promptly
  }
}

function autoSubmitFallbackQuote(ctx) {
  const { state } = ctx;
  clearTimer(ctx);
  const mid = state.dealt.expectedCardVal * state.dealt.cards.length;
  const spread = state.difficulty.minSpread;
  state.roundQuote = { bid: Math.max(0, Math.round(mid - spread / 2)), ask: Math.round(mid + spread / 2) };
  startTradingPhase(ctx);
}

// ---------------------------------------------------------------
// Trading phase
// ---------------------------------------------------------------
function startTradingPhase(ctx) {
  const { state, domEl } = ctx;
  clearTimer(ctx);
  domEl.quotingControls.classList.add("hidden");
  domEl.submitQuoteBtn.disabled = false;
  state.phaseStartTime = performance.now();
  state.pendingTraders = PLAYER_IDS.filter((id) => id !== state.makerId);
  state.traderResults = {};

  renderPlayerRow(ctx, { showQuote: true });

  const humanIsMaker = isHuman(state.makerId);
  if (humanIsMaker) {
    domEl.statusBar.textContent = "Waiting for the other players to trade…";
    domEl.tradingControls.classList.add("hidden");
  } else {
    domEl.statusBar.textContent = "Trading phase: you can buy, sell, or skip.";
    domEl.tradingControls.classList.remove("hidden");
    resetTradeControls(ctx);
  }
  domEl.resolutionPanel.classList.add("hidden");

  // Schedule bot trader decisions across the round window.
  state.pendingTraders.filter((id) => !isHuman(id)).forEach((id) => {
    const delay = 400 + rng() * (state.difficulty.timeToAnswer * 1000 * 0.6);
    const handle = setTimeout(() => {
      const decision = botTradeDecision({
        cards: state.dealt.cards, expectedCardVal: state.dealt.expectedCardVal,
        bid: state.roundQuote.bid, ask: state.roundQuote.ask,
        budget: ctx.state.session.scores[id], maxCardVal: state.dealt.maxCardVal, rng,
      });
      recordTraderDecision(ctx, id, decision);
    }, delay);
    state.aiTimeouts.push(handle);
  });

  startTimer(ctx, () => {
    if (humanIsMaker) {
      forceRemainingTradersToSkip(ctx);
    } else if (!state.humanTradeAction) {
      humanTradeAction(ctx, "skip", { timedOut: true });
    }
  });
}

function recordTraderDecision(ctx, id, decision) {
  const { state } = ctx;
  if (state.traderResults[id]) return;
  state.traderResults[id] = decision;
  renderPlayerRow(ctx, { showQuote: true });
  checkAllTradersDone(ctx);
}

function humanTradeAction(ctx, side) {
  const { state, domEl } = ctx;
  if (state.humanTradeAction) return;

  if (side === "skip") {
    state.humanTradeAction = { side: "skip", size: 0 };
    domEl.orderError.textContent = "";
    recordTraderDecision(ctx, HUMAN_ID, state.humanTradeAction);
    return;
  }

  const size = state.orderAmt;
  const price = side === "buy" ? state.roundQuote.ask : state.roundQuote.bid;
  const valid = isOrderValid({
    side, size, price, budget: state.session.scores[HUMAN_ID],
    cards: state.dealt.cards, maxCardVal: state.dealt.maxCardVal,
  });

  if (!valid) {
    domEl.orderError.textContent = side === "buy"
      ? "That order costs more than your available budget."
      : "That short position isn't coverable against the worst-case loss with your budget.";
    return;
  }

  domEl.orderError.textContent = "";
  state.humanTradeAction = { side, size };
  recordTraderDecision(ctx, HUMAN_ID, state.humanTradeAction);
}

function forceRemainingTradersToSkip(ctx) {
  const { state } = ctx;
  clearTimer(ctx);
  state.aiTimeouts.forEach(clearTimeout);
  state.pendingTraders.forEach((id) => {
    if (!state.traderResults[id]) state.traderResults[id] = { side: "skip", size: 0 };
  });
  renderPlayerRow(ctx, { showQuote: true });
  resolveTheRound(ctx);
}

function checkAllTradersDone(ctx) {
  const { state } = ctx;
  const allDone = state.pendingTraders.every((id) => state.traderResults[id]);
  if (allDone) {
    clearTimer(ctx);
    state.aiTimeouts.forEach(clearTimeout);
    resolveTheRound(ctx);
  }
}

// ---------------------------------------------------------------
// Resolution
// ---------------------------------------------------------------
function resolveTheRound(ctx) {
  const { state, domEl } = ctx;
  const traders = state.pendingTraders.map((id) => ({ id, ...state.traderResults[id] }));
  const result = resolveRound({
    cards: state.dealt.cards, makerId: state.makerId, bid: state.roundQuote.bid, ask: state.roundQuote.ask,
    traders, expectedCardVal: state.dealt.expectedCardVal,
  });

  const wasHiddenPositions = new Set(state.dealt.cards.map((c, i) => (c.hidden ? i : -1)).filter((i) => i >= 0));
  state.dealt.cards = state.dealt.cards.map((c) => ({ ...c, hidden: false }));
  state.lastResult = result;

  renderCards(ctx, { flipPositions: wasHiddenPositions });
  renderPlayerRow(ctx, { showQuote: true, resolved: true, result });

  domEl.tradingControls.classList.add("hidden");
  domEl.quotingControls.classList.add("hidden");
  domEl.statusBar.textContent = "";

  if (isHuman(state.makerId)) {
    renderMakerResolution(ctx, result);
  } else {
    const humanResult = result.traderResults.find((t) => t.id === HUMAN_ID);
    if (humanResult && humanResult.side !== "skip") {
      renderSelfReportPrompt(ctx, humanResult, result);
    } else {
      finishRoundResolution(ctx, result, null);
    }
  }
}

function renderMakerResolution(ctx, result) {
  const { domEl, state } = ctx;
  domEl.resolutionPanel.classList.remove("hidden");
  domEl.makerResolution.classList.remove("hidden");
  domEl.selfReportPanel.classList.add("hidden");

  const spread = state.roundQuote.ask - state.roundQuote.bid;
  const distFromBid = round2(result.trueValue - state.roundQuote.bid);
  const distFromAsk = round2(state.roundQuote.ask - result.trueValue);
  const within = result.trueValue >= state.roundQuote.bid && result.trueValue <= state.roundQuote.ask;

  domEl.mrQuote.textContent = `${state.roundQuote.bid} - ${state.roundQuote.ask} (spread: ${spread})`;
  domEl.mrTrueValue.textContent = result.trueValue;
  domEl.mrDistBid.textContent = fmtPts(distFromBid);
  domEl.mrDistAsk.textContent = fmtPts(distFromAsk);
  domEl.mrWithin.innerHTML = within ? "Yes <span>✓</span>" : "No";
  domEl.mrWithin.className = "rval " + (within ? "good" : "bad");
  domEl.mrPnl.textContent = fmtPts(result.makerResult.pnl, { sign: true });
  domEl.mrPnl.className = "rval " + pnlClass(result.makerResult.pnl);

  const fills = result.traderResults.filter((t) => t.side !== "skip");
  domEl.mrTrades.innerHTML = fills.length
    ? fills.map((t) => {
        const gain = round2(t.side === "buy" ? t.size * (state.roundQuote.ask - result.trueValue) : t.size * (result.trueValue - state.roundQuote.bid));
        return `<div>${playerName(t.id)} ${t.side === "buy" ? "bought" : "sold"} ${t.size} unit${t.size === 1 ? "" : "s"} at ${t.price} (you made ${fmtPts(gain, { sign: true })})</div>`;
      }).join("")
    : `<div style="color:var(--ink-faint);">No trades this round.</div>`;

  const outcome = outcomeCopy(result.quality);
  domEl.outcomeBanner.className = "outcome-banner " + result.quality;
  domEl.outcomeBadge.textContent = outcome.badge;
  domEl.outcomeTitle.textContent = outcome.title;
  domEl.outcomeBody.textContent = outcome.body(result.theoretical);

  finishRoundResolution(ctx, result, null);
}

function outcomeCopy(quality) {
  if (quality === "good") {
    return {
      badge: "✓", title: "Excellent work!",
      body: (theo) => `Your quote was well-positioned based on the available information (theoretical value: ${theo.toFixed(1)}) and the realization fell within your spread. This is exactly what you want as a market maker.`,
    };
  }
  if (quality === "unlucky") {
    return {
      badge: "◐", title: "Unlucky!",
      body: (theo) => `Your quote was reasonably centered on the available information (theoretical value: ${theo.toFixed(1)}), but the true value still landed outside your spread. Sometimes the cards just don't cooperate.`,
    };
  }
  return {
    badge: "!", title: "Room to improve",
    body: (theo) => `Your quote was priced well away from the theoretical value (${theo.toFixed(1)}) given the visible cards — worth re-checking your fair-value math next time.`,
  };
}

function renderSelfReportPrompt(ctx, humanResult, result) {
  const { domEl } = ctx;
  domEl.resolutionPanel.classList.remove("hidden");
  domEl.makerResolution.classList.add("hidden");
  domEl.selfReportPanel.classList.remove("hidden");
  domEl.continueBtn.classList.add("hidden");

  domEl.selfReportContext.textContent = `You ${humanResult.side === "buy" ? "bought" : "sold"} ${humanResult.size} unit${humanResult.size === 1 ? "" : "s"} at ${humanResult.price}.`;
  domEl.selfReportInput.value = "";
  domEl.selfReportFeedback.textContent = "";
  domEl.selfReportFeedback.className = "feedback-line";
  domEl.selfReportInput.focus();

  ctx.state.pendingSelfReport = { humanResult, result };
}

function submitSelfReport(ctx) {
  const { domEl, state } = ctx;
  const given = parseFloat(domEl.selfReportInput.value);
  if (isNaN(given)) { domEl.selfReportInput.focus(); return; }

  const { humanResult, result } = state.pendingSelfReport;
  const matched = Math.abs(given - humanResult.pnl) < 0.01;

  domEl.selfReportFeedback.className = "feedback-line " + (matched ? "good" : "bad");
  domEl.selfReportFeedback.textContent = matched
    ? "Correct! Your mental tracking matched the actual result."
    : `Your mental tracking was off — actual P&L was ${fmtPts(humanResult.pnl, { sign: true })}.`;

  finishRoundResolution(ctx, result, { given, actual: humanResult.pnl, matched });
  domEl.continueBtn.classList.remove("hidden");
  domEl.selfReportRow.classList.add("hidden");
}

function finishRoundResolution(ctx, result, selfReport) {
  const { state, domEl } = ctx;
  recordRound(state.session, {
    cards: state.dealt.cards, event: state.dealt.event, makerId: state.makerId,
    bid: state.roundQuote.bid, ask: state.roundQuote.ask,
    trueValue: result.trueValue, theoretical: result.theoretical, quality: result.quality,
    makerResult: result.makerResult, traderResults: result.traderResults, selfReport,
  });
  domEl.continueBtn.classList.remove("hidden");
  renderPlayerRow(ctx, { showQuote: true, resolved: true, result });
  renderFooter(ctx);
}

// ---------------------------------------------------------------
// Timer
// ---------------------------------------------------------------
function startTimer(ctx, onTimeout) {
  const { state, domEl } = ctx;
  clearTimer(ctx);
  const limit = state.difficulty.timeToAnswer;
  let remaining = limit;
  domEl.timerFill.style.width = "100%";
  domEl.timerFill.classList.remove("urgent");
  state.timerHandle = setInterval(() => {
    remaining -= 0.1;
    domEl.timerFill.style.width = Math.max(0, (remaining / limit) * 100) + "%";
    domEl.timerFill.classList.toggle("urgent", remaining < limit * 0.2);
    if (remaining <= 0) {
      clearTimer(ctx);
      onTimeout();
    }
  }, 100);
}

function clearTimer(ctx) {
  if (ctx.state.timerHandle) { clearInterval(ctx.state.timerHandle); ctx.state.timerHandle = null; }
}

// ---------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------
function renderRoundHeader(ctx) {
  const { state, domEl } = ctx;
  domEl.roundLabel.textContent = `ROUND ${state.roundIndex}`;
}

function renderCards(ctx, { flipPositions = null } = {}) {
  const { state, domEl } = ctx;
  domEl.cardRow.innerHTML = "";
  state.dealt.cards.forEach((card, i) => {
    const c = document.createElement("div");
    const justFlipped = flipPositions?.has(i);
    c.className = "card " + (card.hidden ? "down" : "up") + (justFlipped ? " flipping" : "");
    c.innerHTML = card.hidden ? cardRenderer.backHTML() : cardRenderer.faceHTML(card);
    domEl.cardRow.appendChild(c);
    if (justFlipped) setTimeout(() => c.classList.remove("flipping"), 500);
  });
}

function resetTradeControls(ctx) {
  const { domEl, state } = ctx;
  state.orderAmt = 1;
  [...domEl.amountRow.querySelectorAll(".amount-pill[data-amt]")].forEach((p) => p.classList.toggle("active", p.dataset.amt === "1"));
  domEl.customAmt.value = "";
  domEl.orderError.textContent = "";
}

function renderPlayerRow(ctx, { showQuote, resolved = false, result = null }) {
  const { state, domEl } = ctx;
  domEl.playerRow.innerHTML = "";

  PLAYER_IDS.forEach((id) => {
    const tile = document.createElement("div");
    const isMaker = id === state.makerId;
    tile.className = "player-tile" + (isMaker ? " maker" : "") + (isHuman(id) ? " you" : "");

    const decision = resolved
      ? (isMaker ? null : result.traderResults.find((t) => t.id === id))
      : state.traderResults?.[id];

    let statusHtml;
    if (isMaker) {
      statusHtml = "";
    } else if (resolved && decision) {
      statusHtml = `<span class="checkmark">✓</span>`;
    } else if (decision) {
      statusHtml = `<span class="checkmark">✓</span>`;
    } else {
      statusHtml = `<span class="spinner"></span>`;
    }

    const quoteHtml = isMaker && showQuote
      ? `<div class="maker-label">Market Maker</div>
         <div class="quote-mini">
           <div class="qside"><div class="qlbl">Bid</div><div class="qval">${state.roundQuote?.bid ?? "--"}</div></div>
           <div class="qside"><div class="qlbl">Ask</div><div class="qval">${state.roundQuote?.ask ?? "--"}</div></div>
         </div>`
      : "";

    const score = state.session.scores[id];
    const scoreMasked = !state.difficulty.showBalance && isHuman(id) && !ctx.state.gameOver;

    tile.innerHTML = `
      <div class="pname-row">${playerName(id)} <span class="tag">${isHuman(id) ? "You" : "Bot"}</span></div>
      ${quoteHtml}
      <div class="status-row">${statusHtml}</div>
      <div class="score-row">Score: <span class="sval ${scoreMasked ? "masked" : ""}">${Math.round(score)}</span></div>
    `;
    domEl.playerRow.appendChild(tile);
  });
}

function renderFooter(ctx) {
  const { state, domEl } = ctx;
  const masked = !state.difficulty.showBalance;
  domEl.budgetVal.textContent = Math.round(state.session.scores[HUMAN_ID]);
  domEl.budgetVal.className = "bval" + (masked ? " masked" : "");
}

function updateSpreadHint(ctx) {
  const { domEl, state } = ctx;
  const bid = parseFloat(domEl.bidInput.value);
  const ask = parseFloat(domEl.askInput.value);
  const valid = isValidQuote({ bid, ask, minSpread: state.difficulty.minSpread, maxSpread: state.difficulty.maxSpread });
  domEl.spreadHint.textContent = `Min spread: ${state.difficulty.minSpread} · Max spread: ${state.difficulty.maxSpread}`;
  domEl.spreadHint.classList.toggle("invalid", !isNaN(bid) && !isNaN(ask) && !valid);
  domEl.submitQuoteBtn.disabled = !valid;
}
