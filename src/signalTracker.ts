export type NumericSample = {
  value?: number | null;
  confidence?: number | null;
  stable?: boolean | null;
  timestamp?: number | string | bigint | { toString(): string } | null;
};

export type ExpressionScore = { type?: number | null; confidence?: number | null };
export type ExpressionSample = {
  stable?: boolean | null;
  timestamp?: number | string | bigint | { toString(): string } | null;
  scores?: ExpressionScore[] | null;
};

export type SmartMetrics = {
  breathing?: { rate?: NumericSample[] | null } | null;
  cardio?: {
    pulseRate?: NumericSample[] | null;
    hrv?: Array<{
      rmssd?: number | null;
      confidence?: number | null;
      stable?: boolean | null;
      timestamp?: number | string | bigint | { toString(): string } | null;
    }> | null;
  } | null;
  face?: { expression?: ExpressionSample[] | null } | null;
};

export type TellKind = 'pulse' | 'breathing' | 'expression';

export type TellDetail = {
  kind: TellKind;
  summary: string;
  current: number | string;
  baseline: number | string;
  delta: string;
};

export type SignalSnapshot = {
  fresh: boolean;
  phase: 'calibrating' | 'settling' | 'monitoring';
  progress: number;
  pulse: number | null;
  pulseDelta: number | null;
  breathing: number | null;
  breathingDelta: number | null;
  baselinePulse: number | null;
  baselineBreathing: number | null;
  baselineExpression: string | null;
  expressionName: string | null;
  expressionConfidence: number | null;
  hrv: number | null;
  expressionShift: boolean;
  tell: TellKind | null;
  tellDetail: TellDetail | null;
  calibrationSamples: { pulse: number; breathing: number; expression: number };
};

export const EXPRESSION_LABELS: Record<number, string> = {
  0: 'Unspecified',
  1: 'Angry',
  2: 'Contempt',
  3: 'Disgust',
  4: 'Fear',
  5: 'Happy',
  6: 'Neutral',
  7: 'Sad',
  8: 'Surprise',
};

const CALIBRATION_MS = 15_000;
const MIN_BASELINE_SAMPLES = 2;
const WINDOW_SIZE = 6;
const TELL_COOLDOWN_MS = 8_000;

export const PULSE_TELL_THRESHOLD = 7;
export const BREATHING_TELL_THRESHOLD = 3.5;

function latest<T>(samples?: T[] | null): T | null {
  return samples?.length ? samples[samples.length - 1] : null;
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
  if (best?.type === undefined || best.type === null || best.type === 0 || (best.confidence ?? 0) < 55) return null;
  return { type: best.type, confidence: best.confidence ?? 0 };
}

function formatSigned(value: number, digits = 0): string {
  return `${value >= 0 ? '+' : ''}${value.toFixed(digits)}`;
}

export class SignalTracker {
  private startedAt: number;
  private pulseBaseline: number[] = [];
  private breathingBaseline: number[] = [];
  private expressionBaseline: number[] = [];
  private pulseWindow: number[] = [];
  private breathingWindow: number[] = [];
  private seen: { pulse: string | null; breathing: string | null; hrv: string | null; expression: string | null } = {
    pulse: null,
    breathing: null,
    hrv: null,
    expression: null,
  };
  private baseline: { pulse: number; breathing: number | null; expression: number | null } | null = null;
  private lastTellAt = 0;
  private pending = new Map<TellKind, { direction: number; at: number }>();
  private latched = new Set<TellKind>();

  changeTopic() {
    this.pending.clear();
    this.pulseWindow = [];
    this.breathingWindow = [];
  }

  private confirmed(kind: TellKind, fresh: boolean, direction: number, now: number) {
    if (!fresh) return false;
    const previous = this.pending.get(kind);
    this.pending.delete(kind);
    if (!direction) {
      this.latched.delete(kind);
      return false;
    }
    if (this.latched.has(kind) || now - this.lastTellAt < TELL_COOLDOWN_MS) return false;
    if (previous?.direction === direction && now - previous.at <= 5000) {
      this.latched.add(kind);
      return true;
    }
    this.pending.set(kind, { direction, at: now });
    return false;
  }

  constructor(now = Date.now(), private readonly pulseOnly = false) {
    this.startedAt = now;
  }

  restartCalibration(now = Date.now()) {
    this.startedAt = now;
    this.pulseBaseline = [];
    this.breathingBaseline = [];
    this.expressionBaseline = [];
    this.pulseWindow = [];
    this.breathingWindow = [];
    this.seen = { pulse: null, breathing: null, hrv: null, expression: null };
    this.baseline = null;
    this.lastTellAt = 0;
    this.pending.clear();
    this.latched.clear();
  }

