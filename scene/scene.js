// 720x1280 9:16 Rerun Scene: Dual-buffer pose video switching, product cards, live chat feed, and AR overlays.
(() => {
  const canvas = document.getElementById('c');
  const ctx = canvas.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;

  const vidA = document.getElementById('vidA');
  const vidB = document.getElementById('vidB');
  let activeVid = vidA;
  let standbyVid = vidB;
  let crossfade = 1; // 1 = activeVid fully visible
  let currentPose = 'idle';
  let poseRevertTimer = null;

  let appState = null;
  let chatFeed = [];
  let rotateTimer = null;
  const imgCache = new Map();

  function loadImg(url) {
    if (!url) return null;
    if (imgCache.has(url)) return imgCache.get(url);
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.src = url;
    imgCache.set(url, img);
    return img;
  }

  function resolvePoseUrl(pose) {
    if (!appState?.poses) return '';
    return appState.poses[pose] || appState.poses.idle || '';
  }

  function switchToPose(pose, durationMs = 0) {
    clearTimeout(poseRevertTimer);
    currentPose = pose;
    const targetUrl = resolvePoseUrl(pose);
    if (targetUrl) {
      const absTarget = new URL(targetUrl, location.origin).href;
      if (activeVid.src !== absTarget) {
        window.SceneAudio?.attachVideo(standbyVid);
        standbyVid.src = targetUrl;
        standbyVid.muted = false;
        standbyVid.loop = true;
        standbyVid.currentTime = 0;
        standbyVid.play().then(() => {
          // Swap active and standby with crossfade
          const prev = activeVid;
          activeVid = standbyVid;
          standbyVid = prev;
          crossfade = 0;
          setTimeout(() => {
            if (standbyVid !== activeVid) standbyVid.pause();
          }, 400);
        }).catch(() => {});
      }
    }
    if (durationMs > 0 && pose !== 'idle') {
      poseRevertTimer = setTimeout(() => switchToPose('idle', 0), durationMs);
    }
  }

  function setupProductRotation() {
    clearInterval(rotateTimer);
    const sec = Number(appState?.autoRotateProductSec) || 0;
    if (sec > 0 && appState?.products?.length > 1) {
      rotateTimer = setInterval(() => {
        const list = appState.products;
        const idx = list.findIndex((p) => p.id === appState.activeProductId);
        const next = list[(idx + 1) % list.length];
        if (next) appState.activeProductId = next.id;
      }, sec * 1000);
    }
  }

  // Connect WebSocket
  function connectWs() {
    const ws = new WebSocket(`ws://${location.host}/ws`);
    ws.onmessage = (e) => {
      let msg;
      try { msg = JSON.parse(e.data); } catch { return; }
      if (msg.type === 'init') {
        appState = msg.state;
        chatFeed = (msg.feed || []).slice(0, 5);
        switchToPose('idle', 0);
        setupProductRotation();
      } else if (msg.type === 'state') {
        appState = msg.state;
        switchToPose(currentPose, 0);
        setupProductRotation();
      } else if (msg.type === 'pose') {
        switchToPose(msg.pose || 'idle', msg.durationMs || 5000);
      } else if (msg.type === 'event') {
        chatFeed.unshift(msg.event);
        if (chatFeed.length > 5) chatFeed.length = 5;
      }
    };
    ws.onclose = () => setTimeout(connectWs, 2000);
  }
  connectWs();

  function getCanvasFilter(filterName) {
    switch (filterName) {
      case 'beauty': return 'brightness(1.06) contrast(1.03) saturate(1.12)';
      case 'warm': return 'sepia(0.15) brightness(1.05) saturate(1.18)';
      case 'vivid': return 'contrast(1.12) saturate(1.3)';
      default: return 'none';
    }
  }

  function drawCoverVideo(vid, alpha = 1) {
    if (!vid || vid.readyState < 2 || !vid.videoWidth) return false;
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.filter = getCanvasFilter(appState?.effects?.filter);
    if (appState?.effects?.mirrorVideo) {
      ctx.translate(W, 0);
      ctx.scale(-1, 1);
    }
    const vw = vid.videoWidth;
    const vh = vid.videoHeight;
    const scale = Math.max(W / vw, H / vh);
    const dw = vw * scale;
    const dh = vh * scale;
    ctx.drawImage(vid, (W - dw) / 2, (H - dh) / 2, dw, dh);
    ctx.restore();
    return true;
  }

  function drawRoundRect(x, y, w, h, r) {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
  }

  function drawPlaceholder(t) {
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, '#18122B');
    grad.addColorStop(0.5, '#2b1b4d');
    grad.addColorStop(1, '#0f0c1d');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);

    // Animated studio rings
    ctx.save();
    ctx.strokeStyle = 'rgba(255, 64, 129, 0.25)';
    ctx.lineWidth = 4;
    const r = 140 + Math.sin(t * 0.002) * 15;
    ctx.beginPath();
    ctx.arc(W / 2, H * 0.42, r, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = '#ffffff';
    ctx.textAlign = 'center';
    ctx.font = '700 36px Kanit, sans-serif';
    ctx.fillText('ยังไม่ได้เลือกวิดีโอรีรัน', W / 2, H * 0.42 - 10);
    ctx.font = '400 22px Kanit, sans-serif';
    ctx.fillStyle = '#c4b5fd';
    ctx.fillText('อัปโหลดวิดีโอในหน้า Control เพื่อเริ่มแสดงผล', W / 2, H * 0.42 + 34);
    ctx.restore();
  }

  function drawStickerOverlay(t) {
    const sticker = appState?.effects?.faceSticker || 'none';
    if (sticker === 'none' && !appState?.effects?.faceOverlayUrl) return;

    ctx.save();
    if (appState?.effects?.faceOverlayUrl) {
      const img = loadImg(appState.effects.faceOverlayUrl);
      if (img?.complete && img.naturalWidth) {
        const size = 180;
        ctx.drawImage(img, (W - size) / 2, H * 0.22, size, size);
      }
    }
    if (sticker !== 'none') {
      const emojiMap = { crown: '👑', sunglasses: '🕶️', cat: '🐱', mask: '🎭' };
      const icon = emojiMap[sticker] || '';
      if (icon) {
        ctx.font = '96px sans-serif';
        ctx.textAlign = 'center';
        const bob = Math.sin(t * 0.004) * 6;
        ctx.fillText(icon, W / 2, H * 0.26 + bob);
      }
    }
    ctx.restore();
  }

  function drawBanner(t) {
    const text = appState?.effects?.bannerText?.trim();
    if (!text) return;
    ctx.save();
    ctx.fillStyle = 'rgba(225, 29, 72, 0.9)';
    drawRoundRect(24, 32, W - 48, 54, 27);
    ctx.fill();

    ctx.fillStyle = '#ffffff';
    ctx.font = '700 24px Kanit, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text.slice(0, 42), W / 2, 59);

    // Pose indicator pill
    const poseLabel = { idle: '🟢 กำลังขายสินค้า', wave: '👋 ทักทายผู้ชม', talk: '💬 ตอบแชท', gift: '🎁 ขอบคุณของขวัญ' }[currentPose] || currentPose;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
    drawRoundRect(24, 98, 220, 36, 18);
    ctx.fill();
    ctx.fillStyle = '#f8fafc';
    ctx.font = '600 18px Kanit, sans-serif';
    ctx.textAlign = 'left';
    ctx.fillText(poseLabel, 40, 117);
    ctx.restore();
  }

  function drawProductCard() {
    if (!appState?.effects?.showProductCard) return;
    const list = appState.products || [];
    const prod = list.find((p) => p.id === appState.activeProductId) || list[0];
    if (!prod) return;

    const cardW = W - 48;
    const cardH = 156;
    const x = 24;
    const y = H - cardH - 36;

    ctx.save();
    ctx.fillStyle = 'rgba(15, 15, 25, 0.86)';
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.lineWidth = 2;
    drawRoundRect(x, y, cardW, cardH, 24);
    ctx.fill();
    ctx.stroke();

    // Product image
    const imgSize = 120;
    const imgX = x + 18;
    const imgY = y + 18;
    ctx.fillStyle = '#27273a';
    drawRoundRect(imgX, imgY, imgSize, imgSize, 16);
    ctx.fill();

    const img = loadImg(prod.image);
    if (img?.complete && img.naturalWidth) {
      ctx.save();
      drawRoundRect(imgX, imgY, imgSize, imgSize, 16);
      ctx.clip();
      ctx.drawImage(img, imgX, imgY, imgSize, imgSize);
      ctx.restore();
    } else {
      ctx.fillStyle = '#fb7185';
      ctx.font = '48px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('🛍️', imgX + imgSize / 2, imgY + imgSize / 2);
    }

    const tx = imgX + imgSize + 20;
    // Badge
    if (prod.badge) {
      ctx.fillStyle = '#f43f5e';
      drawRoundRect(tx, y + 20, 140, 28, 8);
      ctx.fill();
      ctx.fillStyle = '#fff';
      ctx.font = '700 16px Kanit, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(prod.badge.slice(0, 14), tx + 70, y + 34);
    }

    // Name
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 26px Kanit, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText((prod.name || 'สินค้า').slice(0, 28), tx, y + 56);

    // Price
    ctx.fillStyle = '#fbbf24';
    ctx.font = '800 34px Kanit, sans-serif';
    const priceTxt = `฿${prod.price || '0'}`;
    ctx.fillText(priceTxt, tx, y + 96);

    if (prod.originalPrice) {
      const pw = ctx.measureText(priceTxt).width;
      ctx.fillStyle = '#94a3b8';
      ctx.font = '400 22px Kanit, sans-serif';
      const origTxt = `฿${prod.originalPrice}`;
      ctx.fillText(origTxt, tx + pw + 14, y + 106);
      const ow = ctx.measureText(origTxt).width;
      ctx.strokeStyle = '#94a3b8';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(tx + pw + 12, y + 119);
      ctx.lineTo(tx + pw + 16 + ow, y + 119);
      ctx.stroke();
    }

    // CTA button
    ctx.fillStyle = '#fe2c55';
    drawRoundRect(x + cardW - 142, y + 92, 124, 44, 22);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.font = '700 20px Kanit, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('สั่งซื้อเลย', x + cardW - 80, y + 114);
    ctx.restore();
  }

  function drawChatFeed() {
    if (!appState?.effects?.showChat || !chatFeed.length) return;
    const baseY = appState?.effects?.showProductCard ? H - 220 : H - 40;
    ctx.save();
    for (let i = 0; i < Math.min(4, chatFeed.length); i++) {
      const ev = chatFeed[i];
      const y = baseY - (i + 1) * 48;
      const label = ev.kind === 'gift'
        ? `🎁 ${ev.name} ส่งของขวัญ ${ev.coins} เหรียญ!`
        : ev.kind === 'join'
          ? `👋 ${ev.name} เข้าร่วมไลฟ์`
          : `💬 ${ev.name}: ${ev.text || ''}`;

      ctx.font = '600 20px Kanit, sans-serif';
      const tw = Math.min(ctx.measureText(label).width + 28, W - 64);
      ctx.fillStyle = ev.kind === 'gift' ? 'rgba(234, 179, 8, 0.85)' : 'rgba(0, 0, 0, 0.55)';
      drawRoundRect(24, y, tw, 38, 19);
      ctx.fill();
      ctx.fillStyle = ev.kind === 'gift' ? '#111827' : '#ffffff';
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillText(label.slice(0, 48), 38, y + 19);
    }
    ctx.restore();
  }

  function render(t) {
    if (crossfade < 1) crossfade = Math.min(1, crossfade + 0.08);
    let drew = false;
    if (crossfade < 1 && standbyVid.readyState >= 2) {
      drew = drawCoverVideo(standbyVid, 1);
    }
    if (activeVid.readyState >= 2) {
      drew = drawCoverVideo(activeVid, crossfade) || drew;
    }
    if (!drew) drawPlaceholder(t);

    drawStickerOverlay(t);
    drawBanner(t);
    drawChatFeed();
    drawProductCard();
    requestAnimationFrame(render);
  }
  requestAnimationFrame(render);
})();
