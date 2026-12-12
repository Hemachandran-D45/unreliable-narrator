export type NumericSample = {
  value?: number;
  confidence?: number;
  stable?: boolean;
  timestamp?: number | string | bigint;
};

export type ExpressionScore = { type?: number; confidence?: number };
export type ExpressionSample = {
  stable?: boolean;
  timestamp?: number | string | bigint;
  scores?: ExpressionScore[];
};

export type SmartMetrics = {
  breathing?: { rate?: NumericSample[] };
  cardio?: { pulseRate?: NumericSample[]; hrv?: Array<{ rmssd?: number; confidence?: number; stable?: boolean; timestamp?: number | string | bigint }> };
  face?: { expression?: ExpressionSample[] };
};

export type SignalSnapshot = {
  phase: 'calibrating' | 'settling' | 'ready' | 'monitoring';
  progress: number;
  pulse: number | null;
  pulseDelta: number | null;
  breathing: number | null;
  breathingDelta: number | null;
  hrv: number | null;
  expressionShift: boolean;
  tell: 'pulse' | 'breathing' | 'expression' | null;
  calibrationSamples: { pulse: number; breathing: number; expression: number };
};

const CALIBRATION_MS = 15_000;
const MIN_BASELINE_SAMPLES = 2;
const WINDOW_SIZE = 6;
const TELL_COOLDOWN_MS = 8_000;

function latest<T extends { timestamp?: number | string | bigint }>(samples?: T[]): T | null {
  return samples?.at(-1) ?? null;
}

function average(values: number[]): number | null {
  return values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
}

function bestExpression(sample: ExpressionSample | null): { type: number; confidence: number } | null {
  if (!sample?.stable || !sample.scores?.length) return null;
  const best = sample.scores.reduce<ExpressionScore | null>(
    (current, score) => !current || (score.confidence ?? 0) > (current.confidence ?? 0) ? score : current,
    null,
  );
  if (best?.type === undefined || (best.confidence ?? 0) < 55) return null;
  return { type: best.type, confidence: best.confidence ?? 0 };
}

export class SignalTracker {
  private startedAt: number;
  private pulseBaseline: number[] = [];
  private breathingBaseline: number[] = [];
  private expressionBaseline: number[] = [];
  private pulseWindow: number[] = [];
  private breathingWindow: number[] = [];
  private seen = { pulse: '', breathing: '', hrv: '', expression: '' };
  private baseline: { pulse: number; breathing: number; expression: number | null } | null = null;
  private lastTellAt = 0;

  constructor(now = Date.now()) {
    this.startedAt = now;
  }

  restartCalibration(now = Date.now()) {
    this.startedAt = now;
    this.pulseBaseline = [];
    this.breathingBaseline = [];
    this.expressionBaseline = [];
    this.pulseWindow = [];
    this.breathingWindow = [];
    this.baseline = null;
    this.lastTellAt = 0;
  }

  ingest(metrics: SmartMetrics, now = Date.now()): SignalSnapshot {
    const pulseSample = latest(metrics.cardio?.pulseRate);
    const breathingSample = latest(metrics.breathing?.rate);
    const hrvSample = latest(metrics.cardio?.hrv);
    const expressionSample = latest(metrics.face?.expression);
    const pulse = pulseSample?.stable && (pulseSample.confidence ?? 0) >= 40 && typeof pulseSample.value === 'number' ? pulseSample.value : null;
    const breathing = breathingSample?.stable && (breathingSample.confidence ?? 0) >= 45 && typeof breathingSample.value === 'number' ? breathingSample.value : null;
    const hrv = hrvSample?.stable && (hrvSample.confidence ?? 0) >= 50 && typeof hrvSample.rmssd === 'number' ? hrvSample.rmssd : null;
    const expression = bestExpression(expressionSample);

    if (pulse !== null && this.keyOf(pulseSample) !== this.seen.pulse) {
      this.seen.pulse = this.keyOf(pulseSample);
      if (!this.baseline) this.pulseBaseline.push(pulse);
      else this.push(this.pulseWindow, pulse);
    }
    if (breathing !== null && this.keyOf(breathingSample) !== this.seen.breathing) {
      this.seen.breathing = this.keyOf(breathingSample);
      if (!this.baseline) this.breathingBaseline.push(breathing);
      else this.push(this.breathingWindow, breathing);
    }
    if (expression && this.keyOf(expressionSample) !== this.seen.expression) {
      this.seen.expression = this.keyOf(expressionSample);
      if (!this.baseline) this.expressionBaseline.push(expression.type);
    }
    if (hrvSample && this.keyOf(hrvSample) !== this.seen.hrv) this.seen.hrv = this.keyOf(hrvSample);

    const elapsed = Math.max(0, now - this.startedAt);
    if (!this.baseline && elapsed >= CALIBRATION_MS
      && this.pulseBaseline.length >= MIN_BASELINE_SAMPLES
      && this.breathingBaseline.length >= MIN_BASELINE_SAMPLES) {
      this.baseline = {
        pulse: average(this.pulseBaseline)!,
        breathing: average(this.breathingBaseline)!,
        expression: this.mode(this.expressionBaseline),
      };
    }

    const pulseCurrent = this.baseline ? average(this.pulseWindow) ?? pulse : pulse;
    const breathingCurrent = this.baseline ? average(this.breathingWindow) ?? breathing : breathing;
    const pulseDelta = pulseCurrent !== null && this.baseline ? pulseCurrent - this.baseline.pulse : null;
    const breathingDelta = breathingCurrent !== null && this.baseline ? breathingCurrent - this.baseline.breathing : null;
    const expressionShift = Boolean(expression && this.baseline?.expression !== null
      && this.baseline?.expression !== undefined && expression.type !== this.baseline.expression);

    let tell: SignalSnapshot['tell'] = null;
    if (this.baseline && now - this.lastTellAt >= TELL_COOLDOWN_MS) {
      if (pulseDelta !== null && pulseDelta >= 7) tell = 'pulse';
      else if (breathingDelta !== null && Math.abs(breathingDelta) >= 3.5) tell = 'breathing';
      else if (expressionShift) tell = 'expression';
      if (tell) this.lastTellAt = now;
    }

    const phase: SignalSnapshot['phase'] = this.baseline
      ? 'monitoring'
      : elapsed < CALIBRATION_MS ? 'calibrating' : 'settling';
    return {
      phase,
      progress: Math.min(100, Math.round((elapsed / CALIBRATION_MS) * 100)),
      pulse: pulseCurrent,
      pulseDelta,
      breathing: breathingCurrent,
      breathingDelta,
      hrv,
      expressionShift,
      tell,
      calibrationSamples: { pulse: this.pulseBaseline.length, breathing: this.breathingBaseline.length, expression: this.expressionBaseline.length },
    };
  }

  private push(values: number[], value: number) {
    values.push(value);
    if (values.length > WINDOW_SIZE) values.shift();
  }

  private mode(values: number[]): number | null {
    if (!values.length) return null;
    const counts = new Map<number, number>();
    for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1);
    return [...counts.entries()].sort((a, b) => b[1] - a[1])[0][0];
  }

  private keyOf(sample: { timestamp?: number | string | bigint } | null): string {
    return sample?.timestamp === undefined ? '' : String(sample.timestamp);
  }
}
