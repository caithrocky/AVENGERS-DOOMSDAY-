import * as THREE from 'three';

let sharedToonGrad: THREE.DataTexture | null = null;
const outlineMatCache = new Map<string, THREE.MeshLambertMaterial>();

/**
 * Shared 4-band crisp anime cel-shading gradient map for MeshToonMaterial.
 */
export function getAnimeToonGradientMap(): THREE.DataTexture {
  if (sharedToonGrad) return sharedToonGrad;
  const bands = new Uint8Array([64, 142, 212, 255]);
  const tex = new THREE.DataTexture(bands, 4, 1, THREE.RedFormat);
  tex.colorSpace = THREE.NoColorSpace;
  tex.minFilter = THREE.NearestFilter;
  tex.magFilter = THREE.NearestFilter;
  tex.generateMipmaps = false;
  tex.needsUpdate = true;
  sharedToonGrad = tex;
  return tex;
}

export type AnimeShaderSkin = 'classic' | 'awakened' | 'shadow_ink';

/**
 * Enhances a textured MeshStandard/Physical material with Guilty-Gear-inspired
 * 3-band anime cel-step quantization, crisp stylized rim light, and optional
 * luminance-preserving anime skin recoloring (Awakened Gold / Crimson Ink).
 */
export function enhanceAnimeCelMaterial<T extends THREE.MeshStandardMaterial>(
  mat: T,
  rimColorHex: string,
  rimStrength = 0.34,
  shadowTintHex = '#1e1b4b',
  skinMode: AnimeShaderSkin = 'classic',
): T {
  const rimCol = new THREE.Color(rimColorHex);
  const shadowTint = new THREE.Color(shadowTintHex);
  const modeInt = skinMode === 'awakened' ? 1 : skinMode === 'shadow_ink' ? 2 : 0;
  mat.customProgramCacheKey = () =>
    `anime-cel-${rimColorHex}-${rimStrength.toFixed(2)}-${shadowTintHex}-${modeInt}`;

  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uAnimeRimColor = { value: rimCol };
    shader.uniforms.uAnimeRimStrength = { value: rimStrength };
    shader.uniforms.uAnimeShadowTint = { value: shadowTint };
    shader.uniforms.uAnimeSkinMode = { value: modeInt };

    shader.fragmentShader =
      `uniform vec3 uAnimeRimColor;\nuniform float uAnimeRimStrength;\nuniform vec3 uAnimeShadowTint;\nuniform float uAnimeSkinMode;\n` +
      shader.fragmentShader.replace(
        '#include <dithering_fragment>',
        `
        vec3 baseCol = gl_FragColor.rgb;
        if ( uAnimeSkinMode > 0.5 && uAnimeSkinMode < 1.5 ) {
          float luma = dot( baseCol, vec3( 0.299, 0.587, 0.114 ) );
          vec3 goldPalette = mix( vec3( 0.85, 0.52, 0.08 ), vec3( 1.0, 0.92, 0.48 ), smoothstep( 0.16, 0.62, luma ) );
          baseCol = mix( baseCol, goldPalette * ( 0.62 + luma * 0.82 ), 0.80 );
        } else if ( uAnimeSkinMode >= 1.5 ) {
          float luma = dot( baseCol, vec3( 0.299, 0.587, 0.114 ) );
          vec3 noirPalette = mix( vec3( 0.08, 0.08, 0.11 ), vec3( 0.92, 0.14, 0.25 ), smoothstep( 0.20, 0.56, luma ) );
          baseCol = mix( baseCol, noirPalette, 0.84 );
        }
        vec3 nCel = normalize( normal );
        vec3 vCel = normalize( vViewPosition );
        float keyCos = clamp( dot( nCel, normalize( vec3( 0.45, 0.72, 0.65 ) ) ) * 0.5 + 0.5, 0.0, 1.0 );
        float band1 = smoothstep( 0.34, 0.38, keyCos );
        float band2 = smoothstep( 0.70, 0.74, keyCos );
        float celRamp = 0.76 + band1 * 0.22 + band2 * 0.14;
        vec3 shaded = baseCol * celRamp;
        shaded = mix( shaded * ( 0.84 + 0.22 * uAnimeShadowTint ), shaded, band1 );
        float ndotv = clamp( 1.0 - max( dot( nCel, vCel ), 0.0 ), 0.0, 1.0 );
        float sharpRim = smoothstep( 0.62, 0.76, ndotv ) * uAnimeRimStrength;
        gl_FragColor.rgb = min( shaded + uAnimeRimColor * sharpRim * ( 0.45 + 0.55 * band1 ), vec3( 0.98 ) );
        #include <dithering_fragment>
        `,
      );
  };
  return mat;
}

