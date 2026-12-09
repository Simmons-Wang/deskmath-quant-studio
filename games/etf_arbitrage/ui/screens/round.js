import { $, el, fmtMoney, pnlClass } from "../dom.js";
import { setupRound, simulateAiDecisions, resolveRound } from "../../engine/roundEngine.js";
import { recordRound } from "../../engine/session.js";
import { round2 } from "../../engine/basket.js";

const rng = Math.random;

export function wireRoundScreen(ctx) {
  const { domEl } = ctx;

  domEl.unitsSlider.addEventListener("input", () => {
    domEl.unitsVal.textContent = domEl.unitsSlider.value;
  });

  domEl.buyBtn.addEventListener("click", () => playerAct(ctx, "buy"));
  domEl.sellBtn.addEventListener("click", () => playerAct(ctx, "sell"));
  domEl.skipBtn.addEventListener("click", () => playerAct(ctx, "skip"));
  domEl.nextBtn.addEventListener("click", () => ctx.startNextRound());
  domEl.quitBtn.addEventListener("click", () => ctx.quitToSettings());
}

export function beginRound(ctx) {
  const { state, domEl } = ctx;
  state.roundNum++;
  state.roundStartTime = performance.now();
  state.playerAction = null;
  state.aiTimeouts = [];

  const round = setupRound(state.prevStocks, state.difficulty, rng);
  state.currentRound = round;
  state.prevStocks = round.stocks;
  state.aiDecisions = simulateAiDecisions(round, state.difficulty, rng);
  state.aiRevealed = state.aiDecisions.map(() => false);

  domEl.roundScreen.classList.remove("hidden");
  domEl.summaryScreen.classList.add("hidden");
  domEl.countdownScreen.classList.add("hidden");
  domEl.resultPanel.classList.add("hidden");
  domEl.tradeControls.classList.remove("hidden");

  renderHeader(ctx);
  renderEventBanner(ctx);
  renderBasketTable(ctx, { live: true });
  renderQuote(ctx);
  renderOpponentPanel(ctx, { resolved: false });
  resetTradeControls(ctx);
  startTimer(ctx);

  // Schedule each AI's decision to "land" (become visible + affect ranking
  // feel) at its own reaction time, purely cosmetic until the round resolves.
  state.aiDecisions.forEach((d, i) => {
    const handle = setTimeout(() => {
      state.aiRevealed[i] = true;
      renderOpponentPanel(ctx, { resolved: false });
    }, d.reactionTime * 1000);
    state.aiTimeouts.push(handle);
  });
}

function startTimer(ctx) {
  const { state, domEl } = ctx;
  clearTimer(ctx);
  const limit = state.difficulty.timePerRound;
  let remaining = limit;
  domEl.timerFill.style.width = "100%";
  domEl.timerFill.classList.remove("urgent");
  state.timerHandle = setInterval(() => {
    remaining -= 0.1;
    const pct = Math.max(0, (remaining / limit) * 100);
    domEl.timerFill.style.width = pct + "%";
    domEl.timerFill.classList.toggle("urgent", remaining < limit * 0.2);
    if (remaining <= 0) {
      clearTimer(ctx);
      if (!state.playerAction) playerAct(ctx, "skip", { timedOut: true });
    }
  }, 100);
}

function clearTimer(ctx) {
  if (ctx.state.timerHandle) { clearInterval(ctx.state.timerHandle); ctx.state.timerHandle = null; }
}

function playerAct(ctx, action, { timedOut = false } = {}) {
  const { state } = ctx;
  if (state.playerAction) return; // already acted this round
  clearTimer(ctx);
  state.aiTimeouts.forEach(clearTimeout);

  const decideSeconds = timedOut
    ? state.difficulty.timePerRound
    : round2((performance.now() - state.roundStartTime) / 1000);
  const units = action === "skip" ? 0 : parseInt(ctx.domEl.unitsSlider.value, 10);
  state.playerAction = { action, units, decideSeconds };

  resolveAndShowResult(ctx);
}

function resolveAndShowResult(ctx) {
  const { state } = ctx;
  const round = state.currentRound;

  const participants = [
    { id: "you", name: "You", action: state.playerAction.action, units: state.playerAction.units, reactionTime: state.playerAction.decideSeconds },
    ...state.aiDecisions.map((d) => ({ id: d.id, name: d.name, action: d.action, units: d.units, reactionTime: d.reactionTime })),
  ];

  const { results } = resolveRound(round, participants);
  const playerResult = results.find((r) => r.id === "you");
  const aiResults = results.filter((r) => r.id !== "you");

  recordRound(ctx.state.session, {
    round, playerResult, decideSeconds: state.playerAction.decideSeconds, aiResults,
  });

  state.lastResults = results;
  state.aiRevealed = state.aiDecisions.map(() => true);

  renderHeader(ctx);
  renderBasketTable(ctx, { live: false });
  renderOpponentPanel(ctx, { resolved: true, results });
  ctx.domEl.tradeControls.classList.add("hidden");
  ctx.domEl.resultPanel.classList.remove("hidden");
  ctx.domEl.eventBanner.classList.toggle("hidden", true);
  ctx.domEl.roundStatusLine.textContent = "Round complete — reviewing results";
}