  ingest(metrics: SmartMetrics, now = Date.now()): SignalSnapshot {
    const pulseSample = latest(metrics.cardio?.pulseRate);
    const breathingSample = this.pulseOnly ? null : latest(metrics.breathing?.rate);
    const hrvSample = latest(metrics.cardio?.hrv);
    const expressionSample = this.pulseOnly ? null : latest(metrics.face?.expression);

    const pulse = pulseSample?.stable && (pulseSample.confidence ?? 0) >= 40 && typeof pulseSample.value === 'number'
      ? pulseSample.value
      : null;
    const breathing = breathingSample?.stable && (breathingSample.confidence ?? 0) >= 45 && typeof breathingSample.value === 'number'
      ? breathingSample.value
      : null;
    const hrv = hrvSample?.stable && (hrvSample.confidence ?? 0) >= 50 && typeof hrvSample.rmssd === 'number'
      ? hrvSample.rmssd
      : null;
    const expression = bestExpression(expressionSample);

    const freshPulse = this.isNewSample('pulse', pulseSample);
    const freshBreath = this.isNewSample('breathing', breathingSample);
    const freshFace = this.isNewSample('expression', expressionSample);
    const monitoring = Boolean(this.baseline);
    if (pulse !== null && freshPulse) {
      if (!this.baseline) this.pulseBaseline.push(pulse);
      else this.push(this.pulseWindow, pulse);
    }
    if (breathing !== null && freshBreath) {
      if (!this.baseline) this.breathingBaseline.push(breathing);
      else this.push(this.breathingWindow, breathing);
    }
    if (expression && freshFace) {
      if (!this.baseline) this.expressionBaseline.push(expression.type);
    }
    if (hrvSample) {
      this.isNewSample('hrv', hrvSample);
    }

    const elapsed = Math.max(0, now - this.startedAt);
    if (
      !this.baseline
      && elapsed >= CALIBRATION_MS
      && this.pulseBaseline.length >= MIN_BASELINE_SAMPLES
      && (this.pulseOnly || this.breathingBaseline.length >= MIN_BASELINE_SAMPLES)
    ) {
      this.baseline = {
        pulse: average(this.pulseBaseline)!,
        breathing: average(this.breathingBaseline),
        expression: this.mode(this.expressionBaseline),
      };
    }

    const pulseCurrent = this.baseline ? average(this.pulseWindow) ?? pulse : pulse;
    const breathingCurrent = this.baseline ? average(this.breathingWindow) ?? breathing : breathing;
    const pulseDelta = pulseCurrent !== null && this.baseline ? pulseCurrent - this.baseline.pulse : null;
    const breathingDelta = breathingCurrent !== null && this.baseline?.breathing != null ? breathingCurrent - this.baseline.breathing : null;
    const expressionShift = Boolean(
      expression
      && this.baseline?.expression !== null
      && this.baseline?.expression !== undefined
      && expression.type !== this.baseline.expression,
    );

    let tell: TellKind | null = null;
    let tellDetail: TellDetail | null = null;

    if (this.baseline && monitoring) {
      const base = this.baseline;
      const breathChange = breathing === null || base.breathing === null ? 0 : breathing - base.breathing;
      const up = this.confirmed('pulse', freshPulse,
        pulse !== null && pulse - base.pulse >= PULSE_TELL_THRESHOLD ? 1 : 0, now);
      const breath = this.confirmed('breathing', freshBreath,
        Math.abs(breathChange) >= BREATHING_TELL_THRESHOLD ? Math.sign(breathChange) : 0, now);
      const face = this.confirmed('expression', freshFace, expressionShift && expression ? expression.type : 0, now);
      if (up && pulse !== null) {
        const delta = formatSigned(pulse - base.pulse) + ' bpm';
        tellDetail = { kind: 'pulse', current: pulse, baseline: base.pulse, delta, summary: 'Pulse ' + delta + ' vs baseline' };
      } else if (breath && breathing !== null && base.breathing !== null) {
        const delta = formatSigned(breathChange, 1) + ' /min';
        tellDetail = { kind: 'breathing', current: breathing, baseline: base.breathing, delta, summary: 'Breathing ' + delta + ' vs baseline' };
      } else if (face && expression && base.expression !== null) {
        const baseline = EXPRESSION_LABELS[base.expression];
        const current = EXPRESSION_LABELS[expression.type];
        tellDetail = { kind: 'expression', current, baseline, delta: expression.confidence + '%', summary: 'Expression shift: ' + baseline + ' → ' + current };
      }
      if (tellDetail) {
        tell = tellDetail.kind;
        this.lastTellAt = now;
        this.pending.clear();
      }
    }

    const phase: SignalSnapshot['phase'] = this.baseline
      ? 'monitoring'
      : elapsed < CALIBRATION_MS ? 'calibrating' : 'settling';

    return {
      phase,
      fresh: (freshPulse && pulse !== null) || (freshBreath && breathing !== null) || (freshFace && !!expression),
      progress: Math.min(100, Math.round((elapsed / CALIBRATION_MS) * 100)),
      pulse: pulseCurrent,
      pulseDelta,
      breathing: breathingCurrent,
      breathingDelta,
      baselinePulse: this.baseline ? this.baseline.pulse : null,
      baselineBreathing: this.baseline ? this.baseline.breathing : null,
      baselineExpression: this.baseline?.expression != null ? (EXPRESSION_LABELS[this.baseline.expression] ?? null) : null,
      expressionName: expression ? (EXPRESSION_LABELS[expression.type] ?? null) : null,
      expressionConfidence: expression ? expression.confidence : null,
      hrv,
      expressionShift,
      tell,
      tellDetail,
      calibrationSamples: {
        pulse: this.pulseBaseline.length,
        breathing: this.breathingBaseline.length,
        expression: this.expressionBaseline.length,
      },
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

  private isNewSample(
    channel: 'pulse' | 'breathing' | 'hrv' | 'expression',
    sample: { timestamp?: number | string | bigint | { toString(): string } | null } | null,
  ): boolean {
    if (!sample) return false;
    if (sample.timestamp === undefined || sample.timestamp === null) return true;
    const key = String(sample.timestamp);
    const prior = this.seen[channel];
    if (prior !== null && (key === prior || Number(key) < Number(prior))) return false;
    this.seen[channel] = key;
    return true;
  }
}
