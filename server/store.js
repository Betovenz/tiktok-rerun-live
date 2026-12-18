// Persistent JSON store for rerun poses, products, visual effects, and AI settings.
import fs from 'node:fs';
import path from 'node:path';

const DEFAULT_STATE = {
  poses: {
    idle: '',
    wave: '',
    talk: '',
    gift: '',
  },
  products: [
    {
      id: 'prod-1',
      name: 'เซรั่มหน้าใสสูตรเข้มข้น 30ml',
      price: '299',
      originalPrice: '590',
      badge: 'FLASH SALE',
      image: '',
    },
  ],
  activeProductId: 'prod-1',
  autoRotateProductSec: 15,
  effects: {
    filter: 'beauty',
    faceSticker: 'none',
    faceOverlayUrl: '',
    showChat: true,
    showProductCard: true,
    bannerText: '🔥 โปรพิเศษเฉพาะในไลฟ์ กดตะกร้าล่างซ้ายเลย!',
    mirrorVideo: false,
  },
  aiSettings: {
    provider: 'fal',
    falKey: '',
    replicateToken: '',
  },
};

export class AppStore {
  constructor(dataDir) {
    this.file = path.join(dataDir, 'config.json');
    this.state = this.load();
  }

  load() {
    try {
      const raw = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      return {
        ...DEFAULT_STATE,
        ...raw,
        poses: { ...DEFAULT_STATE.poses, ...(raw.poses || {}) },
        effects: { ...DEFAULT_STATE.effects, ...(raw.effects || {}) },
        aiSettings: { ...DEFAULT_STATE.aiSettings, ...(raw.aiSettings || {}) },
        products: Array.isArray(raw.products) && raw.products.length ? raw.products : DEFAULT_STATE.products,
      };
    } catch {
      return structuredClone(DEFAULT_STATE);
    }
  }

  save() {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    fs.writeFileSync(this.file, JSON.stringify(this.state, null, 2) + '\n', 'utf8');
  }

  publicState() {
    // Mask secret API keys when sending to frontend
    const { falKey, replicateToken, provider } = this.state.aiSettings;
    return {
      ...this.state,
      aiSettings: {
        provider,
        hasFalKey: Boolean(falKey),
        hasReplicateToken: Boolean(replicateToken),
      },
    };
  }

  update(patch) {
    if (patch.poses) this.state.poses = { ...this.state.poses, ...patch.poses };
    if (patch.effects) this.state.effects = { ...this.state.effects, ...patch.effects };
    if (patch.products) this.state.products = patch.products;
    if (patch.activeProductId !== undefined) this.state.activeProductId = patch.activeProductId;
    if (patch.autoRotateProductSec !== undefined) {
      this.state.autoRotateProductSec = Math.max(0, Number(patch.autoRotateProductSec) || 0);
    }
    if (patch.aiSettings) {
      const next = { ...this.state.aiSettings };
      if (patch.aiSettings.provider) next.provider = patch.aiSettings.provider;
      if (typeof patch.aiSettings.falKey === 'string' && patch.aiSettings.falKey.trim()) {
        next.falKey = patch.aiSettings.falKey.trim();
      }
      if (typeof patch.aiSettings.replicateToken === 'string' && patch.aiSettings.replicateToken.trim()) {
        next.replicateToken = patch.aiSettings.replicateToken.trim();
      }
      this.state.aiSettings = next;
    }
    this.save();
    return this.publicState();
  }
}
