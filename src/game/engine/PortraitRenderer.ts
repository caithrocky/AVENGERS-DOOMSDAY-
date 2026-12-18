import * as THREE from 'three';
import { FIGHTER_LIST } from '../roster';
import type { FighterId, FighterSpec } from '../types';
import { FighterRig } from './FighterRig';
import { createArenaTextures } from './ProceduralTextures';

const cachedPortraits: Partial<Record<FighterId, string>> = {};

/**
 * Synchronous <1ms per hero character-authentic anime portrait generator.
 * Gives every hero distinct armor, hood, mask, visor, hair, or insignia artwork immediately
 * at launch so zero portrait slots are ever blank on any Android/WebView device.
 */
function createCharacterAnimePortrait(spec: FighterSpec): string {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';

  const p = spec.palette;
  const id = spec.id;

  // 1. Dynamic anime backdrop with palette gradient & speed slash
  const bg = ctx.createLinearGradient(0, 0, size, size);
  bg.addColorStop(0, '#070b14');
  bg.addColorStop(0.55, p.secondary || '#1e293b');
  bg.addColorStop(1, '#020617');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, size, size);

  ctx.save();
  ctx.globalAlpha = 0.34;
  ctx.fillStyle = p.emissive || '#38bdf8';
  ctx.beginPath();
  ctx.moveTo(-8, size * 0.82);
  ctx.lineTo(size + 8, size * 0.12);
  ctx.lineTo(size + 8, size * 0.38);
  ctx.lineTo(-8, size * 1.04);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Anime rim halo behind head
  const halo = ctx.createRadialGradient(64, 52, 10, 64, 52, 46);
  halo.addColorStop(0, p.emissive || '#38bdf8');
  halo.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.save();
  ctx.globalAlpha = 0.32;
  ctx.fillStyle = halo;
  ctx.fillRect(0, 0, size, size);
  ctx.restore();

  // 2. Back accessories (Doctor Strange high collar, Doom/Thor/Magneto cape mantle)
  if (id === 'doctor_strange') {
    ctx.fillStyle = '#b91c1c';
    ctx.strokeStyle = '#05070c';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(22, 114);
    ctx.lineTo(18, 42);
    ctx.lineTo(42, 62);
    ctx.lineTo(86, 62);
    ctx.lineTo(110, 42);
    ctx.lineTo(106, 114);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (id === 'doctor_doomsday') {
    ctx.fillStyle = '#14532d';
    ctx.strokeStyle = '#05070c';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(16, 128);
    ctx.quadraticCurveTo(22, 34, 64, 18);
    ctx.quadraticCurveTo(106, 34, 112, 128);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  }

  // 3. Shoulders & Armor/Suit Chest
  ctx.save();
  ctx.fillStyle = p.primary || '#334155';
  ctx.strokeStyle = '#05070c';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(12, size + 2);
  ctx.quadraticCurveTo(26, 80, 64, 78);
  ctx.quadraticCurveTo(102, 80, 116, size + 2);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Accent shoulder plates / insignia
  ctx.fillStyle = p.accent || p.secondary;
  ctx.beginPath();
  ctx.moveTo(22, 92);
  ctx.lineTo(46, 86);
  ctx.lineTo(42, 108);
  ctx.lineTo(18, 112);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(106, 92);
  ctx.lineTo(82, 86);
  ctx.lineTo(86, 108);
  ctx.lineTo(110, 112);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Center chest emblem (Arc reactor, Star, Spider, Agamotto, Hala Star)
  if (id === 'iron_vanguard' || id === 'doctor_strange' || id === 'captain_marvel' || id === 'vibra_sentinel') {
    ctx.fillStyle = p.emissive || '#fbbf24';
    ctx.beginPath();
    ctx.arc(64, 106, 8.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  ctx.restore();

  const isNaturalFace =
    id === 'thunderclad' ||
    id === 'vibra_sentinel' ||
    id === 'scarlet_mystic' ||
    id === 'doctor_strange' ||
    id === 'captain_marvel' ||
    id === 'black_widow' ||
    id === 'star_lord' ||
    id === 'loki' ||
    id === 'magneto' ||
    id === 'winter_soldier';
  const skinOrMaskTone = isNaturalFace ? '#f1c29b' : p.primary;

  // 4. Neck
  ctx.fillStyle = skinOrMaskTone;
  ctx.strokeStyle = '#05070c';
  ctx.lineWidth = 3;
  ctx.fillRect(54, 68, 20, 20);

  // 5. Head / Mask / Helmet silhouette
  ctx.save();
  const faceColor =
    id === 'iron_vanguard'
      ? '#f59e0b'
      : id === 'doctor_doomsday'
        ? '#cbd5e1'
        : skinOrMaskTone;

  ctx.fillStyle = faceColor;
  ctx.strokeStyle = '#05070c';
  ctx.lineWidth = 4;

  ctx.beginPath();
  if (id === 'hulk' || id === 'thanos') {
    // Broad heroic jaw
    ctx.moveTo(39, 36);
    ctx.quadraticCurveTo(64, 22, 89, 36);
    ctx.lineTo(87, 67);
    ctx.lineTo(74, 81);
    ctx.lineTo(54, 81);
    ctx.lineTo(41, 67);
    ctx.closePath();
  } else {
    ctx.ellipse(64, 52, 22, 26, 0, 0, Math.PI * 2);
  }
  ctx.fill();
  ctx.stroke();

  // Hero-specific headgear / masks / horns / hair
  if (id === 'iron_vanguard') {
    ctx.fillStyle = '#b91c1c';
    ctx.beginPath();
    ctx.moveTo(43, 44);
    ctx.quadraticCurveTo(64, 24, 85, 44);
    ctx.lineTo(78, 36);
    ctx.lineTo(50, 36);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (id === 'doctor_doomsday') {
    // Inner dark shadow around steel mask
    ctx.strokeStyle = '#064e3b';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.ellipse(64, 52, 23, 27, 0, 0, Math.PI * 2);
    ctx.stroke();
    // Mouth grill lines
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 2;
    for (let x = 56; x <= 72; x += 4) {
      ctx.beginPath();
      ctx.moveTo(x, 62);
      ctx.lineTo(x, 73);
      ctx.stroke();
    }
  } else if (id === 'thunderclad' || id === 'vibra_sentinel') {
    // Winged helmet fins
    ctx.fillStyle = '#e2e8f0';
    ctx.beginPath();
    ctx.moveTo(42, 46);
    ctx.lineTo(26, 26);
    ctx.lineTo(45, 36);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(86, 46);
    ctx.lineTo(102, 26);
    ctx.lineTo(83, 36);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    if (id === 'thunderclad') {
      ctx.fillStyle = '#facc15';
      ctx.beginPath();
      ctx.moveTo(42, 34);
      ctx.quadraticCurveTo(64, 16, 86, 34);
      ctx.lineTo(78, 44);
      ctx.lineTo(50, 44);
      ctx.closePath();
      ctx.fill();
    }
  } else if (id === 'wolverine') {
    // Classic sweeping black mask fins
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.moveTo(44, 50);
    ctx.lineTo(24, 18);
    ctx.lineTo(56, 36);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(84, 50);
    ctx.lineTo(104, 18);
    ctx.lineTo(72, 36);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (id === 'loki') {
    // Golden curved horns
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.moveTo(50, 32);
    ctx.quadraticCurveTo(36, 12, 44, 6);
    ctx.quadraticCurveTo(54, 16, 56, 32);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(78, 32);
    ctx.quadraticCurveTo(92, 12, 84, 6);
    ctx.quadraticCurveTo(74, 16, 72, 32);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (id === 'magneto') {
    // Sweeping magenta/plum helmet
    ctx.fillStyle = '#9d174d';
    ctx.beginPath();
    ctx.moveTo(39, 62);
    ctx.quadraticCurveTo(36, 22, 64, 22);
    ctx.quadraticCurveTo(92, 22, 89, 62);
    ctx.lineTo(80, 62);
    ctx.lineTo(76, 40);
    ctx.lineTo(64, 48);
    ctx.lineTo(52, 40);
    ctx.lineTo(48, 62);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (id === 'scarlet_mystic') {
    // Scarlet crown + crimson hair
    ctx.fillStyle = '#7f1d1d';
    ctx.beginPath();
    ctx.moveTo(42, 44);
    ctx.lineTo(46, 22);
    ctx.lineTo(56, 34);
    ctx.lineTo(64, 18);
    ctx.lineTo(72, 34);
    ctx.lineTo(82, 22);
    ctx.lineTo(86, 44);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (id === 'black_panther') {
    // Pointed Vibranium ears
    ctx.fillStyle = '#111827';
    ctx.beginPath();
    ctx.moveTo(45, 36);
    ctx.lineTo(42, 18);
    ctx.lineTo(55, 30);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(83, 36);
    ctx.lineTo(86, 18);
    ctx.lineTo(73, 30);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (id === 'thanos') {
    // Gold titan helmet
    ctx.fillStyle = '#eab308';
    ctx.beginPath();
    ctx.moveTo(40, 44);
    ctx.quadraticCurveTo(64, 20, 88, 44);
    ctx.lineTo(82, 56);
    ctx.lineTo(64, 44);
    ctx.lineTo(46, 56);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
  } else if (id === 'spider_man' || id === 'deadpool') {
    // Angular anime mask eye patches
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.ellipse(52, 50, 8.5, 6, -0.32, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.ellipse(76, 50, 8.5, 6, 0.32, 0, Math.PI * 2);
    ctx.fill();
  } else if (id === 'venom') {
    // White jagged symbiote eye flares & fanged grin
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.moveTo(44, 44);
    ctx.lineTo(58, 52);
    ctx.lineTo(48, 56);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(84, 44);
    ctx.lineTo(70, 52);
    ctx.lineTo(80, 56);
    ctx.closePath();
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(48, 64);
    ctx.quadraticCurveTo(64, 76, 80, 64);
    ctx.lineTo(74, 71);
    ctx.lineTo(64, 67);
    ctx.lineTo(54, 71);
    ctx.closePath();
    ctx.fill();
  }

  // 6. Anime glowing eyes / visor slit (except Venom who has custom symbiote eyes)
  if (id !== 'venom') {
    ctx.fillStyle = p.visorColor || p.emissive || '#f8fafc';
    ctx.beginPath();
    ctx.moveTo(46, 48);
    ctx.lineTo(58, 50);
    ctx.lineTo(56, 54);
    ctx.lineTo(47, 52);
    ctx.closePath();
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(82, 48);
    ctx.lineTo(70, 50);
    ctx.lineTo(72, 54);
    ctx.lineTo(81, 52);
    ctx.closePath();
    ctx.fill();
  }

  // Vision Mind Stone forehead diamond
  if (id === 'vision') {
    ctx.fillStyle = '#facc15';
    ctx.beginPath();
    ctx.moveTo(64, 34);
    ctx.lineTo(69, 41);
    ctx.lineTo(64, 46);
    ctx.lineTo(59, 41);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Subtle cel vignette frame
  const grad = ctx.createRadialGradient(
    size * 0.5,
    size * 0.42,
    size * 0.24,
    size * 0.5,
    size * 0.5,
    size * 0.72,
  );
  grad.addColorStop(0, 'rgba(0,0,0,0)');
  grad.addColorStop(1, 'rgba(2,6,23,0.58)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  return canvas.toDataURL('image/png');
}

function hasVisibleCapturedPixels(pixels: Uint8Array): boolean {
  let nonEmpty = 0;
  let minLum = 255;
  let maxLum = 0;
  for (let i = 0; i < pixels.length; i += 16) {
    const a = pixels[i + 3];
    if (a > 10) nonEmpty++;
    const lum = (pixels[i] * 77 + pixels[i + 1] * 150 + pixels[i + 2] * 29) >> 8;
    if (lum < minLum) minLum = lum;
    if (lum > maxLum) maxLum = lum;
  }
  return nonEmpty > 32 && maxLum - minLum > 8;
}

/**
 * Generates crisp character-specific anime portraits immediately (<12ms total) for all 20 heroes,
 * and on hardware WebGL gently upgrades them in the background without blocking startup or taps.
 */
export function captureFighterPortraits(
  renderer: THREE.WebGLRenderer,
  environment: THREE.Texture | null,
  onUpdate?: (portraits: Partial<Record<FighterId, string>>) => void,
  isCancelled?: () => boolean,
  skipSlow3DCapture = false,
): Record<FighterId, string> {
  // Step 1: Instant <12ms stylized anime portraits for all 20 heroes so UI is ready at t=0ms
  for (const spec of FIGHTER_LIST) {
    if (!cachedPortraits[spec.id]) {
      const portrait = createCharacterAnimePortrait(spec);
      if (portrait) cachedPortraits[spec.id] = portrait;
    }
  }

  if (skipSlow3DCapture) {
    return { ...cachedPortraits } as Record<FighterId, string>;
  }

  // Step 2: Background paced 3D FighterRig bust upgrade on hardware GPUs
  const pendingSpecs = [...FIGHTER_LIST];
  const size = 128;

  void (async () => {
    // Let the initial title screen & buttons settle first so taps respond immediately
    await new Promise<void>((resolve) => window.setTimeout(resolve, 650));
    if (isCancelled?.()) return;

    let rt: THREE.WebGLRenderTarget | null = null;
    let shadowTex: THREE.CanvasTexture | null = null;

    try {
      rt = new THREE.WebGLRenderTarget(size, size, {
        format: THREE.RGBAFormat,
        type: THREE.UnsignedByteType,
        minFilter: THREE.LinearFilter,
        magFilter: THREE.LinearFilter,
      });

      const tempScene = new THREE.Scene();
      tempScene.environment = environment;
      tempScene.background = new THREE.Color('#131b2c');

      const cam = new THREE.PerspectiveCamera(30, 1, 0.1, 20);
      const headPos = new THREE.Vector3();

      const key = new THREE.DirectionalLight(0xfff4e0, 3.15);
      key.position.set(2.2, 3.0, 2.6);
      const frontFill = new THREE.DirectionalLight(0xe2e8f0, 1.45);
      frontFill.position.set(0.2, 1.9, 2.8);
      const fill = new THREE.HemisphereLight(0xbae6fd, 0x1e293b, 1.95);
      const rim = new THREE.DirectionalLight(0x38bdf8, 2.4);
      rim.position.set(-2.2, 2.2, -2.0);
      tempScene.add(key, frontFill, fill, rim);

      const texSet = createArenaTextures('#0f172a', '#38bdf8', 1, 'citadel');
      shadowTex = texSet.shadowSprite;
      texSet.floorMap.dispose();
      texSet.floorRoughnessMap.dispose();
      texSet.floorBumpMap.dispose();
      texSet.glowSprite.dispose();

      const pixels = new Uint8Array(size * size * 4);
      const canvas = document.createElement('canvas');
      canvas.width = size;
      canvas.height = size;
      const ctx = canvas.getContext('2d');

      const srgbLut = new Uint8ClampedArray(256);
      for (let i = 0; i < 256; i++) {
        const lin = i / 255;
        const srgb = lin <= 0.0031308 ? lin * 12.92 : 1.055 * Math.pow(lin, 1 / 2.4) - 0.055;
        srgbLut[i] = Math.min(255, Math.round(srgb * 255));
      }

      const prevClearColor = new THREE.Color();

      for (let i = 0; i < pendingSpecs.length; i++) {
        if (isCancelled?.()) break;
        const spec = pendingSpecs[i];
        const rig = new FighterRig(spec, shadowTex, 'classic');
        rig.contactShadow.visible = false;
        rig.setAnimationState('idle', null);
        rig.update(0, 0, 0, false, 0);
        tempScene.add(rig.rootGroup);
        rig.rootGroup.updateMatrixWorld(true);
        rig.getBoneWorldPosition('head', headPos);

        const lookY = headPos.y + 0.015 * spec.scale;
        cam.position.set(0.18 * spec.scale, lookY + 0.04 * spec.scale, 1.35 * spec.scale);
        cam.lookAt(0, lookY, 0);
        cam.updateMatrixWorld(true);

        rim.color.set(spec.palette.emissive);

        const prevTarget = renderer.getRenderTarget();
        const prevClearAlpha = renderer.getClearAlpha();
        renderer.getClearColor(prevClearColor);

        try {
          renderer.setRenderTarget(rt);
          renderer.setClearColor('#131b2c', 1);
          renderer.clear(true, true, true);
          renderer.render(tempScene, cam);

          if (ctx) {
            renderer.readRenderTargetPixels(rt, 0, 0, size, size, pixels);
            if (hasVisibleCapturedPixels(pixels)) {
              const imgData = ctx.createImageData(size, size);
              for (let y = 0; y < size; y++) {
                const srcRow = (size - 1 - y) * size * 4;
                const dstRow = y * size * 4;
                for (let x = 0; x < size * 4; x += 4) {
                  imgData.data[dstRow + x] = srgbLut[pixels[srcRow + x]];
                  imgData.data[dstRow + x + 1] = srgbLut[pixels[srcRow + x + 1]];
                  imgData.data[dstRow + x + 2] = srgbLut[pixels[srcRow + x + 2]];
                  imgData.data[dstRow + x + 3] = pixels[srcRow + x + 3];
                }
              }
              ctx.putImageData(imgData, 0, 0);

              const grad = ctx.createRadialGradient(
                size * 0.5,
                size * 0.42,
                size * 0.24,
                size * 0.5,
                size * 0.5,
                size * 0.7,
              );
              grad.addColorStop(0, 'rgba(0,0,0,0)');
              grad.addColorStop(1, 'rgba(2,6,23,0.58)');
              ctx.fillStyle = grad;
              ctx.fillRect(0, 0, size, size);

              cachedPortraits[spec.id] = canvas.toDataURL('image/png');
            }
          }
        } finally {
          renderer.setRenderTarget(prevTarget);
          renderer.setClearColor(prevClearColor, prevClearAlpha);
          tempScene.remove(rig.rootGroup);
          rig.dispose();
        }

        // Batch UI updates every 4 portraits and yield generously between characters so Android taps stay fluid
        if ((i + 1) % 4 === 0 || i === pendingSpecs.length - 1) {
          onUpdate?.({ ...cachedPortraits });
        }
        await new Promise<void>((resolve) => window.setTimeout(resolve, 90));
      }
    } catch (error) {
      console.warn('3D portrait background upgrade skipped:', error);
    } finally {
      try {
        shadowTex?.dispose();
        rt?.dispose();
      } catch {
        // Ignore cleanup errors if renderer already disposed
      }
    }
  })();

  return { ...cachedPortraits } as Record<FighterId, string>;
}
