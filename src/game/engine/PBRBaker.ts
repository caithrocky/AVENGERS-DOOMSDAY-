import * as THREE from 'three';

export interface PbrMaterialMaps {
  map: THREE.CanvasTexture;
  normalMap: THREE.DataTexture;
  roughnessMap: THREE.CanvasTexture;
}

/**
 * Converts a grayscale height canvas into a true tangent-space RGB normal map
 * using a 3x3 Sobel kernel, and optionally bakes cavity ambient-occlusion darkening
 * directly into an albedo canvas so crevices and armor seams pop in 3D lighting.
 */
export function bakeSobelNormalMap(
  heightCanvas: HTMLCanvasElement,
  strength = 3.2,
  repeatX = 1,
  repeatY = 1,
): THREE.DataTexture {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const ctx = heightCanvas.getContext('2d', { willReadFrequently: true })!;
  const src = ctx.getImageData(0, 0, w, h).data;
  const dst = new Uint8Array(w * h * 4);

  const sampleH = (x: number, y: number): number => {
    const cx = ((x % w) + w) % w;
    const cy = ((y % h) + h) % h;
    return src[(cy * w + cx) * 4] / 255;
  };

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = sampleH(x - 1, y - 1);
      const t = sampleH(x, y - 1);
      const tr = sampleH(x + 1, y - 1);
      const l = sampleH(x - 1, y);
      const r = sampleH(x + 1, y);
      const bl = sampleH(x - 1, y + 1);
      const b = sampleH(x, y + 1);
      const br = sampleH(x + 1, y + 1);

      const dX = (tr + 2 * r + br) - (tl + 2 * l + bl);
      const dY = (bl + 2 * b + br) - (tl + 2 * t + tr);

      let nx = -dX * strength;
      let ny = -dY * strength;
      let nz = 1.0;
      const invLen = 1 / Math.hypot(nx, ny, nz);
      nx *= invLen;
      ny *= invLen;
      nz *= invLen;

      const idx = (y * w + x) * 4;
      dst[idx] = Math.round((nx * 0.5 + 0.5) * 255);
      dst[idx + 1] = Math.round((ny * 0.5 + 0.5) * 255);
      dst[idx + 2] = Math.round((nz * 0.5 + 0.5) * 255);
      dst[idx + 3] = 255;
    }
  }

  const tex = new THREE.DataTexture(dst, w, h, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = repeatX > 1 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = repeatY > 1 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Derives a PBR roughness map from a heightfield: raised edges become smoother/more specular,
 * while recessed armor grooves & cloth folds stay matte.
 */
export function bakeRoughnessFromHeight(
  heightCanvas: HTMLCanvasElement,
  minRoughness = 0.2,
  maxRoughness = 0.78,
  repeatX = 1,
  repeatY = 1,
): THREE.CanvasTexture {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const srcCtx = heightCanvas.getContext('2d', { willReadFrequently: true })!;
  const src = srcCtx.getImageData(0, 0, w, h).data;

  const out = document.createElement('canvas');
  out.width = w;
  out.height = h;
  const outCtx = out.getContext('2d', { willReadFrequently: true })!;
  const img = outCtx.createImageData(w, h);

  for (let i = 0; i < w * h; i++) {
    const heightVal = src[i * 4] / 255;
    // Higher surfaces are slightly smoother; crevices are rougher
    const rVal = THREE.MathUtils.lerp(maxRoughness, minRoughness, Math.pow(heightVal, 0.85));
    const byte = Math.max(0, Math.min(255, Math.round(rVal * 255)));
    img.data[i * 4] = byte;
    img.data[i * 4 + 1] = byte;
    img.data[i * 4 + 2] = byte;
    img.data[i * 4 + 3] = 255;
  }
  outCtx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(out);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = repeatX > 1 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.wrapT = repeatY > 1 ? THREE.RepeatWrapping : THREE.ClampToEdgeWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

/**
 * Multiplies cavity ambient-occlusion darkening from a heightfield into an albedo canvas,
 * immediately giving armor panel bevels, scales, and skin pores grounded depth.
 */
export function applyCavityAoToAlbedo(
  albedoCanvas: HTMLCanvasElement,
  heightCanvas: HTMLCanvasElement,
  aoStrength = 0.42,
): void {
  const w = albedoCanvas.width;
  const h = albedoCanvas.height;
  const aCtx = albedoCanvas.getContext('2d', { willReadFrequently: true })!;
  const hCtx = heightCanvas.getContext('2d', { willReadFrequently: true })!;
  const aImg = aCtx.getImageData(0, 0, w, h);
  const hData = hCtx.getImageData(0, 0, w, h).data;
  const d = aImg.data;

  for (let i = 0; i < w * h; i++) {
    const hv = hData[i * 4] / 255;
    // Darken deep valleys (hv < 0.5) subtly; slightly brighten sharp edges (hv > 0.72)
    const cavity = hv < 0.5 ? 1 - (0.5 - hv) * 2 * aoStrength : 1 + Math.max(0, hv - 0.72) * 0.16;
    d[i * 4] = Math.min(255, Math.round(d[i * 4] * cavity));
    d[i * 4 + 1] = Math.min(255, Math.round(d[i * 4 + 1] * cavity));
    d[i * 4 + 2] = Math.min(255, Math.round(d[i * 4 + 2] * cavity));
  }
  aCtx.putImageData(aImg, 0, 0);
}

/**
 * Injects subtle Shadow Fight Arena Fresnel rim separation into any MeshStandard/PhysicalMaterial
 * so dark tactical suits (Black Panther, Widow, Winter Soldier, Venom, Doom) never look flat black,
 * without adding washed-out emissive bloom.
 */
export function enhanceHeroRimMaterial<T extends THREE.MeshStandardMaterial>(
  mat: T,
  rimColorHex: string,
  rimIntensity = 0.24,
  rimPower = 3.2,
): T {
  const rimCol = new THREE.Color(rimColorHex);
  mat.customProgramCacheKey = () => `hero-rim-${rimColorHex}-${rimIntensity.toFixed(2)}`;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uHeroRimColor = { value: rimCol };
    shader.uniforms.uHeroRimStrength = { value: rimIntensity };
    shader.uniforms.uHeroRimPower = { value: rimPower };
    shader.fragmentShader =
      `uniform vec3 uHeroRimColor;\nuniform float uHeroRimStrength;\nuniform float uHeroRimPower;\n` +
      shader.fragmentShader.replace(
        '#include <dithering_fragment>',
        `
        vec3 viewDirRim = normalize( vViewPosition );
        float rimNdotV = clamp( 1.0 - max( dot( normalize( normal ), viewDirRim ), 0.0 ), 0.0, 1.0 );
        float rimTerm = pow( rimNdotV, uHeroRimPower ) * uHeroRimStrength;
        gl_FragColor.rgb += uHeroRimColor * rimTerm * ( 0.45 + 0.55 * clamp( normalize( normal ).y * 0.5 + 0.5, 0.0, 1.0 ) );
        #include <dithering_fragment>
        `,
      );
  };
  return mat;
}
