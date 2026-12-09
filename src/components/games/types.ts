import type { PerGameStats, SaveGameSessionInput } from "@/lib/games/types";

export interface GameComponentProps {
  stats: PerGameStats;
  onSessionComplete: (input: SaveGameSessionInput) => Promise<void>;
  onActiveChange: (active: boolean) => void;
  announce: (msg: string) => void;
}