// ---------------------------------------------------------------
// Rendering
// ---------------------------------------------------------------
function renderHeader(ctx) {
  const { state, domEl } = ctx;
  domEl.roundNum.textContent = state.roundNum;
  domEl.roundTotal.textContent = state.difficulty.rounds;
  domEl.pnlReadout.textContent = fmtMoney(state.session.pnl, { sign: true });
  domEl.pnlReadout.className = "pnl-readout " + pnlClass(state.session.pnl);
}

function renderEventBanner(ctx) {
  const { state, domEl } = ctx;
  const event = state.currentRound.event;
  if (!event) {
    domEl.eventBanner.classList.add("hidden");
    return;
  }
  domEl.eventBanner.classList.remove("hidden");
  domEl.eventBanner.className = "event-banner " + (event.bullish ? "bullish" : "bearish");
  domEl.eventBanner.innerHTML = `<span class="arrow">${event.bullish ? "▲" : "▼"}</span> ${event.headline}`;
  domEl.roundStatusLine.textContent = "";
}

function renderBasketTable(ctx, { live }) {
  const { state, domEl } = ctx;
  const round = state.currentRound;
  const prevRound = state.roundNum > 1 ? state.prevRoundForDisplay : null;

  domEl.basketBody.innerHTML = "";
  round.stocks.forEach((s) => {
    const prevPrice = prevRound?.find((p) => p.ticker === s.ticker)?.price;
    const change = prevPrice != null ? round2(s.price - prevPrice) : null;
    const pct = prevPrice != null ? round2((change / prevPrice) * 100) : null;

    const row = document.createElement("tr");
    row.innerHTML = `
      <td class="ticker">${s.ticker}</td>
      <td>$${s.price.toFixed(2)}</td>
      <td class="change ${change == null ? "" : change >= 0 ? "good" : "bad"}">${change == null ? "—" : (change >= 0 ? "+" : "") + change.toFixed(2)}</td>
      <td class="change ${pct == null ? "" : pct >= 0 ? "good" : "bad"}">${pct == null ? "—" : (pct >= 0 ? "+" : "") + pct.toFixed(2) + "%"}</td>
      <td>${(s.weight * 100).toFixed(1)}%</td>
      <td>$${(s.weight * s.price).toFixed(2)}</td>
    `;
    domEl.basketBody.appendChild(row);
  });

  state.prevRoundForDisplay = round.stocks;

  domEl.navPill.textContent = `$${round.nav.toFixed(2)}`;
  domEl.navPill.className = "nav-pill " + (live ? "masked" : "revealed");
}

function renderQuote(ctx) {
  const { state, domEl } = ctx;
  domEl.quoteBid.textContent = `$${state.currentRound.bid.toFixed(2)}`;
  domEl.quoteAsk.textContent = `$${state.currentRound.ask.toFixed(2)}`;
}

function resetTradeControls(ctx) {
  const { domEl } = ctx;
  domEl.unitsSlider.value = 5;
  domEl.unitsVal.textContent = "5";
}

function renderOpponentPanel(ctx, { resolved, results }) {
  const { state, domEl } = ctx;
  domEl.opponentList.innerHTML = "";

  let rows;
  if (resolved) {
    rows = results
      .filter((r) => r.id !== "you")
      .map((r) => ({ ...r, cumPnl: cumulativePnlFor(state.session, r.id) }))
      .sort((a, b) => b.cumPnl - a.cumPnl);
  } else {
    rows = state.aiDecisions.map((d, i) => ({
      id: d.id, name: d.name, revealed: state.aiRevealed[i],
      cumPnl: cumulativePnlFor(state.session, d.id),
    }));
  }

  rows.forEach((r) => {
    const card = document.createElement("div");
    card.className = "opponent-card";
    if (resolved) {
      const deltaCls = pnlClass(r.net);
      const actionLabel = r.action === "skip" ? "Passed" : `${r.action === "buy" ? "Bought" : "Sold"} ${r.units} units`;
      card.innerHTML = `
        <div class="who">
          <span class="checkmark">✓</span>
          <div>
            <div class="name">${r.name}</div>
            <div class="status">${actionLabel}</div>
          </div>
        </div>
        <div>
          <span class="pnl ${pnlClass(r.cumPnl)}">${fmtMoney(r.cumPnl, { sign: true })}</span>
          <span class="delta ${deltaCls}">${r.net >= 0 ? "+" : ""}${fmtMoney(r.net).replace("$", "$")}</span>
        </div>
      `;
    } else {
      card.innerHTML = `
        <div class="who">
          ${r.revealed ? '<span class="checkmark">✓</span>' : '<span class="spinner"></span>'}
          <div>
            <div class="name">${r.name}</div>
            <div class="status">${r.revealed ? "Acted" : "Thinking…"}</div>
          </div>
        </div>
        <span class="pnl ${pnlClass(r.cumPnl)}">${fmtMoney(r.cumPnl, { sign: true })}</span>
      `;
    }
    domEl.opponentList.appendChild(card);
  });
}

function cumulativePnlFor(session, id) {
  return round2(session.rounds.reduce((sum, r) => {
    const entry = r.aiResults.find((a) => a.id === id);
    return sum + (entry ? entry.net : 0);
  }, 0));
}
