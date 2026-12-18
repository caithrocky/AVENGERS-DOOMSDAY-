import * as THREE from 'three';
import type { ArenaId } from '../types';
import {
  applyCavityAoToAlbedo,
  bakeRoughnessFromHeight,
  bakeSobelNormalMap,
} from './PBRBaker';

export interface ArenaTextureSet {
  floorMap: THREE.CanvasTexture;
  floorRoughnessMap: THREE.CanvasTexture;
  floorBumpMap: THREE.CanvasTexture;
  shadowSprite: THREE.CanvasTexture;
  glowSprite: THREE.CanvasTexture;
  dispose: () => void;
}

export interface ArmorDetailTextures {
  armorNormalMap: THREE.DataTexture;
  armorRoughnessMap: THREE.CanvasTexture;
  undersuitColorMap: THREE.CanvasTexture;
  undersuitNormalMap: THREE.DataTexture;
  clothNormalMap: THREE.DataTexture;
  leatherNormalMap: THREE.DataTexture;
  leatherRoughnessMap: THREE.CanvasTexture;
}

export interface CharacterSkinTextures {
  ironSuitMap: THREE.CanvasTexture;
  ironSuitNormal: THREE.DataTexture;
  ironSuitRough: THREE.CanvasTexture;
  ironFaceMap: THREE.CanvasTexture;
  ironFaceNormal: THREE.DataTexture;
  capScaleMap: THREE.CanvasTexture;
  capScaleNormal: THREE.DataTexture;
  capAbdomenMap: THREE.CanvasTexture;
  capFaceMap: THREE.CanvasTexture;
  capFaceNormal: THREE.DataTexture;
  thorChainmailMap: THREE.CanvasTexture;
  thorChainmailNormal: THREE.DataTexture;
  thorArmorMap: THREE.CanvasTexture;
  thorArmorNormal: THREE.DataTexture;
  thorFaceMap: THREE.CanvasTexture;
  thorFaceNormal: THREE.DataTexture;
  scarletCorsetMap: THREE.CanvasTexture;
  scarletCorsetNormal: THREE.DataTexture;
  wandaFaceMap: THREE.CanvasTexture;
  wandaFaceNormal: THREE.DataTexture;
  doomMaskMap: THREE.CanvasTexture;
  doomMaskNormal: THREE.DataTexture;
  doomArmorMap: THREE.CanvasTexture;
  doomArmorNormal: THREE.DataTexture;
  doomArmorRough: THREE.CanvasTexture;
  doomCloakMap: THREE.CanvasTexture;
  doomCloakNormal: THREE.DataTexture;
  spideySuitMap: THREE.CanvasTexture;
  spideySuitNormal: THREE.DataTexture;
  spideyFaceMap: THREE.CanvasTexture;
  spideyFaceNormal: THREE.DataTexture;
  pantherSuitMap: THREE.CanvasTexture;
  pantherSuitNormal: THREE.DataTexture;
  pantherFaceMap: THREE.CanvasTexture;
  hulkSkinMap: THREE.CanvasTexture;
  hulkSkinNormal: THREE.DataTexture;
  hulkFaceMap: THREE.CanvasTexture;
  strangeSuitMap: THREE.CanvasTexture;
  strangeFaceMap: THREE.CanvasTexture;
  marvelSuitMap: THREE.CanvasTexture;
  marvelFaceMap: THREE.CanvasTexture;
  widowSuitMap: THREE.CanvasTexture;
  widowFaceMap: THREE.CanvasTexture;
  visionSuitMap: THREE.CanvasTexture;
  visionFaceMap: THREE.CanvasTexture;
  wolverineSuitMap: THREE.CanvasTexture;
  wolverineFaceMap: THREE.CanvasTexture;
  deadpoolSuitMap: THREE.CanvasTexture;
  deadpoolFaceMap: THREE.CanvasTexture;
  starLordSuitMap: THREE.CanvasTexture;
  starLordMaskMap: THREE.CanvasTexture;
  thanosFaceMap: THREE.CanvasTexture;
  thanosArmorMap: THREE.CanvasTexture;
  thanosArmorNormal: THREE.DataTexture;
  lokiSuitMap: THREE.CanvasTexture;
  lokiFaceMap: THREE.CanvasTexture;
  magnetoSuitMap: THREE.CanvasTexture;
  magnetoFaceMap: THREE.CanvasTexture;
  venomSuitMap: THREE.CanvasTexture;
  venomSuitNormal: THREE.DataTexture;
  venomFaceMap: THREE.CanvasTexture;
  buckySuitMap: THREE.CanvasTexture;
  buckyFaceMap: THREE.CanvasTexture;
  humanSkinNormal: THREE.DataTexture;
}

let cachedArmorDetail: ArmorDetailTextures | null = null;
let cachedShieldTex: THREE.CanvasTexture | null = null;
let cachedCharSkins: CharacterSkinTextures | null = null;

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d', { willReadFrequently: true })!];
}

function makeLinearTex(canvas: HTMLCanvasElement, repeatX = 1, repeatY = 1): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  return tex;
}

function makeColorTex(canvas: HTMLCanvasElement, repeatX = 1, repeatY = 1): THREE.CanvasTexture {
  const tex = makeLinearTex(canvas, repeatX, repeatY);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function makeClampColorTex(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function makeClampLinearTex(canvas: HTMLCanvasElement): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}

function paintMicroScratches(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  count: number,
  seedOffset = 0,
): void {
  for (let i = 0; i < count; i++) {
    const s = i + seedOffset;
    const x = Math.abs((Math.sin(s * 17.31) * 43758.5453) % 1) * w;
    const y = Math.abs((Math.sin(s * 73.19) * 43758.5453) % 1) * h;
    const len = 8 + (s % 18);
    const ang = ((s % 12) - 6) * 0.08;
    ctx.strokeStyle = i % 3 === 0 ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.22)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    ctx.stroke();
  }
}

function paintSkinDetail(
  ctx: CanvasRenderingContext2D,
  hCtx: CanvasRenderingContext2D | null,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
): void {
  // Subtle warm subsurface flush across cheeks & nose bridge
  for (const offsetX of [-rx * 0.42, 0, rx * 0.42]) {
    const flush = ctx.createRadialGradient(cx + offsetX, cy + ry * 0.06, 4, cx + offsetX, cy + ry * 0.06, rx * 0.42);
    flush.addColorStop(0, 'rgba(176, 68, 52, 0.14)');
    flush.addColorStop(1, 'rgba(176, 68, 52, 0)');
    ctx.fillStyle = flush;
    ctx.beginPath();
    ctx.ellipse(cx + offsetX, cy + ry * 0.06, rx * 0.42, ry * 0.28, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fine organic skin pores, freckles & micro-variation
  for (let i = 0; i < 1650; i++) {
    const a = Math.abs((Math.sin(i * 19.13) * 43758.5453) % 1) * Math.PI * 2;
    const r = Math.sqrt(Math.abs((Math.sin(i * 43.71) * 43758.5453) % 1));
    const px = cx + Math.cos(a) * rx * r;
    const py = cy + Math.sin(a) * ry * r;
    ctx.fillStyle =
      i % 5 === 0
        ? 'rgba(98, 42, 28, 0.13)'
        : i % 2 === 0
          ? 'rgba(130, 68, 48, 0.11)'
          : 'rgba(255, 224, 200, 0.08)';
    ctx.fillRect(px, py, i % 4 === 0 ? 2.4 : 1.6, i % 4 === 0 ? 2.4 : 1.6);
    if (hCtx) {
      hCtx.fillStyle = i % 2 === 0 ? 'rgba(96,96,96,0.28)' : 'rgba(150,150,150,0.22)';
      hCtx.fillRect(px, py, 2, 2);
    }
  }
}

export function getArmorDetailTextures(): ArmorDetailTextures {
  if (cachedArmorDetail) return cachedArmorDetail;

  // 1. Brushed Anisotropic Alloy + Chamfered Bevel Plate Heightfield (512px)
  const [armorH, ab] = makeCanvas(512, 512);
  ab.fillStyle = '#929292';
  ab.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 512; y += 2) {
    const shade = 136 + Math.round(((Math.sin(y * 1.65) + 1) * 0.5) * 18);
    ab.fillStyle = `rgb(${shade},${shade},${shade})`;
    ab.fillRect(0, y, 512, 1);
  }
  ab.strokeStyle = '#242424';
  ab.lineWidth = 5;
  ab.strokeRect(18, 18, 476, 476);
  ab.beginPath();
  ab.moveTo(0, 256);
  ab.lineTo(512, 256);
  ab.moveTo(256, 0);
  ab.lineTo(256, 512);
  ab.moveTo(18, 128);
  ab.lineTo(138, 256);
  ab.moveTo(494, 128);
  ab.lineTo(374, 256);
  ab.stroke();
  ab.fillStyle = '#dcdcdc';
  for (const [rx, ry] of [
    [36, 36],
    [476, 36],
    [36, 476],
    [476, 476],
    [238, 36],
    [274, 36],
  ]) {
    ab.beginPath();
    ab.arc(rx, ry, 5, 0, Math.PI * 2);
    ab.fill();
  }
  paintMicroScratches(ab, 512, 512, 420, 11);

  // 2. Ballistic Carbon-Kevlar Weave Undersuit (color + height)
  const [suitC, sc] = makeCanvas(256, 256);
  const [suitH, sh] = makeCanvas(256, 256);
  sc.fillStyle = '#202632';
  sc.fillRect(0, 0, 256, 256);
  sh.fillStyle = '#5a5a5a';
  sh.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 8) {
    const offset = (y / 8) % 2 === 0 ? 0 : 4;
    for (let x = 0; x < 256; x += 8) {
      const px = (x + offset) % 256;
      sc.fillStyle = '#313a4b';
      sc.fillRect(px, y + 1, 5, 5);
      sh.fillStyle = '#b4b4b4';
      sh.fillRect(px, y + 1, 5, 5);
    }
  }
  // Ribbed tactical tech-suit seam lines
  sc.strokeStyle = '#11161f';
  sc.lineWidth = 3;
  sh.strokeStyle = '#2a2a2a';
  sh.lineWidth = 3;
  for (const sy of [64, 128, 192]) {
    sc.beginPath();
    sc.moveTo(0, sy);
    sc.lineTo(256, sy);
    sc.stroke();
    sh.beginPath();
    sh.moveTo(0, sy);
    sh.lineTo(256, sy);
    sh.stroke();
  }

  // 3. Heavy Woven Herringbone Cloak Heightfield (256px)
  const [clothH, ch] = makeCanvas(256, 256);
  ch.fillStyle = '#747474';
  ch.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 256; i += 4) {
    ch.fillStyle = i % 8 === 0 ? '#a4a4a4' : '#505050';
    ch.fillRect(0, i, 256, 2);
    ch.fillRect(i, 0, 2, 256);
  }
  // Vertical fabric drape folds
  for (let x = 0; x < 256; x += 32) {
    const g = ch.createLinearGradient(x, 0, x + 32, 0);
    g.addColorStop(0, 'rgba(0,0,0,0.22)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.22)');
    g.addColorStop(1, 'rgba(0,0,0,0.22)');
    ch.fillStyle = g;
    ch.fillRect(x, 0, 32, 256);
  }

  // 4. Grained Tactical Leather Heightfield (256px)
  const [leatherH, lh] = makeCanvas(256, 256);
  lh.fillStyle = '#7e7e7e';
  lh.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1400; i++) {
    const x = Math.abs((Math.sin(i * 41.7) * 43758.5453) % 1) * 256;
    const y = Math.abs((Math.sin(i * 17.3) * 43758.5453) % 1) * 256;
    lh.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.16)' : 'rgba(0,0,0,0.22)';
    lh.beginPath();
    lh.arc(x, y, 2.2, 0, Math.PI * 2);
    lh.fill();
  }
  lh.strokeStyle = '#363636';
  lh.lineWidth = 3;
  lh.strokeRect(10, 10, 236, 236);

  cachedArmorDetail = {
    armorNormalMap: bakeSobelNormalMap(armorH, 2.8, 2, 2),
    armorRoughnessMap: bakeRoughnessFromHeight(armorH, 0.18, 0.56, 2, 2),
    undersuitColorMap: makeColorTex(suitC, 5, 5),
    undersuitNormalMap: bakeSobelNormalMap(suitH, 2.4, 5, 5),
    clothNormalMap: bakeSobelNormalMap(clothH, 2.6, 4, 4),
    leatherNormalMap: bakeSobelNormalMap(leatherH, 2.4, 3, 3),
    leatherRoughnessMap: bakeRoughnessFromHeight(leatherH, 0.52, 0.85, 3, 3),
  };
  return cachedArmorDetail;
}

