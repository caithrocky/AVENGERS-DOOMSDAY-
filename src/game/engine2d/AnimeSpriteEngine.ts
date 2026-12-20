import ironManSpriteUrl from '../../assets/sprites/iron_man_hd.png';
import doctorDoomSpriteUrl from '../../assets/sprites/doctor_doom_hd.png';
import ironManPortraitUrl from '../../assets/sprites/iron_man_portrait_hd.png';
import doctorDoomPortraitUrl from '../../assets/sprites/doctor_doom_portrait_hd.png';
import type { AnimeSkinVariant, FighterId, FighterPalette } from '../types';
import type { FighterDrawState } from './AnimeFighterDrawer';

interface SpriteMeta {
  url: string;
  naturalFacing: 1 | -1; // 1 = faces right, -1 = faces left
  heightUnits: number;   // target world height in arena units
  footPadPx: number;     // slight bottom padding adjustment
}

const HD_SPRITE_SPECS: Partial<Record<FighterId, SpriteMeta>> = {
  iron_vanguard: {
    url: ironManSpriteUrl,
    naturalFacing: 1,
    heightUnits: 2.38,
    footPadPx: 2,
  },
  doctor_doomsday: {
    url: doctorDoomSpriteUrl,
    naturalFacing: -1,
    heightUnits: 2.54,
    footPadPx: 4,
  },
};

export const HD_PORTRAIT_URLS: Partial<Record<FighterId, string>> = {
  iron_vanguard: ironManPortraitUrl,
  doctor_doomsday: doctorDoomPortraitUrl,
};

const loadedImages = new Map<FighterId, HTMLImageElement>();

// Reusable offscreen scratch canvas for true silhouette-masked hit-flashes & tinted after-images
let scratchCanvas: HTMLCanvasElement | null = null;
let scratchCtx: CanvasRenderingContext2D | null = null;

function ensureScratch(w: number, h: number): CanvasRenderingContext2D | null {
  if (typeof document === 'undefined') return null;
  if (!scratchCanvas) {
    scratchCanvas = document.createElement('canvas');
    scratchCtx = scratchCanvas.getContext('2d');
  }
  const cw = Math.max(1, Math.ceil(w));
  const ch = Math.max(1, Math.ceil(h));
  if (scratchCanvas.width < cw || scratchCanvas.height < ch) {
    scratchCanvas.width = Math.max(scratchCanvas.width, cw);
    scratchCanvas.height = Math.max(scratchCanvas.height, ch);
  }
  return scratchCtx;
}

export function preloadHdSprites(): void {
  if (typeof Image === 'undefined') return;
  for (const [id, meta] of Object.entries(HD_SPRITE_SPECS) as Array<[FighterId, SpriteMeta]>) {
    if (!loadedImages.has(id)) {
      const img = new Image();
      img.src = meta.url;
      loadedImages.set(id, img);
    }
  }
}

export function hasHdSprite(id: FighterId): boolean {
  return id in HD_SPRITE_SPECS;
}

export function getHdSpriteImage(id: FighterId): HTMLImageElement | null {
  const meta = HD_SPRITE_SPECS[id];
  if (!meta) return null;
  let img = loadedImages.get(id);
  if (!img && typeof Image !== 'undefined') {
    img = new Image();
    img.src = meta.url;
    loadedImages.set(id, img);
  }
  return img && img.complete && img.naturalWidth > 0 ? img : null;
}

export function getHdPortraitUrl(id: FighterId, skin: AnimeSkinVariant): string | null {
  if (skin !== 'classic') return null;
  return HD_PORTRAIT_URLS[id] ?? null;
}

/**
 * Draws an HD Capcom/MvC2-style pixel-art sprite fighter with real-time dynamic
 * fighting animation, silhouette-masked hit flashes, living energy flares,
 * motion smear arcs, guard shields, and exact grounded foot contact shadows.
 */
