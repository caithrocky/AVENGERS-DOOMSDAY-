import ironManSpriteUrl from '../../assets/sprites/iron_man_hd.png';
import doctorDoomSpriteUrl from '../../assets/sprites/doctor_doom_hd.png';
import ironManPortraitUrl from '../../assets/sprites/iron_man_portrait_hd.png';
import doctorDoomPortraitUrl from '../../assets/sprites/doctor_doom_portrait_hd.png';
import type { AnimeSkinVariant, FighterId, FighterPalette } from '../types';
import type { FighterDrawState } from './AnimeFighterDrawer';

type Pt = [number, number];

interface PartDef {
  key: string;
  pivot: Pt;
  poly: Pt[];
  tint?: 'primary' | 'secondary' | 'cape';
}

interface RigSpec {
  url: string;
  naturalFacing: 1 | -1; // 1 = faces right, -1 = faces left
  heightUnits: number;
  footPadPx: number;
  socketColor: string;
  socketRim: string;
  parts: Record<string, PartDef>;
  // Extra joint socket circles drawn cleanly behind moving seams so limbs never tear open
  sockets: Array<{ x: number; y: number; r: number }>;
  // Normalized anchor points for chest reactor / casting palm glow
  glowAnchor: { x: number; y: number; part: 'torso' | 'backForearm' | 'frontForearm' };
}

/**
 * Pixel-exact polygon masks derived from inspecting iron_man_hd.png (426x459)
 * and doctor_doom_hd.png (645x480) on a 50px coordinate grid.
 */
const IRON_MAN_RIG: RigSpec = {
  url: ironManSpriteUrl,
  naturalFacing: 1,
  heightUnits: 2.38,
  footPadPx: 2,
  socketColor: '#2a0b10',
  socketRim: '#6d121d',
  glowAnchor: { x: 249, y: 112, part: 'torso' },
  sockets: [
    { x: 162, y: 74, r: 15 },
    { x: 298, y: 76, r: 13 },
    { x: 186, y: 222, r: 15 },
    { x: 248, y: 220, r: 15 },
    { x: 120, y: 296, r: 11 },
    { x: 342, y: 274, r: 11 },
  ],
  parts: {
    head: {
      key: 'head',
      pivot: [256, 72],
      poly: [[218, 0], [296, 0], [298, 76], [268, 86], [232, 74], [216, 44]],
    },
    backUpperArm: {
      key: 'backUpperArm',
      pivot: [162, 74],
      poly: [[88, 34], [192, 34], [192, 108], [136, 128], [84, 106]],
    },
    backForearm: {
      key: 'backForearm',
      pivot: [110, 114],
      poly: [[24, 92], [132, 86], [158, 198], [24, 198]],
    },
    frontUpperArm: {
      key: 'frontUpperArm',
      pivot: [298, 76],
      poly: [[284, 48], [344, 48], [358, 124], [322, 148], [284, 116]],
    },
    frontForearm: {
      key: 'frontForearm',
      pivot: [338, 134],
      poly: [[312, 108], [426, 108], [426, 204], [308, 204]],
    },
    backThigh: {
      key: 'backThigh',
      pivot: [186, 222],
      poly: [[102, 200], [214, 200], [166, 304], [98, 304]],
    },
    backShin: {
      key: 'backShin',
      pivot: [122, 296],
      poly: [[0, 272], [164, 272], [108, 459], [0, 459]],
    },
    frontThigh: {
      key: 'frontThigh',
      pivot: [248, 220],
      poly: [[228, 194], [362, 224], [354, 290], [268, 290], [228, 240]],
    },
    frontShin: {
      key: 'frontShin',
      pivot: [342, 274],
      poly: [[284, 248], [426, 248], [426, 459], [284, 459]],
    },
  },
};

