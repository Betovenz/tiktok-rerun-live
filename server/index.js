// HTTP + WebSocket server for TikTok Rerun Live (Scene + Control + Uploads + AI Gen).
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';
import { AppStore } from './store.js';
import { LiveConnector } from './connector.js';
import { prepareVerticalVideo, generateWithFal } from './ai-gen.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
try { process.loadEnvFile(path.join(root, '.env')); } catch {}

const PORT = Number(process.env.PORT) || 3940;
const MAX_UPLOAD_BYTES = 2 * 1024 * 1024 * 1024; // 2 GB

const ROUTES = { '/': 'scene/index.html', '/control': 'control/index.html' };
const PUBLIC_DIRS = ['scene', 'control', 'uploads'].map((d) => path.join(root, d) + path.sep);
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
};

function readBody(req, maxBytes = MAX_UPLOAD_BYTES) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (d) => {
      size += d.length;
      if (size > maxBytes) {
        reject(new Error('ไฟล์ใหญ่เกินขนาดที่กำหนด'));
        req.destroy();
        return;
      }
      chunks.push(d);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function jsonRes(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(data));
}

function sanitizeName(name, fallbackExt = '.mp4') {
  const base = path.basename(String(name || 'file')).replace(/[^a-zA-Z0-9._-]/g, '_');
  return base.includes('.') ? `${Date.now()}_${base}` : `${Date.now()}_${base}${fallbackExt}`;
}

