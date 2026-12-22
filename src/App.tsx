import { useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BookOpen,
  Camera,
  Check,
  ChevronRight,
  Clock3,
  Eye,
  Fingerprint,
  LockKeyhole,
  Pause,
  RotateCcw,
  Scale,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { SignalTracker, type SignalSnapshot, type SmartMetrics, type TellDetail } from './signalTracker';
import { getVerdictOutcome, topics, verdicts, type ReactionKind, type VerdictId } from './story';
import type { NarratorCapabilities, NarratorFrame } from './env';

type AppMode = 'consent' | 'calibrating' | 'interrogation' | 'ended' | 'error';

type CompromisedRecord = {
  topicId: string;
  kind: ReactionKind;
  detail: string;
  source: 'live' | 'demo';
  id: number;
};

type CompromisedMap = Record<string, CompromisedRecord>;

const emptySignals: SignalSnapshot = {
  phase: 'calibrating',
  progress: 0,
  pulse: null,
  pulseDelta: null,
  breathing: null,
  breathingDelta: null,
  baselinePulse: null,
  baselineBreathing: null,
  baselineExpression: null,
  expressionName: null,
  expressionConfidence: null,
  hrv: null,
  expressionShift: false,
  tell: null,
  tellDetail: null,
  calibrationSamples: { pulse: 0, breathing: 0, expression: 0 },
};

const defaultCapabilities: NarratorCapabilities = {
  pulse: true,
  breathing: true,
  expressions: true,
};

function signed(value: number | null, digits = 0): string {
  if (value === null) return '—';
  return `${value >= 0 ? '+' : ''}${value.toFixed(digits)}`;
}

// @smartspectra/node-sdk PixelFormat values (0 = kRGB)
const PIXEL_BGR = 1;
const PIXEL_RGBA = 2;
const PIXEL_BGRA = 3;

function drawFrameToCanvas(canvas: HTMLCanvasElement, frame: NarratorFrame) {
  const context = canvas.getContext('2d');
  if (!context) return;
  const { buffer, width, height, stride, pixelFormat } = frame;
  if (!width || !height || !buffer.length) return;
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }

  const imageData = context.createImageData(width, height);
  const target = imageData.data;

  if (pixelFormat === PIXEL_RGBA || pixelFormat === PIXEL_BGRA) {
    const swapRB = pixelFormat === PIXEL_BGRA;
    for (let y = 0; y < height; y++) {
      let source = y * stride;
      let dest = y * width * 4;
      for (let x = 0; x < width; x++, source += 4, dest += 4) {
        target[dest] = swapRB ? buffer[source + 2] : buffer[source];
        target[dest + 1] = buffer[source + 1];
        target[dest + 2] = swapRB ? buffer[source] : buffer[source + 2];
        target[dest + 3] = 255;
      }
    }
  } else {
    // kRGB (0) or kBGR (1)
    const swapRB = pixelFormat === PIXEL_BGR;
    for (let y = 0; y < height; y++) {
      let source = y * stride;
      let dest = y * width * 4;
      for (let x = 0; x < width; x++, source += 3, dest += 4) {
        target[dest] = swapRB ? buffer[source + 2] : buffer[source];
        target[dest + 1] = buffer[source + 1];
        target[dest + 2] = swapRB ? buffer[source] : buffer[source + 2];
        target[dest + 3] = 255;
      }
    }
  }

  context.putImageData(imageData, 0, 0);
}

