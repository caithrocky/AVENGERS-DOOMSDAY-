import citadelHdBg from '../../assets/images/citadel_hd_stage_1797699725041.jpg';
import neoTokyoHdBg from '../../assets/images/neo_tokyo_hd_stage_1797699723076.jpg';
import helicarrierBg from '../../assets/images/skybox_helicarrier_1797431968155.jpg';
import bifrostBg from '../../assets/images/skybox_bifrost_1797431967809.jpg';
import type { ArenaId, ArenaSpec, GroundPickupKind } from '../types';
import { drawPickupIcon } from './AnimeVFX';

export interface ArenaPillar {
  x: number;
  hp: number;
  maxHp: number;
  destroyed: boolean;
  height: number;
  shakeTimer: number;
}

export interface ArenaPickup {
  id: number;
  x: number;
  kind: GroundPickupKind;
  pickedUp: boolean;
}

const ARENA_IMAGES: Partial<Record<ArenaId, HTMLImageElement>> = {};

function getArenaImage(arenaId: ArenaId): HTMLImageElement | null {
  if (!ARENA_IMAGES[arenaId]) {
    const img = new Image();
    img.src =
      arenaId === 'citadel'
        ? citadelHdBg
        : arenaId === 'neo_sanctum'
          ? neoTokyoHdBg
          : arenaId === 'helicarrier'
            ? helicarrierBg
            : bifrostBg;
    ARENA_IMAGES[arenaId] = img;
  }
  const img = ARENA_IMAGES[arenaId];
  return img && img.complete && img.naturalWidth > 0 ? img : null;
}

interface AmbientMote {
  x: number;
  y: number;
  speed: number;
  size: number;
  phase: number;
  warm: boolean;
}

interface ShipSpec {
  baseX: number;
  yPct: number;
  scale: number;
  speed: number;
  dir: 1 | -1;
}

const CITADEL_SHIPS: ShipSpec[] = [
  { baseX: 0.17, yPct: 0.34, scale: 1.15, speed: 0.011, dir: 1 },
  { baseX: 0.74, yPct: 0.25, scale: 0.92, speed: 0.014, dir: -1 },
  { baseX: 0.87, yPct: 0.32, scale: 0.56, speed: 0.018, dir: -1 },
];

export class AnimeArenaRenderer {
  public pillars: ArenaPillar[] = [];
  public pickups: ArenaPickup[] = [];
  private motes: AmbientMote[] = [];
  private flashIntensity = 0;
  private flashColor = '#38bdf8';

  // Offscreen static background & HD pre-scaled stage caches for crisp 60 FPS rendering
  private bgCache: HTMLCanvasElement | null = null;
  private bgCacheKey = '';
  private hdStageCache: HTMLCanvasElement | null = null;
  private hdStageKey = '';
  private brazierGlowCanvas: HTMLCanvasElement | null = null;

  constructor() {
    for (let i = 0; i < 40; i++) {
      this.motes.push({
        x: Math.random(),
        y: Math.random(),
        speed: 0.025 + Math.random() * 0.065,
        size: 1.2 + Math.random() * 2.2,
        phase: Math.random() * Math.PI * 2,
        warm: i % 2 === 0,
      });
    }
    this.resetProps();
  }

  public resetProps(): void {
    this.pillars = [
      { x: -7.5, hp: 100, maxHp: 100, destroyed: false, height: 1.75, shakeTimer: 0 },
      { x: 7.5, hp: 100, maxHp: 100, destroyed: false, height: 1.75, shakeTimer: 0 },
    ];
    this.pickups = [
      { id: 1, x: -5.6, kind: 'stone_chunk', pickedUp: false },
      { id: 2, x: -2.9, kind: 'steel_beam', pickedUp: false },
      { id: 3, x: 2.9, kind: 'crystal_shard', pickedUp: false },
      { id: 4, x: 5.6, kind: 'metal_crate', pickedUp: false },
    ];
    this.flashIntensity = 0;
  }

  public triggerFlash(color: string, intensity = 0.55): void {
    this.flashColor = color;
    this.flashIntensity = Math.min(0.85, intensity);
  }

  public damageNearestPillar(x: number, amount: number): ArenaPillar | null {
    let target: ArenaPillar | null = null;
    for (const p of this.pillars) {
      if (p.destroyed) continue;
      if (Math.abs(p.x - x) < 2.2) {
        target = p;
        break;
      }
    }
    if (!target) return null;
    target.hp -= amount;
    target.shakeTimer = 0.22;
    if (target.hp <= 0) {
      target.hp = 0;
      target.destroyed = true;
      this.pickups.push({
        id: Date.now() + Math.random(),
        x: target.x * 0.88,
        kind: 'stone_chunk',
        pickedUp: false,
      });
    }
    return target;
  }

  public findNearestPickup(x: number, range = 1.65): ArenaPickup | null {
    let best: ArenaPickup | null = null;
    let bestD = range;
    for (const item of this.pickups) {
      if (item.pickedUp) continue;
      const d = Math.abs(item.x - x);
      if (d < bestD) {
        bestD = d;
        best = item;
      }
    }
    return best;
  }

  public consumePickup(x: number, range = 1.75): GroundPickupKind | null {
    const item = this.findNearestPickup(x, range);
    if (!item) return null;
    item.pickedUp = true;
    return item.kind;
  }

  public update(dt: number): void {
    this.flashIntensity = Math.max(0, this.flashIntensity - dt * 2.5);
    for (const p of this.pillars) {
      if (p.shakeTimer > 0) p.shakeTimer = Math.max(0, p.shakeTimer - dt);
    }
  }

  private ensureCache(
    arenaId: ArenaId,
    w: number,
    h: number,
    floorY: number,
    arena: ArenaSpec,
  ): HTMLCanvasElement | null {
    const cw = Math.round(w);
    const ch = Math.round(h);
    const cf = Math.round(floorY);
    const key = `${arenaId}:${cw}x${ch}@${cf}`;
    if (this.bgCache && this.bgCacheKey === key) return this.bgCache;

    if (typeof document === 'undefined') return null;
    const off = document.createElement('canvas');
    off.width = Math.max(1, cw);
    off.height = Math.max(1, ch);
    const octx = off.getContext('2d');
    if (!octx) return null;

    if (arenaId === 'citadel') {
      this.bakeCitadelStatic(octx, cw, ch, cf);
    } else if (arenaId === 'neo_sanctum') {
      this.bakeNeoTokyoStatic(octx, cw, ch, cf);
    } else {
      this.bakeImageArenaStatic(octx, cw, ch, cf, arena);
    }

    this.bgCache = off;
    this.bgCacheKey = key;
    return off;
  }

