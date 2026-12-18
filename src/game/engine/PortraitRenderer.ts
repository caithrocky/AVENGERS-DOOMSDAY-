import * as THREE from 'three';
import { FIGHTER_LIST } from '../roster';
import type { FighterId } from '../types';
import { FighterRig } from './FighterRig';
import { createArenaTextures } from './ProceduralTextures';

const cachedPortraits: Partial<Record<FighterId, string>> = {};

/**
 * Renders 100% offline studio-lit bust portraits of the actual 3D FighterRig models
 * using an offscreen WebGLRenderTarget so UI cards match 3D characters 1:1.
 */
export function captureFighterPortraits(
  renderer: THREE.WebGLRenderer,
  environment: THREE.Texture | null,
  onUpdate?: (portraits: Partial<Record<FighterId, string>>) => void,
): Record<FighterId, string> {
  const missing = FIGHTER_LIST.filter((f) => !cachedPortraits[f.id]);
  if (missing.length === 0) {
    return cachedPortraits as Record<FighterId, string>;
  }

  const size = 128;
  const rt = new THREE.WebGLRenderTarget(size, size, {
    format: THREE.RGBAFormat,
    type: THREE.UnsignedByteType,
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
  });

  const tempScene = new THREE.Scene();
  tempScene.environment = environment;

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
  const shadowTex = texSet.shadowSprite;
  texSet.floorMap.dispose();
  texSet.floorRoughnessMap.dispose();
  texSet.floorBumpMap.dispose();
  texSet.glowSprite.dispose();

  const pixels = new Uint8Array(size * size * 4);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  const prevTarget = renderer.getRenderTarget();
  const prevClearAlpha = renderer.getClearAlpha();
  const prevClearColor = new THREE.Color();
  renderer.getClearColor(prevClearColor);

  const srgbLut = new Uint8ClampedArray(256);
  for (let i = 0; i < 256; i++) {
    const lin = i / 255;
    const srgb = lin <= 0.0031308 ? lin * 12.92 : 1.055 * Math.pow(lin, 1 / 2.4) - 0.055;
    srgbLut[i] = Math.min(255, Math.round(srgb * 255));
  }

  void (async () => {
  for (const spec of missing) {
    const rig = new FighterRig(spec, shadowTex, 'classic');
    rig.contactShadow.visible = false;
    rig.setAnimationState('idle', null);
    rig.update(0.35, 0.28, 0, false, 0);
    tempScene.add(rig.rootGroup);
    rig.rootGroup.updateMatrixWorld(true);
    rig.getBoneWorldPosition('head', headPos);

    const lookY = headPos.y + 0.015 * spec.scale;
    cam.position.set(0.22 * spec.scale, lookY + 0.045 * spec.scale, 1.38 * spec.scale);
    cam.lookAt(0, lookY, 0);
    cam.updateMatrixWorld(true);

    rim.color.set(spec.palette.emissive);
    tempScene.background = new THREE.Color('#131b2c');

    renderer.setRenderTarget(rt);
    renderer.setClearColor('#131b2c', 1);
    renderer.clear(true, true, true);
    renderer.render(tempScene, cam);

    if (ctx) {
      renderer.readRenderTargetPixels(rt, 0, 0, size, size, pixels);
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

    tempScene.remove(rig.rootGroup);
    rig.dispose();
    onUpdate?.({ ...cachedPortraits });
    // Yield to Android WebView between characters so React can process taps and paints.
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
  }

  renderer.setRenderTarget(prevTarget);
  renderer.setClearColor(prevClearColor, prevClearAlpha);
  shadowTex.dispose();
  rt.dispose();
  })().catch((error) => {
    console.error('Background portrait generation failed:', error);
    try {
      renderer.setRenderTarget(prevTarget);
      renderer.setClearColor(prevClearColor, prevClearAlpha);
      shadowTex.dispose();
      rt.dispose();
    } catch { /* renderer may already be disposed */ }
  });

  return cachedPortraits as Record<FighterId, string>;
}
