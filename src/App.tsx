import { useEffect, useRef, useState } from 'react';
import { SmartSpectraSDK, breathingMetrics } from '@smartspectra/node-sdk/renderer';
import { decodeMetrics } from '@smartspectra/node-sdk/messages';
import { Camera, Check, CircleHelp, Flower2, Leaf, Pause, Play, ShieldCheck, Sparkles, X } from 'lucide-react';

type Reading = { rate: number | null; trace: number[] };
type RunState = 'ready' | 'starting' | 'running' | 'stopped' | 'error';

function latestNumber(samples: unknown): number | null {
  if (!Array.isArray(samples) || samples.length === 0) return null;
  const sample = samples.at(-1) as { value?: unknown };
  return typeof sample?.value === 'number' && Number.isFinite(sample.value) ? sample.value : null;
}

export default function App() {
  const [consent, setConsent] = useState(false);
  const [state, setState] = useState<RunState>('ready');
  const [reading, setReading] = useState<Reading>({ rate: null, trace: [] });
  const [hint, setHint] = useState('Settle into a comfortable position when you’re ready.');
  const [elapsed, setElapsed] = useState(0);
  const [error, setError] = useState('');
  const sdkRef = useRef<SmartSpectraSDK | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);

  useEffect(() => () => {
    void sdkRef.current?.stop();
    sdkRef.current?.destroy();
  }, []);

  useEffect(() => {
    if (state !== 'running') return;
    const timer = window.setInterval(() => setElapsed((seconds) => seconds + 1), 1000);
    return () => window.clearInterval(timer);
  }, [state]);

  async function startSession() {
    if (!consent) return;
    if (!window.breathbloomConfig.apiKey) {
      setError('Add your SmartSpectra key to .env before starting. See the setup guide.');
      setState('error');
      return;
    }
    setState('starting');
    setError('');
    setHint('Opening your camera securely…');
    setReading({ rate: null, trace: [] });
    setElapsed(0);

    try {
      const sdk = new SmartSpectraSDK({
        apiKey: window.breathbloomConfig.apiKey,
        requestedMetrics: [...breathingMetrics],
        enableTelemetry: false,
      });
      sdkRef.current = sdk;
      sdk.on('streamAvailable', (stream) => {
        if (videoRef.current) videoRef.current.srcObject = stream;
      });
      sdk.on('validationStatus', (_code, _timestamp, guidance) => setHint(guidance));
      sdk.on('metrics', (buffer) => {
        const decoded = decodeMetrics(buffer) as { breathing?: { rate?: unknown[]; upperTrace?: unknown[] } };
        const rate = latestNumber(decoded.breathing?.rate);
        const trace = (decoded.breathing?.upperTrace ?? [])
          .slice(-28)
          .map((sample) => typeof sample === 'object' && sample !== null && 'value' in sample
            ? Number((sample as { value: unknown }).value) : Number.NaN)
          .filter(Number.isFinite);
        setReading((current) => ({ rate: rate ?? current.rate, trace: trace.length ? trace : current.trace }));
        if (rate !== null) setHint('Your breathing rhythm is shaping the garden. Keep whatever pace feels comfortable.');
      });
      sdk.on('error', (_code, message, retryable) => {
        setError(`${message}${retryable ? ' You can try again.' : ''}`);
        setState('error');
      });
      await sdk.start();
      setState('running');
      setHint('Finding your breathing rhythm…');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The camera session could not start.');
      setState('error');
    }
  }

  async function stopSession() {
    const sdk = sdkRef.current;
    sdkRef.current = null;
    if (sdk) {
      try { await sdk.stop(); } finally { sdk.destroy(); }
    }
    if (videoRef.current?.srcObject) {
      for (const track of (videoRef.current.srcObject as MediaStream).getTracks()) track.stop();
      videoRef.current.srcObject = null;
    }
    setState('stopped');
    setReading({ rate: null, trace: [] });
    setElapsed(0);
    setHint('Session ended. Your readings were cleared from this screen.');
  }

  const isActive = state === 'running' || state === 'starting';
  const breathScale = reading.rate ? Math.max(0.9, Math.min(1.25, 0.9 + 18 / reading.rate * 0.23)) : 1;
  const time = `${String(Math.floor(elapsed / 60)).padStart(2, '0')}:${String(elapsed % 60).padStart(2, '0')}`;

  return (
    <main className="app-shell">
      <header className="topbar">
        <a className="brand" href="#home" aria-label="Breathbloom home"><span className="brand-mark"><Flower2 size={21} /></span>breathbloom</a>
        <div className="topbar-right"><span className={`live-indicator ${isActive ? 'on' : ''}`}><i />{isActive ? 'Camera session active' : 'Camera off'}</span><button className="icon-button" aria-label="About Breathbloom" onClick={() => setConsent((value) => !value)}><CircleHelp size={19} /></button></div>
      </header>

      {!consent ? (
        <section className="welcome-card" id="home">
          <div className="welcome-copy"><span className="eyebrow"><Sparkles size={14} /> A MOMENT THAT’S YOURS</span><h1>Let your rhythm<br /><em>find its way.</em></h1><p>Breathbloom turns your live breathing rhythm into a quiet, living garden. No targets to hit. No perfect pace to chase. Just a moment to notice.</p>
            <div className="privacy-box"><ShieldCheck size={20} /><div><strong>Your camera stays yours</strong><span>Frames and session readings stay on this device. Nothing is recorded or saved.</span></div></div>
            <button className="primary-button" onClick={() => setConsent(true)}>Continue to my garden <span>→</span></button>
            <p className="fine-print">Your camera only turns on after you choose “Begin session.” This is a wellness experience, not medical advice.</p>
          </div>
          <div className="welcome-art" aria-hidden="true"><div className="sun-halo" /><div className="art-leaf leaf-a">✿</div><div className="art-leaf leaf-b">✿</div><div className="art-leaf leaf-c">✿</div><div className="art-stem" /><span className="art-caption">A little space to breathe</span></div>
        </section>
      ) : (
        <section className="garden-layout" id="home">
          <div className="session-heading"><div><span className="eyebrow"><Leaf size={14} /> YOUR PERSONAL GARDEN</span><h1>Make room for <em>a moment.</em></h1><p>Settle in. The garden follows your breathing, at your pace.</p></div><button className="quiet-button" onClick={() => setConsent(false)}><X size={16} /> Close</button></div>
          <div className={`garden-card ${isActive ? 'is-active' : ''}`}>
            <div className="garden-topline"><span><span className={`status-dot ${isActive ? 'on' : ''}`} />{state === 'running' ? 'GROWING WITH YOU' : state === 'starting' ? 'GETTING READY' : 'RESTING GARDEN'}</span><span className="session-time">{time}</span></div>
            <div className="garden-scene"><div className="garden-sun" /><div className="garden-orbit orbit-one" /><div className="garden-orbit orbit-two" /><div className="garden-bloom" style={{ transform: `scale(${breathScale})` }}><span>✿</span><i /><b /></div><div className="garden-hills" /><div className="garden-ground" /></div>
            <div className="garden-caption"><span className="breath-label">{reading.rate !== null ? `${reading.rate.toFixed(0)} breaths / min` : 'Listening for your rhythm'}</span><span className="helper-text">{hint}</span></div>
            <div className="session-controls">{!isActive ? <button className="primary-button" onClick={startSession}><Play size={16} fill="currentColor" /> {state === 'stopped' ? 'Begin another session' : 'Begin session'}</button> : <button className="stop-button" onClick={stopSession}><Pause size={16} fill="currentColor" /> End session</button>}<span className="consent-reminder"><Camera size={15} /> Camera is only used while your session is active</span></div>
          </div>
          <div className="below-grid"><div className="note-card"><span className="note-icon"><Leaf size={18} /></span><div><strong>There’s no wrong pace</strong><p>Let your breath come naturally. The flower moves with the signal, not a goal.</p></div></div><div className="note-card"><span className="note-icon"><ShieldCheck size={18} /></span><div><strong>Private by design</strong><p>Nothing is stored. Ending a session clears the readings from view.</p></div></div></div>
          <details className="privacy-details"><summary>Camera, data &amp; SDK details</summary><p>Camera access is requested only after you begin a session. Video frames are processed locally by SmartSpectra and are not recorded by Breathbloom. Live breathing metrics stay in memory and are cleared when you end the session. SDK telemetry is disabled in the app configuration. SmartSpectra uses a network connection to validate the API key and subscription; its SDK privacy documentation describes aggregate telemetry and data handling.</p><p>Breathbloom provides general wellness information only. It does not diagnose, treat, or monitor anyone without their consent.</p></details>
          {state === 'error' && <div className="error-banner" role="alert">{error}</div>}
          <video className="camera-preview" ref={videoRef} autoPlay muted playsInline aria-label="Live camera preview" />
        </section>
      )}
      <footer><span>Made for a softer pause.</span><span><Check size={13} /> Your pace. Your choice.</span></footer>
    </main>
  );
}