/**
 * Anime cel-shaded skin material: replaces muddy dark shadows with warm peach/crimson anime shadows
 * and crisp highlights while preventing aura light blowout.
 */
export function enhanceAnimeSkinMaterial<T extends THREE.MeshStandardMaterial>(
  mat: T,
  warmShadowHex = '#9a3412',
  strength = 0.32,
): T {
  const warmCol = new THREE.Color(warmShadowHex);
  mat.customProgramCacheKey = () => `anime-skin-${warmShadowHex}-${strength.toFixed(2)}`;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uAnimeSkinWarm = { value: warmCol };
    shader.uniforms.uAnimeSkinStrength = { value: strength };
    shader.fragmentShader =
      `uniform vec3 uAnimeSkinWarm;\nuniform float uAnimeSkinStrength;\n` +
      shader.fragmentShader.replace(
        '#include <dithering_fragment>',
        `
        vec3 nSk = normalize( normal );
        vec3 vSk = normalize( vViewPosition );
        vec3 clampedBase = min( gl_FragColor.rgb, vec3( 0.94, 0.84, 0.78 ) );
        float ndl = clamp( dot( nSk, normalize( vec3( 0.38, 0.68, 0.72 ) ) ) * 0.5 + 0.5, 0.0, 1.0 );
        float celTerm = smoothstep( 0.42, 0.46, ndl );
        float hiTerm = smoothstep( 0.78, 0.83, ndl );
        vec3 warmShadow = mix( clampedBase * 0.78 + uAnimeSkinWarm * 0.14, clampedBase * 1.02, celTerm );
        warmShadow += vec3( 0.06, 0.04, 0.02 ) * hiTerm;
        float rim = smoothstep( 0.68, 0.82, 1.0 - max( dot( nSk, vSk ), 0.0 ) );
        gl_FragColor.rgb = min( mix( clampedBase, warmShadow, 0.75 ) + uAnimeSkinWarm * rim * uAnimeSkinStrength * 0.32, vec3( 0.95 ) );
        #include <dithering_fragment>
        `,
      );
  };
  return mat;
}

/**
 * Shared inverted-hull anime ink outline material (works on both regular Mesh and SkinnedMesh).
 * Uses MeshLambertMaterial so objectNormal, beginnormal_vertex, and skinnormal_vertex
 * are always defined by Three.js before begin_vertex / skinning_vertex.
 */
export function getAnimeOutlineMaterial(
  thickness = 0.0065,
  inkColor = '#07090f',
): THREE.MeshLambertMaterial {
  const key = `${thickness.toFixed(4)}:${inkColor}`;
  const cached = outlineMatCache.get(key);
  if (cached) return cached;

  const outlineCol = new THREE.Color(inkColor);
  const mat = new THREE.MeshLambertMaterial({
    color: '#000000',
    emissive: inkColor,
    side: THREE.BackSide,
    toneMapped: false,
  });
  mat.customProgramCacheKey = () => `anime-outline-${key}`;
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uOutlineWidth = { value: thickness };
    shader.uniforms.uOutlineColor = { value: outlineCol };
    shader.vertexShader =
      `uniform float uOutlineWidth;\n` +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `
        #include <begin_vertex>
        float nLen = length( objectNormal );
        vec3 safeN = nLen > 0.0001 ? objectNormal / nLen : vec3( 0.0, 1.0, 0.0 );
        transformed += safeN * uOutlineWidth;
        `,
      );
    shader.fragmentShader =
      `uniform vec3 uOutlineColor;\n` +
      shader.fragmentShader.replace(
        '#include <dithering_fragment>',
        `
        gl_FragColor = vec4( uOutlineColor, 1.0 );
        #include <dithering_fragment>
        `,
      );
  };

  outlineMatCache.set(key, mat);
  return mat;
}

