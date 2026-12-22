import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SignalTracker, type SmartMetrics } from './signalTracker';

function metrics(
  timestamp: number | undefined,
  pulse: number,
  breathing: number,
  confidence = 90,
  expressionType = 6,
): SmartMetrics {
  return {
    cardio: {
      pulseRate: [{ timestamp, value: pulse, confidence, stable: confidence >= 40 }],
      hrv: [{ timestamp, rmssd: 34, confidence: 70, stable: true }],
    },
    breathing: { rate: [{ timestamp, value: breathing, confidence, stable: confidence >= 45 }] },
    face: { expression: [{ timestamp, stable: true, scores: [{ type: expressionType, confidence: 85 }] }] },
  };
}

test('waits for 15 seconds and enough stable pulse and breathing samples before baseline', () => {
  const tracker = new SignalTracker(0);
  const first = tracker.ingest(metrics(1, 72, 14), 1_000);
  assert.equal(first.phase, 'calibrating');
  assert.equal(first.tell, null);
  assert.equal(first.baselinePulse, null);

  const second = tracker.ingest(metrics(2, 73, 15), 16_000);
  assert.equal(second.phase, 'monitoring');
  assert.equal(second.pulseDelta, 0.5);
  assert.equal(second.breathingDelta, 0.5);
  assert.equal(second.baselinePulse, 72.5);
  assert.equal(second.baselineBreathing, 14.5);
  assert.equal(second.baselineExpression, 'Neutral');
});

test('does not baseline from unstable samples', () => {
  const tracker = new SignalTracker(0);
  tracker.ingest(metrics(1, 72, 14, 20), 16_000);
  const result = tracker.ingest(metrics(2, 73, 15, 20), 20_000);
  assert.equal(result.phase, 'settling');
  assert.equal(result.pulse, null);
  assert.equal(result.breathing, null);
  assert.equal(result.tell, null);
});

test('emits one pulse tell with detail and respects cooldown', () => {
  const tracker = new SignalTracker(0);
  tracker.ingest(metrics(1, 72, 14), 1_000);
  tracker.ingest(metrics(2, 72, 14), 16_000);

  const spike = tracker.ingest(metrics(3, 81, 14), 17_000);
  assert.equal(spike.tell, 'pulse');
  assert.equal(spike.pulseDelta, 9);
  assert.equal(spike.tellDetail?.delta, '+9 bpm');
  assert.equal(spike.tellDetail?.baseline, 72);

  const duringCooldown = tracker.ingest(metrics(4, 82, 14), 19_000);
  assert.equal(duringCooldown.tell, null);

  const afterCooldown = tracker.ingest(metrics(5, 82, 14), 26_000);
  assert.equal(afterCooldown.tell, 'pulse');
});

test('emits breathing tell when breathing rate drops or spikes past threshold', () => {
  const tracker = new SignalTracker(0);
  tracker.ingest(metrics(1, 72, 14), 1_000);
  tracker.ingest(metrics(2, 72, 14), 16_000);

  const heldBreath = tracker.ingest(metrics(3, 72, 10), 18_000);
  assert.equal(heldBreath.tell, 'breathing');
  assert.equal(heldBreath.breathingDelta, -4);
  assert.equal(heldBreath.tellDetail?.delta, '-4.0 /min');
});

test('emits expression tell when classified expression shifts from baseline', () => {
  const tracker = new SignalTracker(0);
  tracker.ingest(metrics(1, 72, 14, 90, 6), 1_000);
  tracker.ingest(metrics(2, 72, 14, 90, 6), 16_000);

  const shift = tracker.ingest(metrics(3, 72, 14, 90, 8), 18_000);
  assert.equal(shift.tell, 'expression');
  assert.equal(shift.expressionShift, true);
  assert.equal(shift.tellDetail?.summary, 'Expression shift: Neutral → Surprise');
});

test('accepts samples even when timestamp is missing', () => {
  const tracker = new SignalTracker(0);
  tracker.ingest(metrics(undefined, 70, 14), 1_000);
  const ready = tracker.ingest(metrics(undefined, 72, 14), 16_000);
  assert.equal(ready.phase, 'monitoring');
  assert.equal(ready.baselinePulse, 71);
});

test('only reports HRV after a stable confident sample and never uses it as a tell', () => {
  const tracker = new SignalTracker(0);
  tracker.ingest(metrics(1, 72, 14), 1_000);
  const calibrated = tracker.ingest(metrics(2, 72, 14), 16_000);
  assert.equal(calibrated.hrv, 34);
  assert.equal(calibrated.tell, null);
});
