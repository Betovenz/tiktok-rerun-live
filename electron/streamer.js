// Manages hidden offscreen 720x1280 scene windows + FFmpeg RTMP push pipelines.
import net from 'node:net';
import { spawn } from 'node:child_process';
import ffmpegPath from 'ffmpeg-static';
import { BrowserWindow } from 'electron';
import { pickBestEncoder, videoEncoderArgs } from './encoder.js';

const W = 720;
const H = 1280;
const FPS = 30;
const FRAME_BYTES = W * H * 4;

export class StreamerManager {
  constructor({ port, auth, onStatus, onAutoConnect }) {
    this.port = port;
    this.auth = auth;
    this.onStatus = onStatus;
    this.onAutoConnect = onAutoConnect;
    this.sessions = new Map();
  }

  status(id = 'default') {
    const s = this.sessions.get(id);
    if (!s) return { id, state: 'idle', encoder: '', roomId: '', error: '', startedAt: 0 };
    return {
      id,
      state: s.state,
      encoder: s.encoder,
      roomId: s.room?.roomId || '',
      error: s.error,
      startedAt: s.startedAt,
    };
  }

  setState(s, patch) {
    Object.assign(s, patch);
    this.onStatus(this.status(s.id));
  }

  attachSocket(id, ws) {
    const s = this.sessions.get(id);
    if (!s) { ws.close(); return; }
    s.ws = ws;
    let first = true;
    ws.on('message', (data) => {
      const buf = Buffer.isBuffer(data) ? data : Buffer.from(data);
      if (!buf.length) return;
      if (first) {
        first = false;
        console.log(`[streamer:${id}] audio stream connected (${buf.length} bytes)`);
      }
      if (s.audioSock && !s.audioSock.destroyed && s.audioSock.writable) {
        s.audioSock.write(buf);
      } else {
        s.audioQueue.push(buf);
        if (s.audioQueue.length > 40) s.audioQueue.shift();
      }
    });
    ws.on('close', () => {
      if (s.ws === ws) s.ws = null;
    });
  }