export default function App() {
  const [mode, setMode] = useState<AppMode>('consent');
  const [consented, setConsented] = useState(false);
  const [signals, setSignals] = useState<SignalSnapshot>(emptySignals);
  const [capabilities, setCapabilities] = useState<NarratorCapabilities>(defaultCapabilities);
  const [activeTopicId, setActiveTopicId] = useState(topics[0].id);
  const [visitedTopics, setVisitedTopics] = useState<string[]>([topics[0].id]);
  const [compromised, setCompromised] = useState<CompromisedMap>({});
  const [debriefSnapshot, setDebriefSnapshot] = useState<CompromisedRecord[]>([]);
  const [verdict, setVerdict] = useState<VerdictId | null>(null);
  const [sessionEndedReason, setSessionEndedReason] = useState<'verdict' | 'timeout' | 'manual' | 'sdk'>('manual');
  const [tell, setTell] = useState<CompromisedRecord | null>(null);
  const [gameTime, setGameTime] = useState(300);
  const [error, setError] = useState('');
  const [sensorGuidance, setSensorGuidance] = useState('');
  const [helpOpen, setHelpOpen] = useState(false);

  const trackerRef = useRef(new SignalTracker());
  const topicRef = useRef(activeTopicId);
  const handledTopicsRef = useRef(new Set<string>());
  const compromisedRef = useRef<CompromisedMap>({});
  const endingRef = useRef(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const frameRef = useRef<NarratorFrame | null>(null);
  const sessionRef = useRef(false);
  const modeRef = useRef<AppMode>(mode);
  const tellIdRef = useRef(0);

  useEffect(() => {
    modeRef.current = mode;
  }, [mode]);

  useEffect(() => {
    const unsubscribers = [
      window.narratorSpectra.on('narrator:capabilities', (payload) => {
        const next = payload as Partial<NarratorCapabilities>;
        setCapabilities({
          pulse: next.pulse ?? true,
          breathing: next.breathing ?? true,
          expressions: next.expressions ?? false,
        });
      }),
      window.narratorSpectra.on('narrator:metrics', (payload) => {
        if (!sessionRef.current) return;
        const snapshot = trackerRef.current.ingest(payload as SmartMetrics);
        setSignals(snapshot);
        if (snapshot.phase === 'monitoring' && modeRef.current === 'calibrating') {
          setMode('interrogation');
        }
        if (snapshot.tell && modeRef.current === 'interrogation') {
          handleTell(snapshot.tell, snapshot.tellDetail, 'live');
        }
      }),
      window.narratorSpectra.on('narrator:validation', (payload) => {
        if (!sessionRef.current) return;
        const { hint } = payload as { hint?: string };
        if (hint) setSensorGuidance(hint);
      }),
      window.narratorSpectra.on('narrator:error', (payload) => {
        const { message, retryable } = payload as { message: string; retryable?: boolean };
        if (sessionRef.current) {
          void failSession(`${message}${retryable ? ' You can try again.' : ''}`);
        }
      }),
      window.narratorSpectra.on('narrator:ended', () => {
        if (sessionRef.current) {
          void endCase('sdk');
        }
      }),
      window.narratorSpectra.on('narrator:status', () => { /* informational */ }),
      window.narratorSpectra.on('narrator:frame', (payload) => {
        if (!sessionRef.current) return;
        frameRef.current = payload as NarratorFrame;
      }),
    ];

    return () => {
      for (const unsubscribe of unsubscribers) unsubscribe();
      if (sessionRef.current) {
        sessionRef.current = false;
        void window.narratorSpectra.stopSession();
      }
    };
  }, []);

  // Draw the most recent main-process frame onto the preview canvas.
  useEffect(() => {
    if (mode !== 'calibrating' && mode !== 'interrogation') return;
    let raf = 0;
    let lastDrawnAt = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const canvas = canvasRef.current;
      const frame = frameRef.current;
      if (!canvas || !frame) return;
      const now = performance.now();
      if (now - lastDrawnAt < 60) return;
      lastDrawnAt = now;
      drawFrameToCanvas(canvas, frame);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [mode]);

  useEffect(() => {
    if (mode !== 'interrogation') return;
    const timer = window.setInterval(() => setGameTime((value) => {
      if (value <= 1) {
        void endCase('timeout');
        return 0;
      }
      return value - 1;
    }), 1000);
    return () => window.clearInterval(timer);
  }, [mode]);

  useEffect(() => {
    if (mode !== 'calibrating') return;
    const startedAt = Date.now();
    const timer = window.setInterval(() => setSignals((current) => (
      current.phase === 'calibrating'
        ? { ...current, progress: Math.min(100, Math.round(((Date.now() - startedAt) / 15_000) * 100)) }
        : current
    )), 250);
    return () => window.clearInterval(timer);
  }, [mode]);

  function handleTell(
    kind: ReactionKind,
    detail: TellDetail | null = null,
    source: 'live' | 'demo' = 'demo',
    topicId = topicRef.current,
  ) {
    if (handledTopicsRef.current.has(topicId)) return;
    handledTopicsRef.current.add(topicId);

    const summary = source === 'demo'
      ? 'Scripted demo cue (no sensor reading)'
      : detail?.summary ?? `Live ${kind} shift vs session baseline`;

    const record: CompromisedRecord = {
      topicId,
      kind,
      detail: summary,
      source,
      id: ++tellIdRef.current,
    };

    const nextMap = { ...compromisedRef.current, [topicId]: record };
    compromisedRef.current = nextMap;
    setCompromised(nextMap);
    setTell(record);
  }

  async function beginCase() {
    if (!consented) return;
    setError('');
    setSensorGuidance('');
    endingRef.current = false;
    setMode('calibrating');
    setSignals(emptySignals);
    setCapabilities(defaultCapabilities);
    setGameTime(300);
    compromisedRef.current = {};
    setCompromised({});
    setDebriefSnapshot([]);
    setVerdict(null);
    handledTopicsRef.current = new Set<string>();
    setTell(null);
    setActiveTopicId(topics[0].id);
    setVisitedTopics([topics[0].id]);
    topicRef.current = topics[0].id;
    trackerRef.current = new SignalTracker();
    frameRef.current = null;

    const result = await window.narratorSpectra.startSession();
    if (!result.ok) {
      await failSession(result.message);
      return;
    }
    sessionRef.current = true;
    if (typeof result.expressions === 'boolean') {
      setCapabilities({ pulse: true, breathing: true, expressions: result.expressions });
    }
  }

  async function endCase(
    reason: 'verdict' | 'timeout' | 'manual' | 'sdk' = 'manual',
    chosenVerdict: VerdictId | null = null,
  ) {
    if (endingRef.current) return;
    endingRef.current = true;

    // Keep only non-biometric fictional story outcomes for the immediate debrief
    // screen; raw readings, baselines, and camera frames are cleared right now.
    const summaryForDebrief = Object.values(compromisedRef.current).map((item) => ({
      ...item,
      detail: item.source === 'demo' ? 'Scripted demo cue' : 'Triggered by in-session shift (raw reading cleared)',
    }));

    if (sessionRef.current) {
      sessionRef.current = false;
      await window.narratorSpectra.stopSession();
    }

    trackerRef.current = new SignalTracker();
    frameRef.current = null;
    handledTopicsRef.current = new Set<string>();
    compromisedRef.current = {};
    setSignals(emptySignals);
    setTell(null);
    setCompromised({});
    setDebriefSnapshot(reason === 'verdict' || reason === 'timeout' ? summaryForDebrief : []);
    setVerdict(chosenVerdict);
    setSessionEndedReason(reason);
    setMode('ended');
  }

  async function failSession(message: string) {
    if (endingRef.current) return;
    endingRef.current = true;
    if (sessionRef.current) {
      sessionRef.current = false;
      await window.narratorSpectra.stopSession();
    }
    trackerRef.current = new SignalTracker();
    frameRef.current = null;
    handledTopicsRef.current = new Set<string>();
    compromisedRef.current = {};
    setSignals(emptySignals);
    setTell(null);
    setCompromised({});
    setDebriefSnapshot([]);
    setVerdict(null);
    setError(message);
    setMode('error');
  }

  function chooseTopic(id: string) {
    topicRef.current = id;
    setActiveTopicId(id);
    setVisitedTopics((current) => (current.includes(id) ? current : [...current, id]));
    setTell(compromisedRef.current[id] ?? null);
  }

  function restart() {
    setConsented(false);
    setMode('consent');
    endingRef.current = false;
    compromisedRef.current = {};
    handledTopicsRef.current = new Set<string>();
    setSignals(emptySignals);
    setCompromised({});
    setDebriefSnapshot([]);
    setVerdict(null);
    setTell(null);
    setError('');
    setSensorGuidance('');
  }

  const currentTopic = topics.find((topic) => topic.id === activeTopicId) ?? topics[0];
  const activeTell = tell?.topicId === activeTopicId ? tell : (compromised[activeTopicId] ?? null);
  const compromisedCount = Object.keys(compromised).length;
  const clock = `${String(Math.floor(gameTime / 60)).padStart(2, '0')}:${String(gameTime % 60).padStart(2, '0')}`;
  const isCapturing = mode === 'calibrating' || mode === 'interrogation';

  const storyLine = activeTell
    ? currentTopic.reactions[activeTell.kind]
    : currentTopic.alibi;

  const calibrationLabel = signals.phase === 'calibrating'
    ? '15-SECOND SETTLING PHASE'
    : signals.phase === 'settling' ? 'WAITING FOR STABLE SIGNALS' : 'SIGNAL CUES LIVE';

  const debriefLiveCount = debriefSnapshot.filter((item) => item.source === 'live').length;
  const verdictCopy = verdict ? getVerdictOutcome(verdict, debriefSnapshot.length, debriefLiveCount) : null;
  const canDemoTrigger = mode === 'interrogation' && !compromised[activeTopicId];

  const activeMetricSummary = capabilities.expressions
    ? 'Pulse, breathing, and expression samples are used only in memory for this scene.'
    : 'Pulse and breathing-rate samples are used only in memory for this scene.';

  return (
    <main className="noir-shell" data-corruption={Math.min(5, compromisedCount)}>
      <header className="masthead">
        <a className="game-brand" href="#case" aria-label="Unreliable Narrator">
          <span className="brand-glyph">UN</span>
          <span>UNRELIABLE<br /><b>NARRATOR</b></span>
        </a>
        <div className="case-meta">
          <span>CASE FILE 07—A</span>
          <span className="meta-divider" />
          <span>BLACKWATER PIER</span>
        </div>
        <div className={`camera-state ${isCapturing ? 'active' : ''}`}>
          <span className="camera-light" />
          {isCapturing ? 'CAMERA ACTIVE' : 'CAMERA OFF'}
        </div>
        <button
          className="help-button"
          aria-label="Privacy and story signal information"
          onClick={() => setHelpOpen((value) => !value)}
        >
          <ShieldAlert size={17} />
        </button>
      </header>

      {mode === 'consent' || mode === 'error' ? (
        <section className="briefing-screen" id="case">
          <div className="briefing-copy">
            <div className="eyebrow"><span className="eyebrow-line" /> AN INTERROGATION IN FIVE CLUES</div>
            <h1>The truth is<br />a <em>moving target.</em></h1>
            <p className="briefing-lede">
              At 11:40 PM, someone opened the harbor ledger. Mara Voss says she was already home.
              The tide—and your own case file—say otherwise.
            </p>
            <div className="suspect-card">
              <div className="suspect-monogram">MV</div>
              <div>
                <span>PRIME SUSPECT</span>
                <strong>Mara Voss</strong>
                <small>Harbor night clerk · 8 years on the pier</small>
              </div>
              <span className="suspect-mark">?</span>
            </div>
            <div className="consent-panel">
              <div className="panel-heading"><LockKeyhole size={17} /><strong>Signal-responsive story mode</strong></div>
              <p>
                With your permission, the game uses live SmartSpectra signals (pulse, breathing rate, and
                expressions when authorized) to trigger fictional dialogue interruptions and rewrite clues in your
                notebook. These signals cannot reveal feelings, bias, intent, or truthfulness.
              </p>
              <label className="consent-check">
                <input
                  type="checkbox"
                  checked={consented}
                  onChange={(event) => setConsented(event.target.checked)}
                />
                <span>I understand this is a fictional effect and I choose to use my camera for this scene.</span>
              </label>
              {error && <p className="error-copy" role="alert">{error}</p>}
              <button className="start-button" disabled={!consented} onClick={() => void beginCase()}>
                <Camera size={16} /> Open the case <ChevronRight size={17} />
              </button>
              <small className="privacy-footnote">
                <Eye size={13} /> Camera access begins after you continue. No video or readings are saved. SDK telemetry is disabled.
              </small>
            </div>
          </div>
          <div className="briefing-art" aria-hidden="true">
            <div className="rain-lines" />
            <div className="moon" />
            <div className="pier-line" />
            <div className="dock-building">
              <div className="window-lit" />
              <div className="window-dark" />
              <div className="door" />
            </div>
            <div className="waterline water-a" />
            <div className="waterline water-b" />
            <div className="art-stamp">11:40<br /><span>PM</span></div>
            <span className="art-credit">BLACKWATER · LOW TIDE</span>
          </div>
        </section>
      ) : mode === 'ended' ? (
        <section className="ended-screen">
          <span className="ending-icon">
            {verdictCopy ? <Scale size={24} /> : <Check size={25} />}
          </span>
          <div className="eyebrow">
            <span className="eyebrow-line" />
            {verdictCopy ? verdictCopy.eyebrow : sessionEndedReason === 'timeout' ? 'TIME EXPIRED · CASE CLOSED' : 'CASE CLOSED'}
          </div>
          <h1>
            {verdictCopy ? verdictCopy.title : <>The room is quiet<br /><em>again.</em></>}
          </h1>
          <p>
            {verdictCopy
              ? verdictCopy.body
              : 'Your camera session has ended. The live readings, session baseline, and temporary session state have been cleared from memory.'}
          </p>

          {(verdictCopy || debriefSnapshot.length > 0) && (
            <div className="debrief-panel">
              <div className="debrief-header">
                <span>HOW THE NARRATOR EDITED YOUR FILE</span>
                <small>{debriefSnapshot.length} / 5 COMPROMISED</small>
              </div>
              <div className="debrief-list">
                {topics.map((topic, index) => {
                  const record = debriefSnapshot.find((item) => item.topicId === topic.id);
                  return (
                    <div key={topic.id} className={`debrief-row ${record ? 'compromised' : ''}`}>
                      <span className="debrief-num">0{index + 1}</span>
                      <div className="debrief-content">
                        <strong>{topic.short}</strong>
                        {record ? (
                          <>
                            <p className="debrief-old">{topic.cleanNote}</p>
                            <p className="debrief-new">{topic.rewrittenNote}</p>
                          </>
                        ) : (
                          <p className="debrief-clean">{topic.cleanNote}</p>
                        )}
                      </div>
                      <span className={`debrief-badge ${record ? 'bad' : ''}`}>
                        {record ? (record.source === 'demo' ? 'DEMO CUE' : 'COMPROMISED') : 'CLEAN'}
                      </span>
                    </div>
                  );
                })}
              </div>
              {verdictCopy && <div className="debrief-moral"><AlertTriangle size={13} /> {verdictCopy.moral}</div>}
            </div>
          )}

          <div className="cleared-banner">
            <ShieldAlert size={13} /> Camera off · Raw signal readings, baselines, and frames cleared from memory.
          </div>

          <button className="start-button" onClick={restart}>
            <RotateCcw size={15} /> Return to case file
          </button>
        </section>
      ) : (
        <section className="interrogation-layout" id="case">
          <div className="scene-column">
            <div className="scene-topline">
              <div className="scene-label">
                <span className="rec-dot" /> LIVE INTERROGATION
                <span className="scene-divider">/</span>
                {mode === 'calibrating' ? 'TAKING YOUR BASELINE' : `${compromisedCount} / 5 COMPROMISED`}
              </div>
              <div className={`clock ${gameTime <= 60 ? 'urgent' : ''}`}>
                <Clock3 size={14} /> {mode === 'interrogation' ? clock : '05:00'}
              </div>
            </div>

            <div className={`scene-art tension-${Math.min(5, compromisedCount)}`}>
              <div className="blind-lines" />
              <div className="table-lamp">
                <div className="lamp-shade" />
                <div className="lamp-stem" />
                <div className="lamp-pool" />
              </div>
              <div className="mara-shadow">
                <div className="mara-head" />
                <div className="mara-body" />
                <div className="mara-coat" />
              </div>
              <div className="tension-vignette" />
              <span className="scene-caption">
                INTERROGATION ROOM 2 · {currentTopic.timestamp}
              </span>
              <div className="rain-pane" />
            </div>

            {mode === 'calibrating' ? (
              <div className="calibration-card">
                <div className="calibration-heading">
                  <Activity size={17} />
                  <div>
                    <strong>Let the room settle.</strong>
                    <span>We’re establishing a session-only signal baseline while you read the file.</span>
                  </div>
                  <b>{signals.progress}%</b>
                </div>
                <div className="progress-track"><i style={{ width: `${signals.progress}%` }} /></div>
                <div className="calibration-state">
                  <span>{calibrationLabel}</span>
                  <small>
                    {signals.phase === 'settling'
                      ? 'SmartSpectra needs a few more stable samples before live cues can fire. You can begin questioning while it settles.'
                      : activeMetricSummary}
                  </small>
                </div>
                <button
                  className="continue-story"
                  disabled={signals.progress < 100}
                  onClick={() => setMode('interrogation')}
                >
                  {signals.progress < 100 ? 'Reading the case briefing…' : 'Continue to the first question'}
                  <ChevronRight size={15} />
                </button>
              </div>
            ) : (
              <div
                className={`dialogue-card ${activeTell ? 'glitching' : ''}`}
                key={`${currentTopic.id}-${activeTell?.id ?? 'base'}`}
              >
                <div className="speaker-line">
                  <span className="speaker-mark">MV</span>
                  <span>MARA VOSS</span>
                  {activeTell && (
                    <b>
                      <Sparkles size={12} />
                      {activeTell.source === 'demo' ? 'DEMO CUE · SCRIPTED' : 'COMPROMISED · FICTION'}
                    </b>
                  )}
                </div>
                <p className="dialogue-text">{storyLine}</p>
                {activeTell && (
                  <div className="fiction-note">
                    <AlertTriangle size={13} />
                    <span>{activeTell.detail} — scripted narrator reaction, not proof of motive or truth.</span>
                  </div>
                )}
                <div className="your-prompt">{currentTopic.prompt}</div>
              </div>
            )}

            <div className="topic-picker">
              <div className="topic-heading">
                <span>CHOOSE A LINE OF QUESTIONING</span>
                <small>{visitedTopics.length} / 5 asked · {compromisedCount} / 5 compromised</small>
              </div>
              <div className="topic-list">
                {topics.map((topic, index) => (
                  <button
                    key={topic.id}
                    className={`topic-button ${activeTopicId === topic.id ? 'selected' : ''} ${compromised[topic.id] ? 'corrupted' : ''}`}
                    onClick={() => chooseTopic(topic.id)}
                  >
                    <span className="topic-number">0{index + 1}</span>
                    <span>{topic.short}</span>
                    {compromised[topic.id] && <span className="altered-tag">COMPROMISED</span>}
                  </button>
                ))}
              </div>

              {mode === 'interrogation' && (
                <div className="verdict-bar">
                  <div className="verdict-label">
                    <Scale size={13} />
                    <span>{visitedTopics.length >= 3 ? 'READY TO CLOSE THE FILE' : 'CALL THE VERDICT ANYTIME'}</span>
                  </div>
                  <div className="verdict-buttons">
                    {verdicts.map((option) => (
                      <button
                        key={option.id}
                        className={`verdict-btn ${option.id === 'confront' ? 'highlight' : ''}`}
                        title={option.sublabel}
                        onClick={() => void endCase('verdict', option.id)}
                      >
                        {option.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          <aside className="side-column">
            <section className="signal-panel">
              <div className="panel-top">
                <div>
                  <span className="eyebrow"><Activity size={13} /> LIVE SIGNAL</span>
                  <small>{signals.phase === 'monitoring' ? 'RELATIVE TO THIS SESSION' : 'WARMING UP'}</small>
                </div>
                <span className={`signal-pill ${signals.phase === 'monitoring' ? 'online' : ''}`}>
                  <i />{signals.phase === 'monitoring' ? 'LIVE' : 'WAIT'}
                </span>
              </div>

              <div className="signal-readings">
                <div className="reading">
                  <span>PULSE</span>
                  <strong>{signals.pulse === null ? '—' : Math.round(signals.pulse)} <small>bpm</small></strong>
                  <em>{signed(signals.pulseDelta)} <small>bpm</small></em>
                </div>
                <div className="reading">
                  <span>BREATHING</span>
                  <strong>{signals.breathing === null ? '—' : signals.breathing.toFixed(1)} <small>/min</small></strong>
                  <em>{signed(signals.breathingDelta, 1)} <small>/min</small></em>
                </div>
              </div>

              <div className="hrv-readout">
                <span>HRV · RMSSD</span>
                <b>{signals.hrv === null ? '—' : Math.round(signals.hrv)}</b>
                <small>{signals.hrv === null ? 'not requested in capture profile' : 'context only · no trigger'}</small>
              </div>
              <div className="expression-readout">
                <Fingerprint size={14} />
                <span>Expression signal</span>
                <b>
                  {!capabilities.expressions
                    ? 'NOT AUTHORIZED'
                    : signals.expressionName
                      ? `${signals.expressionName.toUpperCase()}${signals.expressionShift ? ' · SHIFT' : ''}`
                      : 'WAITING'}
                </b>
              </div>
              <div className="baseline-caption">
                {sensorGuidance || 'These are signal changes, not evidence of emotion or honesty.'}
              </div>

              <div className="camera-preview-frame">
                <canvas ref={canvasRef} aria-label="Live camera preview" />
                <span><Camera size={12} /> LIVE PREVIEW · ON DEVICE</span>
              </div>

              <button className="end-button" onClick={() => void endCase('manual')}>
                <Pause size={14} /> End and clear session
              </button>
              <button
                className="demo-trigger"
                disabled={!canDemoTrigger}
                onClick={() => handleTell('demo', null, 'demo')}
              >
                <Sparkles size={13} />
                {compromised[activeTopicId] ? 'Topic already compromised' : 'Demo cue · preview the story twist'}
              </button>
            </section>

            <section className="notebook-panel">
              <div className="notebook-header">
                <div><BookOpen size={15} /><span>FIELD NOTES</span></div>
                <small>PRIVATE · THIS SESSION</small>
              </div>
              <div className="notebook-body">
                {topics.map((topic, index) => {
                  const record = compromised[topic.id];
                  return (
                    <div key={topic.id} className={`note-entry ${record ? 'rewritten' : ''}`}>
                      <span>0{index + 1}</span>
                      <div className="note-copy">
                        {record ? (
                          <>
                            <p className="note-crossed">{topic.cleanNote}</p>
                            <p className="note-replacement">{topic.rewrittenNote}</p>
                          </>
                        ) : (
                          <p>{topic.cleanNote}</p>
                        )}
                      </div>
                      {record && (
                        <b>{record.source === 'demo' ? 'DEMO' : 'COMPROMISED'}</b>
                      )}
                    </div>
                  );
                })}
              </div>
              <div className="notebook-warning">
                <AlertTriangle size={13} /> Fictional notebook corruption · not a player assessment
              </div>
            </section>

            <details
              className="privacy-details"
              open={helpOpen}
              onToggle={(event) => setHelpOpen((event.currentTarget as HTMLDetailsElement).open)}
            >
              <summary><ShieldAlert size={13} /> Camera, data &amp; signal details</summary>
              <p>
                Camera access begins only after consent and your choice to open the case. Video and readings stay
                in memory for this scene, are not sent to an LLM, and are cleared when you end it. SmartSpectra
                telemetry is disabled. Its API-key validation still needs a network connection. Story reactions
                are scripted fiction; they cannot determine feelings, intent, bias, or truthfulness.
              </p>
            </details>
          </aside>
        </section>
      )}

      <footer className="case-footer">
        <span>CASE 07—A <i /> BLACKWATER PIER</span>
        <span><ShieldAlert size={13} /> FICTIONAL SIGNAL CUES · NOT A PSYCHOLOGICAL ASSESSMENT</span>
      </footer>
    </main>
  );
}
