// Keep the preview local. Only one frame may be waiting for native input.
export function pump(video: HTMLVideoElement, fail: (message: string) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 480;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Camera frame conversion unavailable.');
  let stopped = false;
  let lastAccepted = performance.now();
  let busy = false;
  const tick: VideoFrameRequestCallback = async (now) => {
    if (stopped) return;
    id = video.requestVideoFrameCallback(tick);
    if (busy) return;
    busy = true;
    try {
      ctx.drawImage(video, 0, 0, 640, 480);
      const data = ctx.getImageData(0, 0, 640, 480).data;
      if (await window.narratorSpectra.input(new Uint8Array(data.buffer), Math.round(now * 1000)))
        lastAccepted = performance.now();
    } catch {
      if (!stopped) fail('SmartSpectra could not process the camera stream. Close other camera apps and retry.');
    } finally {
      busy = false;
    }
  };
  let id = video.requestVideoFrameCallback(tick);
  const watchdog = window.setInterval(() => {
    if (performance.now() - lastAccepted > 15000) fail('No fresh camera frames reached SmartSpectra. Check your camera and retry.');
  }, 1000);
  return () => {
    stopped = true;
    window.clearInterval(watchdog);
    video.cancelVideoFrameCallback(id);
    canvas.width = 0;
  };
}