/**
 * 1024px PBR Character Skins with Sobel Tangent-Space Normal Maps, Cavity AO,
 * and Roughness Variation — calibrated for cinematic Shadow Fight Arena realism.
 */
export function getCharacterSkinTextures(): CharacterSkinTextures {
  if (cachedCharSkins) return cachedCharSkins;

  // Shared human skin micro-pore normal map
  const [skinH, skh] = makeCanvas(512, 512);
  skh.fillStyle = '#808080';
  skh.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 1600; i++) {
    const x = Math.abs((Math.sin(i * 11.7) * 43758.5453) % 1) * 512;
    const y = Math.abs((Math.sin(i * 53.3) * 43758.5453) % 1) * 512;
    skh.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.1)' : 'rgba(0,0,0,0.12)';
    skh.fillRect(x, y, 2, 2);
  }
  const humanSkinNormal = bakeSobelNormalMap(skinH, 1.4, 1, 1);

  // ---------------------------------------------------------------------------
  // 1. IRON MAN MARK LXXXV: Anodized Crimson Titanium + Champagne-Gold Nanotech
  // ---------------------------------------------------------------------------
  const [ironSuitC, isc] = makeCanvas(1024, 1024);
  const [ironSuitH, ibc] = makeCanvas(1024, 1024);
  const isGrad = isc.createLinearGradient(0, 0, 1024, 1024);
  isGrad.addColorStop(0, '#781219');
  isGrad.addColorStop(0.5, '#55090e');
  isGrad.addColorStop(1, '#6b0f16');
  isc.fillStyle = isGrad;
  isc.fillRect(0, 0, 1024, 1024);
  ibc.fillStyle = '#909090';
  ibc.fillRect(0, 0, 1024, 1024);

  // Chamfered nanotech hexagonal panel grid & armor segmentation
  isc.strokeStyle = 'rgba(18, 4, 6, 0.72)';
  isc.lineWidth = 3;
  ibc.strokeStyle = '#323232';
  ibc.lineWidth = 4;
  for (let y = 0; y < 1024; y += 56) {
    for (let x = 0; x < 1024; x += 64) {
      const ox = (y / 56) % 2 === 0 ? 0 : 32;
      for (const ctx of [isc, ibc]) {
        ctx.beginPath();
        ctx.moveTo(x + ox, y);
        ctx.lineTo(x + ox + 22, y + 14);
        ctx.lineTo(x + ox + 22, y + 42);
        ctx.lineTo(x + ox, y + 56);
        ctx.stroke();
      }
    }
  }
  // Machined Dark Titanium Rib Channels & Warm Champagne Gold Accent Piping
  isc.fillStyle = '#1e2430';
  isc.fillRect(0, 420, 140, 180);
  isc.fillRect(884, 420, 140, 180);
  ibc.fillStyle = '#484848';
  ibc.fillRect(0, 420, 140, 180);
  ibc.fillRect(884, 420, 140, 180);

  isc.strokeStyle = '#c49635';
  isc.lineWidth = 12;
  ibc.strokeStyle = '#e0e0e0';
  ibc.lineWidth = 12;
  for (const ctx of [isc, ibc]) {
    ctx.beginPath();
    ctx.moveTo(155, 0);
    ctx.lineTo(315, 480);
    ctx.lineTo(155, 1024);
    ctx.moveTo(869, 0);
    ctx.lineTo(709, 480);
    ctx.lineTo(869, 1024);
    ctx.stroke();
  }
  paintMicroScratches(isc, 1024, 1024, 520, 21);
  paintMicroScratches(ibc, 1024, 1024, 520, 21);
  applyCavityAoToAlbedo(ironSuitC, ironSuitH, 0.35);

  // Iron Man Faceplate (1024px)
  const [ironFaceC, ifc] = makeCanvas(1024, 1024);
  const [ironFaceH, ifbc] = makeCanvas(1024, 1024);
  ifc.fillStyle = '#6c0f15';
  ifc.fillRect(0, 0, 1024, 1024);
  ifbc.fillStyle = '#707070';
  ifbc.fillRect(0, 0, 1024, 1024);

  const goldGrad = ifc.createLinearGradient(300, 220, 720, 840);
  goldGrad.addColorStop(0, '#e5c15c');
  goldGrad.addColorStop(0.45, '#bf902e');
  goldGrad.addColorStop(1, '#7c5814');

  const drawIronPlate = (ctx: CanvasRenderingContext2D, fill: string | CanvasGradient) => {
    ctx.fillStyle = fill;
    ctx.beginPath();
    ctx.moveTo(318, 228);
    ctx.lineTo(442, 264);
    ctx.lineTo(512, 228);
    ctx.lineTo(582, 264);
    ctx.lineTo(706, 228);
    ctx.lineTo(736, 496);
    ctx.lineTo(670, 742);
    ctx.lineTo(582, 834);
    ctx.lineTo(442, 834);
    ctx.lineTo(354, 742);
    ctx.lineTo(288, 496);
    ctx.closePath();
    ctx.fill();
  };
  drawIronPlate(ifc, goldGrad);
  drawIronPlate(ifbc, '#d8d8d8');

  for (const ctx of [ifc, ifbc]) {
    ctx.strokeStyle = ctx === ifc ? '#2a0808' : '#242424';
    ctx.lineWidth = 9;
    ctx.beginPath();
    ctx.moveTo(318, 228);
    ctx.lineTo(442, 264);
    ctx.lineTo(512, 228);
    ctx.lineTo(582, 264);
    ctx.lineTo(706, 228);
    ctx.lineTo(736, 496);
    ctx.lineTo(670, 742);
    ctx.lineTo(582, 834);
    ctx.lineTo(442, 834);
    ctx.lineTo(354, 742);
    ctx.lineTo(288, 496);
    ctx.closePath();
    ctx.stroke();

    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(324, 526);
    ctx.lineTo(426, 628);
    ctx.lineTo(598, 628);
    ctx.lineTo(700, 526);
    ctx.moveTo(432, 738);
    ctx.lineTo(592, 738);
    ctx.moveTo(468, 252);
    ctx.lineTo(468, 422);
    ctx.moveTo(556, 252);
    ctx.lineTo(556, 422);
    ctx.stroke();
  }
  for (const side of [-1, 1]) {
    const ox = side === -1 ? 350 : 674;
    const ix = side === -1 ? 464 : 560;
    ifc.fillStyle = '#090d16';
    ifc.beginPath();
    ifc.moveTo(ox, 422);
    ifc.lineTo(ix, 456);
    ifc.lineTo(ix - side * 14, 492);
    ifc.lineTo(ox - side * 10, 464);
    ifc.closePath();
    ifc.fill();
    ifbc.fillStyle = '#202020';
    ifbc.beginPath();
    ifbc.moveTo(ox, 422);
    ifbc.lineTo(ix, 456);
    ifbc.lineTo(ix - side * 14, 492);
    ifbc.lineTo(ox - side * 10, 464);
    ifbc.closePath();
    ifbc.fill();
  }
  applyCavityAoToAlbedo(ironFaceC, ironFaceH, 0.34);

  // ---------------------------------------------------------------------------
  // 2. DOCTOR DOOM (Reference Art Match: Gunmetal Steel + Deep Emerald + Tarnished Gold)
  // ---------------------------------------------------------------------------
  const [doomMaskC, dc] = makeCanvas(1024, 1024);
  const [doomMaskH, dbc] = makeCanvas(1024, 1024);
  const steelG = dc.createLinearGradient(220, 140, 780, 860);
  steelG.addColorStop(0, '#c8d1dc');
  steelG.addColorStop(0.45, '#7e8a9a');
  steelG.addColorStop(1, '#333d4b');
  dc.fillStyle = steelG;
  dc.fillRect(0, 0, 1024, 1024);
  dbc.fillStyle = '#929292';
  dbc.fillRect(0, 0, 1024, 1024);

  // Horizontal brushed steel sheen & hammered metal micro-texture
  for (let y = 0; y < 1024; y += 3) {
    dc.fillStyle = y % 6 === 0 ? 'rgba(255,255,255,0.06)' : 'rgba(10,16,24,0.08)';
    dc.fillRect(0, y, 1024, 2);
    dbc.fillStyle = y % 6 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.08)';
    dbc.fillRect(0, y, 1024, 2);
  }
  // Brow plate seams, zygomatic cheek ridges & temple panels
  for (const ctx of [dc, dbc]) {
    ctx.strokeStyle = ctx === dc ? '#18202c' : '#262626';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(332, 386);
    ctx.lineTo(474, 444);
    ctx.lineTo(550, 444);
    ctx.lineTo(692, 386);
    ctx.moveTo(356, 560);
    ctx.lineTo(512, 622);
    ctx.lineTo(668, 560);
    ctx.moveTo(512, 230);
    ctx.lineTo(512, 444);
    ctx.stroke();
  }
  // Deep-set shadowed orbital sockets & narrow stern eye slits (zero white ovals!)
  for (const ex of [426, 598]) {
    const sockG = dc.createRadialGradient(ex, 466, 8, ex, 466, 58);
    sockG.addColorStop(0, '#020408');
    sockG.addColorStop(0.7, '#0b1019');
    sockG.addColorStop(1, 'rgba(30,41,59,0)');
    dc.fillStyle = sockG;
    dc.beginPath();
    dc.ellipse(ex, 466, 54, 30, ex < 512 ? 0.18 : -0.18, 0, Math.PI * 2);
    dc.fill();
    dbc.fillStyle = '#242424';
    dbc.beginPath();
    dbc.ellipse(ex, 466, 50, 26, ex < 512 ? 0.18 : -0.18, 0, Math.PI * 2);
    dbc.fill();

    // Realistic shadowy eye glint deep inside socket
    dc.fillStyle = '#94a3b8';
    dc.beginPath();
    dc.ellipse(ex, 468, 13, 4.5, ex < 512 ? 0.14 : -0.14, 0, Math.PI * 2);
    dc.fill();
  }
  // Tapered sculpted chin & vertical beveled respirator grille slots
  dc.fillStyle = '#0c121b';
  dc.beginPath();
  dc.moveTo(396, 660);
  dc.lineTo(628, 660);
  dc.lineTo(598, 818);
  dc.lineTo(426, 818);
  dc.closePath();
  dc.fill();
  dbc.fillStyle = '#222222';
  dbc.beginPath();
  dbc.moveTo(396, 660);
  dbc.lineTo(628, 660);
  dbc.lineTo(598, 818);
  dbc.lineTo(426, 818);
  dbc.closePath();
  dbc.fill();

  dc.fillStyle = '#9aa6b5';
  dbc.fillStyle = '#d4d4d4';
  for (let x = 414; x <= 602; x += 26) {
    dc.fillRect(x, 668, 11, 140);
    dbc.fillRect(x, 668, 11, 140);
  }
  // Machined steel rivets around jaw & temple rim
  for (const [rx, ry] of [
    [304, 336],
    [720, 336],
    [304, 528],
    [720, 528],
    [336, 744],
    [688, 744],
  ]) {
    dc.fillStyle = '#1e293b';
    dc.beginPath();
    dc.arc(rx, ry, 13, 0, Math.PI * 2);
    dc.fill();
    dc.fillStyle = '#cbd5e1';
    dc.beginPath();
    dc.arc(rx - 2, ry - 2, 7, 0, Math.PI * 2);
    dc.fill();
    dbc.fillStyle = '#efefef';
    dbc.beginPath();
    dbc.arc(rx, ry, 13, 0, Math.PI * 2);
    dbc.fill();
  }
  applyCavityAoToAlbedo(doomMaskC, doomMaskH, 0.36);

  // Doctor Doom Gunmetal Cuirass & Segmented Plate Armor (1024px + Normal + Roughness)
  const [doomArmorC, dac] = makeCanvas(1024, 1024);
  const [doomArmorH, dah] = makeCanvas(1024, 1024);
  const dSteel = dac.createLinearGradient(0, 0, 1024, 1024);
  dSteel.addColorStop(0, '#5a6675');
  dSteel.addColorStop(0.5, '#3b4451');
  dSteel.addColorStop(1, '#1f2630');
  dac.fillStyle = dSteel;
  dac.fillRect(0, 0, 1024, 1024);
  dah.fillStyle = '#909090';
  dah.fillRect(0, 0, 1024, 1024);

  // Deep forest-emerald layered surcoat chest center & antique-gold filigree
  dac.fillStyle = '#134226';
  dac.fillRect(300, 500, 424, 480);
  dah.fillStyle = '#727272';
  dah.fillRect(300, 500, 424, 480);

  for (const ctx of [dac, dah]) {
    ctx.strokeStyle = ctx === dac ? '#0d131c' : '#242424';
    ctx.lineWidth = 10;
    ctx.strokeRect(42, 42, 940, 940);
    ctx.strokeRect(130, 120, 764, 340);
    ctx.beginPath();
    ctx.moveTo(512, 120);
    ctx.lineTo(512, 460);
    ctx.moveTo(130, 290);
    ctx.lineTo(894, 290);
    ctx.stroke();
  }
  dac.strokeStyle = '#9e7824';
  dac.lineWidth = 8;
  dac.strokeRect(300, 500, 424, 480);
  dah.strokeStyle = '#dadada';
  dah.lineWidth = 8;
  dah.strokeRect(300, 500, 424, 480);
  paintMicroScratches(dac, 1024, 1024, 600, 5);
  paintMicroScratches(dah, 1024, 1024, 600, 5);
  applyCavityAoToAlbedo(doomArmorC, doomArmorH, 0.42);

  // Doctor Doom Weathered Forest-Emerald Cloak w/ Deep Draped Folds + Antique Gold Trim
  const [doomCloakC, dcc] = makeCanvas(1024, 1024);
  const [doomCloakH, dch] = makeCanvas(1024, 1024);
  const cloakG = dcc.createLinearGradient(0, 0, 0, 1024);
  cloakG.addColorStop(0, '#195430');
  cloakG.addColorStop(0.55, '#124024');
  cloakG.addColorStop(1, '#082213');
  dcc.fillStyle = cloakG;
  dcc.fillRect(0, 0, 1024, 1024);
  dch.fillStyle = '#808080';
  dch.fillRect(0, 0, 1024, 1024);

  for (let x = 0; x < 1024; x += 64) {
    const foldG = dcc.createLinearGradient(x, 0, x + 64, 0);
    foldG.addColorStop(0, 'rgba(3, 14, 8, 0.48)');
    foldG.addColorStop(0.45, 'rgba(42, 118, 70, 0.16)');
    foldG.addColorStop(1, 'rgba(3, 14, 8, 0.48)');
    dcc.fillStyle = foldG;
    dcc.fillRect(x, 0, 64, 1024);

    const hFold = dch.createLinearGradient(x, 0, x + 64, 0);
    hFold.addColorStop(0, 'rgba(0,0,0,0.34)');
    hFold.addColorStop(0.5, 'rgba(255,255,255,0.32)');
    hFold.addColorStop(1, 'rgba(0,0,0,0.34)');
    dch.fillStyle = hFold;
    dch.fillRect(x, 0, 64, 1024);
  }
  // Fine herringbone wool grain
  for (let y = 0; y < 1024; y += 6) {
    dch.fillStyle = y % 12 === 0 ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.08)';
    dch.fillRect(0, y, 1024, 3);
  }
  dcc.strokeStyle = '#9a7424';
  dcc.lineWidth = 18;
  dcc.strokeRect(22, 22, 980, 980);
  dch.strokeStyle = '#d4d4d4';
  dch.lineWidth = 18;
  dch.strokeRect(22, 22, 980, 980);
  applyCavityAoToAlbedo(doomCloakC, doomCloakH, 0.32);

  // ---------------------------------------------------------------------------
  // 3. CAPTAIN AMERICA: Embossed Tactical Scale-Mail + Weathered Stripes + Cowl
  // ---------------------------------------------------------------------------
  const [capScaleC, cs] = makeCanvas(1024, 1024);
  const [capBumpC, cb] = makeCanvas(1024, 1024);
  cs.fillStyle = '#11223b';
  cs.fillRect(0, 0, 1024, 1024);
  cb.fillStyle = '#404040';
  cb.fillRect(0, 0, 1024, 1024);
  const scaleW = 76;
  const scaleH = 64;
  for (let row = -1; row < 24; row++) {
    const offsetX = row % 2 === 0 ? 0 : scaleW / 2;
    for (let col = -1; col < 16; col++) {
      const cx = col * scaleW + offsetX;
      const cy = row * (scaleH * 0.72);
      const sg = cs.createLinearGradient(cx, cy - 26, cx, cy + 32);
      sg.addColorStop(0, '#2c528c');
      sg.addColorStop(0.55, '#19335c');
      sg.addColorStop(1, '#0c182c');
      cs.beginPath();
      cs.arc(cx, cy, scaleW * 0.52, 0, Math.PI, false);
      cs.lineTo(cx - scaleW * 0.52, cy - scaleH * 0.45);
      cs.lineTo(cx + scaleW * 0.52, cy - scaleH * 0.45);
      cs.closePath();
      cs.fillStyle = sg;
      cs.fill();
      cs.strokeStyle = 'rgba(4, 10, 22, 0.94)';
      cs.lineWidth = 4;
      cs.stroke();

      cb.beginPath();
      cb.arc(cx, cy, scaleW * 0.5, 0, Math.PI, false);
      cb.lineTo(cx - scaleW * 0.5, cy - scaleH * 0.44);
      cb.lineTo(cx + scaleW * 0.5, cy - scaleH * 0.44);
      cb.closePath();
      cb.fillStyle = '#dcdcdc';
      cb.fill();
      cb.strokeStyle = '#181818';
      cb.lineWidth = 4.5;
      cb.stroke();
    }
  }
  applyCavityAoToAlbedo(capScaleC, capBumpC, 0.35);

  const [absC, ac] = makeCanvas(1024, 512);
  ac.fillStyle = '#12223b';
  ac.fillRect(0, 0, 1024, 512);
  const stripes = ['#7f1d1d', '#cbd5e1', '#7f1d1d', '#cbd5e1', '#7f1d1d'];
  const sw = 92;
  const startX = (1024 - stripes.length * sw) / 2;
  stripes.forEach((col, i) => {
    ac.fillStyle = col;
    ac.fillRect(startX + i * sw + 5, 28, sw - 10, 456);
    ac.fillStyle = 'rgba(0,0,0,0.34)';
    ac.fillRect(startX + i * sw + 5, 168, sw - 10, 16);
    ac.fillRect(startX + i * sw + 5, 316, sw - 10, 16);
    ac.strokeStyle = 'rgba(0,0,0,0.55)';
    ac.lineWidth = 4;
    ac.strokeRect(startX + i * sw + 5, 28, sw - 10, 456);
  });

  const [capFaceC, cfc] = makeCanvas(1024, 1024);
  const [capFaceH, cfbc] = makeCanvas(1024, 1024);
  cfc.fillStyle = '#152b4a';
  cfc.fillRect(0, 0, 1024, 1024);
  cfbc.fillStyle = '#848484';
  cfbc.fillRect(0, 0, 1024, 1024);
  cfc.strokeStyle = 'rgba(8, 16, 30, 0.65)';
  cfc.lineWidth = 5;
  cfc.beginPath();
  cfc.moveTo(320, 210);
  cfc.lineTo(512, 160);
  cfc.lineTo(704, 210);
  cfc.moveTo(352, 412);
  cfc.lineTo(512, 392);
  cfc.lineTo(672, 412);
  cfc.stroke();

  // Tactical helmet 'A'
  cfc.fillStyle = '#e2e8f0';
  cfc.font = 'bold 142px sans-serif';
  cfc.textAlign = 'center';
  cfc.fillText('A', 512, 344);
  cfbc.fillStyle = '#d4d4d4';
  cfbc.font = 'bold 142px sans-serif';
  cfbc.textAlign = 'center';
  cfbc.fillText('A', 512, 344);

  // Lower skin face cutout
  const capSkin = cfc.createRadialGradient(512, 690, 24, 512, 690, 215);
  capSkin.addColorStop(0, '#efc0a0');
  capSkin.addColorStop(0.65, '#dca382');
  capSkin.addColorStop(1, '#b0785a');
  cfc.fillStyle = capSkin;
  cfc.beginPath();
  cfc.moveTo(336, 560);
  cfc.quadraticCurveTo(512, 536, 688, 560);
  cfc.lineTo(648, 796);
  cfc.quadraticCurveTo(512, 868, 376, 796);
  cfc.closePath();
  cfc.fill();
  paintSkinDetail(cfc, cfbc, 512, 680, 140, 110);

  // Helmet strap & brow rim
  cfc.fillStyle = '#0d1b30';
  cfc.fillRect(318, 540, 44, 240);
  cfc.fillRect(662, 540, 44, 240);
  cfbc.fillStyle = '#b4b4b4';
  cfbc.fillRect(318, 540, 44, 240);
  cfbc.fillRect(662, 540, 44, 240);

  // Eyes & mouth
  for (const ex of [428, 596]) {
    cfc.fillStyle = 'rgba(20, 28, 42, 0.72)';
    cfc.beginPath();
    cfc.ellipse(ex, 474, 48, 28, 0, 0, Math.PI * 2);
    cfc.fill();
    cfc.fillStyle = '#f8fafc';
    cfc.beginPath();
    cfc.ellipse(ex, 474, 28, 13, 0, 0, Math.PI * 2);
    cfc.fill();
    cfc.fillStyle = '#2563eb';
    cfc.beginPath();
    cfc.arc(ex, 474, 11, 0, Math.PI * 2);
    cfc.fill();
    cfc.fillStyle = '#090d16';
    cfc.beginPath();
    cfc.arc(ex, 474, 5, 0, Math.PI * 2);
    cfc.fill();
    cfc.fillStyle = '#ffffff';
    cfc.beginPath();
    cfc.arc(ex - 3, 471, 2.5, 0, Math.PI * 2);
    cfc.fill();
  }
  cfc.fillStyle = '#995848';
  cfc.beginPath();
  cfc.ellipse(512, 704, 42, 11, 0, 0, Math.PI * 2);
  cfc.fill();
  cfc.strokeStyle = '#5c2a1e';
  cfc.lineWidth = 4;
  cfc.beginPath();
  cfc.moveTo(470, 704);
  cfc.quadraticCurveTo(512, 712, 554, 704);
  cfc.stroke();
  applyCavityAoToAlbedo(capFaceC, capFaceH, 0.3);

  // ---------------------------------------------------------------------------
  // 4. THOR: Uru Chainmail + Dark Asgardian Plate + Bearded Face
  // ---------------------------------------------------------------------------
  const [thorMailC, tm] = makeCanvas(512, 512);
  const [thorMailH, tmb] = makeCanvas(512, 512);
  tm.fillStyle = '#1b2432';
  tm.fillRect(0, 0, 512, 512);
  tmb.fillStyle = '#2e2e2e';
  tmb.fillRect(0, 0, 512, 512);
  for (let y = 0; y < 512; y += 20) {
    const ox = (y / 20) % 2 === 0 ? 0 : 11;
    for (let x = 0; x < 512; x += 22) {
      tm.strokeStyle = '#94a3b8';
      tm.lineWidth = 3.5;
      tm.beginPath();
      tm.arc((x + ox) % 512, y, 9, 0, Math.PI * 2);
      tm.stroke();

      tmb.strokeStyle = '#e4e4e4';
      tmb.lineWidth = 4;
      tmb.beginPath();
      tmb.arc((x + ox) % 512, y, 9, 0, Math.PI * 2);
      tmb.stroke();
    }
  }
  applyCavityAoToAlbedo(thorMailC, thorMailH, 0.45);

  const [thorArmorC, tac] = makeCanvas(1024, 1024);
  const [thorArmorH, tah] = makeCanvas(1024, 1024);
  const thorPlateG = tac.createLinearGradient(0, 0, 0, 1024);
  thorPlateG.addColorStop(0, '#2a3444');
  thorPlateG.addColorStop(0.5, '#1a222e');
  thorPlateG.addColorStop(1, '#10151e');
  tac.fillStyle = thorPlateG;
  tac.fillRect(0, 0, 1024, 1024);
  tah.fillStyle = '#888888';
  tah.fillRect(0, 0, 1024, 1024);
  for (const ctx of [tac, tah]) {
    ctx.strokeStyle = ctx === tac ? '#526074' : '#d2d2d2';
    ctx.lineWidth = 7;
    ctx.strokeRect(48, 48, 928, 928);
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.moveTo(180 + i * 130, 80);
      ctx.lineTo(155 + i * 130, 480);
      ctx.lineTo(205 + i * 130, 940);
      ctx.stroke();
    }
  }
  paintMicroScratches(tac, 1024, 1024, 480, 9);
  paintMicroScratches(tah, 1024, 1024, 480, 9);
  applyCavityAoToAlbedo(thorArmorC, thorArmorH, 0.35);

  const [thorFaceC, tfc] = makeCanvas(1024, 1024);
  const [thorFaceH, tfbc] = makeCanvas(1024, 1024);
  tfc.fillStyle = '#b9883e';
  tfc.fillRect(0, 0, 1024, 1024);
  tfbc.fillStyle = '#7c7c7c';
  tfbc.fillRect(0, 0, 1024, 1024);

  const thorSkin = tfc.createRadialGradient(512, 500, 40, 512, 500, 300);
  thorSkin.addColorStop(0, '#f2c3a2');
  thorSkin.addColorStop(0.68, '#dfaa88');
  thorSkin.addColorStop(1, '#bd8260');
  tfc.fillStyle = thorSkin;
  tfc.beginPath();
  tfc.ellipse(512, 515, 215, 275, 0, 0, Math.PI * 2);
  tfc.fill();
  paintSkinDetail(tfc, tfbc, 512, 480, 175, 190);

  tfc.strokeStyle = 'rgba(130, 62, 52, 0.5)';
  tfc.lineWidth = 6;
  tfc.beginPath();
  tfc.moveTo(415, 392);
  tfc.lineTo(445, 515);
  tfc.stroke();

  const beardG = tfc.createLinearGradient(512, 560, 512, 880);
  beardG.addColorStop(0, '#b78637');
  beardG.addColorStop(1, '#7c5318');
  tfc.fillStyle = beardG;
  tfc.beginPath();
  tfc.moveTo(316, 568);
  tfc.quadraticCurveTo(512, 656, 708, 568);
  tfc.lineTo(680, 792);
  tfc.quadraticCurveTo(512, 895, 344, 792);
  tfc.closePath();
  tfc.fill();

  tfc.strokeStyle = '#efd08a';
  tfc.lineWidth = 4;
  tfbc.strokeStyle = '#d4d4d4';
  tfbc.lineWidth = 4;
  for (let bx = 342; bx <= 682; bx += 12) {
    tfc.beginPath();
    tfc.moveTo(bx, 620);
    tfc.lineTo(bx + (512 - bx) * 0.18, 835);
    tfc.stroke();
    tfbc.beginPath();
    tfbc.moveTo(bx, 620);
    tfbc.lineTo(bx + (512 - bx) * 0.18, 835);
    tfbc.stroke();
  }
  tfc.fillStyle = '#8e4d3a';
  tfc.beginPath();
  tfc.ellipse(512, 692, 44, 11, 0, 0, Math.PI * 2);
  tfc.fill();
  tfc.strokeStyle = '#4a2318';
  tfc.lineWidth = 4;
  tfc.beginPath();
  tfc.moveTo(470, 692);
  tfc.quadraticCurveTo(512, 698, 554, 692);
  tfc.stroke();

  tfc.strokeStyle = '#855a1c';
  tfc.lineWidth = 14;
  tfc.lineCap = 'round';
  tfc.beginPath();
  tfc.moveTo(392, 424);
  tfc.quadraticCurveTo(438, 412, 476, 428);
  tfc.moveTo(632, 424);
  tfc.quadraticCurveTo(586, 412, 548, 428);
  tfc.stroke();
  for (const ex of [436, 588]) {
    tfc.fillStyle = 'rgba(70, 35, 22, 0.35)';
    tfc.beginPath();
    tfc.ellipse(ex, 466, 36, 22, 0, 0, Math.PI * 2);
    tfc.fill();
    tfc.fillStyle = '#f8fafc';
    tfc.beginPath();
    tfc.ellipse(ex, 466, 26, 13, 0, 0, Math.PI * 2);
    tfc.fill();
    tfc.fillStyle = '#0284c7';
    tfc.beginPath();
    tfc.arc(ex, 466, 11, 0, Math.PI * 2);
    tfc.fill();
    tfc.fillStyle = '#090d16';
    tfc.beginPath();
    tfc.arc(ex, 466, 4.5, 0, Math.PI * 2);
    tfc.fill();
    tfc.fillStyle = '#ffffff';
    tfc.beginPath();
    tfc.arc(ex - 3, 463, 2, 0, Math.PI * 2);
    tfc.fill();
  }
  applyCavityAoToAlbedo(thorFaceC, thorFaceH, 0.25);

  // ---------------------------------------------------------------------------
  // 5. SCARLET WITCH CORSET + FACE
  // ---------------------------------------------------------------------------
  const [swC, swc] = makeCanvas(1024, 1024);
  const [swH, swbc] = makeCanvas(1024, 1024);
  const swGrad = swc.createLinearGradient(0, 0, 0, 1024);
  swGrad.addColorStop(0, '#88181f');
  swGrad.addColorStop(0.5, '#6b1118');
  swGrad.addColorStop(1, '#33060f');
  swc.fillStyle = swGrad;
  swc.fillRect(0, 0, 1024, 1024);
  swbc.fillStyle = '#747474';
  swbc.fillRect(0, 0, 1024, 1024);

  for (const ctx of [swc, swbc]) {
    ctx.strokeStyle = ctx === swc ? '#1e0409' : '#2c2c2c';
    ctx.lineWidth = 14;
    for (let i = 0; i < 8; i++) {
      const x = 88 + i * 120;
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(512 + (x - 512) * 0.72, 1024);
      ctx.stroke();
    }
    ctx.strokeStyle = ctx === swc ? '#dc2626' : '#dadada';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(112, 128);
    ctx.lineTo(512, 448);
    ctx.lineTo(912, 128);
    ctx.moveTo(112, 420);
    ctx.lineTo(512, 740);
    ctx.lineTo(912, 420);
    ctx.stroke();
  }
  applyCavityAoToAlbedo(swC, swH, 0.35);

  const [wandaFaceC, wfc] = makeCanvas(1024, 1024);
  const [wandaFaceH, wfh] = makeCanvas(1024, 1024);
  wfc.fillStyle = '#6e2316';
  wfc.fillRect(0, 0, 1024, 1024);
  wfh.fillStyle = '#808080';
  wfh.fillRect(0, 0, 1024, 1024);
  const wSkin = wfc.createRadialGradient(512, 520, 36, 512, 520, 260);
  wSkin.addColorStop(0, '#f8d2ba');
  wSkin.addColorStop(0.7, '#e5b093');
  wSkin.addColorStop(1, '#c6896d');
  wfc.fillStyle = wSkin;
  wfc.beginPath();
  wfc.ellipse(512, 530, 192, 256, 0, 0, Math.PI * 2);
  wfc.fill();
  paintSkinDetail(wfc, wfh, 512, 510, 150, 175);

  wfc.strokeStyle = '#5c1d12';
  wfc.lineWidth = 10;
  wfc.beginPath();
  wfc.moveTo(394, 434);
  wfc.quadraticCurveTo(438, 412, 476, 430);
  wfc.moveTo(630, 434);
  wfc.quadraticCurveTo(586, 412, 548, 430);
  wfc.stroke();
  for (const ex of [442, 582]) {
    wfc.fillStyle = 'rgba(127, 29, 29, 0.58)';
    wfc.beginPath();
    wfc.ellipse(ex, 476, 44, 24, 0, 0, Math.PI * 2);
    wfc.fill();
    wfc.fillStyle = '#fff1f2';
    wfc.beginPath();
    wfc.ellipse(ex, 476, 28, 14, 0, 0, Math.PI * 2);
    wfc.fill();
    wfc.fillStyle = '#e11d48';
    wfc.beginPath();
    wfc.arc(ex, 476, 12, 0, Math.PI * 2);
    wfc.fill();
    wfc.fillStyle = '#090d16';
    wfc.beginPath();
    wfc.arc(ex, 476, 5, 0, Math.PI * 2);
    wfc.fill();
  }
  wfc.fillStyle = '#9f1239';
  wfc.beginPath();
  wfc.ellipse(512, 686, 44, 14, 0, 0, Math.PI * 2);
  wfc.fill();

  // ---------------------------------------------------------------------------
  // 6. GENERIC HERO FACE HELPER (Anatomical Shading + Eyelids + Hair)
  // ---------------------------------------------------------------------------
  const makeHeroFace = (opts: {
    baseHex: string;
    skinLight: string;
    skinMid: string;
    skinDark: string;
    irisHex: string;
    browsHex: string;
    goatee?: boolean;
    helmet?: 'magneto' | 'loki' | 'mask_lower';
    mindStone?: boolean;
    lipsHex?: string;
  }) => {
    const [c, x] = makeCanvas(512, 512);
    x.fillStyle = opts.baseHex;
    x.fillRect(0, 0, 512, 512);

    const g = x.createRadialGradient(256, 260, 18, 256, 260, 148);
    g.addColorStop(0, opts.skinLight);
    g.addColorStop(0.68, opts.skinMid);
    g.addColorStop(1, opts.skinDark);
    x.fillStyle = g;
    x.beginPath();
    x.ellipse(256, 262, 102, 134, 0, 0, Math.PI * 2);
    x.fill();
    paintSkinDetail(x, null, 256, 260, 82, 95);

    if (opts.helmet === 'magneto') {
      x.fillStyle = '#7f1d1d';
      x.beginPath();
      x.moveTo(132, 95);
      x.lineTo(380, 95);
      x.lineTo(392, 232);
      x.lineTo(352, 224);
      x.lineTo(334, 345);
      x.lineTo(306, 360);
      x.lineTo(318, 225);
      x.lineTo(256, 248);
      x.lineTo(194, 225);
      x.lineTo(206, 360);
      x.lineTo(178, 345);
      x.lineTo(160, 224);
      x.lineTo(120, 232);
      x.closePath();
      x.fill();
      x.strokeStyle = '#6b21a8';
      x.lineWidth = 8;
      x.stroke();
    } else if (opts.helmet === 'loki') {
      x.fillStyle = '#b48a28';
      x.fillRect(142, 128, 228, 66);
      x.strokeStyle = '#e5c15c';
      x.lineWidth = 4;
      x.strokeRect(142, 128, 228, 66);
    }

    const nbG = x.createLinearGradient(256, 206, 256, 304);
    nbG.addColorStop(0, 'rgba(255, 232, 214, 0.24)');
    nbG.addColorStop(0.85, 'rgba(255, 224, 200, 0.12)');
    nbG.addColorStop(1, 'rgba(95, 45, 32, 0.28)');
    x.fillStyle = nbG;
    x.beginPath();
    x.ellipse(256, 254, 10, 44, 0, 0, Math.PI * 2);
    x.fill();

    for (const cx of [196, 316]) {
      const chG = x.createRadialGradient(cx, 284, 4, cx, 284, 30);
      chG.addColorStop(0, 'rgba(80, 38, 26, 0.24)');
      chG.addColorStop(1, 'rgba(80, 38, 26, 0)');
      x.fillStyle = chG;
      x.beginPath();
      x.ellipse(cx, 284, 28, 22, 0, 0, Math.PI * 2);
      x.fill();
    }

    // Jawline stubble shadow & nasolabial crease lines for lifelike adult realism
    if (!opts.helmet || opts.helmet === 'loki' || opts.helmet === 'magneto') {
      const stubbleG = x.createLinearGradient(256, 286, 256, 398);
      stubbleG.addColorStop(0, 'rgba(32, 24, 22, 0)');
      stubbleG.addColorStop(0.55, 'rgba(32, 24, 22, 0.14)');
      stubbleG.addColorStop(1, 'rgba(24, 18, 16, 0.28)');
      x.fillStyle = stubbleG;
      x.beginPath();
      x.moveTo(176, 286);
      x.lineTo(336, 286);
      x.lineTo(318, 384);
      x.quadraticCurveTo(256, 412, 194, 384);
      x.closePath();
      x.fill();
    }

    x.strokeStyle = 'rgba(85, 38, 28, 0.26)';
    x.lineWidth = 2.4;
    x.beginPath();
    x.moveTo(234, 282);
    x.quadraticCurveTo(222, 312, 226, 338);
    x.moveTo(278, 282);
    x.quadraticCurveTo(290, 312, 286, 338);
    x.stroke();

    x.strokeStyle = opts.browsHex;
    x.lineWidth = 6.5;
    x.lineCap = 'round';
    x.beginPath();
    x.moveTo(192, 214);
    x.quadraticCurveTo(214, 208, 234, 220);
    x.moveTo(320, 214);
    x.quadraticCurveTo(298, 208, 278, 220);
    x.stroke();

    for (const ex of [216, 296]) {
      const sock = x.createRadialGradient(ex, 236, 4, ex, 236, 24);
      sock.addColorStop(0, 'rgba(46, 22, 16, 0.44)');
      sock.addColorStop(1, 'rgba(46, 22, 16, 0)');
      x.fillStyle = sock;
      x.beginPath();
      x.ellipse(ex, 236, 24, 14, 0, 0, Math.PI * 2);
      x.fill();

      // Natural warm sclera instead of stark pure-white sticker eyes
      x.fillStyle = '#edeae6';
      x.beginPath();
      x.ellipse(ex, 236, 15.5, 6.8, 0, 0, Math.PI * 2);
      x.fill();
      x.fillStyle = opts.irisHex;
      x.beginPath();
      x.arc(ex, 236, 5.8, 0, Math.PI * 2);
      x.fill();
      // Subtle limbal iris ring
      x.strokeStyle = 'rgba(10, 14, 22, 0.65)';
      x.lineWidth = 1.6;
      x.stroke();
      x.fillStyle = '#070a12';
      x.beginPath();
      x.arc(ex, 236, 2.7, 0, Math.PI * 2);
      x.fill();
      x.fillStyle = '#ffffff';
      x.beginPath();
      x.arc(ex - 1.8, 234, 1.3, 0, Math.PI * 2);
      x.fill();
      // Upper lash crease shadow
      x.strokeStyle = 'rgba(30, 14, 10, 0.72)';
      x.lineWidth = 2.6;
      x.beginPath();
      x.moveTo(ex - 16, 234);
      x.quadraticCurveTo(ex, 227, ex + 16, 234);
      x.stroke();
    }

    if (opts.mindStone) {
      x.fillStyle = '#eab308';
      x.beginPath();
      x.moveTo(256, 172);
      x.lineTo(268, 192);
      x.lineTo(256, 212);
      x.lineTo(244, 192);
      x.closePath();
      x.fill();
    }

    if (opts.helmet === 'mask_lower') {
      x.fillStyle = '#1b2029';
      x.beginPath();
      x.moveTo(156, 274);
      x.quadraticCurveTo(256, 254, 356, 274);
      x.lineTo(334, 392);
      x.quadraticCurveTo(256, 424, 178, 392);
      x.closePath();
      x.fill();
      x.strokeStyle = '#475569';
      x.lineWidth = 4;
      x.stroke();
      x.fillStyle = 'rgba(15, 23, 42, 0.65)';
      x.beginPath();
      x.ellipse(216, 236, 26, 14, 0, 0, Math.PI * 2);
      x.ellipse(296, 236, 26, 14, 0, 0, Math.PI * 2);
      x.fill();
    } else {
      x.fillStyle = opts.lipsHex ?? '#8b4d3b';
      x.beginPath();
      x.ellipse(256, 336, 21, 5.8, 0, 0, Math.PI * 2);
      x.fill();
      x.strokeStyle = 'rgba(48, 18, 14, 0.6)';
      x.lineWidth = 2;
      x.beginPath();
      x.moveTo(234, 336);
      x.quadraticCurveTo(256, 339, 278, 336);
      x.stroke();
      if (opts.goatee) {
        x.fillStyle = '#1e293b';
        x.beginPath();
        x.moveTo(222, 316);
        x.quadraticCurveTo(256, 326, 290, 316);
        x.lineTo(276, 384);
        x.quadraticCurveTo(256, 404, 236, 384);
        x.closePath();
        x.fill();
      }
    }
    return makeClampColorTex(c);
  };

  // ---------------------------------------------------------------------------
  // 7. SPIDER-MAN (Raised Black Webbing + Normal Map + Armored Iron-Spider Gold)
  // ---------------------------------------------------------------------------
  const [spideySuitC, sps] = makeCanvas(512, 512);
  const [spideySuitH, sph] = makeCanvas(512, 512);
  sps.fillStyle = '#9b1518';
  sps.fillRect(0, 0, 512, 512);
  sph.fillStyle = '#727272';
  sph.fillRect(0, 0, 512, 512);
  for (const ctx of [sps, sph]) {
    ctx.strokeStyle = ctx === sps ? '#121822' : '#d8d8d8';
    ctx.lineWidth = 4;
    for (let i = 0; i <= 512; i += 44) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, 512);
      ctx.moveTo(0, i);
      ctx.lineTo(512, i);
      ctx.stroke();
    }
  }
  // Golden Iron-Spider chest emblem
  sps.strokeStyle = '#c89b3c';
  sps.lineWidth = 12;
  sph.strokeStyle = '#f0f0f0';
  sph.lineWidth = 12;
  for (const ctx of [sps, sph]) {
    ctx.beginPath();
    ctx.moveTo(86, 42);
    ctx.lineTo(256, 212);
    ctx.lineTo(426, 42);
    ctx.moveTo(256, 178);
    ctx.lineTo(256, 386);
    ctx.stroke();
  }
  applyCavityAoToAlbedo(spideySuitC, spideySuitH, 0.25);

  const [spideyFaceC, spf] = makeCanvas(512, 512);
  const [spideyFaceH, spfh] = makeCanvas(512, 512);
  spf.fillStyle = '#9b1518';
  spf.fillRect(0, 0, 512, 512);
  spfh.fillStyle = '#747474';
  spfh.fillRect(0, 0, 512, 512);
  for (const ctx of [spf, spfh]) {
    ctx.strokeStyle = ctx === spf ? '#111827' : '#d4d4d4';
    ctx.lineWidth = 3.5;
    for (let r = 40; r < 340; r += 44) {
      ctx.beginPath();
      ctx.arc(256, 260, r, 0, Math.PI * 2);
      ctx.stroke();
    }
    for (let a = 0; a < Math.PI * 2; a += Math.PI / 6) {
      ctx.beginPath();
      ctx.moveTo(256, 260);
      ctx.lineTo(256 + Math.cos(a) * 300, 260 + Math.sin(a) * 300);
      ctx.stroke();
    }
  }
  for (const side of [-1, 1]) {
    spf.fillStyle = '#090d16';
    spf.beginPath();
    spf.moveTo(256 + side * 24, 250);
    spf.lineTo(256 + side * 88, 200);
    spf.lineTo(256 + side * 74, 266);
    spf.closePath();
    spf.fill();
    spf.fillStyle = '#f8fafc';
    spf.beginPath();
    spf.moveTo(256 + side * 32, 246);
    spf.lineTo(256 + side * 78, 212);
    spf.lineTo(256 + side * 66, 258);
    spf.closePath();
    spf.fill();
  }

  // ---------------------------------------------------------------------------
  // 8. BLACK PANTHER (Lifted Graphite-Steel Vibranium Weave + Silver Panelling)
  // ---------------------------------------------------------------------------
  const [pantherSuitC, bps] = makeCanvas(512, 512);
  const [pantherSuitH, bph] = makeCanvas(512, 512);
  bps.fillStyle = '#242c3b';
  bps.fillRect(0, 0, 512, 512);
  bph.fillStyle = '#707070';
  bph.fillRect(0, 0, 512, 512);
  // Crisp Wakandan chevron weave + violet kinetic seam lines
  for (let y = 24; y < 512; y += 54) {
    bps.strokeStyle = y % 108 === 24 ? '#7e22ce' : '#3b475d';
    bps.lineWidth = y % 108 === 24 ? 5 : 3;
    bps.beginPath();
    bps.moveTo(32, y);
    bps.lineTo(256, y + 36);
    bps.lineTo(480, y);
    bps.stroke();

    bph.strokeStyle = '#d4d4d4';
    bph.lineWidth = 4;
    bph.beginPath();
    bph.moveTo(32, y);
    bph.lineTo(256, y + 36);
    bph.lineTo(480, y);
    bph.stroke();
  }
  applyCavityAoToAlbedo(pantherSuitC, pantherSuitH, 0.32);

  const [pantherFaceC, bpf] = makeCanvas(512, 512);
  bpf.fillStyle = '#242c3b';
  bpf.fillRect(0, 0, 512, 512);
  bpf.strokeStyle = '#94a3b8';
  bpf.lineWidth = 5;
  bpf.beginPath();
  bpf.moveTo(200, 140);
  bpf.lineTo(256, 210);
  bpf.lineTo(312, 140);
  bpf.moveTo(190, 290);
  bpf.lineTo(256, 330);
  bpf.lineTo(322, 290);
  bpf.stroke();
  for (const side of [-1, 1]) {
    bpf.fillStyle = '#e2e8f0';
    bpf.beginPath();
    bpf.moveTo(256 + side * 26, 244);
    bpf.lineTo(256 + side * 74, 216);
    bpf.lineTo(256 + side * 62, 248);
    bpf.closePath();
    bpf.fill();
  }

  // ---------------------------------------------------------------------------
  // 9. HULK: Veined Organic Gamma Skin + Snarling Face (Desaturated Olive-Jade)
  // ---------------------------------------------------------------------------
  const [hulkSkinC, hsc] = makeCanvas(512, 512);
  const [hulkSkinH, hsh] = makeCanvas(512, 512);
  const hSkinG = hsc.createLinearGradient(0, 0, 0, 512);
  hSkinG.addColorStop(0, '#5a7f2a');
  hSkinG.addColorStop(0.5, '#476920');
  hSkinG.addColorStop(1, '#344f17');
  hsc.fillStyle = hSkinG;
  hsc.fillRect(0, 0, 512, 512);
  hsh.fillStyle = '#787878';
  hsh.fillRect(0, 0, 512, 512);
  // Anatomical pectoral/muscle contour shadows + subtle veins
  for (let i = 0; i < 42; i++) {
    const vx = Math.abs((Math.sin(i * 19.3) * 43758.5453) % 1) * 512;
    const vy = Math.abs((Math.sin(i * 71.1) * 43758.5453) % 1) * 512;
    hsc.strokeStyle = 'rgba(26, 46, 8, 0.35)';
    hsc.lineWidth = 2.5;
    hsc.beginPath();
    hsc.moveTo(vx, vy);
    hsc.quadraticCurveTo(vx + 22, vy + 18, vx + 45, vy + 5);
    hsc.stroke();
    hsh.strokeStyle = '#a8a8a8';
    hsh.lineWidth = 3;
    hsh.beginPath();
    hsh.moveTo(vx, vy);
    hsh.quadraticCurveTo(vx + 22, vy + 18, vx + 45, vy + 5);
    hsh.stroke();
  }
  applyCavityAoToAlbedo(hulkSkinC, hulkSkinH, 0.25);

  const [hulkFaceC, hfc] = makeCanvas(512, 512);
  hfc.fillStyle = '#18240c';
  hfc.fillRect(0, 0, 512, 512);
  const hg = hfc.createRadialGradient(256, 270, 24, 256, 270, 165);
  hg.addColorStop(0, '#628b2c');
  hg.addColorStop(0.7, '#476920');
  hg.addColorStop(1, '#2b4212');
  hfc.fillStyle = hg;
  hfc.beginPath();
  hfc.ellipse(256, 275, 118, 140, 0, 0, Math.PI * 2);
  hfc.fill();
  paintSkinDetail(hfc, null, 256, 265, 100, 110);
  hfc.fillStyle = '#1a2e05';
  hfc.fillRect(174, 200, 70, 20);
  hfc.fillRect(268, 200, 70, 20);
  for (const ex of [214, 298]) {
    hfc.fillStyle = '#ecfccb';
    hfc.beginPath();
    hfc.ellipse(ex, 232, 18, 9, 0, 0, Math.PI * 2);
    hfc.fill();
    hfc.fillStyle = '#15803d';
    hfc.beginPath();
    hfc.arc(ex, 232, 7, 0, Math.PI * 2);
    hfc.fill();
  }
  hfc.fillStyle = '#1e293b';
  hfc.fillRect(212, 336, 88, 24);
  hfc.fillStyle = '#f8fafc';
  for (let tx = 216; tx < 296; tx += 13) {
    hfc.fillRect(tx, 338, 10, 9);
    hfc.fillRect(tx, 350, 10, 9);
  }

  // ---------------------------------------------------------------------------
  // 10. CAPTAIN MARVEL, WOLVERINE, DEADPOOL, STAR-LORD, THANOS, VENOM, OTHERS
  // ---------------------------------------------------------------------------
  const [marvelSuitC, msc] = makeCanvas(512, 512);
  msc.fillStyle = '#8b151a';
  msc.fillRect(0, 0, 512, 512);
  msc.fillStyle = '#1a3375';
  msc.fillRect(0, 270, 512, 242);
  msc.fillStyle = '#c49533';
  msc.fillRect(0, 250, 512, 22);

  const [wolvSuitC, wsc] = makeCanvas(512, 512);
  wsc.fillStyle = '#c79628';
  wsc.fillRect(0, 0, 512, 512);
  wsc.fillStyle = '#172e6b';
  wsc.fillRect(0, 0, 512, 110);
  wsc.fillStyle = '#111622';
  for (const y of [170, 260, 350]) {
    wsc.beginPath();
    wsc.moveTo(80, y);
    wsc.lineTo(185, y + 34);
    wsc.lineTo(80, y + 54);
    wsc.closePath();
    wsc.fill();
    wsc.beginPath();
    wsc.moveTo(432, y);
    wsc.lineTo(327, y + 34);
    wsc.lineTo(432, y + 54);
    wsc.closePath();
    wsc.fill();
  }

  const [wolvFaceC, wvfc] = makeCanvas(512, 512);
  wvfc.fillStyle = '#c79628';
  wvfc.fillRect(0, 0, 512, 512);
  const wSkinG = wvfc.createRadialGradient(256, 336, 12, 256, 336, 110);
  wSkinG.addColorStop(0, '#efc1a2');
  wSkinG.addColorStop(0.7, '#dfa483');
  wSkinG.addColorStop(1, '#b4795a');
  wvfc.fillStyle = wSkinG;
  wvfc.beginPath();
  wvfc.moveTo(186, 274);
  wvfc.lineTo(326, 274);
  wvfc.lineTo(312, 394);
  wvfc.quadraticCurveTo(256, 424, 200, 394);
  wvfc.closePath();
  wvfc.fill();
  wvfc.fillStyle = '#111827';
  wvfc.beginPath();
  wvfc.moveTo(154, 185);
  wvfc.lineTo(240, 240);
  wvfc.lineTo(180, 275);
  wvfc.closePath();
  wvfc.moveTo(358, 185);
  wvfc.lineTo(272, 240);
  wvfc.lineTo(332, 275);
  wvfc.closePath();
  wvfc.fill();
  wvfc.fillStyle = '#f8fafc';
  wvfc.beginPath();
  wvfc.moveTo(188, 224);
  wvfc.lineTo(232, 236);
  wvfc.lineTo(192, 244);
  wvfc.closePath();
  wvfc.moveTo(324, 224);
  wvfc.lineTo(280, 236);
  wvfc.lineTo(320, 244);
  wvfc.closePath();
  wvfc.fill();
  wvfc.strokeStyle = '#5c2c20';
  wvfc.lineWidth = 6;
  wvfc.beginPath();
  wvfc.moveTo(222, 344);
  wvfc.quadraticCurveTo(256, 350, 290, 344);
  wvfc.stroke();

  const [dpSuitC, dpsc] = makeCanvas(512, 512);
  dpsc.fillStyle = '#991b1b';
  dpsc.fillRect(0, 0, 512, 512);
  dpsc.fillStyle = '#181c24';
  dpsc.fillRect(0, 0, 120, 512);
  dpsc.fillRect(392, 0, 120, 512);
  dpsc.fillRect(190, 340, 132, 90);

  const [dpFaceC, dpfc] = makeCanvas(512, 512);
  dpfc.fillStyle = '#991b1b';
  dpfc.fillRect(0, 0, 512, 512);
  for (const side of [-1, 1]) {
    dpfc.fillStyle = '#090d16';
    dpfc.beginPath();
    dpfc.ellipse(256 + side * 46, 236, 36, 48, side * -0.18, 0, Math.PI * 2);
    dpfc.fill();
    dpfc.fillStyle = '#ffffff';
    dpfc.beginPath();
    dpfc.ellipse(256 + side * 46, 236, 18, 12, side * 0.2, 0, Math.PI * 2);
    dpfc.fill();
  }

  const [starMaskC, slm] = makeCanvas(512, 512);
  slm.fillStyle = '#5b6778';
  slm.fillRect(0, 0, 512, 512);
  slm.fillStyle = '#1e293b';
  slm.fillRect(160, 290, 192, 130);
  slm.fillStyle = '#94a3b8';
  slm.fillRect(190, 315, 132, 85);
  for (const ex of [212, 300]) {
    slm.fillStyle = '#dc2626';
    slm.beginPath();
    slm.arc(ex, 234, 24, 0, Math.PI * 2);
    slm.fill();
  }

  const [thanosFaceC, thf] = makeCanvas(512, 512);
  thf.fillStyle = '#4c1d70';
  thf.fillRect(0, 0, 512, 512);
  thf.fillStyle = '#6d28a1';
  thf.beginPath();
  thf.ellipse(256, 265, 118, 138, 0, 0, Math.PI * 2);
  thf.fill();
  thf.fillStyle = '#b48a28';
  thf.fillRect(130, 118, 252, 84);
  thf.fillStyle = '#8b6516';
  thf.fillRect(236, 120, 40, 125);
  for (const ex of [214, 298]) {
    thf.fillStyle = '#f8fafc';
    thf.fillRect(ex - 16, 232, 32, 12);
    thf.fillStyle = '#60a5fa';
    thf.fillRect(ex - 6, 232, 12, 12);
  }
  thf.strokeStyle = '#3b0764';
  thf.lineWidth = 4;
  for (let cx = 222; cx <= 290; cx += 14) {
    thf.beginPath();
    thf.moveTo(cx, 344);
    thf.lineTo(cx, 402);
    thf.stroke();
  }

  const [thanosArmorC, tha] = makeCanvas(512, 512);
  const [thanosArmorH, thah] = makeCanvas(512, 512);
  const thGrad = tha.createLinearGradient(0, 0, 512, 512);
  thGrad.addColorStop(0, '#b88c2c');
  thGrad.addColorStop(0.5, '#8c6518');
  thGrad.addColorStop(1, '#5e420e');
  tha.fillStyle = thGrad;
  tha.fillRect(0, 0, 512, 512);
  thah.fillStyle = '#8a8a8a';
  thah.fillRect(0, 0, 512, 512);
  for (const ctx of [tha, thah]) {
    ctx.strokeStyle = ctx === tha ? '#3a2406' : '#242424';
    ctx.lineWidth = 10;
    ctx.strokeRect(24, 24, 464, 464);
    ctx.strokeRect(64, 175, 384, 72);
  }
  paintMicroScratches(tha, 512, 512, 260, 7);
  applyCavityAoToAlbedo(thanosArmorC, thanosArmorH, 0.35);

  const [venomSuitC, vsc] = makeCanvas(512, 512);
  const [venomSuitH, vsh] = makeCanvas(512, 512);
  vsc.fillStyle = '#181e2b';
  vsc.fillRect(0, 0, 512, 512);
  vsh.fillStyle = '#707070';
  vsh.fillRect(0, 0, 512, 512);
  // Organic symbiote sinew tendrils across suit
  for (let i = 0; i < 48; i++) {
    const sx = Math.abs((Math.sin(i * 23.1) * 43758.5453) % 1) * 512;
    const sy = Math.abs((Math.sin(i * 59.7) * 43758.5453) % 1) * 512;
    vsc.strokeStyle = 'rgba(10, 14, 22, 0.65)';
    vsc.lineWidth = 5;
    vsc.beginPath();
    vsc.moveTo(sx, sy);
    vsc.quadraticCurveTo(sx + 36, sy + 28, sx + 12, sy + 72);
    vsc.stroke();
    vsh.strokeStyle = '#c4c4c4';
    vsh.lineWidth = 5;
    vsh.beginPath();
    vsh.moveTo(sx, sy);
    vsh.quadraticCurveTo(sx + 36, sy + 28, sx + 12, sy + 72);
    vsh.stroke();
  }
  vsc.fillStyle = '#f8fafc';
  vsc.beginPath();
  vsc.ellipse(256, 236, 36, 58, 0, 0, Math.PI * 2);
  vsc.fill();
  vsc.strokeStyle = '#f8fafc';
  vsc.lineWidth = 14;
  for (const side of [-1, 1]) {
    vsc.beginPath();
    vsc.moveTo(256, 210);
    vsc.lineTo(256 + side * 120, 110);
    vsc.moveTo(256, 236);
    vsc.lineTo(256 + side * 135, 220);
    vsc.moveTo(256, 260);
    vsc.lineTo(256 + side * 115, 340);
    vsc.stroke();
  }

  const [venomFaceC, vfc] = makeCanvas(512, 512);
  vfc.fillStyle = '#141924';
  vfc.fillRect(0, 0, 512, 512);
  for (const side of [-1, 1]) {
    vfc.fillStyle = '#f8fafc';
    vfc.beginPath();
    vfc.moveTo(256 + side * 20, 240);
    vfc.quadraticCurveTo(256 + side * 80, 146, 256 + side * 108, 185);
    vfc.quadraticCurveTo(256 + side * 82, 262, 256 + side * 20, 240);
    vfc.fill();
  }
  vfc.fillStyle = '#881337';
  vfc.beginPath();
  vfc.ellipse(256, 342, 82, 34, 0, 0, Math.PI * 2);
  vfc.fill();
  vfc.fillStyle = '#f8fafc';
  for (let tx = 184; tx < 328; tx += 18) {
    vfc.beginPath();
    vfc.moveTo(tx, 316);
    vfc.lineTo(tx + 9, 344);
    vfc.lineTo(tx + 18, 316);
    vfc.fill();
    vfc.beginPath();
    vfc.moveTo(tx, 370);
    vfc.lineTo(tx + 9, 342);
    vfc.lineTo(tx + 18, 370);
    vfc.fill();
  }

  const makeSuitTex = (drawFn: (ctx: CanvasRenderingContext2D) => void) => {
    const [c, ctx] = makeCanvas(512, 512);
    drawFn(ctx);
    return makeColorTex(c, 1, 1);
  };

  const strangeSuitMap = makeSuitTex((x) => {
    x.fillStyle = '#1e3a8a';
    x.fillRect(0, 0, 512, 512);
    x.strokeStyle = '#152550';
    x.lineWidth = 5;
    for (let i = 0; i < 512; i += 44) {
      x.beginPath();
      x.moveTo(0, i);
      x.lineTo(512, i);
      x.stroke();
    }
    x.fillStyle = '#7f1d1d';
    x.fillRect(190, 0, 132, 512);
    x.strokeStyle = '#b48a28';
    x.lineWidth = 8;
    x.strokeRect(190, 0, 132, 512);
  });

  const widowSuitMap = makeSuitTex((x) => {
    x.fillStyle = '#242934';
    x.fillRect(0, 0, 512, 512);
    x.fillStyle = '#323846';
    x.fillRect(64, 48, 384, 190);
    x.strokeStyle = '#64748b';
    x.lineWidth = 5;
    x.strokeRect(64, 48, 384, 190);
    x.fillStyle = '#991b1b';
    x.fillRect(216, 380, 80, 48);
  });

  const visionSuitMap = makeSuitTex((x) => {
    x.fillStyle = '#7c1232';
    x.fillRect(0, 0, 512, 512);
    x.fillStyle = '#065f46';
    x.fillRect(0, 0, 110, 512);
    x.fillRect(402, 0, 110, 512);
    x.strokeStyle = '#b48a28';
    x.lineWidth = 6;
    x.beginPath();
    x.moveTo(110, 0);
    x.lineTo(256, 220);
    x.lineTo(402, 0);
    x.stroke();
  });

  const starLordSuitMap = makeSuitTex((x) => {
    x.fillStyle = '#72181a';
    x.fillRect(0, 0, 512, 512);
    x.fillStyle = '#242c3a';
    x.fillRect(172, 0, 168, 512);
    x.strokeStyle = '#94a3b8';
    x.lineWidth = 5;
    x.strokeRect(172, 0, 168, 512);
  });

  const lokiSuitMap = makeSuitTex((x) => {
    x.fillStyle = '#0d4a36';
    x.fillRect(0, 0, 512, 512);
    x.fillStyle = '#181e28';
    x.fillRect(0, 260, 512, 252);
    x.strokeStyle = '#b48a28';
    x.lineWidth = 10;
    x.beginPath();
    x.moveTo(60, 40);
    x.lineTo(256, 260);
    x.lineTo(452, 40);
    x.stroke();
  });

  const magnetoSuitMap = makeSuitTex((x) => {
    x.fillStyle = '#75181a';
    x.fillRect(0, 0, 512, 512);
    x.fillStyle = '#521a80';
    x.fillRect(96, 40, 320, 180);
    x.strokeStyle = '#3b0764';
    x.lineWidth = 6;
    x.strokeRect(96, 40, 320, 180);
  });

  const buckySuitMap = makeSuitTex((x) => {
    x.fillStyle = '#252c38';
    x.fillRect(0, 0, 512, 512);
    x.strokeStyle = '#111620';
    x.lineWidth = 18;
    x.beginPath();
    x.moveTo(64, 0);
    x.lineTo(448, 512);
    x.moveTo(448, 0);
    x.lineTo(64, 512);
    x.stroke();
    x.fillStyle = '#94a3b8';
    x.fillRect(228, 224, 56, 64);
  });

  cachedCharSkins = {
    ironSuitMap: makeColorTex(ironSuitC, 2, 2),
    ironSuitNormal: bakeSobelNormalMap(ironSuitH, 3.2, 2, 2),
    ironSuitRough: bakeRoughnessFromHeight(ironSuitH, 0.16, 0.48, 2, 2),
    ironFaceMap: makeClampColorTex(ironFaceC),
    ironFaceNormal: bakeSobelNormalMap(ironFaceH, 2.8, 1, 1),
    capScaleMap: makeColorTex(capScaleC, 2, 2),
    capScaleNormal: bakeSobelNormalMap(capBumpC, 3.4, 2, 2),
    capAbdomenMap: makeClampColorTex(absC),
    capFaceMap: makeClampColorTex(capFaceC),
    capFaceNormal: bakeSobelNormalMap(capFaceH, 2.2, 1, 1),
    thorChainmailMap: makeColorTex(thorMailC, 3, 4),
    thorChainmailNormal: bakeSobelNormalMap(thorMailH, 3.2, 3, 4),
    thorArmorMap: makeColorTex(thorArmorC, 1, 1),
    thorArmorNormal: bakeSobelNormalMap(thorArmorH, 2.6, 1, 1),
    thorFaceMap: makeClampColorTex(thorFaceC),
    thorFaceNormal: bakeSobelNormalMap(thorFaceH, 2.0, 1, 1),
    scarletCorsetMap: makeColorTex(swC, 1, 1),
    scarletCorsetNormal: bakeSobelNormalMap(swH, 2.8, 1, 1),
    wandaFaceMap: makeClampColorTex(wandaFaceC),
    wandaFaceNormal: bakeSobelNormalMap(wandaFaceH, 1.5, 1, 1),
    doomMaskMap: makeClampColorTex(doomMaskC),
    doomMaskNormal: bakeSobelNormalMap(doomMaskH, 3.4, 1, 1),
    doomArmorMap: makeColorTex(doomArmorC, 1, 1),
    doomArmorNormal: bakeSobelNormalMap(doomArmorH, 3.2, 1, 1),
    doomArmorRough: bakeRoughnessFromHeight(doomArmorH, 0.2, 0.54, 1, 1),
    doomCloakMap: makeClampColorTex(doomCloakC),
    doomCloakNormal: bakeSobelNormalMap(doomCloakH, 2.8, 1, 1),
    spideySuitMap: makeColorTex(spideySuitC, 1, 1),
    spideySuitNormal: bakeSobelNormalMap(spideySuitH, 2.8, 1, 1),
    spideyFaceMap: makeClampColorTex(spideyFaceC),
    spideyFaceNormal: bakeSobelNormalMap(spideyFaceH, 2.6, 1, 1),
    pantherSuitMap: makeColorTex(pantherSuitC, 1, 1),
    pantherSuitNormal: bakeSobelNormalMap(pantherSuitH, 2.8, 1, 1),
    pantherFaceMap: makeClampColorTex(pantherFaceC),
    hulkSkinMap: makeColorTex(hulkSkinC, 1, 1),
    hulkSkinNormal: bakeSobelNormalMap(hulkSkinH, 2.0, 1, 1),
    hulkFaceMap: makeClampColorTex(hulkFaceC),
    strangeSuitMap,
    strangeFaceMap: makeHeroFace({
      baseHex: '#1f2937',
      skinLight: '#efc1a2',
      skinMid: '#dfa483',
      skinDark: '#b87d5c',
      irisHex: '#3b82f6',
      browsHex: '#1e293b',
      goatee: true,
    }),
    marvelSuitMap: makeColorTex(marvelSuitC, 1, 1),
    marvelFaceMap: makeHeroFace({
      baseHex: '#d4a656',
      skinLight: '#f8d2ba',
      skinMid: '#e5b093',
      skinDark: '#c6896d',
      irisHex: '#38bdf8',
      browsHex: '#926422',
      lipsHex: '#be4d5c',
    }),
    widowSuitMap,
    widowFaceMap: makeHeroFace({
      baseHex: '#9a3412',
      skinLight: '#f8d2ba',
      skinMid: '#e5b093',
      skinDark: '#c6896d',
      irisHex: '#22c55e',
      browsHex: '#7c2d12',
      lipsHex: '#9f1239',
    }),
    visionSuitMap,
    visionFaceMap: makeHeroFace({
      baseHex: '#881337',
      skinLight: '#be123c',
      skinMid: '#881337',
      skinDark: '#4c0519',
      irisHex: '#eab308',
      browsHex: '#4c0519',
      mindStone: true,
      lipsHex: '#881337',
    }),
    wolverineSuitMap: makeColorTex(wolvSuitC, 1, 1),
    wolverineFaceMap: makeClampColorTex(wolvFaceC),
    deadpoolSuitMap: makeColorTex(dpSuitC, 1, 1),
    deadpoolFaceMap: makeClampColorTex(dpFaceC),
    starLordSuitMap,
    starLordMaskMap: makeClampColorTex(starMaskC),
    thanosFaceMap: makeClampColorTex(thanosFaceC),
    thanosArmorMap: makeColorTex(thanosArmorC, 1, 1),
    thanosArmorNormal: bakeSobelNormalMap(thanosArmorH, 2.8, 1, 1),
    lokiSuitMap,
    lokiFaceMap: makeHeroFace({
      baseHex: '#090d16',
      skinLight: '#f1d3bd',
      skinMid: '#d9b296',
      skinDark: '#b08469',
      irisHex: '#22c55e',
      browsHex: '#090d16',
      helmet: 'loki',
    }),
    magnetoSuitMap,
    magnetoFaceMap: makeHeroFace({
      baseHex: '#cbd5e1',
      skinLight: '#e8c4ad',
      skinMid: '#d2a286',
      skinDark: '#a97458',
      irisHex: '#94a3b8',
      browsHex: '#94a3b8',
      helmet: 'magneto',
    }),
    venomSuitMap: makeColorTex(venomSuitC, 1, 1),
    venomSuitNormal: bakeSobelNormalMap(venomSuitH, 2.8, 1, 1),
    venomFaceMap: makeClampColorTex(venomFaceC),
    buckySuitMap,
    buckyFaceMap: makeHeroFace({
      baseHex: '#18181b',
      skinLight: '#e8bea4',
      skinMid: '#d29c7d',
      skinDark: '#a57258',
      irisHex: '#475569',
      browsHex: '#0f172a',
      helmet: 'mask_lower',
    }),
    humanSkinNormal,
  };
  return cachedCharSkins;
}

