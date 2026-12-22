"use client";

import React, { useCallback, useEffect, useId, useRef, useState } from "react";
import { AlertTriangle } from "lucide-react";
import { api } from "@/lib/client/api";
import { migrateLegacyGameStats } from "@/lib/client/gameMigration";
import {
  GAME_IDS,
  GAME_META,
  type GameId,
  type GameStatsSummary,
  type SaveGameSessionInput,
} from "@/lib/games/types";
import { NativeDialog } from "@/components/NativeDialog";
import { EtfArbitrageGame } from "./EtfArbitrageGame";
import { MarketGame } from "./MarketGame";
import { PokerGame } from "./PokerGame";
import { TradingGame } from "./TradingGame";

interface GamesHubProps {
  gameStats: GameStatsSummary;
  showTimingBar: boolean;
  onToggleTimingBar: (show: boolean) => void;
  onStatsRefreshed: (summary: GameStatsSummary) => void;
  onActiveChange: (active: boolean) => void;
  announce: (msg: string) => void;
}

export function GamesHub({
  gameStats,
  showTimingBar,
  onToggleTimingBar,
  onStatsRefreshed,
  onActiveChange,
  announce,
}: GamesHubProps) {
  const uid = useId();
  const switchTitleId = `${uid}-switch-title`;

  const [activeGame, setActiveGame] = useState<GameId>("etf_arbitrage");
  const [isGameActive, setIsGameActive] = useState(false);
  const [pendingTab, setPendingTab] = useState<GameId | null>(null);
  const [saveWarning, setSaveWarning] = useState<string | null>(null);

  const tablistRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<Partial<Record<GameId, HTMLButtonElement | null>>>({});

  const handleChildActiveChange = useCallback(
    (active: boolean) => {
      setIsGameActive(active);
      onActiveChange(active);
    },
    [onActiveChange],
  );

  // Migrate legacy localStorage stats once on mount
  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const migrated = await migrateLegacyGameStats();
        if (mounted && migrated) {
          onStatsRefreshed(migrated);
        }
      } catch {
        // non-blocking migration
      }
    })();
    return () => {
      mounted = false;
    };
  }, [onStatsRefreshed]);

  // Keep selected tab scrolled into view inside the tablist scroller
  useEffect(() => {
    const el = tabRefs.current[activeGame];
    if (!el) return;
    try {
      el.scrollIntoView({
        block: "nearest",
        inline: "nearest",
        ...({ container: "nearest" } as Record<string, unknown>),
      } as ScrollIntoViewOptions);
    } catch {
      el.scrollIntoView({ block: "nearest", inline: "nearest" });
    }
  }, [activeGame]);

  // Fallback edge-fade classes when scroll-driven animations are unsupported
  useEffect(() => {
    const scroller = tablistRef.current;
    if (!scroller) return;
    if (
      typeof CSS !== "undefined" &&
      CSS.supports("animation-timeline", "scroll()")
    ) {
      return;
    }
    const first = scroller.firstElementChild;
    const last = scroller.lastElementChild;
    if (!first || !last) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const { target, intersectionRatio } of entries) {
          if (target === first) {
            scroller.classList.toggle("more-start", intersectionRatio < 1);
          } else if (target === last) {
            scroller.classList.toggle("more-end", intersectionRatio < 1);
          }
        }
      },
      { root: scroller, threshold: 1, rootMargin: "1px" },
    );

    observer.observe(first);
    observer.observe(last);
    return () => observer.disconnect();
  }, []);

  const requestSelectTab = useCallback(
    (nextGame: GameId) => {
      if (nextGame === activeGame) return;
      if (isGameActive) {
        setPendingTab(nextGame);
        return;
      }
      setActiveGame(nextGame);
      setSaveWarning(null);
      announce(`Switched to ${GAME_META[nextGame].label}`);
    },
    [activeGame, announce, isGameActive],
  );

  const handleTabKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const focusedIdx = GAME_IDS.findIndex(
      (id) => tabRefs.current[id] === document.activeElement,
    );
    const startIdx =
      focusedIdx >= 0 ? focusedIdx : GAME_IDS.indexOf(activeGame);

    let nextIdx: number | null = null;
    if (e.key === "ArrowRight") {
      nextIdx = (startIdx + 1) % GAME_IDS.length;
    } else if (e.key === "ArrowLeft") {
      nextIdx = (startIdx - 1 + GAME_IDS.length) % GAME_IDS.length;
    } else if (e.key === "Home") {
      nextIdx = 0;
    } else if (e.key === "End") {
      nextIdx = GAME_IDS.length - 1;
    }

    if (nextIdx !== null) {
      e.preventDefault();
      const targetId = GAME_IDS[nextIdx];
      tabRefs.current[targetId]?.focus();
    }
  };

  const handleSessionComplete = useCallback(
    async (input: SaveGameSessionInput) => {
      try {
        setSaveWarning(null);
        const res = await api.saveGameSession(input);
        onStatsRefreshed(res.summary);
        announce(
          `Saved ${GAME_META[input.gameId].label} session to analytics.`,
        );
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : "Failed to save game session.";
        setSaveWarning(
          `Session finished, but cloud/local save failed: ${msg}`,
        );
      }
    },
    [announce, onStatsRefreshed],
  );

  const activeTabId = `${uid}-tab-${activeGame}`;

  return (
    <div className="stack-lg">
      <div className="games-hub-header">
        <div className="games-hub-top-row">
          <div>
            <h2 className="view-title">Trading Games Suite</h2>
            <p className="view-sub">
              ETF arbitrage, two-way markets, pit trading, and poker EV &amp;
              strategy.
            </p>
          </div>
          {!isGameActive && (
            <label
              htmlFor={`${uid}-timing-bar`}
              className="games-timing-toggle"
            >
              <input
                id={`${uid}-timing-bar`}
                type="checkbox"
                checked={showTimingBar}
                onChange={(e) => onToggleTimingBar(e.target.checked)}
              />
              <span>Show timing bar</span>
            </label>
          )}
        </div>

        <div
          ref={tablistRef}
          role="tablist"
          aria-label="Trading games"
          className="games-tablist"
          onKeyDown={handleTabKeyDown}
          {...({ focusgroup: "tablist nomemory" } as Record<string, string>)}
        >
          {GAME_IDS.map((id) => {
            const isSelected = activeGame === id;
            return (
              <button
                key={id}
                ref={(el) => {
                  tabRefs.current[id] = el;
                }}
                type="button"
                role="tab"
                id={`${uid}-tab-${id}`}
                className="games-tab"
                aria-selected={isSelected}
                tabIndex={isSelected ? 0 : -1}
                onClick={() => requestSelectTab(id)}
                {...(isSelected ? { focusgroupstart: "" } : {})}
              >
                {GAME_META[id].label}
              </button>
            );
          })}
        </div>
      </div>

      {saveWarning && (
        <div className="feedback-banner feedback-warn" role="status">
          <AlertTriangle size={16} aria-hidden="true" />
          <span>{saveWarning}</span>
        </div>
      )}

      <div role="tabpanel" aria-labelledby={activeTabId}>
        <div className="games-panel-body">
          {activeGame === "etf_arbitrage" && (
            <EtfArbitrageGame
              stats={gameStats.byGame.etf_arbitrage}
              showTimingBar={showTimingBar}
              onSessionComplete={handleSessionComplete}
              onActiveChange={handleChildActiveChange}
              announce={announce}
            />
          )}
          {activeGame === "market_game" && (
            <MarketGame
              stats={gameStats.byGame.market_game}
              showTimingBar={showTimingBar}
              onSessionComplete={handleSessionComplete}
              onActiveChange={handleChildActiveChange}
              announce={announce}
            />
          )}
          {activeGame === "trading_game" && (
            <TradingGame
              stats={gameStats.byGame.trading_game}
              showTimingBar={showTimingBar}
              onSessionComplete={handleSessionComplete}
              onActiveChange={handleChildActiveChange}
              announce={announce}
            />
          )}
          {activeGame === "poker_ev" && (
            <PokerGame
              stats={gameStats.byGame.poker_ev}
              showTimingBar={showTimingBar}
              onSessionComplete={handleSessionComplete}
              onActiveChange={handleChildActiveChange}
              announce={announce}
            />
          )}
        </div>
      </div>

      <NativeDialog
        open={pendingTab !== null}
        onClose={() => setPendingTab(null)}
        titleId={switchTitleId}
        title="Switch trading game?"
        closedBy="closerequest"
      >
        <p>
          Your active round is still in progress. Switching games now will end
          the current round without saving it.
        </p>
        <div className="dialog-footer">
          <button
            type="button"
            className="btn"
            autoFocus
            onClick={() => setPendingTab(null)}
          >
            Keep Playing
          </button>
          <button
            type="button"
            className="btn btn-danger"
            onClick={() => {
              const target = pendingTab;
              setPendingTab(null);
              handleChildActiveChange(false);
              if (target) {
                setActiveGame(target);
                setSaveWarning(null);
                announce(`Switched to ${GAME_META[target].label}`);
              }
            }}
          >
            Switch Game
          </button>
        </div>
      </NativeDialog>
    </div>
  );
}
