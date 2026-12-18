// TikTok account login + Streamer Desktop room lifecycle (create, keepalive, finish),
// modeled after TTLIVE's session-partition + net.request webcast implementation.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { BrowserWindow, net, session } from 'electron';

const DEFAULT_WEBCAST_HOST = 'https://webcast.tiktokv.com';
const LIVE_URL = 'https://www.tiktok.com/live';

function partitionOf(accountId) {
  const safe = String(accountId || 'default').replace(/[^a-zA-Z0-9_-]/g, '_');
  return `persist:tt_${safe}`;
}

function findApiValue(value, keys, depth = 0) {
  if (!value || typeof value !== 'object' || depth > 8) return undefined;
  for (const k of keys) {
    if (value[k] !== undefined && value[k] !== null && value[k] !== '') return value[k];
  }
  for (const nested of Object.values(value)) {
    const found = findApiValue(nested, keys, depth + 1);
    if (found !== undefined) return found;
  }
  return undefined;
}

function apiString(obj, keys) {
  const found = findApiValue(obj, keys);
  return typeof found === 'string' || typeof found === 'number' ? String(found).trim() : '';
}

function apiId(obj, keys) {
  for (const k of keys) {
    const direct = obj?.data?.[k] ?? obj?.[k];
    if (direct !== undefined && direct !== null && String(direct).trim() !== '' && String(direct).trim() !== '0') {
      return String(direct).trim();
    }
  }
  const found = findApiValue(obj, keys);
  const s = typeof found === 'string' || typeof found === 'number' ? String(found).trim() : '';
  return s && s !== '0' ? s : '';
}

export class TikTokAuthManager {
  constructor(dataDir) {
    this.file = path.join(dataDir, 'tiktok-accounts.json');
    this.accounts = this.load();
  }

  load() {
    try {
      return JSON.parse(fs.readFileSync(this.file, 'utf8'));
    } catch {
      return {};
    }
  }

  save() {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    fs.writeFileSync(this.file, JSON.stringify(this.accounts, null, 2));
  }

  list() {
    return Object.entries(this.accounts).map(([id, a]) => ({
      id,
      username: a.username || '',
      loggedIn: !!a.loggedIn,
      updatedAt: a.updatedAt || 0,
    }));
  }

  async hasCookies(accountId) {
    const ses = session.fromPartition(partitionOf(accountId), { cache: true });
    const [sessionId, sidTt] = await Promise.all([
      ses.cookies.get({ name: 'sessionid' }),
      ses.cookies.get({ name: 'sid_tt' }),
    ]);
    return sessionId.some((c) => Boolean(c.value)) || sidTt.some((c) => Boolean(c.value));
  }

  async cookieHeader(accountId) {
    const ses = session.fromPartition(partitionOf(accountId), { cache: true });
    const cookies = await ses.cookies.get({});
    return cookies
      .filter((c) => String(c.domain).replace(/^\./, '').endsWith('tiktok.com') && Boolean(c.value))
      .map((c) => `${c.name}=${c.value}`)
      .join('; ');
  }

