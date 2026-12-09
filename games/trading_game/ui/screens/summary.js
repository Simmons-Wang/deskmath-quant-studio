import { fmtPts, pnlClass } from "../dom.js";
import { finalRankings, humanPlace, playerName, isHuman, STARTING_BUDGET, HUMAN_ID } from "../../engine/session.js";
import { recordSession } from "../stats.js";
import { cardRenderer } from "../cardRenderer.js";
import { round2 } from "../../engine/scoring.js";

const ORDINALS = { 1: "1st", 2: "2nd", 3: "3rd", 4: "4th" };
const MEDALS = { 1: "🥇", 2: "🥈", 3: "🥉" };

export function renderSummaryScreen(ctx) {
  const { state, domEl } = ctx;
  domEl.roundScreen.classList.add("hidden");
  domEl.summaryScreen.classList.remove("hidden");

  const finalScore = state.session.scores[HUMAN_ID];
  const profit = round2(finalScore - STARTING_BUDGET);
  const place = humanPlace(state.session);
  const rankings = finalRankings(state.session);

  domEl.summaryPnl.textContent = fmtPts(profit, { sign: true });
  domEl.summaryPnl.className = "big-pnl mono " + pnlClass(profit);
  domEl.summarySub.textContent = `Realized P&L · Finished ${ORDINALS[place] || place + "th"}`;

  domEl.statFinalScore.textContent = Math.round(finalScore);
  domEl.statStartingBudget.textContent = "$" + STARTING_BUDGET;
  domEl.statRounds.textContent = state.session.rounds.length;
  domEl.statPlace.textContent = ORDINALS[place] || `${place}th`;

  domEl.summarySentences.innerHTML = `
    <p>Your final balance after the last round was <b>${Math.round(finalScore)}</b> points.</p>
    <p>After subtracting your starting budget of ${STARTING_BUDGET} you realized a total ${profit >= 0 ? "profit" : "loss"} of ${profit >= 0 ? "+" : ""}${fmtPts(profit)} points.</p>
  `;

  renderRankings(domEl, rankings);
  renderRoundBreakdown(domEl, state.session);

  recordSession({ difficulty: state.difficulty.label, profit });
}

function renderRankings(domEl, rankings) {
  domEl.rankingsList.innerHTML = "";
  rankings.forEach((r, i) => {
    const rank = i + 1;
    const isYou = r.id === HUMAN_ID;
    const row = document.createElement("div");
    row.className = "ranking-row" + (isYou ? " you" : "");
    row.innerHTML = `
      <div class="left">
        <div class="rank-badge">${MEDALS[rank] || rank}</div>
        <div>
          <div class="rname">${r.name}${isYou ? " (you)" : ""}</div>
          <div class="rdesc">${r.profit >= 0 ? "A profit of" : "A loss of"} ${Math.abs(r.profit)} points</div>
        </div>
      </div>
      <div class="rpnl ${pnlClass(r.profit)}">${Math.round(r.score)} pts</div>
    `;
    domEl.rankingsList.appendChild(row);
  });
}

function renderRoundBreakdown(domEl, session) {
  domEl.roundBreakdown.innerHTML = "";
  let runningBalance = STARTING_BUDGET;

  session.rounds.forEach((r, i) => {
    const block = document.createElement("div");
    block.className = "round-block";

    const cardsHtml = r.cards.map((c) => `<div class="card up"><div class="face ${c.color}">${simpleFace(c)}</div></div>`).join("");

    const makerName = playerName(r.makerId);
    const makerSentence = `The market maker quoted <b>${r.bid} at ${r.ask}</b>. The actual realization was <b>${r.trueValue}</b>.`;

    const traderSentences = r.traderResults.map((t) => {
      if (t.side === "skip") return `<div class="rb-sentence">${playerName(t.id)}${isHuman(t.id) ? " (you)" : ""} did not trade.</div>`;
      const verb = t.side === "buy" ? "bought" : "sold";
      const cls = pnlClass(t.pnl);
      return `<div class="rb-sentence ${cls}">${playerName(t.id)}${isHuman(t.id) ? " (you)" : ""} ${verb} ${t.size} unit${t.size === 1 ? "" : "s"} at ${t.price}, netting <b class="delta">${t.pnl >= 0 ? "+" : ""}${t.pnl}</b> points.</div>`;
    }).join("");

    const makerIsHuman = isHuman(r.makerId);
    const makerLine = makerIsHuman
      ? `<div class="rb-sentence ${pnlClass(r.makerPnl)}">You were the market maker and quoted ${r.bid} at ${r.ask}. This gives you a total profit of <b class="delta">${r.makerPnl >= 0 ? "+" : ""}${r.makerPnl}</b> points.</div>`
      : "";

    const selfReportLine = r.selfReport
      ? `<div class="rb-sentence ${r.selfReport.matched ? "good" : "bad"}">You answered ${r.selfReport.given >= 0 ? "+" : ""}${r.selfReport.given} when the result of your trade was ${r.selfReport.actual >= 0 ? "+" : ""}${r.selfReport.actual}${r.selfReport.matched ? "." : " — your mental tracking was off."}</div>`
      : "";

    const startBal = runningBalance;
    const endBal = r.balancesAfter[HUMAN_ID];
    const delta = round2(endBal - startBal);
    runningBalance = endBal;

    const eventHtml = r.event
      ? `<div class="rb-sentence" style="color:var(--accent); font-weight:600;">⚡ Market event was active this round.</div>`
      : "";

    block.innerHTML = `
      <div class="rblabel">Round ${i + 1}</div>
      <div class="card-row small">${cardsHtml}</div>
      ${eventHtml}
      <div class="rb-sentence">${makerName}${makerIsHuman ? " (you)" : ""} was the market maker. ${makerSentence}</div>
      ${makerLine}
      ${traderSentences}
      ${selfReportLine}
      <div class="rb-balances">
        <span>Starting balance: <span class="bval">${Math.round(startBal)}</span></span>
        <span>New balance: <span class="bval">${Math.round(endBal)}</span> (${delta >= 0 ? "+" : ""}${delta})</span>
      </div>
    `;
    domEl.roundBreakdown.appendChild(block);
  });
}

function simpleFace(card) {
  return `<span class="corner tl"><span class="crank">${card.rank}</span><span class="cpip">${card.symbol}</span></span>
          <span class="corner br"><span class="crank">${card.rank}</span><span class="cpip">${card.symbol}</span></span>`;
}
