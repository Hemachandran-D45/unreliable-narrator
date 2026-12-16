import { useEffect, useRef, useState } from 'react';
import { SmartSpectraSDK, MetricType } from '@smartspectra/node-sdk/renderer';
import { decodeMetrics } from '@smartspectra/node-sdk/messages';
import { Activity, AlertTriangle, BookOpen, Camera, Check, ChevronRight, Clock3, Eye, Fingerprint, LockKeyhole, Pause, Play, RotateCcw, ShieldAlert, Sparkles, X } from 'lucide-react';
import { SignalTracker, type SignalSnapshot, type SmartMetrics } from './signalTracker';
import { reactionLines, topics } from './story';

type AppMode = 'consent' | 'calibrating' | 'interrogation' | 'ended' | 'error';
type Tell = { topicId: string; kind: NonNullable<SignalSnapshot['tell']> | 'demo'; id: number };
type NoteState = Record<string, boolean>;

const emptySignals: SignalSnapshot = {
  phase: 'calibrating', progress: 0, pulse: null, pulseDelta: null, breathing: null, breathingDelta: null,
  hrv: null, expressionShift: false, tell: null, calibrationSamples: { pulse: 0, breathing: 0, expression: 0 },
};

function signed(value: number | null, digits = 0): string {
  if (value === null) return '—';
  return `${value >= 0 ? '+' : ''}${value.toFixed(digits)}`;
}

