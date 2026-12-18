// Reads your own TikTok LIVE by @username (tiktok-live-connector, unofficial: TikTok has no
// public API for this, and the library signs requests through Euler Stream). It only reads
// public room events and turns them into the same standard events as the simulator:
//   { type: 'chat'|'like'|'gift'|'join', user: { id, name, avatar }, text?, count?, coins? }
import { TikTokLiveConnection, WebcastEvent, ControlEvent } from 'tiktok-live-connector';

// The library's own choice: a small 100x100 picture, webp first.
function pickAvatar(urls) {
  if (!Array.isArray(urls) || !urls.length) return '';
  return urls.find((x) => x.includes('100x100') && x.includes('.webp'))
    || urls.find((x) => x.includes('100x100') && x.includes('.jpeg'))
    || urls.find((x) => !x.includes('shrink'))
    || urls[0];
}

// Field names as decoded by tiktok-live-connector 2.5 (user.id, avatarThumb.urlList, displayId);
// the older names are kept as a fallback in case a library update switches back.
function toUser(u) {
  if (!u) return null;
  const id = u.id || u.idStr || u.userId || u.uniqueId || u.displayId;
  if (!id) return null;
  return {
    id: `tt:${id}`,
    name: String(u.nickname || u.displayId || u.uniqueId || 'ผู้ชม').slice(0, 30),
    avatar: pickAvatar(u.avatarThumb?.urlList || u.avatarMedium?.urlList || u.avatarLarge?.urlList || u.profilePicture?.url),
  };
}

// "@name", "name" or a full https://www.tiktok.com/@name/live link -> "name"
export function cleanUsername(input) {
  const s = String(input || '').trim();
  const m = /tiktok\.com\/@([\w.]+)/i.exec(s);
  return (m ? m[1] : s.replace(/^@/, '')).replace(/[^\w.]/g, '').slice(0, 40);
}

export class LiveConnector {
  constructor({ sink, onStatus, onFeed }) {
    this.sink = sink;
    this.onStatus = onStatus;
    this.onFeed = onFeed || (() => {});
    // events: every message decoded from TikTok (any type), to show data is really flowing.
    this.status = { state: 'off', username: '', error: '', viewers: 0, events: 0, lastEvent: '' };
    this.conn = null;
    this.wanted = false; // reconnect after a drop while the user still wants to be connected
  }

  setStatus(patch) {
    Object.assign(this.status, patch);
    this.onStatus(this.status);
  }

  async connect(input) {
    const username = cleanUsername(input);
    if (!username) { this.setStatus({ state: 'error', error: 'ใส่ @username ของคุณก่อน' }); return; }
    await this.disconnect(true);
    this.wanted = true;
    this.setStatus({ state: 'connecting', username, error: '', viewers: 0, events: 0, lastEvent: '' });
    const conn = new TikTokLiveConnection(username, {
      processInitialData: false, // don't replay old chat from before we connected
      signApiKey: (process.env.EULER_API_KEY || '').trim() || undefined,
    });
    this.conn = conn;
    this.listen(conn);
    try {
      await conn.connect();
      // Show which room we joined, to compare with the room the live is really in.
      if (this.conn === conn) this.setStatus({ state: 'live', error: '', roomId: String(conn.roomId || '') });
    } catch (e) {
      if (this.conn !== conn) return;
      const offline = /offline|not.*live/i.test(`${e && e.name} ${e && e.message}`);
      this.wanted = false;
      this.conn = null;
      this.setStatus({ state: 'error', error: offline ? `@${username} ยังไม่ได้ไลฟ์อยู่ตอนนี้ เปิดไลฟ์ก่อนแล้วค่อยกดเชื่อมต่อ` : `เชื่อมต่อไม่ได้: ${String((e && e.message) || e).slice(0, 160)}` });
    }
  }

  async disconnect(quiet = false) {
    this.wanted = false;
    const conn = this.conn;
    this.conn = null;
    clearTimeout(this.retry);
    if (conn) { try { await conn.disconnect(); } catch { /* already closed */ } }
    if (!quiet) this.setStatus({ state: 'off', error: '', viewers: 0 });
  }

  // Every event also goes to the control page's live feed (what TikTok really sent).
  emit(ev) {
    this.onFeed({ at: Date.now(), kind: ev.type, name: ev.user.name, avatar: ev.user.avatar, text: ev.text, coins: ev.coins, count: ev.count });
    this.sink(ev);
  }

  listen(conn) {
    const mine = () => this.conn === conn;
    // Raw counter: any decoded TikTok message, even types we don't use.
    let pending = false;
    conn.on(ControlEvent.DECODED_DATA, (event) => {
      if (!mine()) return;
      this.status.events++;
      this.status.lastEvent = String(event || '').slice(0, 40);
      if (!pending) { pending = true; setTimeout(() => { pending = false; if (mine()) this.onStatus(this.status); }, 1500); }
    });
    conn.on(WebcastEvent.CHAT, (d) => {
      const user = toUser(d.user);
      const text = d.content ?? d.comment;
      if (mine() && user && text) this.emit({ type: 'chat', user, text: String(text).slice(0, 100) });
      else if (mine()) console.warn('TikTok chat without user/text:', Object.keys(d || {}).slice(0, 12).join(','));
    });
    conn.on(WebcastEvent.LIKE, (d) => {
      const user = toUser(d.user);
      if (mine() && user) this.emit({ type: 'like', user, count: Math.max(1, Number(d.count ?? d.likeCount) || 1) });
    });
    conn.on(WebcastEvent.GIFT, (d) => {
      // Streak gifts (giftType 1) arrive many times; count them once, when the streak ends.
      const g = d.gift || d.giftDetails || {};
      const type = g.type ?? g.giftType;
      if (type === 1 && !d.repeatEnd) return;
      const user = toUser(d.user);
      const coins = (Number(g.diamondCount) || 0) * Math.max(1, Number(d.repeatCount) || 1);
      if (mine() && user && coins > 0) this.emit({ type: 'gift', user, coins });
    });
    conn.on(WebcastEvent.MEMBER, (d) => {
      const user = toUser(d.user);
      if (mine() && user) this.emit({ type: 'join', user });
    });
    if (WebcastEvent.FOLLOW) {
      conn.on(WebcastEvent.FOLLOW, (d) => {
        const user = toUser(d.user);
        if (mine() && user) this.emit({ type: 'follow', user });
      });
    }
    conn.on(WebcastEvent.ROOM_USER, (d) => {
      const viewers = Number(d.total ?? d.viewerCount);
      if (mine() && Number.isFinite(viewers)) this.setStatus({ viewers });
    });
    conn.on(WebcastEvent.STREAM_END, () => {
      if (!mine()) return;
      this.wanted = false;
      this.conn = null;
      this.setStatus({ state: 'ended', error: '' });
    });
    conn.on(ControlEvent.DISCONNECTED, () => {
      if (!mine() || !this.wanted) return;
      // Dropped while still live: try again in a few seconds.
      this.setStatus({ state: 'connecting', error: 'หลุดการเชื่อมต่อ กำลังต่อใหม่…' });
      this.retry = setTimeout(() => { if (this.wanted) this.connect(this.status.username); }, 5000);
    });
    conn.on(ControlEvent.ERROR, (e) => {
      if (mine()) console.warn('TikTok live error:', String((e && (e.info || e.message)) || e).slice(0, 200));
    });
  }
}