  async start({ id = 'default', mode = 'auto', accountId = 'default', title = 'ไลฟ์สดขายสินค้า', rtmpUrl = '' }) {
    if (this.sessions.has(id)) await this.stop(id);

    const s = {
      id,
      state: 'starting',
      encoder: '',
      error: '',
      startedAt: 0,
      room: null,
      win: null,
      ws: null,
      ffmpeg: null,
      audioServer: null,
      audioSock: null,
      audioQueue: [],
      frameTimer: null,
      lastFrame: Buffer.alloc(FRAME_BYTES),
      hasRealFrame: false,
      keepAlive: null,
      keepAliveFails: 0,
      autoConnTimer: null,
      stderrTail: [],
    };
    this.sessions.set(id, s);
    this.setState(s, { state: 'starting', error: '' });

    try {
      let pushUrl = String(rtmpUrl || '').trim();
      if (mode === 'auto') {
        s.room = await this.auth.createRoom(accountId, title);
        pushUrl = s.room.rtmpPushUrl;
      } else if (!/^rtmps?:\/\//i.test(pushUrl)) {
        throw new Error('กรุณาใส่ RTMP URL ที่ขึ้นต้นด้วย rtmp:// หรือ rtmps://');
      }

      const encoder = await pickBestEncoder();
      s.encoder = encoder;

      const audioPort = await new Promise((resolve, reject) => {
        const srv = net.createServer((sock) => {
          s.audioSock = sock;
          sock.on('error', () => {});
          while (s.audioQueue.length) sock.write(s.audioQueue.shift());
        });
        srv.on('error', reject);
        srv.listen(0, '127.0.0.1', () => {
          s.audioServer = srv;
          resolve(srv.address().port);
        });
      });

      const args = [
        '-hide_banner', '-loglevel', 'warning',
        '-thread_queue_size', '64',
        '-f', 'rawvideo', '-pix_fmt', 'bgra', '-s', `${W}x${H}`, '-r', String(FPS), '-i', 'pipe:0',
        '-thread_queue_size', '64',
        '-analyzeduration', '500000', '-probesize', '500000',
        '-f', 'webm', '-i', `tcp://127.0.0.1:${audioPort}`,
        '-map', '0:v:0', '-map', '1:a:0',
        '-sws_flags', 'fast_bilinear',
        '-pix_fmt', encoder === 'h264_qsv' ? 'nv12' : 'yuv420p',
        '-r', String(FPS), '-g', String(FPS * 2),
        ...videoEncoderArgs(encoder, 3000),
        '-aspect', '9:16',
        '-c:a', 'aac', '-b:a', '128k', '-ar', '44100', '-ac', '2',
        '-flvflags', 'no_duration_filesize',
        '-f', 'flv', pushUrl,
      ];

      const ff = spawn(ffmpegPath, args, { stdio: ['pipe', 'ignore', 'pipe'] });
      s.ffmpeg = ff;
      ff.stdin.on('error', () => {});
      ff.stderr.on('data', (chunk) => {
        const lines = chunk.toString().split(/\r?\n/).filter(Boolean);
        for (const l of lines) console.log(`[ffmpeg:${id}] ${l}`);
        s.stderrTail.push(...lines);
        if (s.stderrTail.length > 8) s.stderrTail.splice(0, s.stderrTail.length - 8);
      });
      ff.on('exit', (code) => {
        if (s.state === 'stopping' || !this.sessions.has(id)) return;
        const msg = s.stderrTail.slice(-2).join(' · ') || `FFmpeg หยุดทำงาน (code ${code})`;
        this.setState(s, { state: 'error', error: msg });
        this.cleanup(s);
      });

      const win = new BrowserWindow({
        show: false,
        width: W,
        height: H,
        frame: false,
        resizable: false,
        enableLargerThanScreen: true,
        useContentSize: true,
        webPreferences: {
          offscreen: true,
          backgroundThrottling: false,
          autoplayPolicy: 'no-user-gesture-required',
        },
      });
      s.win = win;
      win.setContentSize(W, H);
      win.webContents.setFrameRate(30);
      win.webContents.on('paint', (_ev, _dirty, image) => {
        const sz = image.getSize();
        const img = (sz.width !== W || sz.height !== H) ? image.resize({ width: W, height: H }) : image;
        const bmp = img.toBitmap();
        if (bmp.length === FRAME_BYTES) {
          s.lastFrame = bmp;
          if (!s.hasRealFrame) {
            s.hasRealFrame = true;
            console.log(`[streamer:${id}] first video frame painted`);
          }
        }
      });

      const stepMs = 1000 / FPS;
      let nextAt = performance.now();
      const pushFrame = () => {
        if (!this.sessions.has(id) || s.state === 'stopping') return;
        if (s.ffmpeg && !s.ffmpeg.killed && s.ffmpeg.stdin.writable && s.ffmpeg.stdin.writableLength <= FRAME_BYTES * 3) {
          s.ffmpeg.stdin.write(s.lastFrame);
        }
        nextAt += stepMs;
        const delay = Math.max(1, nextAt - performance.now());
        if (nextAt < performance.now() - 200) nextAt = performance.now();
        s.frameTimer = setTimeout(pushFrame, delay);
      };
      s.frameTimer = setTimeout(pushFrame, stepMs);

      await win.loadURL(`http://127.0.0.1:${this.port}/?stream=1&id=${encodeURIComponent(id)}`);

      if (s.room) {
        s.keepAlive = setInterval(() => {
          this.auth.pingRoom(s.room, 2)
            .then(() => { s.keepAliveFails = 0; })
            .catch((err) => {
              s.keepAliveFails += 1;
              if (s.keepAliveFails >= 3 && s.state === 'live') {
                this.setState(s, { state: 'error', error: `TikTok ไม่ตอบกลับ keepalive (${err?.message || 'timeout'})` });
              }
            });
        }, 5000);
        const acct = this.auth.accounts[accountId];
        if (acct?.username && this.onAutoConnect) {
          s.autoConnTimer = setTimeout(() => {
            if (s.state === 'live') this.onAutoConnect(acct.username);
          }, 4000);
        }
      }

      this.setState(s, { state: 'live', startedAt: Date.now() });
      return this.status(id);
    } catch (e) {
      this.setState(s, { state: 'error', error: e.message || String(e) });
      await this.cleanup(s);
      return this.status(id);
    }
  }

  async cleanup(s) {
    clearInterval(s.keepAlive);
    s.keepAlive = null;
    clearTimeout(s.autoConnTimer);
    s.autoConnTimer = null;
    clearTimeout(s.frameTimer);
    s.frameTimer = null;
    if (s.ws) { try { s.ws.close(); } catch {} s.ws = null; }
    if (s.audioSock) { try { s.audioSock.destroy(); } catch {} s.audioSock = null; }
    if (s.audioServer) { try { s.audioServer.close(); } catch {} s.audioServer = null; }
    if (s.win && !s.win.isDestroyed()) { try { s.win.destroy(); } catch {} s.win = null; }
    if (s.ffmpeg && !s.ffmpeg.killed) {
      try { s.ffmpeg.stdin.end(); } catch {}
      setTimeout(() => { try { if (!s.ffmpeg.killed) s.ffmpeg.kill('SIGKILL'); } catch {} }, 1500);
    }
    if (s.room) {
      const room = s.room;
      s.room = null;
      try { await this.auth.pingRoom(room, 4); } catch {}
      try { await this.auth.finishRoom(room); } catch {}
    }
  }

  async stop(id = 'default') {
    const s = this.sessions.get(id);
    if (!s) return this.status(id);
    this.setState(s, { state: 'stopping' });
    await this.cleanup(s);
    this.sessions.delete(id);
    this.onStatus(this.status(id));
    return this.status(id);
  }

  async stopAll() {
    for (const id of [...this.sessions.keys()]) await this.stop(id);
  }
}
