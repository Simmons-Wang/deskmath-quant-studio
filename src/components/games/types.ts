import type { PerGameStats, SaveGameSessionInput } from "@/lib/games/types";

export interface GameComponentProps {
  stats: PerGameStats;
  showTimingBar: boolean;
  onSessionComplete: (input: SaveGameSessionInput) => Promise<void>;
  onActiveChange: (active: boolean) => void;
  announce: (msg: string) => void;
}