  public drawBackground(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    arena: ArenaSpec,
    camX: number,
    floorY: number,
    time: number,
  ): void {
    const arenaId = arena.id;

    // 1. Render breathtaking HD pixel-art stage backgrounds with cached pre-scaling & live parallax!
    if (arenaId === 'citadel' || arenaId === 'neo_sanctum') {
      const hdImg = getArenaImage(arenaId);
      if (hdImg) {
        const scale = Math.max((w * 1.06) / hdImg.width, h / hdImg.height);
        const dw = Math.ceil(hdImg.width * scale);
        const dh = Math.ceil(hdImg.height * scale);
        const hdKey = `${arenaId}:${dw}x${dh}`;
        if (!this.hdStageCache || this.hdStageKey !== hdKey) {
          if (typeof document !== 'undefined') {
            const off = document.createElement('canvas');
            off.width = Math.max(1, dw);
            off.height = Math.max(1, dh);
            const octx = off.getContext('2d');
            if (octx) {
              octx.imageSmoothingEnabled = true;
              octx.drawImage(hdImg, 0, 0, dw, dh);
              this.hdStageCache = off;
              this.hdStageKey = hdKey;
            }
          }
        }
        const maxPan = Math.max(0, (dw - w) * 0.5);
        const px = Math.round((w - dw) * 0.5 - Math.max(-maxPan, Math.min(maxPan, camX * 14)));
        const py = Math.round(Math.min(0, h - dh));
        if (this.hdStageCache) {
          ctx.drawImage(this.hdStageCache, px, py);
        } else {
          ctx.drawImage(hdImg, px, py, dw, dh);
        }

        if (!this.brazierGlowCanvas && typeof document !== 'undefined') {
          const glowOff = document.createElement('canvas');
          glowOff.width = 128;
          glowOff.height = 128;
          const gctx = glowOff.getContext('2d');
          if (gctx) {
            const g = gctx.createRadialGradient(64, 64, 2, 64, 64, 64);
            g.addColorStop(0, 'rgba(255,237,160,0.34)');
            g.addColorStop(0.45, 'rgba(249,115,22,0.16)');
            g.addColorStop(1, 'rgba(249,115,22,0)');
            gctx.fillStyle = g;
            gctx.fillRect(0, 0, 128, 128);
            this.brazierGlowCanvas = glowOff;
          }
        }

        const brazierPts =
          arenaId === 'citadel'
            ? [
                [0.08, 0.615],
                [0.27, 0.615],
                [0.53, 0.615],
                [0.79, 0.615],
                [0.93, 0.595],
              ]
            : [
                [0.08, 0.61],
                [0.28, 0.61],
                [0.71, 0.61],
                [0.92, 0.59],
              ];
        if (this.brazierGlowCanvas) {
          ctx.save();
          const baseBr = Math.min(w, h);
          for (let i = 0; i < brazierPts.length; i++) {
            const [bxPct, byPct] = brazierPts[i];
            const bx = px + dw * bxPct;
            const by = py + dh * byPct;
            const flick = 0.72 + 0.28 * Math.sin(time * 11 + i * 2.1);
            const br = baseBr * (0.095 + flick * 0.02);
            ctx.globalAlpha = flick;
            ctx.drawImage(this.brazierGlowCanvas, bx - br, by - br, br * 2, br * 2);
          }
          ctx.restore();
        }
      } else {
        const cache = this.ensureCache(arenaId, w, h, floorY, arena);
        if (cache) ctx.drawImage(cache, 0, 0, w, h);
      }
    } else {
      // Image-backed arenas (Helicarrier / Bifrost)
      const img = getArenaImage(arenaId);
      if (img) {
        const scale = Math.max((w * 1.18) / img.width, (floorY + 120) / img.height);
        const dw = img.width * scale;
        const dh = img.height * scale;
        const px = (w - dw) * 0.5 - camX * 14;
        const py = Math.min(0, floorY + 70 - dh);
        ctx.drawImage(img, px, py, dw, dh);
      } else {
        const grad = ctx.createLinearGradient(0, 0, 0, h);
        grad.addColorStop(0, arena.skyTop);
        grad.addColorStop(1, arena.skyBottom);
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, w, h);
      }
      this.drawWetFlagstoneFloor(ctx, w, h, floorY - 38, camX, time, '#1e293b', '#0f172a', arena.accentGlowColor);
    }

    // 2. Ambient rising embers & moonlight motes
    for (let i = 0; i < this.motes.length; i++) {
      const m = this.motes[i];
      const mx = ((m.x + time * m.speed * 0.14 + Math.sin(time * 1.3 + m.phase) * 0.015) % 1) * w;
      const my = ((m.y - time * m.speed * 0.36 + 10) % 1) * (floorY + 12);
      const pulse = 0.25 + 0.55 * (0.5 + 0.5 * Math.sin(time * 2.8 + m.phase));
      ctx.fillStyle = m.warm
        ? `rgba(253,186,116,${(pulse * 0.65).toFixed(2)})`
        : `rgba(186,230,253,${(pulse * 0.48).toFixed(2)})`;
      ctx.beginPath();
      ctx.arc(mx, my, m.size, 0, Math.PI * 2);
      ctx.fill();
    }