export function startServer(controller = null) {
  const store = new AppStore(path.join(root, 'data'));
  if (process.env.FAL_KEY && !store.state.aiSettings.falKey) {
    store.update({ aiSettings: { falKey: process.env.FAL_KEY } });
  }
  if (process.env.REPLICATE_API_TOKEN && !store.state.aiSettings.replicateToken) {
    store.update({ aiSettings: { replicateToken: process.env.REPLICATE_API_TOKEN } });
  }

  const wss = new WebSocketServer({ noServer: true });
  const streamWss = new WebSocketServer({ noServer: true });

  const broadcast = (msg) => {
    const data = JSON.stringify(msg);
    for (const c of wss.clients) {
      if (c.readyState === 1) c.send(data);
    }
  };

  let simTimer = null;
  const recentFeed = [];
  const pushFeed = (ev) => {
    recentFeed.unshift(ev);
    if (recentFeed.length > 40) recentFeed.length = 40;
    broadcast({ type: 'event', event: ev });
  };

  const connector = new LiveConnector({
    sink: (ev) => {
      // Automatically trigger pose reaction on scene
      if (ev.type === 'gift') broadcast({ type: 'pose', pose: 'gift', durationMs: 6000 });
      else if (ev.type === 'chat') broadcast({ type: 'pose', pose: 'talk', durationMs: 5000 });
      else if (ev.type === 'join' || ev.type === 'follow') broadcast({ type: 'pose', pose: 'wave', durationMs: 4000 });
    },
    onStatus: (st) => broadcast({ type: 'tiktok_status', status: st }),
    onFeed: (ev) => pushFeed(ev),
  });

  const listLibrary = () => {
    const videosDir = path.join(root, 'uploads', 'videos');
    const facesDir = path.join(root, 'uploads', 'faces');
    const productsDir = path.join(root, 'uploads', 'products');
    const listFiles = (dir, prefix) => {
      try {
        return fs.readdirSync(dir)
          .filter((f) => !f.startsWith('.'))
          .map((f) => ({ name: f, url: `${prefix}/${encodeURIComponent(f)}` }))
          .reverse();
      } catch {
        return [];
      }
    };
    return {
      videos: listFiles(videosDir, '/uploads/videos'),
      faces: listFiles(facesDir, '/uploads/faces'),
      products: listFiles(productsDir, '/uploads/products'),
    };
  };

  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url, 'http://local');

    // API: Upload file (kind=videos|faces|products) — streamed directly to disk
    if (req.method === 'POST' && url.pathname === '/api/upload') {
      try {
        const kind = url.searchParams.get('kind') || 'videos';
        if (!['videos', 'faces', 'products'].includes(kind)) {
          jsonRes(res, 400, { ok: false, error: 'Invalid upload kind' });
          return;
        }
        const rawName = url.searchParams.get('name') || 'upload.mp4';
        const fileName = sanitizeName(rawName, kind === 'videos' ? '.mp4' : '.png');
        const destDir = path.join(root, 'uploads', kind);
        fs.mkdirSync(destDir, { recursive: true });
        const destPath = path.join(destDir, fileName);

        await new Promise((resolve, reject) => {
          const wsFile = fs.createWriteStream(destPath);
          let size = 0;
          req.on('data', (chunk) => {
            size += chunk.length;
            if (size > MAX_UPLOAD_BYTES) {
              wsFile.destroy();
              try { fs.unlinkSync(destPath); } catch {}
              reject(new Error('ไฟล์ใหญ่เกิน 2 GB'));
              req.destroy();
            }
          });
          req.on('error', reject);
          wsFile.on('error', reject);
          wsFile.on('finish', resolve);
          req.pipe(wsFile);
        });

        let finalUrl = `/uploads/${kind}/${encodeURIComponent(fileName)}`;
        // Optional auto-convert video to 720x1280 9:16
        if (kind === 'videos' && url.searchParams.get('convert916') === '1') {
          const outName = `916_${fileName.replace(/\.[^.]+$/, '')}.mp4`;
          const outPath = path.join(destDir, outName);
          await prepareVerticalVideo(destPath, outPath);
          finalUrl = `/uploads/videos/${encodeURIComponent(outName)}`;
        }
        broadcast({ type: 'library', library: listLibrary() });
        jsonRes(res, 200, { ok: true, url: finalUrl, library: listLibrary() });
      } catch (e) {
        jsonRes(res, 400, { ok: false, error: e.message || String(e) });
      }
      return;
    }

    // API: AI Face Swap / LivePortrait generation
    if (req.method === 'POST' && url.pathname === '/api/ai/generate') {
      try {
        const body = JSON.parse((await readBody(req, 1024 * 1024)).toString('utf8'));
        const { mode = 'faceswap', videoUrl, faceUrl, assignPose } = body;
        const vName = decodeURIComponent(path.basename(String(videoUrl || '')));
        const fName = decodeURIComponent(path.basename(String(faceUrl || '')));
        const videoPath = path.join(root, 'uploads', 'videos', vName);
        const facePath = path.join(root, 'uploads', 'faces', fName);
        if (!fs.existsSync(videoPath) || !fs.existsSync(facePath)) {
          jsonRes(res, 400, { ok: false, error: 'กรุณาเลือกไฟล์วิดีโอและรูปใบหน้าให้ครบ' });
          return;
        }
        const outName = `ai_${mode}_${Date.now()}.mp4`;
        const outPath = path.join(root, 'uploads', 'videos', outName);
        const apiKey = store.state.aiSettings.falKey;
        await generateWithFal({ apiKey, mode, videoPath, facePath, outPath });
        const finalUrl = `/uploads/videos/${encodeURIComponent(outName)}`;
        if (assignPose && ['idle', 'wave', 'talk', 'gift'].includes(assignPose)) {
          const state = store.update({ poses: { [assignPose]: finalUrl } });
          broadcast({ type: 'state', state });
        }
        broadcast({ type: 'library', library: listLibrary() });
        jsonRes(res, 200, { ok: true, url: finalUrl });
      } catch (e) {
        jsonRes(res, 400, { ok: false, error: e.message || String(e) });
      }
      return;
    }

    // API: State & Library
    if (req.method === 'GET' && url.pathname === '/api/state') {
      jsonRes(res, 200, {
        state: store.publicState(),
        library: listLibrary(),
        accounts: controller?.accounts?.() || [],
        broadcast: controller?.status?.('default') || { id: 'default', state: 'idle' },
        tiktok: connector.status,
      });
      return;
    }

    // Static file serving
    let rel;
    try {
      rel = ROUTES[url.pathname] ?? decodeURIComponent(url.pathname).replace(/^\/+/, '');
    } catch {
      res.writeHead(400).end();
      return;
    }
    const file = path.resolve(root, rel);
    if (!PUBLIC_DIRS.some((d) => file.startsWith(d))) {
      res.writeHead(404).end('not found');
      return;
    }
    fs.stat(file, (err, st) => {
      if (err || !st.isFile()) {
        res.writeHead(404).end('not found');
        return;
      }
      const type = MIME[path.extname(file).toLowerCase()] || 'application/octet-stream';
      const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
      if (range) {
        const start = range[1] === '' ? Math.max(0, st.size - Number(range[2])) : Number(range[1]);
        const end = Math.min(range[1] !== '' && range[2] !== '' ? Number(range[2]) : st.size - 1, st.size - 1);
        if (start > end || start >= st.size) {
          res.writeHead(416, { 'Content-Range': `bytes */${st.size}` }).end();
          return;
        }
        res.writeHead(206, {
          'Content-Type': type,
          'Content-Length': end - start + 1,
          'Content-Range': `bytes ${start}-${end}/${st.size}`,
          'Accept-Ranges': 'bytes',
          'Cache-Control': 'no-cache',
        });
        fs.createReadStream(file, { start, end }).pipe(res);
        return;
      }
      res.writeHead(200, {
        'Content-Type': type,
        'Content-Length': st.size,
        'Accept-Ranges': 'bytes',
        'Cache-Control': 'no-cache',
      });
      fs.createReadStream(file).pipe(res);
    });
  });

  server.on('upgrade', (req, socket, head) => {
    const url = new URL(req.url, 'http://local');
    if (url.pathname === '/ws') {
      wss.handleUpgrade(req, socket, head, (ws) => wss.emit('connection', ws, req));
    } else if (url.pathname === '/stream-in') {
      streamWss.handleUpgrade(req, socket, head, (ws) => streamWss.emit('connection', ws, url));
    } else {
      socket.destroy();
    }
  });

  streamWss.on('connection', (ws, url) => {
    const id = url.searchParams.get('id') || 'default';
    if (controller?.attachSocket) controller.attachSocket(id, ws);
    else ws.close();
  });

  wss.on('connection', (ws) => {
    ws.send(JSON.stringify({
      type: 'init',
      state: store.publicState(),
      library: listLibrary(),
      accounts: controller?.accounts?.() || [],
      broadcast: controller?.status?.('default') || { id: 'default', state: 'idle' },
      tiktok: connector.status,
      feed: recentFeed.slice(0, 15),
    }));

    ws.on('message', async (raw) => {
      let msg;
      try { msg = JSON.parse(raw.toString()); } catch { return; }

      switch (msg.type) {
        case 'update_state': {
          const state = store.update(msg.patch || {});
          broadcast({ type: 'state', state });
          break;
        }
        case 'trigger_pose': {
          broadcast({ type: 'pose', pose: msg.pose || 'idle', durationMs: Number(msg.durationMs) || 5000 });
          break;
        }
        case 'simulate_event': {
          const kind = msg.kind || 'chat';
          const ev = {
            at: Date.now(),
            kind,
            name: msg.name || 'ลูกค้า VIP',
            text: msg.text || (kind === 'chat' ? 'สนใจสินค้าครับ มีโปรไหม?' : ''),
            coins: kind === 'gift' ? (Number(msg.coins) || 10) : 0,
            count: kind === 'like' ? 15 : 1,
          };
          pushFeed(ev);
          if (kind === 'gift') broadcast({ type: 'pose', pose: 'gift', durationMs: 6000 });
          else if (kind === 'chat') broadcast({ type: 'pose', pose: 'talk', durationMs: 5000 });
          else broadcast({ type: 'pose', pose: 'wave', durationMs: 4000 });
          break;
        }
        case 'tiktok_connect': {
          connector.connect(msg.username);
          break;
        }
        case 'tiktok_disconnect': {
          connector.disconnect();
          break;
        }
        case 'account_login': {
          if (controller?.login) {
            await controller.login(msg.accountId || 'default');
            broadcast({ type: 'accounts', accounts: controller.accounts() });
          }
          break;
        }
        case 'account_logout': {
          if (controller?.logout) {
            await controller.logout(msg.accountId || 'default');
            broadcast({ type: 'accounts', accounts: controller.accounts() });
          }
          break;
        }
        case 'broadcast_start': {
          if (controller?.start) {
            const st = await controller.start(msg.opts || {});
            broadcast({ type: 'broadcast', broadcast: st });
          }
          break;
        }
        case 'broadcast_stop': {
          if (controller?.stop) {
            const st = await controller.stop(msg.id || 'default');
            broadcast({ type: 'broadcast', broadcast: st });
          }
          break;
        }
      }
    });
  });

  return new Promise((resolve) => {
    server.listen(PORT, '127.0.0.1', () => {
      console.log(`TikTok Rerun Live server running at http://127.0.0.1:${PORT}/control`);
      resolve({
        port: PORT,
        broadcast,
        connectLive: (username) => connector.connect(username),
        close: () => { clearInterval(simTimer); server.close(); },
      });
    });
  });
}