/**
 * Attaches an anime ink contour outline sibling mesh onto a rigid mesh.
 */
export function attachAnimeOutline(
  mesh: THREE.Mesh,
  thickness = 0.006,
  inkColor = '#07090f',
): THREE.Mesh {
  const outlineMat = getAnimeOutlineMaterial(thickness, inkColor);
  const outline = new THREE.Mesh(mesh.geometry, outlineMat);
  outline.name = '__anime_outline__';
  outline.castShadow = false;
  outline.receiveShadow = false;
  mesh.add(outline);
  return outline;
}

/**
 * Attaches a skeleton-bound anime ink contour outline onto a SkinnedMesh.
 */
export function attachSkinnedAnimeOutline(
  skinned: THREE.SkinnedMesh,
  thickness = 0.0068,
  inkColor = '#07090f',
): THREE.SkinnedMesh {
  const outlineMat = getAnimeOutlineMaterial(thickness, inkColor);
  const outline = new THREE.SkinnedMesh(skinned.geometry, outlineMat);
  outline.name = '__anime_outline__';
  outline.frustumCulled = false;
  outline.castShadow = false;
  outline.receiveShadow = false;
  outline.bind(skinned.skeleton);
  if (skinned.parent) {
    skinned.parent.add(outline);
  }
  return outline;
}

/**
 * Generates a crisp 100% offline 1600x768 anime dusk panorama CanvasTexture for the
 * Neo-Tokyo Sanctum battleground (gradient dusk sky, stylized anime clouds, shrine moon,
 * Mount Fuji silhouette, glowing neon skyline, and monumental crimson Torii gate).
 */