const DOCTOR_DOOM_RIG: RigSpec = {
  url: doctorDoomSpriteUrl,
  naturalFacing: -1,
  heightUnits: 2.54,
  footPadPx: 4,
  socketColor: '#0c1813',
  socketRim: '#1f3328',
  glowAnchor: { x: 66, y: 126, part: 'backForearm' },
  sockets: [
    { x: 162, y: 132, r: 14 },
    { x: 312, y: 136, r: 14 },
    { x: 192, y: 236, r: 15 },
    { x: 264, y: 250, r: 15 },
    { x: 88, y: 298, r: 11 },
    { x: 310, y: 316, r: 12 },
  ],
  parts: {
    head: {
      key: 'head',
      pivot: [208, 86],
      poly: [[148, 0], [272, 0], [276, 98], [148, 98]],
    },
    // Back/casting arm (viewer's LEFT raised claw arm in Doom sprite)
    backUpperArm: {
      key: 'backUpperArm',
      pivot: [162, 132],
      poly: [[104, 108], [180, 108], [180, 184], [104, 184]],
    },
    backForearm: {
      key: 'backForearm',
      pivot: [108, 158],
      poly: [[22, 92], [116, 92], [118, 198], [22, 198]],
    },
    // Front punching arm (viewer's RIGHT lower gauntleted arm)
    frontUpperArm: {
      key: 'frontUpperArm',
      pivot: [312, 136],
      poly: [[284, 114], [362, 114], [362, 198], [284, 198]],
    },
    frontForearm: {
      key: 'frontForearm',
      pivot: [338, 182],
      poly: [[282, 166], [398, 166], [398, 300], [282, 300]],
    },
    // Front leg (viewer's LEFT silver armored leg)
    frontThigh: {
      key: 'frontThigh',
      pivot: [192, 236],
      poly: [[84, 218], [216, 218], [176, 306], [84, 306]],
    },
    frontShin: {
      key: 'frontShin',
      pivot: [88, 298],
      poly: [[4, 272], [154, 272], [146, 480], [4, 480]],
    },
    // Back leg (viewer's RIGHT silver armored leg + ankle + boot kept together!)
    backThigh: {
      key: 'backThigh',
      pivot: [264, 250],
      poly: [[246, 224], [336, 224], [346, 336], [250, 336]],
    },
    backShin: {
      key: 'backShin',
      pivot: [310, 316],
      poly: [[268, 296], [366, 296], [420, 404], [472, 434], [472, 480], [386, 480], [386, 418], [268, 336]],
    },
    // Flowing rear emerald cape wings billowing behind Doom (sliced AFTER legs so legs never detach!)
    capeLeft: {
      key: 'capeLeft',
      pivot: [152, 146],
      poly: [[0, 165], [148, 165], [130, 286], [248, 376], [248, 466], [0, 466]],
    },
    capeRight: {
      key: 'capeRight',
      pivot: [314, 134],
      poly: [[320, 96], [645, 96], [645, 435], [400, 435], [356, 210], [320, 160]],
    },
  },
};

const HD_RIG_SPECS: Partial<Record<FighterId, RigSpec>> = {
  iron_vanguard: IRON_MAN_RIG,
  doctor_doomsday: DOCTOR_DOOM_RIG,
};

export const HD_PORTRAIT_URLS: Partial<Record<FighterId, string>> = {
  iron_vanguard: ironManPortraitUrl,
  doctor_doomsday: doctorDoomPortraitUrl,
};

interface CroppedPart {
  canvas: HTMLCanvasElement;
  ox: number;
  oy: number;
}

interface SlicedRig {
  img: HTMLImageElement;
  w: number;
  h: number;
  torso: CroppedPart;
  parts: Record<string, CroppedPart>;
}

const loadedImages = new Map<FighterId, HTMLImageElement>();
const slicedRigs = new Map<FighterId, SlicedRig>();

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

function tracePoly(ctx: CanvasRenderingContext2D, poly: Pt[]): void {
  ctx.beginPath();
  for (let i = 0; i < poly.length; i++) {
    if (i === 0) ctx.moveTo(poly[i][0], poly[i][1]);
    else ctx.lineTo(poly[i][0], poly[i][1]);
  }
  ctx.closePath();
}

function hasOpaquePixels(ctx: CanvasRenderingContext2D, w: number, h: number): boolean {
  try {
    const data = ctx.getImageData(0, 0, w, h).data;
    // Fast stride scan across sprite buffer to ensure image actually decoded into pixels
    const step = 4 * 17;
    for (let i = 3; i < data.length; i += step) {
      if (data[i] > 16) return true;
    }
    return false;
  } catch {
    // Tainted/security edge case — assume valid so we don't spin forever
    return true;
  }
}