export function createArenaTextures(
  _primaryHex: string,
  accentHex: string,
  maxAnisotropy: number,
  style: ArenaId,
): ArenaTextureSet {
  const [floorCanvas, ctx] = makeCanvas(1024, 1024);

  const radBg = ctx.createRadialGradient(512, 512, 40, 512, 512, 520);
  if (style === 'helicarrier') {
    radBg.addColorStop(0, '#1e293b');
    radBg.addColorStop(0.65, '#111827');
    radBg.addColorStop(1, '#070b12');
  } else if (style === 'bifrost') {
    radBg.addColorStop(0, '#2e214d');
    radBg.addColorStop(0.65, '#19142c');
    radBg.addColorStop(1, '#090814');
  } else if (style === 'neo_sanctum') {
    radBg.addColorStop(0, '#30142a');
    radBg.addColorStop(0.62, '#1a1124');
    radBg.addColorStop(1, '#0b0714');
  } else {
    radBg.addColorStop(0, '#272934');
    radBg.addColorStop(0.6, '#171922');
    radBg.addColorStop(1, '#090b10');
  }
  ctx.fillStyle = radBg;
  ctx.fillRect(0, 0, 1024, 1024);

  const [roughCanvas, rctx] = makeCanvas(512, 512);
  rctx.fillStyle = style === 'helicarrier' ? '#585858' : '#747474';
  rctx.fillRect(0, 0, 512, 512);

  const [bumpCanvas, fbctx] = makeCanvas(512, 512);
  fbctx.fillStyle = '#909090';
  fbctx.fillRect(0, 0, 512, 512);

  const ringRadii = [110, 195, 290, 385, 470];
  for (let idx = 0; idx < ringRadii.length; idx++) {
    const r = ringRadii[idx];
    ctx.strokeStyle = 'rgba(0,0,0,0.75)';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(512, 512, r, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle =
      style === 'helicarrier'
        ? 'rgba(148, 163, 184, 0.5)'
        : style === 'neo_sanctum'
          ? idx % 2 === 0
            ? 'rgba(251, 113, 133, 0.7)'
            : 'rgba(251, 191, 36, 0.45)'
          : idx % 2 === 0
            ? 'rgba(184, 134, 28, 0.65)'
            : 'rgba(148, 163, 184, 0.3)';
    ctx.lineWidth = idx === 2 ? 7 : 4;
    ctx.beginPath();
    ctx.arc(512, 512, r - 6, 0, Math.PI * 2);
    ctx.stroke();

    fbctx.strokeStyle = '#242424';
    fbctx.lineWidth = 5;
    fbctx.beginPath();
    fbctx.arc(256, 256, r * 0.5, 0, Math.PI * 2);
    fbctx.stroke();

    rctx.strokeStyle = '#b4b4b4';
    rctx.lineWidth = 4;
    rctx.beginPath();
    rctx.arc(256, 256, r * 0.5, 0, Math.PI * 2);
    rctx.stroke();
  }

  const spokeCount = 24;
  for (let s = 0; s < spokeCount; s++) {
    const ang = (s / spokeCount) * Math.PI * 2;
    const innerR = s % 2 === 0 ? 110 : 195;
    ctx.strokeStyle = 'rgba(0, 0, 0, 0.65)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(512 + Math.cos(ang) * innerR, 512 + Math.sin(ang) * innerR);
    ctx.lineTo(512 + Math.cos(ang) * 470, 512 + Math.sin(ang) * 470);
    ctx.stroke();

    if (s % 2 === 0) {
      ctx.strokeStyle =
        style === 'neo_sanctum' ? 'rgba(251, 113, 133, 0.35)' : 'rgba(184, 134, 28, 0.28)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(512 + Math.cos(ang + 0.012) * 195, 512 + Math.sin(ang + 0.012) * 195);
      ctx.lineTo(512 + Math.cos(ang + 0.012) * 385, 512 + Math.sin(ang + 0.012) * 385);
      ctx.stroke();
    }

    fbctx.strokeStyle = '#242424';
    fbctx.lineWidth = 3;
    fbctx.beginPath();
    fbctx.moveTo(256 + Math.cos(ang) * (innerR * 0.5), 256 + Math.sin(ang) * (innerR * 0.5));
    fbctx.lineTo(256 + Math.cos(ang) * 235, 256 + Math.sin(ang) * 235);
    fbctx.stroke();
  }

  if (style === 'helicarrier') {
    ctx.fillStyle = 'rgba(245, 158, 11, 0.42)';
    ctx.fillRect(140, 498, 744, 28);
  } else if (style === 'bifrost') {
    const prismG = ctx.createLinearGradient(0, 460, 1024, 564);
    prismG.addColorStop(0, 'rgba(244, 63, 94, 0.22)');
    prismG.addColorStop(0.5, 'rgba(56, 189, 248, 0.25)');
    prismG.addColorStop(1, 'rgba(192, 132, 252, 0.22)');
    ctx.fillStyle = prismG;
    ctx.fillRect(60, 468, 904, 88);
  } else if (style === 'neo_sanctum') {
    ctx.strokeStyle = '#fb7185';
    ctx.globalAlpha = 0.42;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(512, 512, 240, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#38bdf8';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(512, 512, 340, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
  } else {
    ctx.strokeStyle = accentHex;
    ctx.globalAlpha = 0.16;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(512, 512, 290, 0, Math.PI * 2);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  for (let i = 0; i < 3600; i++) {
    const x = Math.abs((Math.sin(i * 12.9898) * 43758.5453) % 1) * 1024;
    const y = Math.abs((Math.sin(i * 78.233) * 43758.5453) % 1) * 1024;
    ctx.fillStyle = i % 2 === 0 ? 'rgba(255,255,255,0.045)' : 'rgba(0,0,0,0.1)';
    ctx.fillRect(x, y, 5, 3);
    rctx.fillStyle = i % 3 === 0 ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.12)';
    rctx.fillRect(x * 0.5, y * 0.5, 4, 2);
  }

  const floorMap = makeClampColorTex(floorCanvas);
  floorMap.anisotropy = maxAnisotropy;
  const floorRoughnessMap = makeClampLinearTex(roughCanvas);
  const floorBumpMap = makeClampLinearTex(bumpCanvas);

  const [shadowCanvas, sctx] = makeCanvas(128, 128);
  const grad = sctx.createRadialGradient(64, 64, 6, 64, 64, 60);
  grad.addColorStop(0, 'rgba(0,0,0,0.82)');
  grad.addColorStop(0.55, 'rgba(0,0,0,0.38)');
  grad.addColorStop(1, 'rgba(0,0,0,0)');
  sctx.fillStyle = grad;
  sctx.fillRect(0, 0, 128, 128);
  const shadowSprite = new THREE.CanvasTexture(shadowCanvas);

  const [glowCanvas, gctx] = makeCanvas(128, 128);
  const gGrad = gctx.createRadialGradient(64, 64, 2, 64, 64, 62);
  gGrad.addColorStop(0, 'rgba(255,255,255,1)');
  gGrad.addColorStop(0.28, 'rgba(255,255,255,0.85)');
  gGrad.addColorStop(0.65, 'rgba(255,255,255,0.22)');
  gGrad.addColorStop(1, 'rgba(255,255,255,0)');
  gctx.fillStyle = gGrad;
  gctx.fillRect(0, 0, 128, 128);
  const glowSprite = new THREE.CanvasTexture(glowCanvas);
  glowSprite.colorSpace = THREE.SRGBColorSpace;

  return {
    floorMap,
    floorRoughnessMap,
    floorBumpMap,
    shadowSprite,
    glowSprite,
    dispose: () => {
      floorMap.dispose();
      floorRoughnessMap.dispose();
      floorBumpMap.dispose();
      shadowSprite.dispose();
      glowSprite.dispose();
    },
  };
}

export function createShieldTexture(): THREE.CanvasTexture {
  if (cachedShieldTex) return cachedShieldTex;

  const [canvas, ctx] = makeCanvas(512, 512);
  ctx.fillStyle = '#991b1b';
  ctx.fillRect(0, 0, 512, 512);

  const rings = [
    { r: 245, color: '#8f1717' },
    { r: 192, color: '#cbd5e1' },
    { r: 140, color: '#8f1717' },
    { r: 88, color: '#172e54' },
  ];
  for (const ring of rings) {
    ctx.beginPath();
    ctx.arc(256, 256, ring.r, 0, Math.PI * 2);
    ctx.fillStyle = ring.color;
    ctx.fill();
  }

  ctx.strokeStyle = 'rgba(255,255,255,0.2)';
  ctx.lineWidth = 2;
  for (let r = 36; r <= 248; r += 10) {
    ctx.beginPath();
    ctx.arc(256, 256, r, 0, Math.PI * 2);
    ctx.stroke();
  }

  ctx.fillStyle = '#f8fafc';
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const angle = (i * Math.PI) / 5 - Math.PI / 2;
    const rad = i % 2 === 0 ? 64 : 26;
    const x = 256 + Math.cos(angle) * rad;
    const y = 256 + Math.sin(angle) * rad;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fill();

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  cachedShieldTex = tex;
  return tex;
}