export function drawHdSpriteFighter(
  ctx: CanvasRenderingContext2D,
  s: FighterDrawState,
  p: FighterPalette,
  w2sx: (x: number) => number,
  w2sy: (y: number) => number,
  pxPerUnit: number,
): boolean {
  const meta = HD_SPRITE_SPECS[s.spec.id];
  if (!meta) return false;
  const img = getHdSpriteImage(s.spec.id);
  if (!img) return false;

  const isIron = s.spec.id === 'iron_vanguard';
  const isDoom = s.spec.id === 'doctor_doomsday';
  const sx = w2sx(s.x);
  const sy = w2sy(s.y);
  const groundY = s.groundRefY ?? w2sy(0);
  const drawH = meta.heightUnits * pxPerUnit;
  const aspect = img.naturalWidth / img.naturalHeight;
  const drawW = drawH * aspect;

  // Dynamic fighting animation transforms
  const breathe = Math.sin(s.time * 3.2 + (isDoom ? 1.4 : 0));
  let scaleX = (s.squashX ?? 1) * (1 - breathe * 0.012);
  let scaleY = (s.squashY ?? 1) * (1 + breathe * 0.018);
  let skewX = 0;
  let rot = 0;
  let offsetX = 0;
  let offsetY = 0;
  let smearAlpha = 0;

  if (s.state === 'move') {
    const hop = Math.abs(Math.sin(s.time * 10.5));
    offsetY = -hop * drawH * 0.045;
    skewX = 0.08;
    scaleY *= 1 + hop * 0.025;
  } else if (s.state === 'dodge') {
    skewX = 0.24;
    scaleX *= 1.08;
    scaleY *= 0.94;
    smearAlpha = 0.5;
  } else if (s.state === 'jump' || s.isFlying) {
    offsetY = Math.sin(s.time * 6.5) * drawH * 0.025;
    skewX = 0.06;
  } else if (s.state === 'block') {
    scaleX *= 0.94;
    scaleY *= 0.96;
    skewX = -0.06;
  } else if (s.state === 'hitstun' || s.state === 'stunned') {
    rot = -0.22;
    offsetX = -drawW * 0.06;
    skewX = -0.14;
  } else if (s.state === 'knockdown' || s.state === 'ko') {
    rot = -Math.PI * 0.46;
    offsetY = -drawH * 0.14;
  } else if (s.state === 'victory') {
    scaleY *= 1.04 + Math.sin(s.time * 6) * 0.02;
  } else if (s.state === 'attack_startup') {
    const t = s.attackProgress;
    scaleX *= 0.92 + 0.04 * t;
    scaleY *= 0.94;
    skewX = -0.12;
    offsetX = -drawW * 0.05;
  } else if (s.state === 'attack_active') {
    scaleX *= 1.12;
    scaleY *= 0.96;
    skewX = 0.18;
    offsetX = drawW * 0.14;
    smearAlpha = 0.92;
  } else if (s.state === 'attack_recovery') {
    skewX = 0.07;
    offsetX = drawW * 0.05;
  }

  // 1. Exact grounded contact shadow beneath both boots
  const heightRatio = Math.max(0.26, 1 - s.y * 0.16);
  ctx.save();
  ctx.fillStyle = `rgba(3,5,14,${(0.72 * heightRatio).toFixed(2)})`;
  ctx.beginPath();
  ctx.ellipse(
    sx,
    groundY + 4,
    drawW * (isDoom ? 0.36 : 0.42) * heightRatio,
    Math.max(6, drawH * 0.045 * heightRatio),
    0,
    0,
    Math.PI * 2,
  );
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.translate(sx, sy + offsetY);

  // Work in facing-forward (+X = enemy) space for offsets/VFX
  ctx.scale(s.facing, 1);
  ctx.rotate(rot);
  ctx.transform(1, 0, skewX, 1, offsetX, 0);
  ctx.scale(scaleX, scaleY);

  // 2. Subtle Awakened / Special Power Rim Aura behind sprite
  if (s.awakened || s.state === 'attack_active' || s.state === 'victory') {
    const auraR = drawH * 0.62;
    const aura = ctx.createRadialGradient(0, -drawH * 0.48, drawH * 0.08, 0, -drawH * 0.48, auraR);
    aura.addColorStop(0, s.awakened ? 'rgba(254,240,138,0.38)' : `${p.emissive}45`);
    aura.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = aura;
    ctx.beginPath();
    ctx.arc(0, -drawH * 0.48, auraR, 0, Math.PI * 2);
    ctx.fill();
  }

  // 3. Draw the crisp HD pixel-art sprite (mirroring cleanly relative to naturalFacing)
  ctx.save();
  ctx.scale(meta.naturalFacing, 1);
  const footLift = (meta.footPadPx / img.naturalHeight) * drawH;
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'medium';
  ctx.drawImage(img, -drawW * 0.5, -drawH + footLift, drawW, drawH);

  // Subtle alternate skin tinting (only when user picks Awakened Gold or Crimson Ink)
  if (s.skin !== 'classic' && scratchCtx !== undefined) {
    const sc = ensureScratch(drawW, drawH);
    if (sc && scratchCanvas) {
      sc.clearRect(0, 0, drawW, drawH);
      sc.globalCompositeOperation = 'source-over';
      sc.drawImage(img, 0, 0, drawW, drawH);
      sc.globalCompositeOperation = 'source-atop';
      sc.fillStyle = s.skin === 'awakened' ? 'rgba(250,204,21,0.34)' : 'rgba(220,38,38,0.32)';
      sc.fillRect(0, 0, drawW, drawH);
      sc.globalCompositeOperation = 'source-over';
      ctx.drawImage(scratchCanvas, 0, 0, drawW, drawH, -drawW * 0.5, -drawH + footLift, drawW, drawH);
    }
  }

  // True silhouette-masked white hit-flash (exact shape of Iron Man / Doom!)
  if (s.hitFlash > 0.05) {
    const sc = ensureScratch(drawW, drawH);
    if (sc && scratchCanvas) {
      sc.clearRect(0, 0, drawW, drawH);
      sc.globalCompositeOperation = 'source-over';
      sc.drawImage(img, 0, 0, drawW, drawH);
      sc.globalCompositeOperation = 'source-atop';
      sc.fillStyle = `rgba(255,255,255,${Math.min(0.82, s.hitFlash * 0.88).toFixed(2)})`;
      sc.fillRect(0, 0, drawW, drawH);
      sc.globalCompositeOperation = 'source-over';
      ctx.drawImage(scratchCanvas, 0, 0, drawW, drawH, -drawW * 0.5, -drawH + footLift, drawW, drawH);
    }
  }
  ctx.restore();

  // 4. Living Animated Energy Flares anchored to Iron Man's Arc Reactor / Doom's Casting Hand!
  if (isIron) {
    const pulse = 0.5 + 0.5 * Math.sin(s.time * 9);
    const arX = drawW * 0.085;
    const arY = -drawH * 0.685;
    const r = drawH * (0.08 + pulse * 0.025 + (s.state === 'attack_active' ? 0.06 : 0));
    const glow = ctx.createRadialGradient(arX, arY, 1, arX, arY, r);
    glow.addColorStop(0, 'rgba(224,242,254,0.85)');
    glow.addColorStop(0.35, 'rgba(56,189,248,0.48)');
    glow.addColorStop(1, 'rgba(56,189,248,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(arX, arY, r, 0, Math.PI * 2);
    ctx.fill();
  } else if (isDoom && (s.state === 'attack_startup' || s.state === 'attack_active' || s.awakened || s.state === 'victory')) {
    const pulse = 0.5 + 0.5 * Math.sin(s.time * 12);
    const hx = drawW * 0.36;
    const hy = -drawH * 0.69;
    const r = drawH * (0.10 + pulse * 0.045);
    const glow = ctx.createRadialGradient(hx, hy, 2, hx, hy, r);
    glow.addColorStop(0, 'rgba(220,252,231,0.92)');
    glow.addColorStop(0.35, 'rgba(34,197,94,0.58)');
    glow.addColorStop(1, 'rgba(34,197,94,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(hx, hy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // 5. Kinetic Comic Attack Smear Arc during active punch/heavy/special!
  if (smearAlpha > 0.05) {
    ctx.save();
    ctx.globalAlpha = smearAlpha * 0.78;
    ctx.strokeStyle = p.emissive;
    ctx.lineWidth = drawH * 0.10;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.arc(drawW * 0.12, -drawH * 0.56, drawH * 0.42, -0.7, 0.55);
    ctx.stroke();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = drawH * 0.03;
    ctx.beginPath();
    ctx.arc(drawW * 0.12, -drawH * 0.56, drawH * 0.44, -0.5, 0.38);
    ctx.stroke();
    ctx.restore();
  }

  // 6. Translucent Guard Energy Barrier when blocking
  if (s.state === 'block') {
    ctx.save();
    ctx.strokeStyle = p.emissive;
    ctx.fillStyle = `${p.emissive}24`;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.arc(drawW * 0.18, -drawH * 0.52, drawH * 0.46, -Math.PI * 0.42, Math.PI * 0.42);
    ctx.stroke();
    ctx.fill();
    ctx.restore();
  }

  // 7. Restraint bind arcs (web / lightning / mystic)
  if (s.restraintKind) {
    ctx.save();
    const rc =
      s.restraintKind === 'web'
        ? '#f8fafc'
        : s.restraintKind === 'symbiote'
          ? '#a855f7'
          : s.restraintKind === 'lightning'
            ? '#7dd3fc'
            : '#f59e0b';
    ctx.strokeStyle = rc;
    ctx.lineWidth = 2.6;
    for (let i = 0; i < 3; i++) {
      const ry = -drawH * (0.28 + i * 0.18);
      ctx.beginPath();
      ctx.ellipse(0, ry, drawW * 0.24, drawH * 0.035, 0.16 * (i % 2 ? 1 : -1), 0.1, Math.PI * 1.15);
      ctx.stroke();
    }
    ctx.restore();
  }

  // 8. Battle damage wounds / cracked metal overlay
  if (s.zoneArmor.chest < 55 && s.zoneWounded.chest) {
    ctx.strokeStyle = '#dc2626';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(-drawW * 0.05, -drawH * 0.62);
    ctx.lineTo(drawW * 0.04, -drawH * 0.50);
    ctx.lineTo(-drawW * 0.02, -drawH * 0.42);
    ctx.stroke();
  }

  ctx.restore();
  return true;
}
