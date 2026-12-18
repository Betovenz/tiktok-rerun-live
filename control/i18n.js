(() => {
  const STORAGE_KEY = 'ttrerun_ui_lang';
  const DICT = {
    'TikTok Rerun Live · แผงควบคุมขายสินค้า AI': 'TikTok Rerun Live · AI Live Commerce Control Panel',
    'รอเริ่มไลฟ์': 'Waiting to go live',
    '🎬 พรีวิวไลฟ์ 9:16': '🎬 9:16 Live Preview',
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
    '🎁 ท่าดีใจ/ขอบคุณ (เมื่อมีคนส่งของขวัญ)': '🎁 Thank-You Clip (on Gift)',
    '🧑 อัปโหลดรูปใบหน้า (สำหรับเปลี่ยนหน้า หรือสร้างท่าทาง)': '🧑 Upload Target Face Image (for Face Swap / LivePortrait)',
    'อัปโหลดรูปหน้า': 'Upload Face',
    '✨ สร้างคลิป AI เปลี่ยนหน้า & ท่าทาง (Cloud API · fal.ai)': '✨ Generate AI Face & Gesture Clip (Cloud API · fal.ai)',
    'โหมด AI': 'AI Mode',
    'Face Swap (เปลี่ยนหน้าในวิดีโอเป็นหน้าใหม่)': 'Face Swap (replace face in video)',
    'LivePortrait (เอารูปหน้ามาขยับท่าทางตามคลิป)': 'LivePortrait (animate face from driving video)',
    'กำหนดผลลัพธ์ลงท่าทางอัตโนมัติ': 'Auto-Assign Output to Gesture',
    'เก็บเข้าคลังอย่างเดียว': 'Save to Library Only',
    'ใช้เป็นท่าหลัก (Idle)': 'Use as Idle Loop',
    'ใช้เป็นท่าทักทาย (Wave)': 'Use as Greeting (Wave)',
    'ใช้เป็นท่าตอบแชท (Talk)': 'Use as Reply (Talk)',
    'ใช้เป็นท่าขอบคุณ (Gift)': 'Use as Thank Gift',
    'เลือกวิดีโอต้นฉบับ (ท่าทาง)': 'Select Driving Video',
    'เลือกรูปใบหน้าเป้าหมาย': 'Select Target Face Image',
    'FAL_KEY (สำหรับเชื่อมต่อ fal.ai API)': 'FAL_KEY (for fal.ai API)',
    'บันทึก Key': 'Save Key',
    '🚀 เริ่มสร้างคลิป AI': '🚀 Generate AI Clip',
    '🎨 เอฟเฟกต์ภาพ & ป้ายข้อความ': '🎨 Visual Filters & Overlay Badges',
    'ฟิลเตอร์สีผิว/ความงาม': 'Beauty / Skin Filter',
    'Beauty (สว่างใส)': 'Beauty (Bright)',
    'Warm (โทนอุ่น)': 'Warm Tone',
    'Vivid (สีสดคมชัด)': 'Vivid',
    'ปกติ': 'Normal',
    'สติกเกอร์ AR บนหน้าจอ': 'On-Screen AR Sticker',
    'ไม่ใส่': 'None',
    '👑 มงกุฎ': '👑 Crown',
    '🕶️ แว่นตา': '🕶️ Sunglasses',
    '🐱 หูแมว': '🐱 Cat Ears',
    '🎭 หน้ากาก': '🎭 Mask',
    'แบนเนอร์โปรโมชันด้านบน': 'Top Promo Banner',
    '🛍️ จัดการรายการสินค้า (ปักตะกร้าบนไลฟ์)': '🛍️ Product Pinning Manager',
    'ชื่อสินค้า': 'Product Name',
    'ป้ายโปร (Badge)': 'Promo Badge',
    'ราคาขาย (บาท)': 'Sale Price (THB)',
    'ราคาเต็ม (ขีดฆ่า)': 'Original Price',
    '+ เพิ่มสินค้า': '+ Add Product',
    '📡 สตรีมไลฟ์สดขึ้น TikTok': '📡 Stream Live to TikTok',
    '🔑 ล็อกอินบัญชี TikTok': '🔑 Sign in to TikTok',
    'ออกจากระบบ': 'Sign Out',
    'ยังไม่ได้ล็อกอิน': 'Not signed in',
    'โหมดการสตรีม': 'Streaming Mode',
    'สร้างห้อง TikTok อัตโนมัติ (ต้องล็อกอิน)': 'Auto-Create TikTok Room (Requires Login)',
    'ใส่ RTMP URL เอง (Custom RTMP)': 'Custom RTMP URL',
    'ชื่อห้องไลฟ์': 'Live Room Title',
    '▶ เริ่มไลฟ์สด': '▶ Go Live',
    '⏹ หยุดไลฟ์สด': '⏹ Stop Live',
    '💬 ดึงแชท & ของขวัญสดจาก TikTok (เพื่อให้ AI สลับท่าทางอัตโนมัติ)': '💬 Live Chat & Gift Listener (Auto-Triggers AI Gestures)',
    'เชื่อมต่อแชท': 'Connect Chat',
    'ตัดการเชื่อมต่อ': 'Disconnect',
    'สถานะ: ปิดอยู่': 'Status: Disconnected',
    '-- ยังไม่เลือก --': '-- Not selected --',
    '-- เลือกรูปหน้า --': '-- Select face --',
    'กำลังปักหมุด': 'Pinned',
    '📌 ปักหมุด': '📌 Pin',
    'ลบ': 'Delete',
  };
  const PH = {
    'ใส่ fal.ai API key (ถ้าเคยใส่แล้วเว้นว่างได้)': 'Enter fal.ai API key (leave blank if already saved)',
    'เช่น ครีมกันแดด SPF50+': 'e.g. Sunscreen SPF50+',
    'ใส่ @username ของช่องที่กำลังไลฟ์': 'Enter live channel @username',
  };
  const origT = new WeakMap();
  const origP = new WeakMap();
  let lang = localStorage.getItem(STORAGE_KEY) === 'th' ? 'th' : 'en';
  let applying = false;

  function translateTree(root) {
    applying = true;
    try {
      const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let n;
      while ((n = w.nextNode())) {
        const tag = n.parentElement?.tagName;
        if (tag === 'SCRIPT' || tag === 'STYLE' || tag === 'TEXTAREA') continue;
        if (!origT.has(n)) origT.set(n, n.nodeValue);
        const raw = origT.get(n);
        const tr = raw.trim();
        if (tr && lang === 'en' && DICT[tr]) n.nodeValue = raw.replace(tr, DICT[tr]);
        else if (lang === 'th') n.nodeValue = raw;
      }
      root.querySelectorAll('input[placeholder], textarea[placeholder]').forEach((el) => {
        if (!origP.has(el)) origP.set(el, el.getAttribute('placeholder') || '');
        const raw = origP.get(el);
        el.setAttribute('placeholder', lang === 'en' && PH[raw] ? PH[raw] : raw);
      });
    } finally {
      applying = false;
    }
  }

  function applyLang(next) {
    lang = next === 'th' ? 'th' : 'en';
    localStorage.setItem(STORAGE_KEY, lang);
    document.documentElement.lang = lang;
    translateTree(document.body);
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
    new MutationObserver(() => {
      if (!applying && lang === 'en') translateTree(document.body);
    }).observe(document.body, { childList: true, subtree: true });
  });
})();