function cropCanvas(src: HTMLCanvasElement, w: number, h: number): CroppedPart {
  const ctx = src.getContext('2d', { willReadFrequently: true });
  if (!ctx) return { canvas: src, ox: 0, oy: 0 };
  const data = ctx.getImageData(0, 0, w, h).data;
  let minX = w;
  let minY = h;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < h; y++) {
    const row = y * w * 4;
    for (let x = 0; x < w; x++) {
      if (data[row + x * 4 + 3] > 8) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < minX || maxY < minY) {
    const empty = document.createElement('canvas');
    empty.width = 1;
    empty.height = 1;
    return { canvas: empty, ox: 0, oy: 0 };
  }
  const cw = maxX - minX + 1;
  const ch = maxY - minY + 1;
  const out = document.createElement('canvas');
  out.width = cw;
  out.height = ch;
  const octx = out.getContext('2d');
  if (octx) {
    octx.drawImage(src, minX, minY, cw, ch, 0, 0, cw, ch);
  }
  return { canvas: out, ox: minX, oy: minY };
}

/**
 * Slices an HD pixel-art sprite into articulated tight-cropped offscreen part canvases once on load.
 * Uses ordered cutout subtraction so zero pixels duplicate or vanish during posing!
 */
function buildSlicedRig(id: FighterId, img: HTMLImageElement, spec: RigSpec): SlicedRig | null {
  if (typeof document === 'undefined') return null;
  const w = img.naturalWidth;
  const h = img.naturalHeight;
  if (w === 0 || h === 0) return null;

  const remaining = document.createElement('canvas');
  remaining.width = w;
  remaining.height = h;
  const rctx = remaining.getContext('2d', { willReadFrequently: true });
  if (!rctx) return null;
  rctx.drawImage(img, 0, 0);

  // Never cache a blank rig if the browser fired onload before finishing pixel decode
  if (!hasOpaquePixels(rctx, w, h)) {
    return null;
  }

  // Seamlessly bridge Doom's subtle rear ankle cut so his right shin & boot stay unified when moving
  if (id === 'doctor_doomsday') {
    const ankleGrad = rctx.createLinearGradient(392, 405, 434, 422);
    ankleGrad.addColorStop(0, '#9fa8bc');
    ankleGrad.addColorStop(0.55, '#666f85');
    ankleGrad.addColorStop(1, '#313748');
    rctx.fillStyle = ankleGrad;
    rctx.beginPath();
    rctx.moveTo(394, 406);
    rctx.lineTo(418, 406);
    rctx.lineTo(432, 424);
    rctx.lineTo(398, 424);
    rctx.closePath();
    rctx.fill();
    rctx.strokeStyle = '#090b10';
    rctx.lineWidth = 2;
    rctx.stroke();
  }

  const parts: Record<string, CroppedPart> = {};
  // Slice extremities and legs BEFORE capes so flowing emerald cape never steals silver leg/boot pixels!
  const sliceOrder =
    id === 'doctor_doomsday'
      ? [
          'head',
          'backForearm',
          'backUpperArm',
          'frontForearm',
          'frontUpperArm',
          'frontShin',
          'frontThigh',
          'backShin',
          'backThigh',
          'capeLeft',
          'capeRight',
        ]
      : [
          'head',
          'backForearm',
          'backUpperArm',
          'frontForearm',
          'frontUpperArm',
          'backShin',
          'backThigh',
          'frontShin',
          'frontThigh',
        ];

  const pc = document.createElement('canvas');
  pc.width = w;
  pc.height = h;
  const pctx = pc.getContext('2d', { willReadFrequently: true });
  if (!pctx) return null;

  for (const key of sliceOrder) {
    const def = spec.parts[key];
    if (!def) continue;

    pctx.clearRect(0, 0, w, h);
    pctx.save();
    tracePoly(pctx, def.poly);
    pctx.clip();
    pctx.drawImage(remaining, 0, 0);
    pctx.restore();
    parts[key] = cropCanvas(pc, w, h);

    // Subtract from remaining source canvas so parts never double-render
    rctx.save();
    rctx.globalCompositeOperation = 'destination-out';
    tracePoly(rctx, def.poly);
    rctx.fill();
    rctx.restore();
  }

  return { img, w, h, torso: cropCanvas(remaining, w, h), parts };
}

export function preloadHdSprites(): void {
  if (typeof Image === 'undefined') return;
  for (const [id, spec] of Object.entries(HD_RIG_SPECS) as Array<[FighterId, RigSpec]>) {
    if (!loadedImages.has(id)) {
      const img = new Image();
      const trySlice = () => {
        if (!slicedRigs.has(id)) {
          const rig = buildSlicedRig(id, img, spec);
          if (rig) slicedRigs.set(id, rig);
        }
      };
      img.onload = () => {
        if (typeof img.decode === 'function') {
          img.decode().then(trySlice).catch(trySlice);
        } else {
          trySlice();
        }
      };
      img.src = spec.url;
      loadedImages.set(id, img);
    }
  }
}

