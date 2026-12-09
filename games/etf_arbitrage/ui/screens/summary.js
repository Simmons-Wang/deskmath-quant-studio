import { fmtMoney, pnlClass } from "../dom.js";
import { summarize, finalRankings, playerPlace } from "../../engine/session.js";
import { recordSession } from "../stats.js";

const ORDINALS = { 1: "1st", 2: "2nd", 3: "3rd", 4: "4th" };
const MEDALS = { 1: "🥇", 2: "🥈", 3: "🥉" };

export function renderSummaryScreen(ctx) {
  const { state, domEl } = ctx;
  domEl.roundScreen.classList.add("hidden");
  domEl.summaryScreen.classList.remove("hidden");

  const summary = summarize(state.session);
  const rankings = finalRankings(state.session);
  const place = playerPlace(state.session);

  domEl.summaryPnl.textContent = fmtMoney(summary.totalPnl, { sign: true });
  domEl.summaryPnl.className = "big-pnl " + pnlClass(summary.totalPnl);
  domEl.summarySub.textContent = `Realized P&L · Finished ${ORDINALS[place] || place + "th"}`;

  domEl.statCorrect.textContent = `${summary.correctCount}/${summary.totalRounds}`;
  domEl.statSpeed.textContent = `${summary.avgSpeed}s`;
  domEl.statSkipped.textContent = summary.skipped;
  domEl.statPlace.textContent = ORDINALS[place] || `${place}th`;

  renderRankings(domEl, rankings);
  renderRoundBreakdown(domEl, state.session);

  recordSession({ difficulty: state.difficulty.label, pnl: summary.totalPnl });
}

function renderRankings(domEl, rankings) {
  domEl.rankingsList.innerHTML = "";
  rankings.forEach((r, i) => {
    const rank = i + 1;
    const isYou = r.id === "you";
    const row = document.createElement("div");
    row.className = "ranking-row" + (isYou ? " you" : "");
    row.innerHTML = `
      <div class="left">
        <div class="rank-badge">${MEDALS[rank] || rank}</div>
        <div>
          <div class="rname">${isYou ? "You (you)" : r.name}</div>
          <div class="rdesc">${r.pnl >= 0 ? "A profit of" : "A loss of"} ${fmtMoney(Math.abs(r.pnl))}</div>
        </div>
      </div>
      <div class="rpnl ${pnlClass(r.pnl)}">${fmtMoney(r.pnl, { sign: true })}</div>
    `;
    domEl.rankingsList.appendChild(row);
  });
}

function renderRoundBreakdown(domEl, session) {
  domEl.roundBreakdown.innerHTML = "";
  session.rounds.forEach((r, i) => {
    const block = document.createElement("div");
    block.className = "round-block";

    const eventHtml = r.event
      ? `<div class="rb-event ${r.event.bullish ? "bullish" : "bearish"}">${r.event.bullish ? "▲" : "▼"} ${r.event.headline}</div>`
      : "";

    const tradeHtml = r.action === "skip"
      ? `<div class="rb-trade skip">Skipped this round</div>`
      : `<div class="rb-trade">
           <div class="trow">
             <span>${r.action === "buy" ? "Bought" : "Sold"} ${r.units} units at $${(r.action === "buy" ? r.ask : r.bid).toFixed(2)}</span>
             <span class="tpnl ${pnlClass(r.net)}">${fmtMoney(r.net, { sign: true })}</span>
           </div>
           <div class="tnote">Gross ${fmtMoney(r.gross, { sign: true })} − $10 transaction cost${r.isFirst ? " · +20% speed bonus" : ""}</div>
         </div>`;

    block.innerHTML = `
      <div class="round-block-header">
        <span class="rlabel">Round ${i + 1}</span>
        <span class="rtime">${r.action === "skip" ? "" : r.decideSeconds + "s"}</span>
      </div>
      ${eventHtml}
      <div class="rb-figures">
        <div class="grp"><div class="flabel">True NAV</div><div class="fval">$${r.nav.toFixed(2)}</div></div>
        <div class="grp"><div class="flabel">ETF Bid / Ask</div><div class="fval">$${r.bid.toFixed(2)} / $${r.ask.toFixed(2)}</div></div>
      </div>
      ${tradeHtml}
    `;
    domEl.roundBreakdown.appendChild(block);
  });
}
