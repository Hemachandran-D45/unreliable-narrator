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
import { objections, sealOutcome, getVerdictOutcome, topics, verdicts, type ReactionKind, type VerdictId } from './story';
import { pump } from './camera';
import type { NarratorCapabilities } from './env';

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
  fresh: false,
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
  const videoRef = useRef<HTMLVideoElement>(null);
  const release = useRef<() => void>(() => {});
  const attempt = useRef(0);
  const [centered, setCentered] = useState(false);
  const [guide, setGuide] = useState(true);
  const [harborMotion, setHarborMotion] = useState(true);
  const [cameraOn, setCameraOn] = useState(false);
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  const [device, setDevice] = useState(window.narratorSpectra.windows ? 'pulse' : '');
  const nativeCanvas = useRef<HTMLCanvasElement>(null);
  const [preview, setPreview] = useState(false);
  const nativeCamera = device === 'sdk' || device === 'pulse';
  const [challenge, setChallenge] = useState<{topic: string; correct: boolean} | null>(null);
  const [sealed, setSealed] = useState('');
  const [fresh, setFresh] = useState(false);
  const lastReading = useRef(0);

  function releaseCamera() {
    attempt.current++;
    release.current();
    release.current = () => {};
    setCameraOn(false);
    setFresh(false);
    lastReading.current = 0;
  }

  useEffect(() => {
    if (!consented) return;
    navigator.mediaDevices?.enumerateDevices().then(list =>
      setDevices(list.filter(d => d.kind === 'videoinput'))).catch(() => {});
  }, [consented]);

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
      window.narratorSpectra.on('narrator:preview', payload => {
        if (!sessionRef.current || !nativeCanvas.current) return;
        const { pixels, width, height } = payload as { pixels: Uint8Array; width: number; height: number };
        const canvas = nativeCanvas.current;
        if (canvas.width !== width || canvas.height !== height) {
          canvas.width = width;
          canvas.height = height;
          canvas.parentElement?.style.setProperty('--preview-ratio', width + ' / ' + height);
        }
        canvas.getContext('2d')?.putImageData(new ImageData(new Uint8ClampedArray(pixels), width, height), 0, 0);
        setCameraOn(true);
      }),
      window.narratorSpectra.on('narrator:metrics', (payload) => {
        if (!sessionRef.current) return;
        const snapshot = trackerRef.current.ingest(payload as SmartMetrics);
        if (snapshot.fresh) {
          lastReading.current = Date.now();
          setFresh(true);
        }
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
        const { code, hint } = payload as { code: string; hint?: string };
        if (code === 'kMultipleFacesFound') {
          setConsented(false);
          void failSession('SmartSpectra detected multiple faces. Capture stopped. Only the player should be in view before restarting.');
          return;
        }
        const guidance: Record<string, string> = {
          kOk: 'Hold steady and breathe normally while readings settle.',
          kFaceTooHigh: 'Tilt the camera up slightly. Leave some room above your head.',
          kFaceTooLow: 'Lower the camera angle slightly or raise your seat. Keep your upper chest in view.',
          kFaceNotForward: 'Look straight toward the camera.',
          kFaceNotCentered: 'Move toward the center of the preview.',
          kChestNotVisible: 'Show both shoulders and your upper chest. Clear anything blocking them and move back just enough to fit.',
          kFaceTooClose: 'Move a little farther from the camera.',
          kFaceTooFar: 'Move a little closer so the camera can see your face.',
          kTooDark: 'Turn on a light in front of you.',
        };
        setSensorGuidance(guidance[code] || hint || 'Keep your face centered.');
        if (code === 'kNoFaceFound') {
          trackerRef.current.changeTopic();
          setFresh(false);
        }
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
    ];

    return () => {
      releaseCamera();
      for (const unsubscribe of unsubscribers) unsubscribe();
      if (sessionRef.current) {
        sessionRef.current = false;
        void window.narratorSpectra.stopSession();
      }
    };
  }, []);

  useEffect(() => {
    if (!cameraOn) return;
    const interval = window.setInterval(() => {
      if (Date.now() - lastReading.current > 5000) setFresh(false);
    }, 500);
    return () => window.clearInterval(interval);
  }, [cameraOn]);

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
    if (endingRef.current || handledTopicsRef.current.has(topicId)) return;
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

  async function beginCase(rehearse = false) {
    if (!rehearse && !consented) return;
    const token = ++attempt.current;
    setCentered(false);
    setGuide(true);
    setPreview(rehearse);
    setChallenge(null);
    setSealed('');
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
    if (rehearse) {
      setMode('interrogation');
      return;
    }
    try {
      if (nativeCamera) {
        trackerRef.current = new SignalTracker(Date.now(), device === 'pulse');
        sessionRef.current = true;
        setSensorGuidance('Opening the SmartSpectra camera. Keep the shutter open.');
        const result = await window.narratorSpectra.startSession(true, device === 'pulse');
        if (token !== attempt.current) return;
        if (!result.ok) await failSession(result.message);
        return;
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: { width: { ideal: 640 }, height: { ideal: 480 }, frameRate: { ideal: 30 },
          ...(device ? { deviceId: { exact: device } } : {}) },
      });
      const close = () => stream.getTracks().forEach(track => track.stop());
      if (token !== attempt.current) return close();
      release.current = close;
      setCameraOn(true);
      const video = videoRef.current;
      if (!video) throw new Error('Preview unavailable');
      const fail = (message: string) => {
        if (token === attempt.current) void failSession(message);
      };
      stream.getVideoTracks()[0].onended = () => fail('Camera disconnected. Reconnect and retry.');
      video.srcObject = stream;
      await video.play();
      if (token !== attempt.current) return;
      sessionRef.current = true;
      trackerRef.current = new SignalTracker();
      const result = await window.narratorSpectra.startSession();
      if (token !== attempt.current) return;
      if (!result.ok) return fail(result.message);
      const stop = pump(video, fail);
      release.current = () => { close(); stop(); video.srcObject = null; };
    } catch (err) {
      if (token !== attempt.current) return;
      const denied = err instanceof DOMException && err.name === 'NotAllowedError';
      await failSession(denied
        ? 'Camera access denied. Check desktop camera access and device policy, then retry. Rehearsal works with the camera off.'
        : 'Could not start capture. Close other camera apps and retry. ' + String(err));
    }
  }

  async function endCase(
    reason: 'verdict' | 'timeout' | 'manual' | 'sdk' = 'manual',
    chosenVerdict: VerdictId | null = null,
  ) {
    if (endingRef.current) return;
    releaseCamera();
    endingRef.current = true; // closed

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
    releaseCamera();
    endingRef.current = true; // closed
    if (sessionRef.current) {
      sessionRef.current = false;
      await window.narratorSpectra.stopSession();
    }
    trackerRef.current = new SignalTracker();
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
    if (topicRef.current !== id) trackerRef.current.changeTopic();
    topicRef.current = id;
    setActiveTopicId(id);
    setVisitedTopics((current) => (current.includes(id) ? current : [...current, id]));
    setTell(compromisedRef.current[id] ?? null);
  }

  function restart() {
    setChallenge(null);
    setSealed('');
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
  const isCapturing = cameraOn;
  const live = fresh && signals.phase === 'monitoring';

  const storyLine = activeTell
    ? currentTopic.reactions[activeTell.kind]
    : currentTopic.alibi;

  const calibrationLabel = signals.phase === 'calibrating'
    ? '15-SECOND SETTLING PHASE'
    : signals.phase === 'settling' ? 'WAITING FOR STABLE SIGNALS' : 'SIGNAL CUES LIVE';

  const standing = debriefSnapshot.filter(item => !(challenge?.correct && challenge.topic === item.topicId));
  const debriefLiveCount = standing.filter((item) => item.source === 'live').length;
  const verdictCopy = verdict ? getVerdictOutcome(verdict, standing.length, debriefLiveCount) : null;
  const canDemoTrigger = preview && mode === 'interrogation' && !compromised[activeTopicId];

  const activeMetricSummary = !capabilities.breathing ? 'Pulse only. Center your face and stay still.' : capabilities.expressions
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
            {helpOpen && <p>Only video is requested. End the session to release the camera and discard readings. Key validation needs internet access.</p>}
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
              <select aria-label="Camera and signal mode" value={device} onChange={e => setDevice(e.target.value)}>
                {window.narratorSpectra.windows && <option value="sdk">SmartSpectra - first camera (pulse and breathing)</option>}
                {window.narratorSpectra.windows && <option value="pulse">SmartSpectra - pulse only (face in frame)</option>}
                <option value="">Electron - system default camera</option>
                {devices.map((d,i) => d.deviceId && <option key={d.deviceId} value={d.deviceId}>{d.label || 'Camera ' + (i+1)}</option>)}
              </select>
              {error && <p className="error-copy" role="alert">{error}</p>}
              <button className="start-button" disabled={!consented} onClick={() => void beginCase()}>
                <Camera size={16} /> Open the case <ChevronRight size={17} />
              </button>
              <button className="end-button" onClick={() => void beginCase(true)}>Rehearse the case · camera off</button>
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
              {preview && <strong>REHEARSAL · ALL REWRITES SCRIPTED</strong>}
              <div className="debrief-header">
                <span>HOW THE NARRATOR EDITED YOUR FILE</span>
                <small>{debriefSnapshot.length} EDITED / {standing.length} STILL DISPUTED</small>
              </div>
              {challenge && <p className="objection-result">
                {topics.find(t => t.id === challenge.topic)?.short} / {challenge.correct
                  ? 'Struck from the record. The original clue goes to the magistrate.'
                  : 'Objection denied. The unsupported claim stayed in the file.'}
              </p>}
              {sealed && <p className="sealed-result">{sealOutcome(sealed, debriefSnapshot.some(r => r.topicId === sealed), verdict)}</p>}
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
                        {challenge?.correct && challenge.topic === topic.id ? 'RESTORED' : record ? (record.source === 'demo' ? 'DEMO CUE' : 'COMPROMISED') : visitedTopics.includes(topic.id) ? 'CLEAN' : 'UNASKED'}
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
        <section className="interrogation-layout" id="case" data-camera-profile={preview ? 'off' : device === 'pulse' ? 'pulse-only' : 'full'} data-view={preview ? 'rehearsal' : centered ? 'center' : 'right'} data-phase={mode}>
          <div className="scene-column">
            <h2 className="case-heading">{mode === 'calibrating' ? 'Take your seat' : 'The interrogation'}</h2>
            <div className="scene-topline">
              <div className="scene-label">
                <span className="rec-dot" /> {preview ? 'REHEARSAL · SCRIPTED' : 'INTERROGATION'}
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
                  <b>{signals.progress < 100 ? signals.progress + '% warm-up' : 'Checking signal'}</b>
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
                    <span data-cue-source={activeTell.source} data-cue-kind={activeTell.kind}>{activeTell.detail} — scripted narrator reaction, not proof of motive or truth.</span>
                  </div>
                )}
                {activeTell && (!challenge || challenge.topic === activeTopicId) && (
                  <section className="objection" aria-live="polite">
                    {!challenge ? <>
                      <strong>One objection per case. Which claim did the narrator invent?</strong>
                      <div>{objections[activeTopicId].options.map((line, index) =>
                        <button key={line} onClick={() => setChallenge({
                          topic: activeTopicId, correct: index === objections[activeTopicId].correct,
                        })}>{line}</button>)}</div>
                    </> : challenge.correct
                      ? <p>Objection sustained. {objections[activeTopicId].reply}</p>
                      : <p>Overruled. That fact was in the original record. The edit stands.</p>}
                  </section>
                )}
                <div className="your-prompt">{currentTopic.prompt}</div>
              </div>
            )}

            {mode === 'interrogation' && <section className="notebook-panel">
              <div className="notebook-header">
                <div><BookOpen size={15} /><span>FIELD NOTES</span></div>
                <small>PRIVATE · THIS SESSION</small>
              </div>
              {mode === 'interrogation' && <button className="seal" disabled={!!sealed}
                onClick={() => setSealed(activeTopicId)}>
                {sealed ? 'Sealed original · ' + topics.find(t => t.id === sealed)?.short : 'Seal this original · one copy per case'}
              </button>}
              <div className="notebook-body">
                {topics.map((topic, index) => {
                  if (!visitedTopics.includes(topic.id)) return null;
                  const record = compromised[topic.id];
                  return (
                    <div key={topic.id} data-topic={topic.id} className={`note-entry ${record ? 'rewritten' : ''}`}>
                      <span>0{index + 1}</span>
                      <div className="note-copy">
                        {record ? (
                          <>
                            <p className="note-crossed">{topic.cleanNote}</p>
                            <p className="note-replacement">{challenge?.correct && challenge.topic === topic.id ? 'Restored / ' + topic.cleanNote : topic.rewrittenNote}</p>
                          </>
                        ) : (
                          <p>{topic.cleanNote}</p>
                        )}
                      </div>
                      {record && (
                        <b>{challenge?.correct && challenge.topic === topic.id ? 'RESTORED' : record.source === 'demo' ? 'DEMO' : 'COMPROMISED'}</b>
                      )}
                    </div>
                  );
                })}
              </div>
              <div className="notebook-warning">
                <AlertTriangle size={13} /> Fictional notebook corruption · not a player assessment
              </div>
            </section>}

            {mode === 'interrogation' && <div className="topic-picker">
              <div className="topic-heading">
                <span>FOLLOW A LEAD</span>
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
                    {compromised[topic.id] && <span className="altered-tag">{preview ? 'DEMO' : 'COMPROMISED'}</span>}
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
            </div>}
          </div>

          <aside className="side-column">
            <section className="signal-panel">
              <div className="panel-top">
                {!preview && <div className="view-switch" role="group" aria-label="Camera position">
                  <button aria-pressed={!centered} onClick={() => setCentered(false)}>Right</button>
                  <button aria-pressed={centered} onClick={() => setCentered(true)}>Center</button>
                </div>}
                <div>
                  <span className="eyebrow"><Activity size={13} /> {preview ? "REHEARSAL" : "SMARTSPECTRA"}</span>
                  <small>{preview ? 'CAMERA OFF' : live ? 'RELATIVE TO THIS SESSION' : 'WARMING UP'}</small>
                </div>
                <span className={`signal-pill ${live ? 'online' : ''}`}>
                  <i />{preview ? 'DEMO' : live ? 'LIVE' : 'WAIT'}
                </span>
              </div>

              {!preview && <>
              <div className={live ? 'camera-preview-frame' : 'camera-preview-frame framing'}>
                {nativeCamera ? <canvas width={320} height={240} ref={nativeCanvas} aria-label="Camera preview" />
                  : <video ref={videoRef} muted playsInline autoPlay aria-label="Camera preview"
                    onLoadedMetadata={({currentTarget: video}) => video.parentElement?.style.setProperty('--preview-ratio', video.videoWidth + ' / ' + video.videoHeight)} />}
                {guide && !live && <svg className="frame-target" aria-hidden="true" viewBox="0 0 400 300" preserveAspectRatio="none">
                  <path d="M16 42V16H42 M358 16H384V42 M384 258V284H358 M42 284H16V258" />
                  <g strokeDasharray="6 6">
                    <ellipse cx="200" cy="110" rx="61" ry="80"/>
                    <path d="M174 185L172 201Q166 211 112 222Q73 231 66 295M226 185L228 201Q234 211 288 222Q327 231 334 295"/>
                  </g>
                </svg>}
                {!live && <button className="guide-toggle" aria-pressed={guide} onClick={() => setGuide(!guide)}>{guide ? 'Hide guide' : 'Show guide'}</button>}
                <span><Camera size={12} /> {cameraOn ? 'ON DEVICE' : 'CONNECTING'}</span>
              </div>
              <div role="status" className="camera-guide">
                {sensorGuidance || 'Fit your face and shoulders inside the guide. Keep your upper chest in view.'}
              </div>

              {mode === 'calibrating' && !live && (
                <div className="quiet-harbor" data-motion={harborMotion}>
                  <div className="harbor-doodle" aria-hidden="true">
                    <span className="harbor-lighthouse" />
                    <span className="harbor-water" />
                  </div>
                  <div className="quiet-harbor-copy">
                    <strong>A quiet moment at the pier</strong>
                    <p>Rest your shoulders, stay still, and breathe normally.</p>
                  </div>
                  <button
                    type="button"
                    className="harbor-motion"
                    aria-label="Pause lighthouse animation"
                    aria-pressed={!harborMotion}
                    onClick={() => setHarborMotion((moving) => !moving)}
                  >
                    {harborMotion ? 'Pause' : 'Resume'}
                  </button>
                </div>
              )}

              <div className="signal-readings" hidden={!fresh}>
                <div className="reading">
                  <span>PULSE</span>
                  <strong>{!fresh || signals.pulse === null ? '—' : Math.round(signals.pulse)} <small>bpm</small></strong>
                  <em>{signed(fresh ? signals.pulseDelta : null)} <small>bpm</small></em>
                </div>
                <div className="reading">
                  <span>{capabilities.breathing ? 'BREATHING' : 'PULSE ONLY'}</span>
                  <strong>{!capabilities.breathing ? 'On' : !fresh || signals.breathing === null ? '—' : signals.breathing.toFixed(1)} {capabilities.breathing && <small>/min</small>}</strong>
                  {capabilities.breathing && <em>{signed(fresh ? signals.breathingDelta : null, 1)} <small>/min</small></em>}
                </div>
              </div>

              <div className="baseline-caption">{live
                ? 'Baseline · ' + signals.baselinePulse?.toFixed(0) + ' bpm' + (capabilities.breathing ? ' / ' + signals.baselineBreathing?.toFixed(1) + ' breaths per min' : '')
                : 'Center your face in even light. Stable samples · pulse ' + signals.calibrationSamples.pulse + (capabilities.breathing ? ' / breathing ' + signals.calibrationSamples.breathing : '')}</div>
              <div className="expression-readout">
                <Fingerprint size={14} />
                <span>Expression signal</span>
                <b>
                  {!capabilities.expressions
                    ? 'OFF'
                    : fresh && signals.expressionName
                      ? `${signals.expressionName.toUpperCase()}${signals.expressionShift ? ' · SHIFT' : ''}`
                      : 'WAITING'}
                </b>
              </div>
              </>}

              <button className="end-button" onClick={() => void endCase('manual')}>
                <Pause size={14} /> End and clear session
              </button>
              {preview && <button
                className="demo-trigger"
                disabled={!canDemoTrigger}
                onClick={() => handleTell('demo', null, 'demo')}
              >
                <Sparkles size={13} />
                {compromised[activeTopicId] ? 'Topic already compromised' : 'Demo cue · preview the story twist'}
              </button>}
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