export function hasHdSprite(id: FighterId): boolean {
  return id in HD_RIG_SPECS;
}

export function getHdSpriteImage(id: FighterId): HTMLImageElement | null {
  const spec = HD_RIG_SPECS[id];
  if (!spec) return null;
  let img = loadedImages.get(id);
  if (!img && typeof Image !== 'undefined') {
    img = new Image();
    img.src = spec.url;
    loadedImages.set(id, img);
  }
  return img && img.complete && img.naturalWidth > 0 ? img : null;
}

function getOrSliceRig(id: FighterId): SlicedRig | null {
  const cached = slicedRigs.get(id);
  if (cached) return cached;
  const spec = HD_RIG_SPECS[id];
  const img = getHdSpriteImage(id);
  if (!spec || !img) return null;
  const rig = buildSlicedRig(id, img, spec);
  if (rig) slicedRigs.set(id, rig);
  return rig;
}

export function getHdPortraitUrl(id: FighterId, skin: AnimeSkinVariant): string | null {
  if (skin !== 'classic') return null;
  return HD_PORTRAIT_URLS[id] ?? null;
}

interface LimbRigAngles {
  bodyLean: number;     // torso forward lean (+ = leans toward opponent)
  bodyBobY: number;     // vertical bounce offset (in fraction of height)
  headRot: number;
  backUpper: number;
  backFore: number;
  frontUpper: number;
  frontFore: number;
  backThigh: number;
  backShin: number;
  frontThigh: number;
  frontShin: number;
  capeRot: number;
  smearAlpha: number;
  energyBoost: number;
}

/**
 * Computes realistic, weighty, Capcom/MvC2 articulated joint angles
 * for every combat state (positive angle rotates FORWARD toward the opponent).
 */
