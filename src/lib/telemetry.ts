import {
  DRILL_PRESETS,
  type AttemptRecord,
  type DrillConfig,
  type Operation,
  type OverviewStats,
  type PublicSettings,
  type WeaknessProfile,
} from "./math";

/** A mistake or slow answer that nobody has marked as reviewed yet. */
export function isUnreviewedIssue(attempt: AttemptRecord): boolean {
  return (attempt.status !== "correct" || attempt.isSlow) && !attempt.reviewed;
}

/** What to practise next. Needs nothing but the overview and settings, so it never loads any history. */
export function weaknessProfile(
  overview: OverviewStats,
  settings: Pick<PublicSettings, "targetMs" | "speechRate">,
): WeaknessProfile {
  const targetMs = settings.targetMs;
  const weights: Record<Operation, number> = {
    add: 1,
    sub: 1,
    mul: 1.4,
    div: 1.3,
  };

  const opScores = overview.opStats.map((stat) => {
    if (stat.total === 0) {
      return { op: stat.op, score: stat.op === "mul" || stat.op === "div" ? 1.4 : 1 };
    }
    const errRate = (stat.wrong + stat.skippedOrTimeout) / stat.total;
    const slowRatio = Math.max(0, stat.meanMs / Math.max(1000, targetMs) - 0.65);
    const score = 1 + errRate * 4.5 + slowRatio * 1.6;
    weights[stat.op] = Number(Math.min(4.5, Math.max(0.6, score)).toFixed(2));
    return { op: stat.op, score };
  });

  const priorityOps = [...opScores]
    .sort((a, b) => b.score - a.score)
    .slice(0, 2)
    .map((x) => x.op);

  const bullets: string[] = [];
  if (overview.totalAttempts === 0) {
    bullets.push(
      "No drill telemetry logged yet — starting with balanced 3-digit addition/subtraction and 2×2 multiplication.",
    );
    bullets.push(
      "Keep target reaction speed under 3.5s per problem; compare Visual and Voice modes to benchmark auditory latency.",
    );
  } else {
    const slowest = [...overview.opStats]
      .filter((s) => s.total > 0)
      .sort((a, b) => b.meanMs - a.meanMs)[0];
    if (slowest) {
      bullets.push(
        `Slowest operation: ${slowest.op.toUpperCase()} averaging ${(slowest.meanMs / 1000).toFixed(2)}s (${slowest.accuracyPct}% accuracy across ${slowest.total} problems).`,
      );
    }

    const topError = overview.errorBreakdown[0];
    if (topError) {
      bullets.push(
        `Most frequent breakdown: ${topError.category.replace(/_/g, " ")} (${topError.count} occurrences).`,
      );
    }

    const visual = overview.modeStats.find((m) => m.bucket === "visual");
    const voice = overview.modeStats.find((m) => m.bucket === "voice");
    if (visual && voice && visual.total > 0 && voice.total > 0) {
      const delta = voice.meanMs - visual.meanMs;
      bullets.push(
        `Voice vs Visual latency delta: ${delta >= 0 ? "+" : ""}${(delta / 1000).toFixed(2)}s (${(voice.meanMs / 1000).toFixed(2)}s voice vs ${(visual.meanMs / 1000).toFixed(2)}s visual).`,
      );
    }
  }

  const basePreset = structuredClone(DRILL_PRESETS.weakness_drill.config);
  const recommendedConfig: DrillConfig = {
    ...basePreset,
    mode: "visual",
    blindVoiceMode: true,
    speechRate: settings.speechRate,
    targetMs,
    operationWeights: weights,
  };

  const headline =
    overview.totalAttempts === 0
      ? "Baseline Calibration Ready"
      : `Focus on ${priorityOps.map((o) => o.toUpperCase()).join(" & ")} Speed & Accuracy`;

  return {
    weights,
    priorityOps,
    headline,
    bullets,
    recommendedConfig,
  };
}
