// Captures video audio via Web Audio API and sends WebM chunks to /stream-in when ?stream=1.
(() => {
  const params = new URLSearchParams(location.search);
  const isStream = params.has('stream');
  const streamId = params.get('id') || 'default';

  const AudioCtx = window.AudioContext || window.webkitAudioContext;
  let ctx = null;
  let master = null;
  let dest = null;
  const connectedEls = new WeakSet();

  function ensureAudio() {
    if (!ctx) {
      ctx = new AudioCtx();
      master = ctx.createGain();
      master.gain.value = 1.0;
      dest = ctx.createMediaStreamDestination();
      master.connect(dest);
      // Also play locally when previewing in browser (not in offscreen stream window)
      if (!isStream) master.connect(ctx.destination);
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return { ctx, master, dest };
  }

  window.SceneAudio = {
    ensure: ensureAudio,
    attachVideo(videoEl) {
      if (!videoEl || connectedEls.has(videoEl)) return;
      const { ctx: c, master: m } = ensureAudio();
      try {
        const src = c.createMediaElementSource(videoEl);
        const gain = c.createGain();
        gain.gain.value = 1.0;
        src.connect(gain);
        gain.connect(m);
        connectedEls.add(videoEl);
      } catch (e) {
        console.warn('attachVideo audio:', e);
      }
    },
  };

  if (!isStream) return;

  function startCapture() {
    const { ctx: c, master: m, dest: d } = ensureAudio();
    // Silent keepalive oscillator so FFmpeg audio track never stalls
    const osc = c.createOscillator();
    const silent = c.createGain();
    silent.gain.value = 0.00001;
    osc.connect(silent);
    silent.connect(m);
    osc.start();

    const mimeTypes = ['audio/webm;codecs=opus', 'audio/webm'];
    const mimeType = mimeTypes.find((t) => MediaRecorder.isTypeSupported(t)) || '';

    const ws = new WebSocket(`ws://${location.host}/stream-in?id=${encodeURIComponent(streamId)}`);
    ws.binaryType = 'arraybuffer';

    let recorder = null;
    ws.onopen = () => {
      recorder = new MediaRecorder(d.stream, {
        ...(mimeType ? { mimeType } : {}),
        audioBitsPerSecond: 128_000,
      });
      recorder.ondataavailable = async (e) => {
        if (e.data && e.data.size > 0 && ws.readyState === 1) {
          ws.send(await e.data.arrayBuffer());
        }
      };
      recorder.start(100);
    };
    ws.onclose = () => {
      if (recorder && recorder.state !== 'inactive') {
        try { recorder.stop(); } catch {}
      }
    };
  }

  if (document.readyState === 'complete') setTimeout(startCapture, 300);
  else window.addEventListener('load', () => setTimeout(startCapture, 300));
})();