export default function App() {
  const [mode, setMode] = useState<AppMode>('consent');
  const [consented, setConsented] = useState(false);
  const [signals, setSignals] = useState<SignalSnapshot>(emptySignals);
  const [activeTopicId, setActiveTopicId] = useState(topics[0].id);
  const [notes, setNotes] = useState<NoteState>({});
  const [tell, setTell] = useState<Tell | null>(null);
  const [gameTime, setGameTime] = useState(300);
  const [error, setError] = useState('');
  const [sensorGuidance, setSensorGuidance] = useState('');
  const [helpOpen, setHelpOpen] = useState(false);
  const sdkRef = useRef<SmartSpectraSDK | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const trackerRef = useRef(new SignalTracker());
  const topicRef = useRef(activeTopicId);
  const handledTopicsRef = useRef(new Set<string>());
  const endingRef = useRef(false);
  const videoRef = useRef<HTMLVideoElement>(null);
  const tellIdRef = useRef(0);
  const currentTopic = topics.find((topic) => topic.id === activeTopicId) ?? topics[0];
  const activeTell = tell?.topicId === activeTopicId ? tell : null;

  useEffect(() => () => {
    void sdkRef.current?.stop();
    sdkRef.current?.destroy();
  }, []);

  useEffect(() => {
    if (videoRef.current && streamRef.current) videoRef.current.srcObject = streamRef.current;
  }, [mode]);

  useEffect(() => {
    if (mode !== 'interrogation') return;
    const timer = window.setInterval(() => setGameTime((value) => {
      if (value <= 1) {
        void endCase();
        return 0;
      }
      return value - 1;
    }), 1000);
    return () => window.clearInterval(timer);
  }, [mode]);

  useEffect(() => {
    if (mode !== 'calibrating') return;
    const startedAt = Date.now();
    const timer = window.setInterval(() => setSignals((current) => current.phase === 'calibrating'
      ? { ...current, progress: Math.min(100, Math.round(((Date.now() - startedAt) / 15_000) * 100)) }
      : current), 250);
    return () => window.clearInterval(timer);
  }, [mode]);

  function handleTell(kind: NonNullable<SignalSnapshot['tell']> | 'demo', topicId = topicRef.current) {
    if (handledTopicsRef.current.has(topicId)) return;
    handledTopicsRef.current.add(topicId);
    setNotes((current) => ({ ...current, [topicId]: true }));
    setTell({ topicId, kind, id: ++tellIdRef.current });
  }

  async function beginCase() {
    if (!consented) return;
    if (!window.narratorConfig.apiKey) {
      setError('Add your SmartSpectra key to .env as SMARTSPECTRA_API_KEY before starting.');
      setMode('error');
      return;
    }
    setError('');
    setSensorGuidance('');
    endingRef.current = false;
    setMode('calibrating');
    setSignals(emptySignals);
    setGameTime(300);
    setNotes({});
    handledTopicsRef.current = new Set<string>();
    setTell(null);
    setActiveTopicId(topics[0].id);
    topicRef.current = topics[0].id;
    trackerRef.current = new SignalTracker();

    try {
      const sdk = new SmartSpectraSDK({
        apiKey: window.narratorConfig.apiKey,
        requestedMetrics: [MetricType.PULSE_RATE, MetricType.BREATHING_RATE, MetricType.HRV, MetricType.EXPRESSIONS],
        enableTelemetry: false,
      });
      sdkRef.current = sdk;
      const cameraStream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          width: { ideal: 640 },
          height: { ideal: 480 },
          frameRate: { ideal: 30 },
        },
      });
      streamRef.current = cameraStream;
      sdk.useMediaStream(cameraStream);
      const cameraSettings = cameraStream.getVideoTracks()[0]?.getSettings();
      const cameraFps = cameraSettings?.frameRate;
      if (cameraFps && cameraFps < 25) {
        setSensorGuidance(`Camera reports ${Math.round(cameraFps)} FPS. SmartSpectra needs about 25 FPS; improve lighting or reduce camera load, then retry.`);
      }
      if (videoRef.current) videoRef.current.srcObject = cameraStream;
      sdk.on('validationStatus', (_code, _timestamp, guidance) => {
        if (guidance) setSensorGuidance(guidance);
      });
      sdk.on('metrics', (buffer) => {
        const metrics = decodeMetrics(buffer) as SmartMetrics;
        const snapshot = trackerRef.current.ingest(metrics);
        setSignals(snapshot);
        if (snapshot.phase === 'monitoring' && modeRef.current !== 'interrogation') setMode('interrogation');
        if (snapshot.tell && modeRef.current === 'interrogation') handleTell(snapshot.tell);
      });
      sdk.on('error', (_code, message, retryable) => {
        const cameraDetails = cameraSettings
          ? ` Camera input: ${cameraFps ? Math.round(cameraFps) : 'unknown'} FPS at ${cameraSettings.width ?? '?'}×${cameraSettings.height ?? '?'}.`
          : ' Camera input details were unavailable.';
        void failSession(`${message}${cameraDetails}${retryable ? ' You can try again.' : ''}`);
      });
      await sdk.start();
    } catch (cause) {
      await failSession(cause instanceof Error ? cause.message : 'The camera session could not start.');
    }
  }

  const modeRef = useRef(mode);
  useEffect(() => { modeRef.current = mode; }, [mode]);

  async function endCase() {
    if (endingRef.current) return;
    endingRef.current = true;
    const sdk = sdkRef.current;
    sdkRef.current = null;
    if (sdk) {
      try { await sdk.stop(); } catch { /* The window may be closing after a native error. */ }
      sdk.destroy();
    }
    const stream = videoRef.current?.srcObject;
    if (stream instanceof MediaStream) {
      for (const track of stream.getTracks()) track.stop();
      videoRef.current!.srcObject = null;
    }
    streamRef.current = null;
    trackerRef.current = new SignalTracker();
    setSignals(emptySignals);
    setTell(null);
    setNotes({});
    handledTopicsRef.current = new Set<string>();
    setMode('ended');
  }

  async function failSession(message: string) {
    if (endingRef.current) return;
    endingRef.current = true;
    const sdk = sdkRef.current;
    sdkRef.current = null;
    if (sdk) {
      try { await sdk.stop(); } catch { /* SDK errors can make stop reject. */ }
      sdk.destroy();
    }
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
    trackerRef.current = new SignalTracker();
    setSignals(emptySignals);
    setTell(null);
    setNotes({});
    setError(message);
    setMode('error');
  }

  function chooseTopic(id: string) {
    topicRef.current = id;
    setActiveTopicId(id);
    setTell(null);
  }

  function restart() {
    setConsented(false);
    setMode('consent');
    endingRef.current = false;
    setSignals(emptySignals);
    setNotes({});
    setTell(null);
    setError('');
  }

  const clock = `${String(Math.floor(gameTime / 60)).padStart(2, '0')}:${String(gameTime % 60).padStart(2, '0')}`;
  const isCapturing = mode === 'calibrating' || mode === 'interrogation';
  const storyLine = activeTell
    ? reactionLines[activeTell.kind].replace('{topic}', currentTopic.short.toLowerCase())
    : currentTopic.alibi;
  const calibrationLabel = signals.phase === 'calibrating'
    ? '15-SECOND SETTLING PHASE'
    : signals.phase === 'settling' ? 'WAITING FOR STABLE SIGNALS' : 'SIGNAL CUES LIVE';

  return (
    <main className="noir-shell">
      <header className="masthead">
        <a className="game-brand" href="#case" aria-label="Unreliable Narrator"><span className="brand-glyph">UN</span><span>UNRELIABLE<br /><b>NARRATOR</b></span></a>
        <div className="case-meta"><span>CASE FILE 07—A</span><span className="meta-divider" /><span>BLACKWATER PIER</span></div>
        <div className={`camera-state ${isCapturing ? 'active' : ''}`}><span className="camera-light" />{isCapturing ? 'CAMERA ACTIVE' : 'CAMERA OFF'}</div>
        <button className="help-button" aria-label="Privacy and story signal information" onClick={() => setHelpOpen((value) => !value)}><ShieldAlert size={17} /></button>
      </header>

      {mode === 'consent' || mode === 'error' ? (
        <section className="briefing-screen" id="case">
          <div className="briefing-copy">
            <div className="eyebrow"><span className="eyebrow-line" /> AN INTERROGATION IN FIVE CLUES</div>
            <h1>The truth is<br />a <em>moving target.</em></h1>
            <p className="briefing-lede">At 11:40 PM, someone opened the harbor ledger. Mara Voss says she was already home. The tide says otherwise.</p>
            <div className="suspect-card"><div className="suspect-monogram">MV</div><div><span>PRIME SUSPECT</span><strong>Mara Voss</strong><small>Harbor night clerk · 8 years on the pier</small></div><span className="suspect-mark">?</span></div>
            <div className="consent-panel">
              <div className="panel-heading"><LockKeyhole size={17} /><strong>Signal-responsive story mode</strong></div>
              <p>With your permission, the game uses live pulse, breathing, and facial-expression signals to alter fictional dialogue and clues. The narrator may accuse you, but these signals cannot reveal what you feel, think, or whether you’re truthful.</p>
              <label className="consent-check"><input type="checkbox" checked={consented} onChange={(event) => setConsented(event.target.checked)} /><span>I understand this is a fictional effect and I choose to use my camera for this scene.</span></label>
              {error && <p className="error-copy" role="alert">{error}</p>}
              <button className="start-button" disabled={!consented} onClick={beginCase}><Camera size={16} /> Open the case <ChevronRight size={17} /></button>
              <small className="privacy-footnote"><Eye size={13} /> Camera access begins after you continue. No video or readings are saved. SDK telemetry is disabled.</small>
            </div>
          </div>
          <div className="briefing-art" aria-hidden="true"><div className="rain-lines" /><div className="moon" /><div className="pier-line" /><div className="dock-building"><div className="window-lit" /><div className="window-dark" /><div className="door" /></div><div className="waterline water-a" /><div className="waterline water-b" /><div className="art-stamp">11:40<br /><span>PM</span></div><span className="art-credit">BLACKWATER · LOW TIDE</span></div>
        </section>
      ) : mode === 'ended' ? (
        <section className="ended-screen"><span className="ending-icon"><Check size={25} /></span><div className="eyebrow"><span className="eyebrow-line" /> CASE CLOSED</div><h1>The room is quiet<br /><em>again.</em></h1><p>Your camera session has ended. The live readings, session baseline, and clue changes have been cleared.</p><button className="start-button" onClick={restart}><RotateCcw size={15} /> Return to case file</button></section>
      ) : (
        <section className="interrogation-layout" id="case">
          <div className="scene-column">
            <div className="scene-topline"><div className="scene-label"><span className="rec-dot" /> LIVE INTERROGATION <span className="scene-divider">/</span> {mode === 'calibrating' ? 'TAKING YOUR BASELINE' : 'FIVE EVIDENCE TOPICS'}</div><div className="clock"><Clock3 size={14} /> {mode === 'interrogation' ? clock : '05:00'}</div></div>
            <div className="scene-art"><div className="blind-lines" /><div className="table-lamp"><div className="lamp-shade" /><div className="lamp-stem" /><div className="lamp-pool" /></div><div className="mara-shadow"><div className="mara-head" /><div className="mara-body" /><div className="mara-coat" /></div><span className="scene-caption">INTERROGATION ROOM 2 · 01:13 AM</span><div className="rain-pane" /></div>
            {mode === 'calibrating' ? (
              <div className="calibration-card"><div className="calibration-heading"><Activity size={17} /><div><strong>Let the room settle.</strong><span>We’re establishing a session-only signal baseline.</span></div><b>{signals.progress}%</b></div><div className="progress-track"><i style={{ width: `${signals.progress}%` }} /></div><div className="calibration-state"><span>{calibrationLabel}</span><small>{signals.phase === 'settling' ? 'SmartSpectra needs more stable samples before narrative cues can activate. You can begin reading the case while it settles.' : 'Pulse, breathing, and expression samples are collected only for this scene.'}</small></div><button className="continue-story" disabled={signals.progress < 100} onClick={() => setMode('interrogation')}>{signals.progress < 100 ? 'Reading the case briefing…' : 'Continue to the first question'} <ChevronRight size={15} /></button></div>
            ) : (
              <div className={`dialogue-card ${activeTell ? 'glitching' : ''}`} key={`${currentTopic.id}-${activeTell?.id ?? 'base'}`}>
                <div className="speaker-line"><span className="speaker-mark">MV</span><span>MARA VOSS</span>{activeTell && <b><Sparkles size={12} /> SIGNAL CUE · FICTION</b>}</div>
                <p className="dialogue-text">{storyLine}</p>
                {activeTell && <div className="fiction-note"><AlertTriangle size={13} /> Scripted narrator reaction. The signal does not establish motive or truth.</div>}
                <div className="your-prompt">{currentTopic.prompt}</div>
              </div>
            )}
            <div className="topic-picker"><div className="topic-heading"><span>CHOOSE A LINE OF QUESTIONING</span><small>{Object.values(notes).filter(Boolean).length} / 5 clues altered</small></div><div className="topic-list">{topics.map((topic, index) => <button key={topic.id} className={`topic-button ${activeTopicId === topic.id ? 'selected' : ''} ${notes[topic.id] ? 'corrupted' : ''}`} onClick={() => chooseTopic(topic.id)}><span className="topic-number">0{index + 1}</span><span>{topic.short}</span>{notes[topic.id] && <span className="altered-tag">ALTERED</span>}</button>)}</div></div>
          </div>

          <aside className="side-column">
            <section className="signal-panel"><div className="panel-top"><div><span className="eyebrow"><Activity size={13} /> LIVE SIGNAL</span><small>{signals.phase === 'monitoring' ? 'RELATIVE TO THIS SESSION' : 'WARMING UP'}</small></div><span className={`signal-pill ${signals.phase === 'monitoring' ? 'online' : ''}`}><i />{signals.phase === 'monitoring' ? 'LIVE' : 'WAIT'}</span></div>
              <div className="signal-readings"><div className="reading"><span>PULSE</span><strong>{signals.pulse === null ? '—' : Math.round(signals.pulse)} <small>bpm</small></strong><em>{signed(signals.pulseDelta)} <small>bpm</small></em></div><div className="reading"><span>BREATHING</span><strong>{signals.breathing === null ? '—' : signals.breathing.toFixed(1)} <small>/min</small></strong><em>{signed(signals.breathingDelta, 1)} <small>/min</small></em></div></div>
              <div className="hrv-readout"><span>HRV · RMSSD</span><b>{signals.hrv === null ? '—' : signals.hrv.toFixed(0)}</b><small>supplementary signal · not used for story triggers</small></div>
              <div className="expression-readout"><Fingerprint size={14} /><span>Expression signal</span><b>{signals.expressionShift ? 'SHIFT' : signals.calibrationSamples.expression ? 'BASELINE SET' : 'WAITING'}</b></div>
              <div className="baseline-caption">{sensorGuidance || 'These are signal changes, not evidence of emotion or honesty.'}</div>
              <div className="camera-preview-frame"><video ref={videoRef} autoPlay muted playsInline aria-label="Live camera preview" /><span><Camera size={12} /> LIVE PREVIEW · ON DEVICE</span></div>
              <button className="end-button" onClick={() => void endCase()}><Pause size={14} /> End and clear session</button>
              <button className="demo-trigger" onClick={() => handleTell('demo')}><Sparkles size={13} /> Demo cue · preview the story twist</button>
            </section>
            <section className="notebook-panel"><div className="notebook-header"><div><BookOpen size={15} /><span>FIELD NOTES</span></div><small>PRIVATE · THIS SESSION</small></div><div className="notebook-body">{topics.map((topic, index) => <div key={topic.id} className={`note-entry ${notes[topic.id] ? 'rewritten' : ''}`}><span>0{index + 1}</span><p>{notes[topic.id] ? topic.rewrittenNote : topic.cleanNote}</p>{notes[topic.id] && <b>REWRITTEN</b>}</div>)}</div><div className="notebook-warning"><AlertTriangle size={13} /> Fictional notebook corruption · not a player assessment</div></section>
            <details className="privacy-details" open={helpOpen} onToggle={(event) => setHelpOpen((event.currentTarget as HTMLDetailsElement).open)}><summary><ShieldAlert size={13} /> Camera, data &amp; signal details</summary><p>Camera access begins only after consent and your choice to open the case. Video and readings stay in memory for this scene, are not sent to an LLM, and are cleared when you end it. SmartSpectra telemetry is disabled. Its API-key validation still needs a network connection. Story reactions are scripted fiction; they cannot determine feelings, intent, bias, or truthfulness.</p></details>
          </aside>
        </section>
      )}

      <footer className="case-footer"><span>CASE 07—A <i /> BLACKWATER PIER</span><span><ShieldAlert size={13} /> FICTIONAL SIGNAL CUES · NOT A PSYCHOLOGICAL ASSESSMENT</span></footer>
    </main>
  );
}