function computeRigAngles(s: FighterDrawState, isDoom: boolean): LimbRigAngles {
  const t = s.time;
  const p = s.attackProgress;
  const breath = Math.sin(t * 3.1 + (isDoom ? 1.3 : 0));

  const base: LimbRigAngles = {
    bodyLean: breath * 0.015,
    bodyBobY: breath * 0.012,
    headRot: -breath * 0.025,
    backUpper: breath * 0.05,
    backFore: -breath * 0.08,
    frontUpper: -breath * 0.04,
    frontFore: breath * 0.07,
    backThigh: 0,
    backShin: 0,
    frontThigh: 0,
    frontShin: 0,
    capeRot: Math.sin(t * 3.6) * 0.06,
    smearAlpha: 0,
    energyBoost: 0,
  };

  if (s.state === 'move') {
    const cyc = t * 10.5;
    const sw = Math.sin(cyc);
    const lift = Math.max(0, Math.cos(cyc));
    return {
      ...base,
      bodyLean: 0.085,
      bodyBobY: -Math.abs(Math.cos(cyc)) * 0.032,
      headRot: -0.06,
      frontThigh: -sw * 0.42,
      frontShin: Math.max(0, sw) * 0.42 - lift * 0.12,
      backThigh: sw * 0.42,
      backShin: Math.max(0, -sw) * 0.42,
      frontUpper: sw * 0.34,
      frontFore: -0.18 - Math.max(0, sw) * 0.22,
      backUpper: -sw * 0.34,
      backFore: -0.14 - Math.max(0, -sw) * 0.18,
      capeRot: -0.12 + Math.sin(t * 11) * 0.08,
    };
  }

  if (s.state === 'dodge') {
    return {
      ...base,
      bodyLean: 0.24,
      bodyBobY: -0.02,
      headRot: -0.14,
      frontThigh: -0.36,
      frontShin: 0.45,
      backThigh: 0.34,
      backShin: 0.25,
      frontUpper: 0.42,
      frontFore: -0.12,
      backUpper: 0.58,
      backFore: -0.18,
      capeRot: -0.26,
      smearAlpha: 0.45,
    };
  }

  if (s.state === 'jump' || s.isFlying) {
    return {
      ...base,
      bodyLean: 0.11,
      bodyBobY: Math.sin(t * 6) * 0.015,
      headRot: -0.05,
      frontThigh: -0.44,
      frontShin: 0.58,
      backThigh: 0.22,
      backShin: 0.32,
      frontUpper: -0.22,
      frontFore: -0.32,
      backUpper: 0.35,
      backFore: -0.24,
      capeRot: -0.22 + Math.sin(t * 8) * 0.05,
    };
  }

  if (s.state === 'block') {
    return {
      ...base,
      bodyLean: -0.07,
      bodyBobY: 0.018,
      headRot: 0.06,
      frontUpper: -0.68,
      frontFore: -0.78,
      backUpper: -0.55,
      backFore: -0.68,
      frontThigh: 0.06,
      backThigh: 0.12,
      capeRot: 0.06,
    };
  }

  if (s.state === 'hitstun' || s.state === 'stunned') {
    return {
      ...base,
      bodyLean: -0.22,
      bodyBobY: 0.015,
      headRot: -0.32,
      frontUpper: 0.45,
      frontFore: -0.28,
      backUpper: 0.58,
      backFore: -0.22,
      frontThigh: -0.14,
      frontShin: 0.18,
      backThigh: 0.12,
      capeRot: 0.18,
    };
  }

  if (s.state === 'knockdown' || s.state === 'ko') {
    return {
      ...base,
      bodyLean: -Math.PI * 0.45,
      bodyBobY: -0.06,
      headRot: -0.15,
      frontUpper: -0.35,
      backUpper: 0.35,
      frontThigh: -0.18,
      backThigh: 0.14,
      capeRot: 0.08,
    };
  }

  if (s.state === 'victory') {
    const pulse = Math.sin(t * 5) * 0.05;
    return {
      ...base,
      bodyLean: -0.05,
      headRot: -0.08,
      frontUpper: isDoom ? 0.25 : -1.45 + pulse,
      frontFore: isDoom ? -0.35 : -0.12,
      backUpper: isDoom ? -0.48 + pulse : -0.25,
      backFore: isDoom ? -0.35 : 0.15,
      capeRot: -0.18 + Math.sin(t * 4.5) * 0.08,
      energyBoost: 0.85,
    };
  }

  if (s.state === 'attack_startup' || s.state === 'attack_active' || s.state === 'attack_recovery') {
    const atk = s.activeAttack;
    const isKick = atk === 'light_3' || atk === 'air_kick' || atk === 'heavy';
    const isCross = atk === 'light_2';
    const isSpecial = atk === 'special' || atk === 'ultimate';

    // Smooth ease curve across startup / active / recovery
    let ext = 0;
    if (s.state === 'attack_startup') ext = -0.38 * Math.min(1, p * 3.2);
    else if (s.state === 'attack_active') ext = 1.0;
    else ext = Math.max(0, 1 - (p - 0.52) * 2.1);

    if (isKick) {
      return {
        ...base,
        bodyLean: -0.16 * ext,
        bodyBobY: -0.025 * Math.max(0, ext),
        headRot: 0.1 * ext,
        frontThigh: -0.95 * ext,
        frontShin: (ext > 0.35 ? -0.22 : 0.44) * Math.abs(ext),
        backThigh: 0.16 * ext,
        frontUpper: 0.48 * ext,
        backUpper: -0.35 * ext,
        capeRot: -0.24 * Math.max(0, ext),
        smearAlpha: s.state === 'attack_active' ? 0.92 : 0,
      };
    }

    if (isSpecial) {
      return {
        ...base,
        bodyLean: 0.14 * ext,
        headRot: -0.08 * ext,
        frontUpper: isDoom ? 0.18 * ext : -0.62 * ext,
        frontFore: isDoom ? -0.15 * ext : -0.1 * ext,
        backUpper: isDoom ? -0.32 * ext : -0.78 * ext,
        backFore: isDoom ? -0.16 * ext : -0.08 * ext,
        frontThigh: -0.1 * ext,
        backThigh: 0.16 * ext,
        capeRot: -0.14 * Math.max(0, ext),
        smearAlpha: s.state === 'attack_active' ? 0.85 : 0,
        energyBoost: Math.max(0, ext) * 1.15,
      };
    }

    if (isCross) {
      // Rear arm whips straight across forward!
      return {
        ...base,
        bodyLean: 0.18 * ext,
        headRot: -0.1 * ext,
        backUpper: isDoom ? -0.46 * ext : -1.05 * ext,
        backFore: isDoom ? -0.18 * ext : -0.12 * ext,
        frontUpper: 0.34 * ext,
        frontFore: -0.18 * ext,
        frontThigh: -0.14 * ext,
        backThigh: 0.15 * ext,
        capeRot: -0.12 * Math.max(0, ext),
        smearAlpha: s.state === 'attack_active' ? 0.9 : 0,
      };
    }

    // Crisp jab / lead straight punch (front arm snaps out straight toward opponent!)
    return {
      ...base,
      bodyLean: 0.14 * ext,
      headRot: -0.08 * ext,
      frontUpper: -0.62 * ext,
      frontFore: -0.06 * ext,
      backUpper: 0.3 * ext,
      backFore: -0.18 * ext,
      frontThigh: -0.12 * ext,
      backThigh: 0.14 * ext,
      capeRot: -0.09 * Math.max(0, ext),
      smearAlpha: s.state === 'attack_active' ? 0.88 : 0,
    };
  }

  return base;
}