  async openLoginWindow(accountId = 'default', parentWindow = null) {
    console.log(`[tiktok] openLoginWindow(${accountId})`);
    if (this.loginWin && !this.loginWin.isDestroyed()) {
      this.loginWin.show();
      this.loginWin.focus();
      return { ok: false, busy: true };
    }
    const ses = session.fromPartition(partitionOf(accountId), { cache: true });
    const win = new BrowserWindow({
      width: 520,
      height: 760,
      title: 'เข้าสู่ระบบ TikTok',
      autoHideMenuBar: true,
      webPreferences: {
        session: ses,
        nodeIntegration: false,
        contextIsolation: true,
      },
    });
    this.loginWin = win;
    win.once('ready-to-show', () => {
      if (win.isDestroyed()) return;
      win.show();
      win.focus();
      win.setAlwaysOnTop(true);
      setTimeout(() => { if (!win.isDestroyed()) win.setAlwaysOnTop(false); }, 800);
    });

    return new Promise((resolve) => {
      let finished = false;
      let captured = null;
      const filter = { urls: ['*://*.tiktok.com/*'] };

      const capture = (details) => {
        if (finished) return;
        if (!/^https:\/\/([^/]+\.)?tiktok\.com\//i.test(details.url)) return;
        const headers = details.requestHeaders || {};
        const hasParams = /[?&](aid|app_name|device_platform)=/i.test(details.url);
        if (!captured || (!captured.hasParams && hasParams)) {
          captured = {
            hasParams,
            requestUrl: details.url,
            userAgent: headers['User-Agent'] || headers['user-agent'] || win.webContents.getUserAgent(),
            referer: headers.Referer || headers.referer || 'https://www.tiktok.com/',
          };
        }
      };
      ses.webRequest.onSendHeaders(filter, capture);

      const done = (result) => {
        if (finished) return;
        finished = true;
        clearInterval(poll);
        ses.webRequest.onSendHeaders(filter, null);
        if (!win.isDestroyed()) win.close();
        resolve(result);
      };

      const checkLogin = async () => {
        try {
          if (win.isDestroyed() || finished) return;
          const ok = await this.hasCookies(accountId);
          if (!ok) return;
          const cap = captured || {
            requestUrl: win.webContents.getURL() || LIVE_URL,
            userAgent: win.webContents.getUserAgent(),
            referer: 'https://www.tiktok.com/',
          };
          let username = '';
          try {
            username = await win.webContents.executeJavaScript(`(() => {
              const m = location.href.match(/\\/@([\\w.]+)/);
              if (m) return m[1];
              const el = document.querySelector('[data-e2e="nav-profile-icon"]');
              const href = el?.getAttribute?.('href') || el?.closest?.('a')?.getAttribute?.('href') || '';
              const m2 = href.match(/\\/@([\\w.]+)/);
              return m2 ? m2[1] : '';
            })()`);
          } catch { /* ignore */ }

          await ses.flushStorageData();
          this.accounts[accountId] = {
            loggedIn: true,
            username: username || this.accounts[accountId]?.username || '',
            requestUrl: cap.requestUrl,
            userAgent: cap.userAgent,
            referer: cap.referer,
            updatedAt: Date.now(),
          };
          this.save();
          win.setTitle('เชื่อมต่อ TikTok สำเร็จ');
          setTimeout(() => done({ ok: true, account: { id: accountId, ...this.accounts[accountId] } }), 650);
        } catch { /* ignore */ }
      };

      const poll = setInterval(checkLogin, 750);
      win.loadURL(LIVE_URL);
      win.on('closed', () => {
        clearInterval(poll);
        ses.webRequest.onSendHeaders(filter, null);
        if (!finished) {
          finished = true;
          resolve({ ok: false, canceled: true });
        }
      });
    });
  }

  async logout(accountId = 'default') {
    const ses = session.fromPartition(partitionOf(accountId), { cache: true });
    await ses.clearStorageData({ storages: ['cookies', 'localstorage'] });
    delete this.accounts[accountId];
    this.save();
  }

  async controlRequest(accountId, pathname, form) {
    const ses = session.fromPartition(partitionOf(accountId), { cache: true });
    if (!(await this.hasCookies(accountId))) {
      throw new Error('TikTok session หมดอายุ กรุณาเข้าสู่ระบบใหม่');
    }
    const snap = this.accounts[accountId];
    if (!snap || !snap.requestUrl) {
      throw new Error('กรุณากด "เปลี่ยนบัญชี / Login ใหม่" 1 ครั้งเพื่อจับข้อมูลเชื่อมต่อ TikTok');
    }
    const cookie = await this.cookieHeader(accountId);
    const body = form.toString();
    let reqUrl;
    try {
      reqUrl = new URL(snap.requestUrl);
    } catch {
      reqUrl = new URL(LIVE_URL);
    }
    reqUrl.protocol = 'https:';
    reqUrl.hostname = 'webcast.tiktokv.com';
    reqUrl.port = '';
    reqUrl.pathname = pathname;
    reqUrl.hash = '';
    const url = reqUrl.toString();

    const { status, text } = await new Promise((resolve, reject) => {
      const req = net.request({ method: 'POST', url, session: ses });
      let settled = false;
      const finish = (fn, arg) => {
        if (settled) return;
        settled = true;
        clearTimeout(tm);
        fn(arg);
      };
      const tm = setTimeout(() => {
        try { req.abort(); } catch {}
        finish(reject, new Error('TikTok ไม่ตอบกลับภายใน 15 วินาที'));
      }, 15000);

      req.setHeader('Accept', 'application/json, text/plain, */*');
      req.setHeader('Content-Type', 'application/x-www-form-urlencoded; charset=UTF-8');
      req.setHeader('Cookie', cookie);
      req.setHeader('Origin', 'https://www.tiktok.com');
      req.setHeader('Referer', snap.referer || 'https://www.tiktok.com/');
      if (snap.userAgent) req.setHeader('User-Agent', snap.userAgent);
      req.setHeader('sdk_aid', '8311');
      req.setHeader('x-ss-stub', createHash('md5').update(body).digest('hex').toUpperCase());

      req.on('response', (res) => {
        let data = '';
        res.on('data', (c) => { data += c.toString(); });
        res.on('end', () => finish(resolve, { status: res.statusCode, text: data }));
        res.on('error', (err) => finish(reject, err));
      });
      req.on('error', (err) => finish(reject, err));
      req.on('abort', () => finish(reject, new Error('คำขอ TikTok ถูกยกเลิก')));
      req.write(body);
      req.end();
    });

    let payload;
    try {
      payload = JSON.parse(text);
    } catch {
      throw new Error(`TikTok ตอบกลับไม่ถูกต้อง (HTTP ${status})`);
    }
    if (status < 200 || status >= 300) {
      throw new Error(`TikTok Streamer Desktop ติดต่อไม่สำเร็จ (HTTP ${status})`);
    }
    const statusCode = apiString(payload, ['status_code']);
    if (statusCode && statusCode !== '0') {
      const msg = apiString(payload, ['status_msg', 'message', 'prompts']);
      console.warn(`[tiktok-api] ${pathname} failed: status_code=${statusCode} msg=${msg}`);
      throw new Error(msg || `TikTok ปฏิเสธคำขอ (status ${statusCode})`);
    }
    return payload;
  }

  async createRoom(accountId, title) {
    const form = new URLSearchParams();
    form.set('studiolive', '1');
    form.set('gen_replay', 'true');
    form.set('close_room_when_close_stream', 'false');
    form.set('cover_uri', '');
    form.set('title', String(title || '').trim().slice(0, 64) || 'LIVE MARKET');
    form.set('multi_stream_scene', '1');
    form.set('is_group_live_session', 'true');
    form.set('multi_stream_source', '1');

    const payload = await this.controlRequest(accountId, '/webcast/room/create/', form);
    const roomId = apiId(payload, ['id_str', 'room_id_str', 'id', 'room_id']);
    const streamId = apiId(payload, ['stream_id_str', 'stream_id']);
    const rtmpPushUrl = apiString(payload, ['rtmp_push_url']);
    const displayId = apiString(payload, ['display_id']);
    if (displayId && this.accounts[accountId]) {
      this.accounts[accountId].username = displayId;
      this.save();
    }
    if (!roomId || !streamId || !/^rtmps?:\/\//i.test(rtmpPushUrl)) {
      throw new Error('TikTok สร้างห้องแล้วแต่ไม่ส่ง RTMP URL กลับมา (บัญชีอาจยังไม่มีสิทธิ์ Streamer Desktop)');
    }
    console.log(`[tiktok] created room=${roomId} stream=${streamId} user=@${displayId || this.accounts[accountId]?.username || '?'}`);
    return { accountId, roomId, streamId, rtmpPushUrl };
  }

  async pingRoom(room, status = 2) {
    const form = new URLSearchParams();
    form.set('status', String(status));
    form.set('room_id', room.roomId);
    form.set('stream_id', room.streamId);
    await this.controlRequest(room.accountId, '/webcast/room/ping/anchor/', form);
  }

  async finishRoom(room) {
    const form = new URLSearchParams();
    form.set('room_id', room.roomId);
    form.set('stream_id', room.streamId);
    await this.controlRequest(room.accountId, '/webcast/room/finish/', form);
  }
}