    // 3. Impact / Ultimate flash overlay
    if (this.flashIntensity > 0.02) {
      ctx.save();
      ctx.globalAlpha = this.flashIntensity;
      ctx.fillStyle = this.flashColor;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }
  }

  private bakeCitadelStatic(ctx: CanvasRenderingContext2D, w: number, h: number, floorY: number): void {
    const wallTop = floorY - Math.min(72, h * 0.115);

    // 1. Deep Royal-Indigo Moonlit Sky Gradient
    const sky = ctx.createLinearGradient(0, 0, 0, wallTop);
    sky.addColorStop(0, '#070b1c');
    sky.addColorStop(0.28, '#101b42');
    sky.addColorStop(0.62, '#1d326c');
    sky.addColorStop(1, '#314f91');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, wallTop + 6);

    // 2. Crisp Pixel-Stars Cluster
    for (let i = 0; i < 95; i++) {
      const sx = ((i * 197.3) % 1000) / 1000 * w;
      const sy = ((i * 83.7) % 1000) / 1000 * wallTop * 0.68;
      const r = i % 11 === 0 ? 1.9 : i % 4 === 0 ? 1.3 : 0.9;
      ctx.fillStyle = i % 7 === 0 ? '#bae6fd' : '#e2e8f0';
      ctx.globalAlpha = 0.25 + ((i * 37) % 60) / 100;
      ctx.fillRect(sx, sy, r, r);
    }
    ctx.globalAlpha = 1;

    // 3. Glowing Cratered Full Moon nestled left of center spire
    const moonX = w * 0.325;
    const moonY = wallTop * 0.30;
    const moonR = Math.min(w, h) * 0.105;

    const halo = ctx.createRadialGradient(moonX, moonY, moonR * 0.6, moonX, moonY, moonR * 3.1);
    halo.addColorStop(0, 'rgba(219,234,254,0.45)');
    halo.addColorStop(0.35, 'rgba(96,165,250,0.22)');
    halo.addColorStop(1, 'rgba(30,58,138,0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(moonX, moonY, moonR * 3.1, 0, Math.PI * 2);
    ctx.fill();

    const moonDisk = ctx.createRadialGradient(
      moonX - moonR * 0.25,
      moonY - moonR * 0.22,
      moonR * 0.1,
      moonX,
      moonY,
      moonR,
    );
    moonDisk.addColorStop(0, '#f8fafc');
    moonDisk.addColorStop(0.65, '#dbeafe');
    moonDisk.addColorStop(1, '#93c5fd');
    ctx.fillStyle = moonDisk;
    ctx.beginPath();
    ctx.arc(moonX, moonY, moonR, 0, Math.PI * 2);
    ctx.fill();

    // Moon maria/craters
    ctx.fillStyle = 'rgba(100,130,185,0.28)';
    const craters = [
      [-0.32, -0.22, 0.22],
      [0.24, -0.14, 0.18],
      [-0.1, 0.28, 0.24],
      [0.34, 0.32, 0.12],
      [-0.45, 0.18, 0.1],
      [0.05, -0.42, 0.11],
    ];
    for (const [cx, cy, cr] of craters) {
      ctx.beginPath();
      ctx.arc(moonX + cx * moonR, moonY + cy * moonR, cr * moonR, 0, Math.PI * 2);
      ctx.fill();
    }

    // 4. Layered Moonlit Volumetric Cloud Banks
    const drawCloudBank = (baseY: number, color: string, alpha: number, seed: number) => {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.fillStyle = color;
      ctx.beginPath();
      ctx.moveTo(0, wallTop + 20);
      for (let i = 0; i <= 18; i++) {
        const px = (i / 18) * w;
        const py =
          baseY +
          Math.sin(i * 1.15 + seed) * (wallTop * 0.06) +
          Math.cos(i * 2.3 + seed * 1.7) * (wallTop * 0.035);
        ctx.arc(px, py, w * 0.052 + (i % 3) * w * 0.014, Math.PI, 0, false);
      }
      ctx.lineTo(w, wallTop + 20);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    };
    drawCloudBank(wallTop * 0.62, '#60a5fa', 0.14, 0.4);
    drawCloudBank(wallTop * 0.72, '#3b5ba5', 0.35, 1.9);
    drawCloudBank(wallTop * 0.84, '#1e3263', 0.65, 3.2);

    // 5. Distant Silhouette Fortress Walls & Twin Outer Citadels
    const drawGothicTower = (
      tx: number,
      baseY: number,
      tw: number,
      th: number,
      bodyCol: string,
      edgeCol: string,
      winCol: string,
      spires = true,
    ) => {
      const x0 = tx - tw * 0.5;
      const y0 = baseY - th;
      // Main shaft
      ctx.fillStyle = bodyCol;
      ctx.fillRect(x0, y0, tw, th);
      // Left moonlight rim
      ctx.fillStyle = edgeCol;
      ctx.fillRect(x0, y0, Math.max(2, tw * 0.14), th);
      // Right deep shadow bevel
      ctx.fillStyle = 'rgba(4,7,18,0.45)';
      ctx.fillRect(x0 + tw * 0.8, y0, tw * 0.2, th);
      // Side buttress fins
      ctx.fillStyle = bodyCol;
      ctx.fillRect(x0 - tw * 0.12, y0 + th * 0.35, tw * 0.14, th * 0.65);
      ctx.fillRect(x0 + tw * 0.98, y0 + th * 0.35, tw * 0.14, th * 0.65);
      // Crenellated parapet crown
      const merlons = Math.max(3, Math.floor(tw / 12));
      const mw = tw / (merlons * 2 - 1);
      for (let m = 0; m < merlons; m++) {
        ctx.fillStyle = edgeCol;
        ctx.fillRect(x0 + m * mw * 2, y0 - 7, mw, 7);
      }
      // Pointed Gothic spire & pinnacles
      if (spires) {
        ctx.fillStyle = bodyCol;
        ctx.beginPath();
        ctx.moveTo(x0 + tw * 0.12, y0 - 6);
        ctx.lineTo(tx, y0 - th * 0.34);
        ctx.lineTo(x0 + tw * 0.88, y0 - 6);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = edgeCol;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(tx, y0 - th * 0.34);
        ctx.lineTo(x0 + tw * 0.12, y0 - 6);
        ctx.stroke();
        // Top needle finial
        ctx.fillStyle = edgeCol;
        ctx.fillRect(tx - 1, y0 - th * 0.44, 2, th * 0.12);
        // Side mini-pinnacles
        ctx.beginPath();
        ctx.moveTo(x0 - 2, y0 - 6);
        ctx.lineTo(x0 + 4, y0 - th * 0.17);
        ctx.lineTo(x0 + 10, y0 - 6);
        ctx.moveTo(x0 + tw - 10, y0 - 6);
        ctx.lineTo(x0 + tw - 4, y0 - th * 0.17);
        ctx.lineTo(x0 + tw + 2, y0 - 6);
        ctx.fill();
      }
      // Lancet arched glowing windows
      const cols = Math.max(1, Math.floor(tw / 20));
      const rows = Math.max(2, Math.floor(th / 38));
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          if ((r * 7 + c * 3) % 3 === 0) continue;
          const wx = x0 + (c + 0.5) * (tw / cols) - 2.2;
          const wy = y0 + 18 + r * 30;
          if (wy + 10 > baseY - 12) continue;
          ctx.fillStyle = winCol;
          ctx.fillRect(wx, wy, 4.4, 9);
          ctx.fillStyle = 'rgba(254,240,138,0.6)';
          ctx.fillRect(wx + 0.8, wy + 1, 2.8, 3);
        }
      }
    };

    // Far left/right city battlements fading into night fog
    drawGothicTower(w * 0.04, wallTop, w * 0.065, wallTop * 0.72, '#131d3a', '#354f85', '#f59e0b');
    drawGothicTower(w * 0.105, wallTop, w * 0.045, wallTop * 0.56, '#152246', '#3d5894', '#fbbf24');
    drawGothicTower(w * 0.185, wallTop, w * 0.052, wallTop * 0.62, '#1b2c59', '#4a6ab0', '#fde68a');
    drawGothicTower(w * 0.815, wallTop, w * 0.052, wallTop * 0.60, '#182750', '#4563a6', '#fbbf24');
    drawGothicTower(w * 0.90, wallTop, w * 0.055, wallTop * 0.68, '#142042', '#3a5490', '#f59e0b');
    drawGothicTower(w * 0.965, wallTop, w * 0.068, wallTop * 0.78, '#101936', '#2f4578', '#fbbf24');

    // Outer flanking wall segments connecting battlements
    ctx.fillStyle = '#141f3e';
    ctx.fillRect(0, wallTop * 0.76, w * 0.28, wallTop * 0.26);
    ctx.fillRect(w * 0.72, wallTop * 0.74, w * 0.28, wallTop * 0.28);
    // Curved battlement rim lights
    ctx.fillStyle = '#334e85';
    ctx.fillRect(0, wallTop * 0.76, w * 0.28, 3);
    ctx.fillRect(w * 0.72, wallTop * 0.74, w * 0.28, 3);

    // 6. Central Avengers Gothic Cathedral Citadel
    const cx = w * 0.5;
    // Lower fortress nave
    ctx.fillStyle = '#18254d';
    ctx.fillRect(cx - w * 0.22, wallTop * 0.56, w * 0.44, wallTop * 0.46);
    // Inner cathedral buttresses
    drawGothicTower(cx - w * 0.115, wallTop, w * 0.058, wallTop * 0.74, '#1b2a58', '#4f6fb5', '#fde68a');
    drawGothicTower(cx + w * 0.115, wallTop, w * 0.058, wallTop * 0.74, '#1b2a58', '#4f6fb5', '#fde68a');
    drawGothicTower(cx - w * 0.062, wallTop, w * 0.044, wallTop * 0.85, '#1e2f63', '#5c7ec7', '#fef08a');
    drawGothicTower(cx + w * 0.062, wallTop, w * 0.044, wallTop * 0.85, '#1e2f63', '#5c7ec7', '#fef08a');
    // Towering Main Spire
    drawGothicTower(cx, wallTop, w * 0.088, wallTop * 0.94, '#22356d', '#6e91d8', '#fef08a', true);

    // Flying buttress arches linking main spire to side towers
    ctx.strokeStyle = '#3f5a9a';
    ctx.lineWidth = Math.max(2, w * 0.004);
    for (let s = -1; s <= 1; s += 2) {
      ctx.beginPath();
      ctx.moveTo(cx + s * w * 0.044, wallTop * 0.44);
      ctx.quadraticCurveTo(cx + s * w * 0.08, wallTop * 0.50, cx + s * w * 0.115, wallTop * 0.62);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx + s * w * 0.044, wallTop * 0.58);
      ctx.quadraticCurveTo(cx + s * w * 0.08, wallTop * 0.64, cx + s * w * 0.115, wallTop * 0.76);
      ctx.stroke();
    }

    // 7. Grand Arched Golden Portal Doorway & Sweeping Citadel Steps
    const doorW = w * 0.046;
    const doorH = wallTop * 0.23;
    const doorTopY = wallTop - doorH - 12;
    const portalGlow = ctx.createRadialGradient(cx, doorTopY + doorH * 0.55, 2, cx, doorTopY + doorH * 0.55, doorW * 2.2);
    portalGlow.addColorStop(0, 'rgba(254,240,138,0.65)');
    portalGlow.addColorStop(0.5, 'rgba(245,158,11,0.22)');
    portalGlow.addColorStop(1, 'rgba(245,158,11,0)');
    ctx.fillStyle = portalGlow;
    ctx.beginPath();
    ctx.arc(cx, doorTopY + doorH * 0.55, doorW * 2.2, 0, Math.PI * 2);
    ctx.fill();

    // Door frame stone arch
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.moveTo(cx - doorW * 0.65, wallTop);
    ctx.lineTo(cx - doorW * 0.65, doorTopY + doorH * 0.42);
    ctx.quadraticCurveTo(cx, doorTopY - doorH * 0.15, cx + doorW * 0.65, doorTopY + doorH * 0.42);
    ctx.lineTo(cx + doorW * 0.65, wallTop);
    ctx.closePath();
    ctx.fill();

    // Inner glowing doorway
    const doorFill = ctx.createLinearGradient(0, doorTopY, 0, wallTop);
    doorFill.addColorStop(0, '#fef9c3');
    doorFill.addColorStop(0.55, '#fbbf24');
    doorFill.addColorStop(1, '#ea580c');
    ctx.fillStyle = doorFill;
    ctx.beginPath();
    ctx.moveTo(cx - doorW * 0.44, wallTop - 4);
    ctx.lineTo(cx - doorW * 0.44, doorTopY + doorH * 0.46);
    ctx.quadraticCurveTo(cx, doorTopY + 2, cx + doorW * 0.44, doorTopY + doorH * 0.46);
    ctx.lineTo(cx + doorW * 0.44, wallTop - 4);
    ctx.closePath();
    ctx.fill();

    // Sweeping stone stairs flanking portal
    for (let st = 0; st < 7; st++) {
      const sy = wallTop - 3 - st * 4.5;
      const sw = w * 0.19 - st * w * 0.012;
      ctx.fillStyle = st % 2 === 0 ? '#273a6b' : '#1b284f';
      ctx.fillRect(cx - sw * 0.5, sy, sw, 4.5);
    }
    // Lower dark archway vault directly below stairs
    ctx.fillStyle = '#090e1f';
    ctx.beginPath();
    ctx.moveTo(cx - w * 0.036, wallTop + 2);
    ctx.lineTo(cx - w * 0.036, wallTop - 22);
    ctx.arc(cx, wallTop - 22, w * 0.036, Math.PI, 0, false);
    ctx.lineTo(cx + w * 0.036, wallTop + 2);
    ctx.closePath();
    ctx.fill();

    // 8. Soft Blue Mist Separating Background Castle from Statues
    const mist = ctx.createLinearGradient(0, wallTop * 0.62, 0, wallTop + 4);
    mist.addColorStop(0, 'rgba(96,165,250,0)');
    mist.addColorStop(1, 'rgba(56,92,168,0.42)');
    ctx.fillStyle = mist;
    ctx.fillRect(0, wallTop * 0.62, w, wallTop * 0.38 + 4);

    // 9. Twin Sculpted Stone Guardian Warrior Statues
    const drawGuardianStatue = (sx: number, facing: 1 | -1) => {
      const s = Math.min(w, h) * 0.27;
      ctx.save();
      ctx.translate(sx, wallTop + 2);
      ctx.scale(facing, 1);

      // Plinth base
      ctx.fillStyle = '#1e2c52';
      ctx.fillRect(-s * 0.36, -s * 0.14, s * 0.72, s * 0.14);
      ctx.fillStyle = '#3b538a';
      ctx.fillRect(-s * 0.38, -s * 0.17, s * 0.76, s * 0.04);

      // Legs / stone greaves
      ctx.fillStyle = '#1f2d52';
      ctx.beginPath();
      ctx.moveTo(-s * 0.22, -s * 0.16);
      ctx.lineTo(-s * 0.18, -s * 0.56);
      ctx.lineTo(s * 0.18, -s * 0.56);
      ctx.lineTo(s * 0.22, -s * 0.16);
      ctx.closePath();
      ctx.fill();
      // Moonlight bevel
      ctx.fillStyle = '#4c67a3';
      ctx.fillRect(-s * 0.19, -s * 0.54, s * 0.08, s * 0.36);

      // Draped stone cape behind warrior
      ctx.fillStyle = '#141f3d';
      ctx.beginPath();
      ctx.moveTo(-s * 0.24, -s * 0.96);
      ctx.lineTo(-s * 0.32, -s * 0.22);
      ctx.lineTo(s * 0.28, -s * 0.22);
      ctx.lineTo(s * 0.22, -s * 0.96);
      ctx.closePath();
      ctx.fill();

      // Broad sculpted armored torso
      ctx.fillStyle = '#293b6b';
      ctx.beginPath();
      ctx.moveTo(-s * 0.14, -s * 0.54);
      ctx.lineTo(-s * 0.27, -s * 0.96);
      ctx.lineTo(-s * 0.10, -s * 1.06);
      ctx.lineTo(s * 0.10, -s * 1.06);
      ctx.lineTo(s * 0.27, -s * 0.96);
      ctx.lineTo(s * 0.14, -s * 0.54);
      ctx.closePath();
      ctx.fill();

      // Chest highlight bevel & belt
      ctx.fillStyle = '#5c78b8';
      ctx.beginPath();
      ctx.moveTo(-s * 0.25, -s * 0.95);
      ctx.lineTo(-s * 0.06, -s * 1.04);
      ctx.lineTo(-s * 0.04, -s * 0.72);
      ctx.lineTo(-s * 0.16, -s * 0.62);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#131d38';
      ctx.fillRect(-s * 0.16, -s * 0.58, s * 0.32, s * 0.06);

      // Sculpted shoulder pauldrons
      for (const side of [-1, 1]) {
        ctx.fillStyle = side < 0 ? '#5c78b8' : '#253561';
        ctx.beginPath();
        ctx.moveTo(side * s * 0.16, -s * 1.03);
        ctx.quadraticCurveTo(side * s * 0.34, -s * 1.02, side * s * 0.34, -s * 0.82);
        ctx.lineTo(side * s * 0.16, -s * 0.84);
        ctx.closePath();
        ctx.fill();
      }

      // Carved stone helmet with crested plume
      ctx.fillStyle = '#2e4175';
      ctx.beginPath();
      ctx.moveTo(-s * 0.09, -s * 1.06);
      ctx.lineTo(-s * 0.10, -s * 1.24);
      ctx.lineTo(0, -s * 1.38);
      ctx.lineTo(s * 0.09, -s * 1.22);
      ctx.lineTo(s * 0.08, -s * 1.06);
      ctx.closePath();
      ctx.fill();
      // Lit face ridge
      ctx.fillStyle = '#7391cf';
      ctx.beginPath();
      ctx.moveTo(-s * 0.08, -s * 1.24);
      ctx.lineTo(0, -s * 1.38);
      ctx.lineTo(0, -s * 1.08);
      ctx.lineTo(-s * 0.08, -s * 1.10);
      ctx.closePath();
      ctx.fill();

      // Guardian great-sword resting straight vertically down front
      ctx.fillStyle = '#475569';
      ctx.fillRect(-s * 0.024, -s * 0.72, s * 0.048, s * 0.56);
      ctx.fillStyle = '#94a3b8';
      ctx.fillRect(-s * 0.024, -s * 0.72, s * 0.018, s * 0.56);
      ctx.fillStyle = '#64748b';
      ctx.fillRect(-s * 0.11, -s * 0.75, s * 0.22, s * 0.036);

      ctx.restore();
    };
    drawGuardianStatue(w * 0.345, 1);
    drawGuardianStatue(w * 0.655, -1);

    // 10. Iconic Glowing Golden Avengers "A" Emblem on Central Spire
    const emX = w * 0.5;
    const emY = wallTop * 0.44;
    const emR = Math.min(w, h) * 0.072;

    const aGlow = ctx.createRadialGradient(emX, emY, emR * 0.2, emX, emY, emR * 2.5);
    aGlow.addColorStop(0, 'rgba(254,240,138,0.65)');
    aGlow.addColorStop(0.45, 'rgba(245,158,11,0.22)');
    aGlow.addColorStop(1, 'rgba(245,158,11,0)');
    ctx.fillStyle = aGlow;
    ctx.beginPath();
    ctx.arc(emX, emY, emR * 2.5, 0, Math.PI * 2);
    ctx.fill();

    // Outer circle ring (gap at upper-right like iconic Avengers emblem)
    ctx.save();
    ctx.translate(emX, emY);
    ctx.strokeStyle = '#fef08a';
    ctx.lineWidth = Math.max(4, emR * 0.16);
    ctx.beginPath();
    ctx.arc(0, 0, emR * 0.86, 0.36, Math.PI * 1.92);
    ctx.stroke();
    // Gold bevel inner stroke
    ctx.strokeStyle = '#f59e0b';
    ctx.lineWidth = Math.max(1.5, emR * 0.05);
    ctx.beginPath();
    ctx.arc(0, 0, emR * 0.86, 0.36, Math.PI * 1.92);
    ctx.stroke();

    // Bold angled "A" legs with arrow crossbar
    ctx.fillStyle = '#fef9c3';
    ctx.strokeStyle = '#b45309';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(-emR * 0.58, emR * 1.02);
    ctx.lineTo(emR * 0.06, -emR * 1.12);
    ctx.lineTo(emR * 0.54, -emR * 1.12);
    ctx.lineTo(emR * 0.54, emR * 0.92);
    ctx.lineTo(emR * 0.25, emR * 0.92);
    ctx.lineTo(emR * 0.25, -emR * 0.55);
    ctx.lineTo(-emR * 0.26, emR * 1.02);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    // Arrow crossbar
    ctx.beginPath();
    ctx.moveTo(-emR * 0.16, emR * 0.22);
    ctx.lineTo(emR * 0.30, emR * 0.22);
    ctx.lineTo(emR * 0.30, emR * 0.06);
    ctx.lineTo(emR * 0.56, emR * 0.34);
    ctx.lineTo(emR * 0.30, emR * 0.62);
    ctx.lineTo(emR * 0.30, emR * 0.44);
    ctx.lineTo(-emR * 0.22, emR * 0.44);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // 11. Foreground Stone Balustrade Railing
    const railH = Math.min(72, h * 0.115);
    const railY = floorY - railH;
    // Recessed dark backdrop behind balusters
    ctx.fillStyle = '#0d1428';
    ctx.fillRect(0, railY + 10, w, railH - 10);
    // Coping top slab
    const railGrad = ctx.createLinearGradient(0, railY, 0, railY + 14);
    railGrad.addColorStop(0, '#5a6e9e');
    railGrad.addColorStop(0.5, '#31426d');
    railGrad.addColorStop(1, '#1a2542');
    ctx.fillStyle = railGrad;
    ctx.fillRect(0, railY, w, 13);
    ctx.fillStyle = '#060913';
    ctx.fillRect(0, railY + 13, w, 2);

    // Turned Gothic stone balusters
    const spacing = Math.max(26, w / 42);
    for (let x = 14; x < w; x += spacing) {
      ctx.fillStyle = '#2d3f69';
      ctx.fillRect(x - 5, railY + 15, 10, railH - 28);
      ctx.fillStyle = '#4e669e';
      ctx.fillRect(x - 5, railY + 15, 3.5, railH - 28);
      // Center bulge ring
      ctx.fillStyle = '#3b4f7d';
      ctx.beginPath();
      ctx.ellipse(x, railY + railH * 0.56, 7.5, 9, 0, 0, Math.PI * 2);
      ctx.fill();
      // Base collar
      ctx.fillStyle = '#1f2b4c';
      ctx.fillRect(x - 8, railY + railH - 14, 16, 6);
    }
    // Lower base plinth bar
    ctx.fillStyle = '#222f52';
    ctx.fillRect(0, floorY - 12, w, 14);
    ctx.fillStyle = '#050812';
    ctx.fillRect(0, floorY - 2, w, 3);

    // Stone pedestal columns holding fire braziers
    const pedPositions = [0.095, 0.525, 0.915];
    for (const pxPct of pedPositions) {
      const px = w * pxPct;
      ctx.fillStyle = '#263459';
      ctx.fillRect(px - 22, railY - 4, 44, railH + 6);
      ctx.fillStyle = '#4e67a0';
      ctx.fillRect(px - 22, railY - 4, 7, railH + 6);
      ctx.fillStyle = '#090e1c';
      ctx.fillRect(px + 15, railY - 4, 7, railH + 6);
      ctx.fillStyle = '#5c75b0';
      ctx.fillRect(px - 26, railY - 9, 52, 7);
      // Wrought-iron brazier bowl
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.moveTo(px - 22, railY - 9);
      ctx.lineTo(px + 22, railY - 9);
      ctx.lineTo(px + 14, railY - 1);
      ctx.lineTo(px - 14, railY - 1);
      ctx.closePath();
      ctx.fill();
    }

    // 12. Wet Cracked Flagstone Courtyard Floor (static masonry baked cleanly!)
    this.bakeFlagstoneFloorStatic(ctx, w, h, floorY, '#26304c', '#12182b', '#050811');
  }

  private drawCitadelAnimated(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    floorY: number,
    camX: number,
    time: number,
  ): void {
    const railH = Math.min(72, h * 0.115);
    const railY = floorY - railH;

    // 1. Sleek Hovering Quinjets / Gunships with glowing thrusters
    for (const s of CITADEL_SHIPS) {
      const x = ((s.baseX + Math.sin(time * 0.35 + s.baseX * 6) * 0.015) * w) - camX * 11 * s.scale;
      const y = railY * s.yPct + Math.sin(time * 1.4 + s.baseX * 9) * 5;
      const sc = s.scale * (Math.min(w, 1280) / 1280);
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(sc * s.dir, sc);

      // Delta gunship fuselage
      ctx.fillStyle = '#182238';
      ctx.strokeStyle = '#050812';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(64, 2);
      ctx.lineTo(28, -14);
      ctx.lineTo(-18, -16);
      ctx.lineTo(-56, -8);
      ctx.lineTo(-68, 2);
      ctx.lineTo(-42, 10);
      ctx.lineTo(26, 12);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Swept top wing + fin
      ctx.fillStyle = '#253559';
      ctx.beginPath();
      ctx.moveTo(10, -12);
      ctx.lineTo(-22, -30);
      ctx.lineTo(-46, -12);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Cool moonlight top highlight
      ctx.fillStyle = '#60a5fa';
      ctx.globalAlpha = 0.45;
      ctx.fillRect(-16, -15, 42, 3);
      ctx.globalAlpha = 1;

      // Glowing canopy slit
      ctx.fillStyle = '#bae6fd';
      ctx.beginPath();
      ctx.moveTo(46, 0);
      ctx.lineTo(26, -7);
      ctx.lineTo(14, -4);
      ctx.lineTo(28, 2);
      ctx.closePath();
      ctx.fill();

      // Orange underside thruster glow ports
      const flicker = 0.72 + Math.sin(time * 18 + s.baseX * 20) * 0.28;
      ctx.fillStyle = `rgba(251,146,60,${flicker.toFixed(2)})`;
      ctx.beginPath();
      ctx.ellipse(-28, 10, 9, 3.2, 0, 0, Math.PI * 2);
      ctx.ellipse(-2, 11, 8, 2.8, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#fef9c3';
      ctx.beginPath();
      ctx.ellipse(-28, 10, 4.5, 1.5, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    }

    // 2. Fluttering Crimson War Banners hanging left & right
    const drawBanner = (bx: number, by: number, bw: number, bh: number, phase: number) => {
      const sway = Math.sin(time * 2.1 + phase) * 5;
      ctx.save();
      // Iron mounting rod
      ctx.fillStyle = '#090d16';
      ctx.fillRect(bx - bw * 0.65, by - 4, bw * 1.3, 5);
      // Fabric body with deep red folds
      ctx.fillStyle = '#7f1d1d';
      ctx.strokeStyle = '#060812';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(bx - bw * 0.5, by);
      ctx.lineTo(bx + bw * 0.5, by);
      ctx.quadraticCurveTo(bx + bw * 0.48 + sway * 0.6, by + bh * 0.5, bx + bw * 0.42 + sway, by + bh);
      ctx.lineTo(bx + bw * 0.14 + sway, by + bh - 18);
      ctx.lineTo(bx + sway, by + bh + 6);
      ctx.lineTo(bx - bw * 0.14 + sway, by + bh - 18);
      ctx.lineTo(bx - bw * 0.42 + sway, by + bh);
      ctx.quadraticCurveTo(bx - bw * 0.48 + sway * 0.6, by + bh * 0.5, bx - bw * 0.5, by);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Lit fold stripe & gold border trim
      ctx.fillStyle = '#b91c1c';
      ctx.fillRect(bx - bw * 0.25 + sway * 0.25, by + 4, bw * 0.18, bh * 0.78);
      ctx.strokeStyle = '#f59e0b';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(bx + sway * 0.45, by + bh * 0.34);
      ctx.lineTo(bx + bw * 0.18 + sway * 0.45, by + bh * 0.48);
      ctx.lineTo(bx + sway * 0.45, by + bh * 0.64);
      ctx.lineTo(bx - bw * 0.18 + sway * 0.45, by + bh * 0.48);
      ctx.closePath();
      ctx.stroke();
      ctx.restore();
    };
    drawBanner(w * 0.088 - camX * 8, railY * 0.44, 42, 118, 0.2);
    drawBanner(w * 0.91 - camX * 8, railY * 0.42, 42, 118, 1.9);

    // 3. Blazing Flickering Fire Braziers + Warm Orange Courtyard Reflections!
    const pedPositions = [0.095, 0.525, 0.915];
    for (let i = 0; i < pedPositions.length; i++) {
      const px = w * pedPositions[i] - camX * 2;
      const py = railY - 9;
      const flick = Math.sin(time * 13 + i * 2.4) * 5;
      const flameH = 26 + flick;

      // Ambient fire bloom
      const fg = ctx.createRadialGradient(px, py - 12, 3, px, py - 12, 95 + flick * 2);
      fg.addColorStop(0, 'rgba(254,240,138,0.65)');
      fg.addColorStop(0.32, 'rgba(249,115,22,0.34)');
      fg.addColorStop(1, 'rgba(249,115,22,0)');
      ctx.fillStyle = fg;
      ctx.beginPath();
      ctx.arc(px, py - 12, 95 + flick * 2, 0, Math.PI * 2);
      ctx.fill();

      // Multi-layer flame tongues
      ctx.fillStyle = '#ea580c';
      ctx.beginPath();
      ctx.moveTo(px - 17, py);
      ctx.quadraticCurveTo(px - 12, py - flameH * 0.9, px + flick * 0.4, py - flameH);
      ctx.quadraticCurveTo(px + 12, py - flameH * 0.9, px + 17, py);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.moveTo(px - 10, py);
      ctx.quadraticCurveTo(px - 6, py - flameH * 0.72, px - flick * 0.25, py - flameH * 0.78);
      ctx.quadraticCurveTo(px + 6, py - flameH * 0.72, px + 10, py);
      ctx.closePath();
      ctx.fill();

      ctx.fillStyle = '#fffbeb';
      ctx.beginPath();
      ctx.ellipse(px, py - 6, 5.5, 6.5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Animated warm reflection streak rippling onto wet flagstones below!
      const refGrad = ctx.createLinearGradient(px, floorY, px, h);
      refGrad.addColorStop(0, 'rgba(251,146,60,0.32)');
      refGrad.addColorStop(0.45, 'rgba(234,88,12,0.12)');
      refGrad.addColorStop(1, 'rgba(234,88,12,0)');
      ctx.fillStyle = refGrad;
      ctx.beginPath();
      ctx.moveTo(px - 28, floorY);
      ctx.lineTo(px + 28, floorY);
      ctx.lineTo(px + 62 + flick * 2, h);
      ctx.lineTo(px - 62 - flick * 2, h);
      ctx.closePath();
      ctx.fill();
    }

    // Cool moonlight streak down the center wet courtyard
    const moonRef = ctx.createLinearGradient(w * 0.48, floorY, w * 0.48, h);
    moonRef.addColorStop(0, 'rgba(147,197,253,0.18)');
    moonRef.addColorStop(0.6, 'rgba(59,130,246,0.06)');
    moonRef.addColorStop(1, 'rgba(30,58,138,0)');
    ctx.fillStyle = moonRef;
    ctx.fillRect(w * 0.36, floorY, w * 0.28, h - floorY);
  }

  private bakeNeoTokyoStatic(ctx: CanvasRenderingContext2D, w: number, h: number, floorY: number): void {
    const sky = ctx.createLinearGradient(0, 0, 0, floorY);
    sky.addColorStop(0, '#090314');
    sky.addColorStop(0.48, '#280a3d');
    sky.addColorStop(1, '#581c4f');
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, floorY + 4);

    // Giant luminous crimson-rose moon
    const mx = w * 0.52;
    const my = floorY * 0.36;
    const mr = Math.min(w, h) * 0.16;
    const mg = ctx.createRadialGradient(mx, my, mr * 0.5, mx, my, mr * 2.2);
    mg.addColorStop(0, 'rgba(251,113,133,0.52)');
    mg.addColorStop(1, 'rgba(251,113,133,0)');
    ctx.fillStyle = mg;
    ctx.beginPath();
    ctx.arc(mx, my, mr * 2.2, 0, Math.PI * 2);
    ctx.fill();
    const disk = ctx.createRadialGradient(mx - mr * 0.2, my - mr * 0.2, 4, mx, my, mr);
    disk.addColorStop(0, '#ffe4e6');
    disk.addColorStop(0.65, '#fda4af');
    disk.addColorStop(1, '#f43f5e');
    ctx.fillStyle = disk;
    ctx.beginPath();
    ctx.arc(mx, my, mr, 0, Math.PI * 2);
    ctx.fill();

    // Detailed skyscrapers silhouette with glowing neon strips
    for (let i = 0; i < 16; i++) {
      const bx = (i / 16) * w;
      const bw = w / 14;
      const bh = floorY * (0.28 + ((i * 53) % 45) / 100);
      if (Math.abs(bx + bw * 0.5 - mx) < mr * 1.15) continue;
      ctx.fillStyle = i % 2 === 0 ? '#110c24' : '#191032';
      ctx.fillRect(bx, floorY - bh, bw, bh);
      // Neon roof trim
      ctx.fillStyle = i % 3 === 0 ? '#38bdf8' : i % 3 === 1 ? '#f43f5e' : '#f59e0b';
      ctx.fillRect(bx + 2, floorY - bh, bw - 4, 2.5);
      // Glowing office windows
      for (let r = 0; r < Math.floor(bh / 20); r++) {
        for (let c = 0; c < 3; c++) {
          if ((r + c + i) % 3 === 0) continue;
          ctx.fillStyle = (r * c + i) % 4 === 0 ? '#38bdf8' : '#fde047';
          ctx.globalAlpha = 0.55;
          ctx.fillRect(bx + 8 + c * (bw * 0.28), floorY - bh + 12 + r * 18, 6, 4);
        }
      }
      ctx.globalAlpha = 1;
    }

    // Iconic crimson Torii gate framing center stage
    const tx = w * 0.5;
    const tw = Math.min(w * 0.42, 420);
    const th = floorY * 0.58;
    const ty = floorY - th;
    ctx.fillStyle = '#881337';
    ctx.strokeStyle = '#090714';
    ctx.lineWidth = 3;
    ctx.fillRect(tx - tw * 0.42, ty, 20, th);
    ctx.strokeRect(tx - tw * 0.42, ty, 20, th);
    ctx.fillRect(tx + tw * 0.42 - 20, ty, 20, th);
    ctx.strokeRect(tx + tw * 0.42 - 20, ty, 20, th);
    ctx.fillStyle = '#9f1239';
    ctx.fillRect(tx - tw * 0.5, ty + 24, tw, 16);
    ctx.beginPath();
    ctx.moveTo(tx - tw * 0.58, ty - 14);
    ctx.quadraticCurveTo(tx, ty + 14, tx + tw * 0.58, ty - 14);
    ctx.lineTo(tx + tw * 0.55, ty + 10);
    ctx.quadraticCurveTo(tx, ty + 28, tx - tw * 0.55, ty + 10);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    this.bakeFlagstoneFloorStatic(ctx, w, h, floorY, '#1f1636', '#0e091d', '#04020a');
  }

  private drawNeoTokyoAnimated(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    floorY: number,
    _camX: number,
    time: number,
  ): void {
    const pulse = 0.22 + Math.sin(time * 2.2) * 0.08;
    const g = ctx.createLinearGradient(0, floorY, 0, h);
    g.addColorStop(0, `rgba(244,63,94,${pulse.toFixed(2)})`);
    g.addColorStop(0.55, 'rgba(56,189,248,0.12)');
    g.addColorStop(1, 'rgba(9,7,20,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, floorY, w, h - floorY);
  }

  private bakeImageArenaStatic(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    floorY: number,
    arena: ArenaSpec,
  ): void {
    this.bakeFlagstoneFloorStatic(ctx, w, h, floorY, '#1e293b', '#0f172a', arena.floorAccent);
  }

  private bakeFlagstoneFloorStatic(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    floorY: number,
    topCol: string,
    botCol: string,
    groutCol: string,
  ): void {
    const floorGrad = ctx.createLinearGradient(0, floorY, 0, h);
    floorGrad.addColorStop(0, topCol);
    floorGrad.addColorStop(0.32, botCol);
    floorGrad.addColorStop(1, '#070a14');
    ctx.fillStyle = floorGrad;
    ctx.fillRect(0, floorY, w, h - floorY + 2);

    // Subtle crisp horizon lip
    ctx.fillStyle = 'rgba(148,163,184,0.28)';
    ctx.fillRect(0, floorY, w, 2);

    // Perspective flagstone rows & staggered mortar joints
    ctx.strokeStyle = groutCol;
    ctx.lineWidth = 2;
    const rowFractions = [0.0, 0.14, 0.30, 0.50, 0.74, 1.0];
    const floorH = Math.max(24, h - floorY);
    for (let r = 0; r < rowFractions.length; r++) {
      const y = floorY + floorH * rowFractions[r];
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();

      // Subtle lighter highlight along top edge of stone slabs
      if (r < rowFractions.length - 1) {
        ctx.fillStyle = 'rgba(148,163,184,0.06)';
        ctx.fillRect(0, y + 2, w, 2);
      }
    }

    // Converging perspective brick joints
    const cols = 14;
    const vanishX = w * 0.5;
    for (let c = -cols; c <= cols; c++) {
      const bxTop = vanishX + c * (w / cols) * 0.55;
      const bxBot = vanishX + c * (w / cols) * 1.18;
      ctx.beginPath();
      ctx.moveTo(bxTop, floorY);
      ctx.lineTo(bxBot, h);
      ctx.stroke();
    }

    // Fine stone cracks for grounded grit
    ctx.strokeStyle = 'rgba(4,7,16,0.65)';
    ctx.lineWidth = 1.4;
    for (let i = 0; i < 8; i++) {
      const cx = ((i * 173 + 64) % Math.max(1, Math.floor(w)));
      const cy = floorY + 14 + ((i * 47) % Math.max(1, Math.floor(floorH * 0.7)));
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(cx + 18, cy + 7);
      ctx.lineTo(cx + 32, cy + 2);
      ctx.stroke();
    }
  }

  private drawWetFlagstoneFloor(
    ctx: CanvasRenderingContext2D,
    w: number,
    h: number,
    floorY: number,
    camX: number,
    _time: number,
    topCol: string,
    botCol: string,
    accent: string,
  ): void {
    const fg = ctx.createLinearGradient(0, floorY, 0, h);
    fg.addColorStop(0, topCol);
    fg.addColorStop(1, botCol);
    ctx.fillStyle = fg;
    ctx.fillRect(0, floorY, w, h - floorY + 2);

    ctx.strokeStyle = 'rgba(10,14,24,0.85)';
    ctx.lineWidth = 2;
    for (let r = 0; r < 5; r++) {
      const y = floorY + ((h - floorY) * r) / 4;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    const shift = -camX * 26;
    for (let c = -10; c <= 10; c++) {
      const topX = w * 0.5 + c * 68 + shift * 0.5;
      const botX = w * 0.5 + c * 136 + shift;
      ctx.beginPath();
      ctx.moveTo(topX, floorY);
      ctx.lineTo(botX, h);
      ctx.stroke();
    }
    ctx.fillStyle = accent;
    ctx.globalAlpha = 0.16;
    ctx.fillRect(0, floorY, w, 3);
    ctx.globalAlpha = 1;
  }

  public drawPropsAndPickups(
    ctx: CanvasRenderingContext2D,
    w2sx: (x: number) => number,
    floorY: number,
    pxPerUnit: number,
    arena: ArenaSpec,
    nearbyPickupId: number | null,
    time: number,
  ): void {
    const isHdStage = arena.id === 'citadel' || arena.id === 'neo_sanctum';

    // 1. Fluted Beveled Destructible Stone Pillars (only on non-HD arenas so HD painted architecture stays pristine)
    if (!isHdStage) {
      for (const p of this.pillars) {
        const sx = w2sx(p.x) + (p.shakeTimer > 0 ? Math.sin(time * 90) * 6 : 0);
        const pw = Math.max(24, pxPerUnit * 0.50);
        const ph = p.destroyed ? pxPerUnit * 0.30 : p.height * pxPerUnit * 0.85;
        ctx.save();
        ctx.translate(sx, floorY);

        // Ground contact shadow
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        ctx.beginPath();
        ctx.ellipse(0, 4, pw * 0.9, 6, 0, 0, Math.PI * 2);
        ctx.fill();

        // Shaft body
        ctx.fillStyle = p.destroyed ? '#334155' : '#2f3d63';
        ctx.strokeStyle = '#060812';
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.moveTo(-pw * 0.44, 0);
        ctx.lineTo(-pw * 0.44, -ph);
        if (p.destroyed) {
          ctx.lineTo(-pw * 0.1, -ph - 8);
          ctx.lineTo(pw * 0.18, -ph + 6);
        }
        ctx.lineTo(pw * 0.44, -ph);
        ctx.lineTo(pw * 0.44, 0);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        // Moonlight edge highlight & flute lines
        if (!p.destroyed) {
          ctx.fillStyle = '#5a73ab';
          ctx.fillRect(-pw * 0.40, -ph + 4, pw * 0.16, ph - 8);
          ctx.fillStyle = '#475b8c';
          ctx.fillRect(-pw * 0.58, -ph - 9, pw * 1.16, 11);
          ctx.strokeRect(-pw * 0.58, -ph - 9, pw * 1.16, 11);
        }
        // Damage cracks
        if (p.hp < p.maxHp) {
          ctx.strokeStyle = '#050812';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(-pw * 0.25, -ph * 0.6);
          ctx.lineTo(pw * 0.08, -ph * 0.42);
          ctx.lineTo(-pw * 0.1, -ph * 0.24);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    // 2. Ground debris pickups (darkened slightly on HD stages to blend naturally with wet flagstones)
    for (const item of this.pickups) {
      if (item.pickedUp) continue;
      const sx = w2sx(item.x);
      const isNear = item.id === nearbyPickupId;
      ctx.save();
      ctx.translate(sx, floorY + 2);
      ctx.fillStyle = 'rgba(0,0,0,0.52)';
      ctx.beginPath();
      ctx.ellipse(0, 1, pxPerUnit * 0.28, pxPerUnit * 0.075, 0, 0, Math.PI * 2);
      ctx.fill();
      if (isNear) {
        const pulse = 0.5 + 0.5 * Math.sin(time * 9);
        ctx.strokeStyle = `rgba(253,224,71,${(0.55 + pulse * 0.4).toFixed(2)})`;
        ctx.lineWidth = 2.4;
        ctx.beginPath();
        ctx.ellipse(0, 0, pxPerUnit * 0.36, pxPerUnit * 0.1, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.globalAlpha = isNear ? 1 : isHdStage ? 0.78 : 0.95;
      drawPickupIcon(ctx, item.kind, 0, -pxPerUnit * 0.04, pxPerUnit * (isHdStage ? 0.34 : 0.4), isNear, time);
      ctx.globalAlpha = 1;
      if (isNear) {
        ctx.fillStyle = '#fef08a';
        ctx.strokeStyle = '#060812';
        ctx.lineWidth = 3;
        ctx.font = '800 11px sans-serif';
        ctx.textAlign = 'center';
        ctx.strokeText('[E] GRAB', 0, -pxPerUnit * 0.46);
        ctx.fillText('[E] GRAB', 0, -pxPerUnit * 0.46);
      }
      ctx.restore();
    }
  }
}
