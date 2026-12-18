// Electron desktop entry point for TikTok Rerun Live (Product Seller + Face/Pose Rerun).
import { app, BrowserWindow } from 'electron';
import { startServer } from '../server/index.js';
import { TikTokAuthManager } from './tiktok-live.js';
import { StreamerManager } from './streamer.js';

let mainWin = null;
let streamer = null;

app.whenReady().then(async () => {
  const auth = new TikTokAuthManager(app.getPath('userData'));
  let srv = null;

  const controller = {
    accounts: () => auth.list(),
    login: (accountId) => auth.openLoginWindow(accountId, mainWin),
    logout: (accountId) => auth.logout(accountId),
    status: (id) => (streamer ? streamer.status(id) : { id: 'default', state: 'idle' }),
    start: (opts) => streamer.start(opts),
    stop: (id) => streamer.stop(id),
    attachSocket: (id, ws) => streamer?.attachSocket(id, ws),
  };

  srv = await startServer(controller);
  streamer = new StreamerManager({
    port: srv.port,
    auth,
    onStatus: (st) => srv.broadcast({ type: 'broadcast', broadcast: st }),
    onAutoConnect: (username) => srv.connectLive(username),
  });

  mainWin = new BrowserWindow({
    width: 1280,
    height: 880,
    title: 'TIKTOK RERUN LIVE · แอพรีรันขายสินค้า AI',
    autoHideMenuBar: true,
    webPreferences: {
      nodeIntegration: false,
      contextIsolation: true,
    },
  });
  await mainWin.loadURL(`http://127.0.0.1:${srv.port}/control`);
});

let quitting = false;
app.on('before-quit', async (e) => {
  if (quitting || !streamer) return;
  e.preventDefault();
  quitting = true;
  await streamer.stopAll();
  app.quit();
});

app.on('window-all-closed', () => {
  app.quit();
});