/**
 * Draws an articulated HD Capcom/MvC2 pixel-art sprite fighter whose
 * individual limbs (head, upper arms, forearms, thighs, shins, flowing cape)
 * genuinely pivot, swing, punch, kick, stride, and react realistically!
 */
export function drawHdSpriteFighter(
  ctx: CanvasRenderingContext2D,
  s: FighterDrawState,
  p: FighterPalette,
  w2sx: (x: number) => number,
  w2sy: (y: number) => number,
  pxPerUnit: number,
): boolean {
  const spec = HD_RIG_SPECS[s.spec.id];
  if (!spec) return false;
  const rig = getOrSliceRig(s.spec.id);
  if (!rig) return false;

  const isIron = s.spec.id === 'iron_vanguard';
  const isDoom = s.spec.id === 'doctor_doomsday';
  const angles = computeRigAngles(s, isDoom);

  const sx = w2sx(s.x);
  const sy = w2sy(s.y);
  const groundY = s.groundRefY ?? w2sy(0);
  const drawH = spec.heightUnits * pxPerUnit;
  const scale = drawH / rig.h;
  const drawW = rig.w * scale;
  const footLift = spec.footPadPx * scale;

  // Convert facing-forward angle -> local sprite rotation angle (+ = clockwise)
  const dirMul = spec.naturalFacing;

  // 1. Exact grounded contact shadow beneath both boots
  const heightRatio = Math.max(0.26, 1 - s.y * 0.16);
  ctx.save();
  ctx.fillStyle = `rgba(3,5,14,${(0.72 * heightRatio).toFixed(2)})`;
  ctx.beginPath();
  ctx.ellipse(
    sx,
    groundY + 4,
    drawW * (isDoom ? 0.34 : 0.42) * heightRatio,
    Math.max(6, drawH * 0.045 * heightRatio),
    0,
    0,
    Math.PI * 2,
  );
  ctx.fill();
  ctx.restore();

  // Optional alternate skin tint overlay via single reusable scratch buffer?
  // Draw articulated rig directly onto ctx, and tint/hit-flash cleanly via silhouette pass!
  const drawRigLayers = (target: CanvasRenderingContext2D, ox: number, oy: number) => {
    target.save();
    target.translate(ox, oy);
    target.scale(s.facing * (s.squashX ?? 1), s.squashY ?? 1);

    // Subtle Awakened / Special Aura bloom behind fighter
    if (s.awakened || angles.energyBoost > 0.2 || s.state === 'victory') {
      const auraR = drawH * 0.62;
      const aura = target.createRadialGradient(0, -drawH * 0.48, drawH * 0.08, 0, -drawH * 0.48, auraR);
      aura.addColorStop(0, s.awakened ? 'rgba(254,240,138,0.36)' : `${p.emissive}45`);
      aura.addColorStop(1, 'rgba(0,0,0,0)');
      target.fillStyle = aura;
      target.beginPath();
      target.arc(0, -drawH * 0.48, auraR, 0, Math.PI * 2);
      target.fill();
    }

    // Enter sprite pixel space (origin at bottom center of sprite!)
    target.scale(dirMul * scale, scale);
    target.translate(-rig.w * 0.5, -rig.h + spec.footPadPx + angles.bodyBobY * rig.h);
    target.imageSmoothingEnabled = true;
    target.imageSmoothingQuality = 'low';

    // Helper: draw one tight-cropped part rotated around its exact pixel pivot
    const drawPart = (key: string, rotRad: number) => {
      const part = rig.parts[key];
      const def = spec.parts[key];
      if (!part || !def) return;
      const [px, py] = def.pivot;
      target.save();
      target.translate(px, py);
      target.rotate(rotRad * dirMul);
      target.translate(-px, -py);
      target.drawImage(part.canvas, part.ox, part.oy);
      target.restore();
    };

    // Helper: draw nested 2-segment limb (upper -> forearm, or thigh -> shin) with true kinematic chain!
    const drawLimbChain = (
      upperKey: string,
      lowerKey: string,
      upperAngle: number,
      lowerAngle: number,
    ) => {
      const up = rig.parts[upperKey];
      const upDef = spec.parts[upperKey];
      const lo = rig.parts[lowerKey];
      const loDef = spec.parts[lowerKey];
      if (!up || !upDef || !lo || !loDef) return;
      const [ux, uy] = upDef.pivot;
      const [lx, ly] = loDef.pivot;
      target.save();
      target.translate(ux, uy);
      target.rotate(upperAngle * dirMul);
      target.translate(-ux, -uy);
      // Small subtle dark joint plug tucked strictly behind the knee/elbow seam (no polka-dot stroke)
      target.fillStyle = spec.socketColor;
      target.beginPath();
      target.arc(lx, ly, 10, 0, Math.PI * 2);
      target.fill();
      target.drawImage(up.canvas, up.ox, up.oy);
      // Child segment inherits parent rotation & rotates around its exact elbow/knee joint!
      target.translate(lx, ly);
      target.rotate(lowerAngle * dirMul);
      target.translate(-lx, -ly);
      target.drawImage(lo.canvas, lo.ox, lo.oy);
      target.restore();
    };

    const hipMidX = isDoom ? 232 : 216;
    const hipMidY = isDoom ? 242 : 220;

    // 1. Rear Cape Wings (Doctor Doom) — billows smoothly behind entire body with seamless shadowed backing!
    if (isDoom) {
      target.fillStyle = '#071b11';
      target.beginPath();
      target.moveTo(154, 152);
      target.lineTo(352, 138);
      target.lineTo(445, 398);
      target.lineTo(132, 392);
      target.closePath();
      target.fill();
      drawPart('capeLeft', angles.capeRot * 0.68);
      drawPart('capeRight', angles.capeRot * 0.42);
    }

    // 2. Back Leg (two-segment thigh + shin pivoting at real hip & knee!)
    drawLimbChain('backThigh', 'backShin', angles.backThigh, angles.backShin);

    // 3. Upper Body Group (leans around hipMid!)
    target.save();
    target.translate(hipMidX, hipMidY);
    target.rotate(angles.bodyLean * dirMul);
    target.translate(-hipMidX, -hipMidY);

    // Back Arm (Iron Man rear fist / Doom raised casting claw!)
    drawLimbChain('backUpperArm', 'backForearm', angles.backUpper, angles.backFore);

    // Sculpted HD Torso core (tight-cropped!)
    target.drawImage(rig.torso.canvas, rig.torso.ox, rig.torso.oy);

    // Head pivoting cleanly at neck!
    drawPart('head', angles.headRot);

    // Living Arc Reactor flare anchored directly to Iron Man's chest pivot!
    if (isIron) {
      const pulse = 0.5 + 0.5 * Math.sin(s.time * 9);
      const { x: arX, y: arY } = spec.glowAnchor;
      const r = 34 + pulse * 14 + angles.energyBoost * 26;
      const glow = target.createRadialGradient(arX, arY, 2, arX, arY, r);
      glow.addColorStop(0, 'rgba(224,242,254,0.88)');
      glow.addColorStop(0.35, 'rgba(56,189,248,0.52)');
      glow.addColorStop(1, 'rgba(56,189,248,0)');
      target.fillStyle = glow;
      target.beginPath();
      target.arc(arX, arY, r, 0, Math.PI * 2);
      target.fill();
    } else if (isDoom && (angles.energyBoost > 0.1 || s.awakened || s.state === 'attack_startup')) {
      // Swirling emerald magic anchored to Doom's raised casting hand!
      const upDef = spec.parts.backUpperArm;
      const loDef = spec.parts.backForearm;
      if (upDef && loDef) {
        const [ux, uy] = upDef.pivot;
        const [lx, ly] = loDef.pivot;
        target.save();
        target.translate(ux, uy);
        target.rotate(angles.backUpper * dirMul);
        target.translate(-ux, -uy);
        target.translate(lx, ly);
        target.rotate(angles.backFore * dirMul);
        target.translate(-lx, -ly);
        const pulse = 0.5 + 0.5 * Math.sin(s.time * 12);
        const gr = 42 + pulse * 20;
        const g = target.createRadialGradient(spec.glowAnchor.x, spec.glowAnchor.y, 4, spec.glowAnchor.x, spec.glowAnchor.y, gr);
        g.addColorStop(0, 'rgba(220,252,231,0.95)');
        g.addColorStop(0.4, 'rgba(34,197,94,0.58)');
        g.addColorStop(1, 'rgba(34,197,94,0)');
        target.fillStyle = g;
        target.beginPath();
        target.arc(spec.glowAnchor.x, spec.glowAnchor.y, gr, 0, Math.PI * 2);
        target.fill();
        target.restore();
      }
    }

    target.restore(); // pop upper body lean

    // 4. Front Leg (two-segment thigh + shin swinging cleanly in front of torso/skirt!)
    drawLimbChain('frontThigh', 'frontShin', angles.frontThigh, angles.frontShin);

    // 5. Front Arm (moves with upper body lean so punches stay anchored solidly to shoulder!)
    target.save();
    target.translate(hipMidX, hipMidY);
    target.rotate(angles.bodyLean * dirMul);
    target.translate(-hipMidX, -hipMidY);
    drawLimbChain('frontUpperArm', 'frontForearm', angles.frontUpper, angles.frontFore);
    target.restore();

    // Subtle boot thruster flames when Iron Man jumps/flies!
    if (isIron && (s.isFlying || s.y > 0.12)) {
      const flicker = 0.75 + Math.sin(s.time * 36) * 0.25;
      for (const [fx, fy] of [[42, 448], [362, 446]]) {
        const tg = target.createRadialGradient(fx, fy + 16, 2, fx, fy + 26, 36 * flicker);
        tg.addColorStop(0, 'rgba(224,242,254,0.95)');
        tg.addColorStop(0.45, 'rgba(56,189,248,0.65)');
        tg.addColorStop(1, 'rgba(56,189,248,0)');
        target.fillStyle = tg;
        target.beginPath();
        target.ellipse(fx, fy + 26, 16, 38 * flicker, 0, 0, Math.PI * 2);
        target.fill();
      }
    }

    target.restore();
  };

  // Draw live articulated fighter onto main canvas
  if (s.skin !== 'classic' || s.hitFlash > 0.05) {
    // Render articulated silhouette onto reusable scratch buffer for seamless skin tint / white hit-flash!
    const pad = drawW * 0.45;
    const sw = Math.ceil(drawW + pad * 2);
    const sh = Math.ceil(drawH + pad * 1.4);
    const sc = ensureScratch(sw, sh);
    if (sc && scratchCanvas) {
      const ax = sw * 0.5;
      const ay = sh - pad * 0.35;
      sc.clearRect(0, 0, sw, sh);
      sc.globalCompositeOperation = 'source-over';
      drawRigLayers(sc, ax, ay);

      if (s.skin !== 'classic') {
        sc.globalCompositeOperation = 'source-atop';
        sc.fillStyle = s.skin === 'awakened' ? 'rgba(250,204,21,0.34)' : 'rgba(220,38,38,0.32)';
        sc.fillRect(0, 0, sw, sh);
      }
      if (s.hitFlash > 0.05) {
        sc.globalCompositeOperation = 'source-atop';
        sc.fillStyle = `rgba(255,255,255,${Math.min(0.82, s.hitFlash * 0.88).toFixed(2)})`;
        sc.fillRect(0, 0, sw, sh);
      }
      sc.globalCompositeOperation = 'source-over';
      ctx.drawImage(scratchCanvas, 0, 0, sw, sh, sx - ax, sy + footLift - ay, sw, sh);
    } else {
      drawRigLayers(ctx, sx, sy + footLift);
    }
  } else {
    drawRigLayers(ctx, sx, sy + footLift);
  }

  // 2. Kinetic Attack Smear Arc, Guard Energy Barrier, Restraints & Battle Damage Overlays
  ctx.save();
  ctx.translate(sx, sy);
  ctx.scale(s.facing, 1);

  if (angles.smearAlpha > 0.05) {
    const isKick = s.activeAttack === 'light_3' || s.activeAttack === 'air_kick' || s.activeAttack === 'heavy';
    const cy = isKick ? -drawH * 0.42 : -drawH * 0.62;
    const rad = drawH * (isKick ? 0.39 : 0.34);
    ctx.save();
    ctx.globalAlpha = angles.smearAlpha * 0.68;
    ctx.fillStyle = p.emissive;
    ctx.beginPath();
    ctx.arc(drawW * 0.14, cy, rad, -0.78, 0.56);
    ctx.arc(drawW * 0.09, cy, rad * 0.88, 0.54, -0.74, true);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = angles.smearAlpha * 0.88;
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(drawW * 0.14, cy, rad * 0.99, -0.52, 0.34);
    ctx.arc(drawW * 0.115, cy, rad * 0.93, 0.32, -0.50, true);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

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