export function createAnimeSanctumSkyboxTexture(maxAnisotropy: number): THREE.CanvasTexture {
  const w = 1600;
  const h = 768;
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d')!;

  // 1. Anime twilight gradient sky
  const skyGrad = ctx.createLinearGradient(0, 0, 0, h);
  skyGrad.addColorStop(0, '#0f0724');
  skyGrad.addColorStop(0.32, '#2d124c');
  skyGrad.addColorStop(0.64, '#7f1d4e');
  skyGrad.addColorStop(0.88, '#ea580c');
  skyGrad.addColorStop(1, '#fbbf24');
  ctx.fillStyle = skyGrad;
  ctx.fillRect(0, 0, w, h);

  // 2. Crisp anime stars in upper sky
  for (let i = 0; i < 110; i++) {
    const sx = ((i * 197 + 41) % w);
    const sy = ((i * 89 + 19) % Math.floor(h * 0.48));
    const r = i % 5 === 0 ? 2.2 : 1.1;
    ctx.fillStyle = i % 7 === 0 ? 'rgba(253, 224, 71, 0.85)' : 'rgba(248, 250, 252, 0.72)';
    ctx.beginPath();
    ctx.arc(sx, sy, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // 3. Giant stylized anime full moon + crimson halo behind the center shrine
  const moonX = w * 0.5;
  const moonY = h * 0.34;
  const moonGlow = ctx.createRadialGradient(moonX, moonY, 60, moonX, moonY, 210);
  moonGlow.addColorStop(0, 'rgba(254, 240, 138, 0.9)');
  moonGlow.addColorStop(0.45, 'rgba(251, 113, 133, 0.28)');
  moonGlow.addColorStop(1, 'rgba(251, 113, 133, 0)');
  ctx.fillStyle = moonGlow;
  ctx.beginPath();
  ctx.arc(moonX, moonY, 210, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#fef3c7';
  ctx.beginPath();
  ctx.arc(moonX, moonY, 84, 0, Math.PI * 2);
  ctx.fill();

  // 4. Stylized anime cumulus clouds (bold stepped cel bands)
  const drawAnimeCloud = (cx: number, cy: number, scale: number) => {
    ctx.fillStyle = 'rgba(254, 205, 211, 0.26)';
    ctx.beginPath();
    ctx.ellipse(cx, cy - 10 * scale, 130 * scale, 34 * scale, 0, 0, Math.PI * 2);
    ctx.ellipse(cx - 72 * scale, cy + 4 * scale, 82 * scale, 26 * scale, 0, 0, Math.PI * 2);
    ctx.ellipse(cx + 80 * scale, cy + 6 * scale, 76 * scale, 24 * scale, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(59, 7, 100, 0.42)';
    ctx.beginPath();
    ctx.ellipse(cx, cy + 12 * scale, 132 * scale, 20 * scale, 0, 0, Math.PI * 2);
    ctx.fill();
  };
  drawAnimeCloud(320, 210, 1.1);
  drawAnimeCloud(1270, 185, 1.25);
  drawAnimeCloud(820, 155, 0.9);

  // 5. Distant volcanic mountain silhouette
  ctx.fillStyle = '#1e1035';
  ctx.beginPath();
  ctx.moveTo(0, h * 0.72);
  ctx.lineTo(260, h * 0.56);
  ctx.lineTo(520, h * 0.68);
  ctx.lineTo(740, h * 0.47);
  ctx.lineTo(860, h * 0.47);
  ctx.lineTo(1090, h * 0.67);
  ctx.lineTo(1360, h * 0.54);
  ctx.lineTo(w, h * 0.7);
  ctx.lineTo(w, h);
  ctx.lineTo(0, h);
  ctx.closePath();
  ctx.fill();

  // Snow-cap cel highlight on central peak
  ctx.fillStyle = 'rgba(253, 186, 116, 0.42)';
  ctx.beginPath();
  ctx.moveTo(740, h * 0.47);
  ctx.lineTo(860, h * 0.47);
  ctx.lineTo(905, h * 0.53);
  ctx.lineTo(820, h * 0.51);
  ctx.lineTo(765, h * 0.535);
  ctx.lineTo(695, h * 0.525);
  ctx.closePath();
  ctx.fill();

  // 6. Neo-Tokyo Anime Skyline Buildings with lit neon strips
  for (let i = 0; i < 36; i++) {
    const bx = i * 46 - 10;
    const bw = 34 + ((i * 17) % 28);
    const bh = 95 + ((i * 73) % 155);
    const by = h - bh - 50;
    ctx.fillStyle = i % 2 === 0 ? '#0c0a1f' : '#130e2c';
    ctx.fillRect(bx, by, bw, bh + 60);

    // Neon anime billboard windows
    ctx.fillStyle = i % 3 === 0 ? '#fb7185' : i % 3 === 1 ? '#38bdf8' : '#fbbf24';
    for (let wy = by + 16; wy < h - 85; wy += 18) {
      if ((wy + i) % 5 === 0) continue;
      ctx.fillRect(bx + 6, wy, bw - 12, 4);
    }
  }

  // 7. Monumental Crimson Anime Torii Shrine Silhouette framing the center
  ctx.fillStyle = '#090514';
  ctx.fillRect(w * 0.5 - 150, h * 0.37, 26, h * 0.44);
  ctx.fillRect(w * 0.5 + 124, h * 0.37, 26, h * 0.44);
  // Top kasagi beam
  ctx.fillStyle = '#be123c';
  ctx.beginPath();
  ctx.moveTo(w * 0.5 - 215, h * 0.34);
  ctx.quadraticCurveTo(w * 0.5, h * 0.385, w * 0.5 + 215, h * 0.34);
  ctx.lineTo(w * 0.5 + 195, h * 0.39);
  ctx.quadraticCurveTo(w * 0.5, h * 0.425, w * 0.5 - 195, h * 0.39);
  ctx.closePath();
  ctx.fill();
  ctx.fillRect(w * 0.5 - 172, h * 0.445, 344, 18);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(8, maxAnisotropy);
  tex.needsUpdate = true;
  return tex;
}
