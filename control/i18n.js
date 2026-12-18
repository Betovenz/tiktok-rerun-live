(() => {
  const STORAGE_KEY = 'ttrerun_ui_lang';
  const DICT = {
    'รอเริ่มไลฟ์': 'Waiting to go live',
    '🎮 ทดสอบสลับท่าทาง / จำลองแชท': '🎮 Test Gestures / Simulate Chat',
    '🟢 ยืนขาย': '🟢 Idle / Selling',
    '👋 ทักทาย': '👋 Greet',
    '💬 ตอบแชท': '💬 Reply Chat',
    '🎁 ขอบคุณ': '🎁 Thank Gift',
    '+ คนเข้าห้อง': '+ Join',
    '+ คอมเมนต์': '+ Comment',
    '+ ส่งของขวัญ': '+ Gift',
    '1. คลิปท่าทางรีรัน': '1. Rerun Gesture Clips',
    '2. AI เปลี่ยนหน้า & ท่าทาง': '2. AI Face & Gesture Swap',
    '3. สินค้า & เอฟเฟกต์': '3. Products & Effects',
    '4. ไลฟ์สด TikTok': '4. TikTok Live Broadcast',
    '📤 อัปโหลดวิดีโอตัวเองเข้าคลัง': '📤 Upload Your Video to Library',
    'อัปโหลดวิดีโอ': 'Upload Video',
    '🎭 กำหนดคลิปประจำท่าทาง (สลับอัตโนมัติเมื่อมีคนดูโต้ตอบ)': '🎭 Assign Gesture Clips (Auto-Switch on Viewer Events)',
    '🟢 ท่าหลัก / ยืนขายสินค้า (Idle Loop)': '🟢 Idle / Selling Loop',
    '👋 ท่าทักทาย (เมื่อมีคนเข้าห้อง/กดไลค์)': '👋 Greeting Clip (on Join/Like)',
    '💬 ท่าพูดตอบ (เมื่อมีคนคอมเมนต์)': '💬 Reply Clip (on Comment)',
  };
  const origT = new WeakMap();
  let lang = localStorage.getItem(STORAGE_KEY) === 'th' ? 'th' : 'en';

  function applyLang(next) {
    lang = next === 'th' ? 'th' : 'en';
    localStorage.setItem(STORAGE_KEY, lang);
    document.documentElement.lang = lang;
    const w = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = w.nextNode())) {
      const tag = n.parentElement?.tagName;
      if (tag === 'SCRIPT' || tag === 'STYLE') continue;
      if (!origT.has(n)) origT.set(n, n.nodeValue);
      const raw = origT.get(n);
      const tr = raw.trim();
      if (tr && lang === 'en' && DICT[tr]) n.nodeValue = raw.replace(tr, DICT[tr]);
      else if (lang === 'th') n.nodeValue = raw;
    }
    const th = document.getElementById('ttr-lang-th');
    const en = document.getElementById('ttr-lang-en');
    if (th && en) {
      th.style.background = lang === 'th' ? '#fe2c55' : 'transparent';
      th.style.color = lang === 'th' ? '#fff' : '#94a3b8';
      en.style.background = lang === 'en' ? '#fe2c55' : 'transparent';
      en.style.color = lang === 'en' ? '#fff' : '#94a3b8';
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    const hdr = document.querySelector('header, .topbar, body > div');
    if (hdr && !document.getElementById('ttr-lang-toggle')) {
      const box = document.createElement('div');
      box.id = 'ttr-lang-toggle';
      box.style.cssText = 'display:inline-flex;background:#0f172a;border:1px solid #334155;border-radius:8px;padding:2px;gap:2px;float:right;';
      box.innerHTML =
        '<button type="button" id="ttr-lang-th" style="border:none;padding:4px 8px;border-radius:6px;font-size:11px;font-weight:700;cursor:pointer;">TH</button>' +
        '<button type="button" id="ttr-lang-en" style="border:none;padding:4px 8px;border-radius:6px;font-size:11px;font-weight:700;cursor:pointer;">ENG</button>';
      hdr.appendChild(box);
      document.getElementById('ttr-lang-th').addEventListener('click', () => applyLang('th'));
      document.getElementById('ttr-lang-en').addEventListener('click', () => applyLang('en'));
    }
    applyLang(lang);
  });
})();
