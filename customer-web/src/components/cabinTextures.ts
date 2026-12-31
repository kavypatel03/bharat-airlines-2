import * as THREE from 'three';

export type MoodKey = 'SUNSET' | 'BOARDING' | 'NIGHT';

export const MOOD_PRESETS: Record<
  MoodKey,
  {
    label: string;
    ceiling: string;
    cove: string;
    coveIntensity: number;
    ambient: string;
    ambientIntensity: number;
    hemiTop: string;
    hemiBottom: string;
    hemiIntensity: number;
    sunColor: string;
    sunIntensity: number;
    windowTop: string;
    windowMid: string;
    windowHorizon: string;
    cloudTop: string;
    cloudShadow: string;
    fogColor: string;
    accentLight: string;
    exposure: number;
    bloomStrength: number;
    gradeTint: string;
    gradeSat: number;
    gradeContrast: number;
  }
> = {
  SUNSET: {
    label: 'Sunset Cruise',
    ceiling: '#f7e6d6',
    cove: '#ffba85',
    coveIntensity: 1.55,
    ambient: '#e8d7c6',
    ambientIntensity: 0.34,
    hemiTop: '#ffe9d4',
    hemiBottom: '#333f52',
    hemiIntensity: 1.32,
    sunColor: '#ffbe7d',
    sunIntensity: 2.35,
    windowTop: '#3c5b8c',
    windowMid: '#cf9e95',
    windowHorizon: '#ffd58e',
    cloudTop: '#ffe9cc',
    cloudShadow: '#647391',
    fogColor: '#dfd3c8',
    accentLight: '#ffc694',
    exposure: 1.06,
    bloomStrength: 0.24,
    gradeTint: '#fff3e4',
    gradeSat: 1.06,
    gradeContrast: 1.07,
  },
  BOARDING: {
    label: 'Boarding Warm',
    ceiling: '#ffffff',
    cove: '#f0e6d2',
    coveIntensity: 1.05,
    ambient: '#f7f6f2',
    ambientIntensity: 0.45,
    hemiTop: '#ffffff',
    hemiBottom: '#2d4642',
    hemiIntensity: 1.48,
    sunColor: '#fffaf0',
    sunIntensity: 1.85,
    windowTop: '#2b6cb0',
    windowMid: '#7cb5e5',
    windowHorizon: '#eaf4ff',
    cloudTop: '#ffffff',
    cloudShadow: '#9db8d4',
    fogColor: '#f3f1eb',
    accentLight: '#e5cf9c',
    exposure: 1.02,
    bloomStrength: 0.16,
    gradeTint: '#ffffff',
    gradeSat: 1.04,
    gradeContrast: 1.05,
  },
  NIGHT: {
    label: 'Starry Night',
    ceiling: '#1f3458',
    cove: '#78b4e8',
    coveIntensity: 1.65,
    ambient: '#182840',
    ambientIntensity: 0.28,
    hemiTop: '#4f7fb8',
    hemiBottom: '#101a28',
    hemiIntensity: 0.85,
    sunColor: '#8eb8ea',
    sunIntensity: 0.65,
    windowTop: '#050b1a',
    windowMid: '#0d1c38',
    windowHorizon: '#233b66',
    cloudTop: '#2c4166',
    cloudShadow: '#0a1222',
    fogColor: '#131f33',
    accentLight: '#8cc4f5',
    exposure: 1.02,
    bloomStrength: 0.34,
    gradeTint: '#e6efff',
    gradeSat: 1.08,
    gradeContrast: 1.1,
  },
};

function makeCanvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  return [canvas, canvas.getContext('2d', { willReadFrequently: true })!];
}

function finalizeTexture(
  canvas: HTMLCanvasElement,
  repeat?: [number, number],
  isColor = true
): THREE.CanvasTexture {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.anisotropy = 8;
  if (repeat) {
    tex.wrapS = THREE.RepeatWrapping;
    tex.wrapT = THREE.RepeatWrapping;
    tex.repeat.set(repeat[0], repeat[1]);
  }
  tex.needsUpdate = true;
  return tex;
}

/**
 * Converts a greyscale heightfield canvas (0..255) into a real RGB tangent-space Normal Map via Sobel filter!
 */
function heightToNormalMap(heightCanvas: HTMLCanvasElement, strength = 2.4, repeat?: [number, number]): THREE.CanvasTexture {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const src = heightCanvas.getContext('2d')!.getImageData(0, 0, w, h).data;
  const [nCanvas, nCtx] = makeCanvas(w, h);
  const out = nCtx.createImageData(w, h);
  const px = (x: number, y: number) => src[((((y + h) % h) * w + ((x + w) % w)) << 2)] / 255;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const tl = px(x - 1, y - 1), tc = px(x, y - 1), tr = px(x + 1, y - 1);
      const l = px(x - 1, y), r = px(x + 1, y);
      const bl = px(x - 1, y + 1), bc = px(x, y + 1), br = px(x + 1, y + 1);
      const dx = (tr + 2 * r + br) - (tl + 2 * l + bl);
      const dy = (bl + 2 * bc + br) - (tl + 2 * tc + tr);
      const nx = -dx * strength;
      const ny = -dy * strength;
      const nz = 1.0;
      const inv = 1 / Math.hypot(nx, ny, nz);
      const idx = (y * w + x) << 2;
      out.data[idx] = Math.round((nx * inv * 0.5 + 0.5) * 255);
      out.data[idx + 1] = Math.round((ny * inv * 0.5 + 0.5) * 255);
      out.data[idx + 2] = Math.round((nz * inv * 0.5 + 0.5) * 255);
      out.data[idx + 3] = 255;
    }
  }
  nCtx.putImageData(out, 0, 0);
  return finalizeTexture(nCanvas, repeat, false);
}

/**
 * Generates a linear roughness map from a heightfield (troughs rougher, crests smoother).
 */
function heightToRoughnessMap(
  heightCanvas: HTMLCanvasElement,
  roughMin: number,
  roughMax: number,
  repeat?: [number, number]
): THREE.CanvasTexture {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const src = heightCanvas.getContext('2d')!.getImageData(0, 0, w, h).data;
  const [rCanvas, rCtx] = makeCanvas(w, h);
  const out = rCtx.createImageData(w, h);
  for (let i = 0; i < w * h; i++) {
    const hv = src[i << 2] / 255;
    const rv = Math.max(0, Math.min(1, roughMax - hv * (roughMax - roughMin)));
    const b = Math.round(rv * 255);
    const idx = i << 2;
    out.data[idx] = b;
    out.data[idx + 1] = b;
    out.data[idx + 2] = b;
    out.data[idx + 3] = 255;
  }
  rCtx.putImageData(out, 0, 0);
  return finalizeTexture(rCanvas, repeat, false);
}

/**
 * Generates subtle baked crevice AO map from a heightfield (troughs slightly darkened).
 */
function heightToAoMap(heightCanvas: HTMLCanvasElement, intensity = 0.42, repeat?: [number, number]): THREE.CanvasTexture {
  const w = heightCanvas.width;
  const h = heightCanvas.height;
  const src = heightCanvas.getContext('2d')!.getImageData(0, 0, w, h).data;
  const [aCanvas, aCtx] = makeCanvas(w, h);
  const out = aCtx.createImageData(w, h);
  for (let i = 0; i < w * h; i++) {
    const hv = src[i << 2] / 255;
    const ao = Math.round((1 - (1 - hv) * intensity) * 255);
    const idx = i << 2;
    out.data[idx] = ao;
    out.data[idx + 1] = ao;
    out.data[idx + 2] = ao;
    out.data[idx + 3] = 255;
  }
  aCtx.putImageData(out, 0, 0);
  return finalizeTexture(aCanvas, repeat, false);
}

function hash2(x: number, y: number): number {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function fbm(x: number, y: number): number {
  let v = 0;
  let amp = 0.5;
  let freq = 1;
  for (let o = 0; o < 4; o++) {
    const ix = Math.floor(x * freq);
    const iy = Math.floor(y * freq);
    const fx = x * freq - ix;
    const fy = y * freq - iy;
    const u = fx * fx * (3 - 2 * fx);
    const w = fy * fy * (3 - 2 * fy);
    const a = hash2(ix, iy), b = hash2(ix + 1, iy);
    const c = hash2(ix, iy + 1), d = hash2(ix + 1, iy + 1);
    v += amp * (a + (b - a) * u + (c - a) * w + (a - b - c + d) * u * w);
    freq *= 2.02;
    amp *= 0.5;
  }
  return v;
}

export interface PbrMapSet {
  map: THREE.CanvasTexture;
  normalMap: THREE.CanvasTexture;
  roughnessMap: THREE.CanvasTexture;
  aoMap: THREE.CanvasTexture;
}

export interface StaticCabinTextures {
  carpet: PbrMapSet;
  peFabric: PbrMapSet;
  ecoFabric: PbrMapSet;
  bizLeather: PbrMapSet;
  headrestLeather: PbrMapSet;
  wallLiner: PbrMapSet;
  walnut: PbrMapSet;
  pillowFabric: THREE.CanvasTexture;
  blanketRib: THREE.CanvasTexture;
  dadoLouver: THREE.CanvasTexture;
  bulkhead: THREE.CanvasTexture;
  suiteFiligree: THREE.CanvasTexture;
  suiteFiligreeNormal: THREE.CanvasTexture;
  curtainVelvet: THREE.CanvasTexture;
  ecoRearDetail: THREE.CanvasTexture;
  antimacassar: THREE.CanvasTexture;
  psuStrip: THREE.CanvasTexture;
  powerPanel: THREE.CanvasTexture;
  floorTrack: THREE.CanvasTexture;
  dispose: () => void;
}

export function createStaticCabinTextures(): StaticCabinTextures {
  const disposables: THREE.Texture[] = [];
  const track = <T extends THREE.Texture>(t: T): T => {
    disposables.push(t);
    return t;
  };
  const packPbr = (
    c: HTMLCanvasElement,
    h: HTMLCanvasElement,
    nStrength: number,
    rMin: number,
    rMax: number,
    aoInt: number,
    repeat?: [number, number]
  ): PbrMapSet => ({
    map: track(finalizeTexture(c, repeat, true)),
    normalMap: track(heightToNormalMap(h, nStrength, repeat)),
    roughnessMap: track(heightToRoughnessMap(h, rMin, rMax, repeat)),
    aoMap: track(heightToAoMap(h, aoInt, repeat)),
  });

  // 1. Balanced Beige-Ivory & Subtle Emerald-Gold Bordered Woven Cabin Carpet (25% Beige / subtle brand accent)
  const [cc, cCtx] = makeCanvas(128, 128);
  const [ch, chCtx] = makeCanvas(128, 128);
  cCtx.fillStyle = '#0f3d37';
  cCtx.fillRect(0, 0, 128, 128);
  chCtx.fillStyle = '#707070';
  chCtx.fillRect(0, 0, 128, 128);
  for (let i = -128; i < 256; i += 4) {
    const n = hash2(i, 7);
    cCtx.strokeStyle =
      n > 0.78
        ? 'rgba(200, 169, 106, 0.24)'
        : n < 0.28
          ? 'rgba(6, 26, 23, 0.36)'
          : 'rgba(28, 86, 78, 0.28)';
    cCtx.lineWidth = n > 0.86 ? 1.6 : 1.0;
    cCtx.beginPath();
    cCtx.moveTo(i, 0);
    cCtx.lineTo(i + 64, 128);
    cCtx.stroke();
    const hv = Math.round(75 + n * 120);
    chCtx.strokeStyle = `rgb(${hv},${hv},${hv})`;
    chCtx.lineWidth = 1.2;
    chCtx.beginPath();
    chCtx.moveTo(i, 0);
    chCtx.lineTo(i + 64, 128);
    chCtx.stroke();
  }
  const carpet = packPbr(cc, ch, 1.8, 0.84, 0.98, 0.38, [12, 4]);

  // 2. Premium Economy Tailored Warm Beige-Stone & Emerald Micro-Weave
  const [pc, pCtx] = makeCanvas(128, 128);
  const [ph, phCtx] = makeCanvas(128, 128);
  const pg = pCtx.createLinearGradient(0, 0, 0, 128);
  pg.addColorStop(0, '#184b44');
  pg.addColorStop(0.55, '#123d37');
  pg.addColorStop(1, '#0d2e2a');
  pCtx.fillStyle = pg;
  pCtx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 2) {
    for (let x = 0; x < 128; x += 2) {
      const n = hash2(x * 0.8, y * 0.8);
      if (n > 0.68) {
        pCtx.fillStyle = `rgba(220, 204, 172, ${((n - 0.68) * 0.65).toFixed(2)})`;
        pCtx.fillRect(x, y, 1.5, 1.5);
      } else if (n < 0.22) {
        pCtx.fillStyle = 'rgba(5, 22, 20, 0.30)';
        pCtx.fillRect(x, y, 2, 2);
      }
      const hv = Math.round(92 + n * 110 + (y % 4 === 0 ? 16 : -10));
      phCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
      phCtx.fillRect(x, y, 2, 2);
    }
  }
  const peFabric = packPbr(pc, ph, 1.8, 0.74, 0.94, 0.32, [2, 2]);

  // 3. Economy Tailored Crisp Warm Beige-Linen Weave (light, airy — zero heavy dark color!)
  const [ec, eCtx] = makeCanvas(128, 128);
  const [eh, ehCtx] = makeCanvas(128, 128);
  eCtx.fillStyle = '#e6ddd0';
  eCtx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 2) {
    for (let x = 0; x < 128; x += 2) {
      const twill = ((x + y) % 8 < 4) ? 0.14 : -0.1;
      const n = hash2(x, y);
      const val = Math.max(0, Math.min(1, 0.5 + twill + (n - 0.5) * 0.3));
      eCtx.fillStyle = val > 0.65 ? 'rgba(255, 252, 246, 0.42)' : val < 0.32 ? 'rgba(182, 166, 140, 0.28)' : 'rgba(200, 169, 106, 0.08)';
      eCtx.fillRect(x, y, 2, 2);
      const hv = Math.round(val * 255);
      ehCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
      ehCtx.fillRect(x, y, 2, 2);
    }
  }
  const ecoFabric = packPbr(ec, eh, 1.6, 0.78, 0.96, 0.28, [2, 2]);

  // 4. Business Class Diamond-Quilted Crisp Ivory-White Nappa Leather
  const [bc, bCtx] = makeCanvas(128, 128);
  const [bh, bhCtx] = makeCanvas(128, 128);
  bCtx.fillStyle = '#f6f3ed';
  bCtx.fillRect(0, 0, 128, 128);
  bhCtx.fillStyle = '#d8d8d8';
  bhCtx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 2) {
    for (let x = 0; x < 128; x += 2) {
      const fn = fbm(x * 0.12, y * 0.12);
      bCtx.fillStyle = fn > 0.52 ? 'rgba(255,255,255,0.2)' : 'rgba(184,168,142,0.06)';
      bCtx.fillRect(x, y, 2, 2);
      const g = Math.round(192 + fn * 42);
      bhCtx.fillStyle = `rgb(${g},${g},${g})`;
      bhCtx.fillRect(x, y, 2, 2);
    }
  }
  bCtx.strokeStyle = 'rgba(186, 152, 92, 0.36)';
  bCtx.lineWidth = 1.2;
  bhCtx.strokeStyle = '#222222';
  bhCtx.lineWidth = 2.5;
  for (let i = -128; i < 256; i += 32) {
    bCtx.beginPath(); bCtx.moveTo(i, 0); bCtx.lineTo(i + 128, 128); bCtx.moveTo(i + 128, 0); bCtx.lineTo(i, 128); bCtx.stroke();
    bhCtx.beginPath(); bhCtx.moveTo(i, 0); bhCtx.lineTo(i + 128, 128); bhCtx.moveTo(i + 128, 0); bhCtx.lineTo(i, 128); bhCtx.stroke();
  }
  const bizLeather = packPbr(bc, bh, 2.4, 0.38, 0.72, 0.42, [1.5, 1.5]);

  // 5. Supple Brand Emerald-Slate Matte Headrest Leather (crisp accent!)
  const [hc, hCtx] = makeCanvas(128, 128);
  const [hh, hhCtx] = makeCanvas(128, 128);
  hCtx.fillStyle = '#0e3d37';
  hCtx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 2) {
    for (let x = 0; x < 128; x += 2) {
      const fn = fbm(x * 0.16, y * 0.16);
      hCtx.fillStyle = fn > 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(4,18,16,0.08)';
      hCtx.fillRect(x, y, 2, 2);
      const hv = Math.round(132 + fn * 65);
      hhCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
      hhCtx.fillRect(x, y, 2, 2);
    }
  }
  const headrestLeather = packPbr(hc, hh, 0.4, 0.52, 0.72, 0.14);

  // 6. Crisp Architectural White Composite Cabin Wall Liner (25% White!)
  const [wc, wCtx] = makeCanvas(128, 128);
  const [wh, whCtx] = makeCanvas(128, 128);
  wCtx.fillStyle = '#f8f7f3';
  wCtx.fillRect(0, 0, 128, 128);
  for (let y = 0; y < 128; y += 2) {
    for (let x = 0; x < 128; x += 2) {
      const fn = fbm(x * 0.08, y * 0.08);
      const tint = Math.round(244 + (fn - 0.5) * 8);
      wCtx.fillStyle = `rgb(${tint},${tint - 1},${tint - 4})`;
      wCtx.fillRect(x, y, 2, 2);
      const hv = Math.round(120 + fn * 45);
      whCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
      whCtx.fillRect(x, y, 2, 2);
    }
  }
  const wallLiner = packPbr(wc, wh, 0.5, 0.34, 0.5, 0.1, [6, 3]);

  // 7. Rich Glossy Walnut Marquetry Wood Console
  const [wlc, wlCtx] = makeCanvas(256, 256);
  const [wlh, wlhCtx] = makeCanvas(256, 256);
  const wg = wlCtx.createLinearGradient(0, 0, 256, 256);
  wg.addColorStop(0, '#5a3824');
  wg.addColorStop(0.5, '#784c32');
  wg.addColorStop(1, '#472b1b');
  wlCtx.fillStyle = wg;
  wlCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 2) {
    const wave = Math.sin(y * 0.16) * 0.5 + fbm(y * 0.05, 1.3) * 0.5;
    wlCtx.fillStyle = `rgba(28, 12, 5, ${(0.08 + wave * 0.18).toFixed(2)})`;
    wlCtx.fillRect(0, y, 256, 1.5);
    const hv = Math.round(100 + wave * 120);
    wlhCtx.fillStyle = `rgb(${hv},${hv},${hv})`;
    wlhCtx.fillRect(0, y, 256, 2);
  }
  const walnut = packPbr(wlc, wlh, 1.6, 0.16, 0.34, 0.25);

  // Supporting refined textures
  const [pilC, pilCtx] = makeCanvas(256, 256);
  pilCtx.fillStyle = '#c8bab2';
  pilCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 2) {
    pilCtx.fillStyle = y % 4 === 0 ? 'rgba(255,248,242,0.08)' : 'rgba(84,70,62,0.08)';
    pilCtx.fillRect(0, y, 256, 1);
  }
  const pillowFabric = track(finalizeTexture(pilC, [2, 2], true));

  const [bkC, bkCtx] = makeCanvas(256, 256);
  bkCtx.fillStyle = '#6c7484';
  bkCtx.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 4) {
    bkCtx.fillStyle = y % 8 === 0 ? 'rgba(230,234,242,0.18)' : 'rgba(28,32,42,0.22)';
    bkCtx.fillRect(0, y, 256, 2);
  }
  const blanketRib = track(finalizeTexture(bkC, [2, 2], true));

  const [dC, dCtx] = makeCanvas(256, 256);
  dCtx.fillStyle = '#d4cdc2';
  dCtx.fillRect(0, 0, 256, 256);
  for (let x = 0; x < 256; x += 8) {
    dCtx.fillStyle = '#999287';
    dCtx.fillRect(x, 12, 3, 232);
    dCtx.fillStyle = '#e7e2da';
    dCtx.fillRect(x + 3, 12, 2, 232);
  }
  const dadoLouver = track(finalizeTexture(dC, [16, 1], true));

  // Balanced White/Beige Marble & Royal Gold Architectural Bulkhead
  const [blkC, blkCtx] = makeCanvas(1024, 512);
  const bhG = blkCtx.createLinearGradient(0, 0, 1024, 512);
  bhG.addColorStop(0, '#f4efe6');
  bhG.addColorStop(0.5, '#fcfbf8');
  bhG.addColorStop(1, '#eae1d2');
  blkCtx.fillStyle = bhG;
  blkCtx.fillRect(0, 0, 1024, 512);
  for (let x = 0; x < 1024; x += 24) {
    blkCtx.fillStyle = x % 48 === 0 ? 'rgba(255,255,255,0.45)' : 'rgba(200,169,106,0.08)';
    blkCtx.fillRect(x, 0, 10, 512);
  }
  // Crisp outer royal gold frame & emerald center band
  blkCtx.strokeStyle = '#c8a96a';
  blkCtx.lineWidth = 6;
  blkCtx.strokeRect(36, 36, 952, 440);
  blkCtx.fillStyle = '#0e3d37';
  blkCtx.fillRect(280, 212, 464, 4);
  blkCtx.fillStyle = '#c8a96a';
  blkCtx.fillRect(360, 316, 304, 2.5);
  blkCtx.textAlign = 'center';
  blkCtx.fillStyle = '#c8a96a';
  blkCtx.font = 'bold 98px Georgia, serif';
  blkCtx.fillText('भारत', 512, 184);
  blkCtx.fillStyle = '#0e3d37';
  blkCtx.font = '700 30px sans-serif';
  blkCtx.fillText('BHARAT AIRLINES', 512, 268);
  blkCtx.fillStyle = '#7c6a4a';
  blkCtx.font = '600 18px sans-serif';
  blkCtx.fillText('BOEING 787-9 DREAMLINER', 512, 298);
  const bulkhead = track(finalizeTexture(blkC, undefined, true));

  // Detailed Architectural White-Beige & Emerald Filigree Divider Panel with Royal Gold Inlay
  const [sfC, sfCtx] = makeCanvas(512, 512);
  const [sfH, sfHCtx] = makeCanvas(512, 512);
  const sfG = sfCtx.createLinearGradient(0, 0, 512, 512);
  sfG.addColorStop(0, '#f3eee4');
  sfG.addColorStop(0.5, '#eae2d3');
  sfG.addColorStop(1, '#e1d7c4');
  sfCtx.fillStyle = sfG;
  sfCtx.fillRect(0, 0, 512, 512);
  // Inner emerald silk-inset framed window panel
  sfCtx.fillStyle = '#0e3d37';
  sfCtx.fillRect(46, 46, 420, 420);
  sfHCtx.fillStyle = '#707070';
  sfHCtx.fillRect(0, 0, 512, 512);
  sfCtx.strokeStyle = 'rgba(200, 169, 106, 0.52)';
  sfCtx.lineWidth = 2;
  sfHCtx.strokeStyle = '#dcdcdc';
  sfHCtx.lineWidth = 3;
  for (let y = 64; y <= 448; y += 64) {
    for (let x = 64; x <= 448; x += 64) {
      sfCtx.beginPath();
      sfCtx.moveTo(x, y - 24);
      sfCtx.quadraticCurveTo(x + 24, y, x, y + 24);
      sfCtx.quadraticCurveTo(x - 24, y, x, y - 24);
      sfCtx.stroke();
      sfHCtx.beginPath();
      sfHCtx.moveTo(x, y - 24);
      sfHCtx.quadraticCurveTo(x + 24, y, x, y + 24);
      sfHCtx.quadraticCurveTo(x - 24, y, x, y - 24);
      sfHCtx.stroke();
    }
  }
  sfCtx.strokeStyle = '#c8a96a';
  sfCtx.lineWidth = 6;
  sfCtx.strokeRect(46, 46, 420, 420);
  sfCtx.strokeStyle = 'rgba(200, 169, 106, 0.85)';
  sfCtx.lineWidth = 3;
  sfCtx.strokeRect(20, 20, 472, 472);
  sfCtx.save();
  sfCtx.translate(256, 256);
  for (let p = 0; p < 8; p++) {
    sfCtx.rotate(Math.PI / 4);
    sfCtx.fillStyle = 'rgba(200, 169, 106, 0.28)';
    sfCtx.beginPath();
    sfCtx.moveTo(0, -14);
    sfCtx.quadraticCurveTo(18, -42, 0, -76);
    sfCtx.quadraticCurveTo(-18, -42, 0, -14);
    sfCtx.fill();
  }
  sfCtx.fillStyle = '#ebcb86';
  sfCtx.font = 'bold 42px Georgia, serif';
  sfCtx.textAlign = 'center';
  sfCtx.textBaseline = 'middle';
  sfCtx.fillText('भारत', 0, 2);
  sfCtx.restore();
  const suiteFiligree = track(finalizeTexture(sfC, undefined, true));
  const suiteFiligreeNormal = track(heightToNormalMap(sfH, 1.8));

  // Rich Deep Emerald Silk-Velvet Curtain with Double Royal-Gold Embroidered Hem & Piping
  const [cvC, cvCtx] = makeCanvas(256, 512);
  const cvG = cvCtx.createLinearGradient(0, 0, 256, 0);
  cvG.addColorStop(0, '#0a2d28');
  cvG.addColorStop(0.22, '#134c44');
  cvG.addColorStop(0.5, '#0c3630');
  cvG.addColorStop(0.78, '#16554c');
  cvG.addColorStop(1, '#092823');
  cvCtx.fillStyle = cvG;
  cvCtx.fillRect(0, 0, 256, 512);
  for (let y = 0; y < 512; y += 2) {
    cvCtx.fillStyle = y % 4 === 0 ? 'rgba(255,255,255,0.028)' : 'rgba(0,0,0,0.055)';
    cvCtx.fillRect(0, y, 256, 1);
  }
  // Royal-gold embroidered header band, leading edge & double bottom trim
  cvCtx.fillStyle = '#c8a96a';
  cvCtx.fillRect(0, 0, 256, 18);
  cvCtx.fillRect(0, 24, 256, 3);
  cvCtx.fillRect(0, 470, 256, 8);
  cvCtx.fillRect(0, 486, 256, 3);
  cvCtx.fillRect(242, 0, 6, 512);
  const curtainVelvet = track(finalizeTexture(cvC, undefined, true));

  // Emirates / SIA Flagship Economy Rear Detail
  const [erC, erCtx] = makeCanvas(512, 768);
  erCtx.fillStyle = '#efeae1';
  erCtx.fillRect(0, 0, 512, 768);
  erCtx.strokeStyle = 'rgba(130, 122, 112, 0.35)';
  erCtx.lineWidth = 4;
  erCtx.strokeRect(28, 28, 456, 712);
  erCtx.fillStyle = '#a49f96';
  erCtx.beginPath(); erCtx.roundRect(422, 68, 26, 46, 10); erCtx.fill();
  erCtx.fillStyle = '#e4dfd6';
  erCtx.beginPath(); erCtx.roundRect(56, 362, 400, 210, 18); erCtx.fill();
  erCtx.strokeStyle = '#bcb5a9';
  erCtx.lineWidth = 3; erCtx.stroke();
  erCtx.fillStyle = '#6f4830';
  erCtx.fillRect(76, 376, 360, 14);
  erCtx.fillStyle = '#9c968d';
  erCtx.beginPath(); erCtx.roundRect(222, 344, 68, 16, 6); erCtx.fill();
  erCtx.fillStyle = '#cfc8be';
  erCtx.beginPath(); erCtx.arc(412, 412, 16, 0, Math.PI * 2); erCtx.fill();
  erCtx.fillStyle = '#33455e';
  erCtx.beginPath(); erCtx.roundRect(54, 594, 404, 134, 14); erCtx.fill();
  erCtx.fillStyle = '#f6efe2';
  erCtx.beginPath(); erCtx.roundRect(88, 566, 186, 68, 6); erCtx.fill();
  erCtx.fillStyle = '#b48a42';
  erCtx.font = 'bold 20px Georgia, serif';
  erCtx.fillText('भारत VOYAGER', 108, 606);
  const ecoRearDetail = track(finalizeTexture(erC, undefined, true));

  const [amC, amCtx] = makeCanvas(256, 140);
  amCtx.fillStyle = '#f5efe4';
  amCtx.fillRect(0, 0, 256, 140);
  amCtx.strokeStyle = 'rgba(196, 158, 86, 0.72)';
  amCtx.lineWidth = 3;
  amCtx.strokeRect(10, 10, 236, 120);
  amCtx.textAlign = 'center';
  amCtx.fillStyle = '#aa823e';
  amCtx.font = 'bold 34px Georgia, serif';
  amCtx.fillText('भारत', 128, 76);
  amCtx.font = '600 12px sans-serif';
  amCtx.fillText('BHARAT AIRLINES', 128, 106);
  const antimacassar = track(finalizeTexture(amC, undefined, true));

  const [psuC, psuCtx] = makeCanvas(512, 128);
  psuCtx.fillStyle = '#d8d2c7';
  psuCtx.fillRect(0, 0, 512, 128);
  for (let x = 0; x < 512; x += 128) {
    psuCtx.strokeStyle = '#a8a196';
    psuCtx.lineWidth = 2;
    psuCtx.strokeRect(x + 4, 8, 120, 112);
    for (let g = 0; g < 3; g++) {
      psuCtx.fillStyle = '#5c5a55';
      psuCtx.beginPath(); psuCtx.arc(x + 28 + g * 34, 44, 9, 0, Math.PI * 2); psuCtx.fill();
      psuCtx.fillStyle = '#ede8e0';
      psuCtx.beginPath(); psuCtx.arc(x + 28 + g * 34, 44, 4.5, 0, Math.PI * 2); psuCtx.fill();
    }
    psuCtx.fillStyle = '#fff3d6';
    psuCtx.beginPath(); psuCtx.arc(x + 40, 88, 8, 0, Math.PI * 2); psuCtx.fill();
    psuCtx.beginPath(); psuCtx.arc(x + 88, 88, 8, 0, Math.PI * 2); psuCtx.fill();
  }
  const psuStrip = track(finalizeTexture(psuC, [15, 1], true));

  const [pwC, pwCtx] = makeCanvas(256, 128);
  pwCtx.fillStyle = '#1e2228';
  pwCtx.fillRect(0, 0, 256, 128);
  pwCtx.strokeStyle = '#737984';
  pwCtx.lineWidth = 3;
  pwCtx.strokeRect(10, 10, 236, 108);
  pwCtx.fillStyle = '#111419'; pwCtx.fillRect(30, 32, 82, 64);
  pwCtx.fillStyle = '#9aa0ac'; pwCtx.fillRect(46, 52, 12, 24); pwCtx.fillRect(84, 52, 12, 24); pwCtx.fillRect(65, 42, 12, 10);
  pwCtx.fillStyle = '#339af0'; pwCtx.fillRect(142, 42, 34, 14);
  pwCtx.fillStyle = '#cfd4dc'; pwCtx.fillRect(146, 72, 26, 8);
  pwCtx.fillStyle = '#38d9a9'; pwCtx.beginPath(); pwCtx.arc(212, 64, 7, 0, Math.PI * 2); pwCtx.fill();
  const powerPanel = track(finalizeTexture(pwC, undefined, true));

  const [ftC, ftCtx] = makeCanvas(256, 64);
  ftCtx.fillStyle = '#9ca3ac';
  ftCtx.fillRect(0, 0, 256, 64);
  for (let x = 8; x < 256; x += 24) {
    ftCtx.fillStyle = '#30363e';
    ftCtx.beginPath(); ftCtx.arc(x, 32, 6.5, 0, Math.PI * 2); ftCtx.fill();
  }
  const floorTrack = track(finalizeTexture(ftC, [22, 1], true));

  return {
    carpet,
    peFabric,
    ecoFabric,
    bizLeather,
    headrestLeather,
    wallLiner,
    walnut,
    pillowFabric,
    blanketRib,
    dadoLouver,
    bulkhead,
    suiteFiligree,
    suiteFiligreeNormal,
    curtainVelvet,
    ecoRearDetail,
    antimacassar,
    psuStrip,
    powerPanel,
    floorTrack,
    dispose: () => disposables.forEach((t) => t.dispose()),
  };
}

export function createSeatNumberTexture(label: string): THREE.CanvasTexture {
  const [canvas, ctx] = makeCanvas(192, 96);
  const g = ctx.createLinearGradient(0, 0, 192, 96);
  g.addColorStop(0, '#c8a35f');
  g.addColorStop(0.5, '#f2dba4');
  g.addColorStop(1, '#b58e49');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 192, 96);
  ctx.strokeStyle = '#3d2f18';
  ctx.lineWidth = 4;
  ctx.strokeRect(6, 6, 180, 84);
  ctx.fillStyle = '#1b242c';
  ctx.font = 'bold 48px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, 96, 51);
  return finalizeTexture(canvas, undefined, true);
}

export function createWindowSkyTexture(mood: MoodKey): THREE.CanvasTexture {
  const m = MOOD_PRESETS[mood];
  const [canvas, ctx] = makeCanvas(384, 512);
  const g = ctx.createLinearGradient(0, 0, 0, 512);
  g.addColorStop(0, m.windowTop);
  g.addColorStop(0.52, m.windowMid);
  g.addColorStop(0.76, m.windowHorizon);
  g.addColorStop(1, m.cloudShadow);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 384, 512);

  if (mood === 'SUNSET') {
    const sun = ctx.createRadialGradient(225, 332, 10, 225, 332, 185);
    sun.addColorStop(0, 'rgba(255,252,232,1)');
    sun.addColorStop(0.32, 'rgba(255,214,132,0.72)');
    sun.addColorStop(1, 'rgba(255,168,108,0)');
    ctx.fillStyle = sun;
    ctx.fillRect(0, 0, 384, 512);
  }

  for (let layer = 0; layer < 4; layer++) {
    const baseY = 352 + layer * 34;
    ctx.fillStyle = layer % 2 === 0 ? m.cloudTop : m.cloudShadow;
    ctx.globalAlpha = layer === 0 ? 0.88 : 0.7;
    ctx.beginPath();
    ctx.moveTo(0, 512);
    for (let x = 0; x <= 384; x += 20) {
      const wave = Math.sin(x * 0.032 + layer * 1.9) * 14 + Math.cos(x * 0.075 - layer) * 8;
      ctx.lineTo(x, baseY + wave);
    }
    ctx.lineTo(384, 512);
    ctx.closePath();
    ctx.fill();
  }
  ctx.globalAlpha = 1;

  if (mood === 'NIGHT') {
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    for (let i = 0; i < 42; i++) {
      ctx.fillRect(hash2(i, 7) * 384, hash2(i, 17) * 280, i % 5 === 0 ? 2.2 : 1.3, i % 5 === 0 ? 2.2 : 1.3);
    }
  }

  return finalizeTexture(canvas, undefined, true);
}

export interface AnimatedAdController {
  texture: THREE.CanvasTexture;
  drawFrame: (elapsedSeconds: number) => void;
  dispose: () => void;
}

export function createAnimatedAdTexture(): AnimatedAdController {
  const w = 512;
  const h = 300;
  const [canvas, ctx] = makeCanvas(w, h);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;

  const drawFrame = (elapsed: number) => {
    const t = elapsed % 12;
    const scene = Math.floor(t / 3);
    const local = (t % 3) / 3;

    const bg = ctx.createLinearGradient(0, 0, w, h);
    if (scene === 1) {
      bg.addColorStop(0, '#132645');
      bg.addColorStop(0.58, '#4e416a');
      bg.addColorStop(1, '#d8956a');
    } else if (scene === 3) {
      bg.addColorStop(0, '#1b2029');
      bg.addColorStop(1, '#2b3647');
    } else {
      bg.addColorStop(0, '#121d2e');
      bg.addColorStop(1, '#1d3247');
    }
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, w, h);

    const sweepX = -180 + ((elapsed * 95) % (w + 360));
    const sw = ctx.createLinearGradient(sweepX, 0, sweepX + 120, h);
    sw.addColorStop(0, 'rgba(232,198,128,0)');
    sw.addColorStop(0.5, 'rgba(232,198,128,0.14)');
    sw.addColorStop(1, 'rgba(232,198,128,0)');
    ctx.fillStyle = sw;
    ctx.fillRect(0, 0, w, h);

    ctx.textAlign = 'center';
    if (scene === 0) {
      const alpha = Math.min(1, local * 3) * Math.min(1, (1 - local) * 4);
      ctx.globalAlpha = alpha;
      ctx.fillStyle = '#e7c47c';
      ctx.font = 'bold 82px Georgia, serif';
      ctx.fillText('भारत', w / 2, 134);
      ctx.fillRect(148, 154, 216 * Math.min(1, local * 1.8), 2.5);
      ctx.fillStyle = '#f4eee2';
      ctx.font = '700 24px sans-serif';
      ctx.fillText('BHARAT AIRLINES', w / 2, 194);
      ctx.fillStyle = '#a8c8e8';
      ctx.font = '500 15px sans-serif';
      ctx.fillText('Connecting India to the World', w / 2, 224);
      ctx.globalAlpha = 1;
    } else if (scene === 1) {
      ctx.fillStyle = 'rgba(255,232,208,0.28)';
      for (let i = 0; i < 6; i++) {
        const cx = ((i * 120 - elapsed * 42) % (w + 180) + (w + 180)) % (w + 180) - 90;
        ctx.beginPath(); ctx.ellipse(cx, 224 + (i % 2) * 18, 74, 18, 0, 0, Math.PI * 2); ctx.fill();
      }
      const px = -70 + local * (w + 140);
      const py = 126 - Math.sin(local * Math.PI) * 16;
      const ct = ctx.createLinearGradient(px - 150, py, px - 12, py);
      ct.addColorStop(0, 'rgba(255,255,255,0)');
      ct.addColorStop(1, 'rgba(255,244,226,0.58)');
      ctx.strokeStyle = ct;
      ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(px - 150, py + 4); ctx.lineTo(px - 14, py + 4); ctx.stroke();
      ctx.save();
      ctx.translate(px, py);
      ctx.fillStyle = '#f8f2e6';
      ctx.beginPath();
      ctx.moveTo(34, 2); ctx.quadraticCurveTo(22, -5, -18, -5); ctx.lineTo(-34, -18); ctx.lineTo(-30, -2); ctx.lineTo(-34, 4); ctx.lineTo(24, 5); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#c8a96a'; ctx.fillRect(-16, 1, 22, 2.5);
      ctx.restore();
      ctx.fillStyle = '#fff3de';
      ctx.font = '700 26px sans-serif';
      ctx.fillText('BOEING 787-9 DREAMLINER', w / 2, 62);
      ctx.fillStyle = '#ffe0b3';
      ctx.font = '500 14px sans-serif';
      ctx.fillText('Oversized windows · Whisper-quiet cabin · Sky LED lighting', w / 2, 268);
    } else if (scene === 2) {
      ctx.fillStyle = '#e7c47c';
      ctx.font = '700 19px sans-serif';
      ctx.fillText('NONSTOP GLOBAL NETWORK', w / 2, 42);
      const pts: Array<[string, number, number]> = [
        ['LHR', 102, 120], ['CDG', 142, 152], ['DXB', 208, 174],
        ['DEL', 274, 158], ['BOM', 252, 202], ['SIN', 346, 214], ['SYD', 422, 248],
      ];
      for (const [a, b] of [[3, 0], [3, 1], [3, 5], [4, 0], [4, 2], [3, 6]]) {
        const [, x1, y1] = pts[a]; const [, x2, y2] = pts[b];
        const mx = (x1 + x2) / 2; const my = Math.min(y1, y2) - 42;
        ctx.strokeStyle = 'rgba(222,188,122,0.55)'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(x1, y1); ctx.quadraticCurveTo(mx, my, x2, y2); ctx.stroke();
        const u = (elapsed * 0.45 + a * 0.17 + b * 0.23) % 1;
        const dx = (1 - u) * (1 - u) * x1 + 2 * (1 - u) * u * mx + u * u * x2;
        const dy = (1 - u) * (1 - u) * y1 + 2 * (1 - u) * u * my + u * u * y2;
        ctx.fillStyle = '#8cc4f5'; ctx.beginPath(); ctx.arc(dx, dy, 4, 0, Math.PI * 2); ctx.fill();
      }
      for (const [code, x, y] of pts) {
        ctx.fillStyle = '#e7c47c'; ctx.beginPath(); ctx.arc(x, y, 4.5, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#f2f7f6'; ctx.font = 'bold 12px sans-serif'; ctx.fillText(code, x, y - 9);
      }
      ctx.fillStyle = '#b4cee8';
      ctx.font = '500 13px sans-serif';
      ctx.fillText('DEL · BOM · BLR  →  DXB · SIN · LHR · CDG · SYD', w / 2, 276);
    } else {
      ctx.strokeStyle = 'rgba(218,184,116,0.72)'; ctx.lineWidth = 2;
      ctx.strokeRect(28, 28, w - 56, h - 56);
      ctx.fillStyle = '#e7c47c'; ctx.font = '600 13px sans-serif'; ctx.fillText('FLY THE NEW STANDARD', w / 2, 76);
      ctx.fillStyle = '#f6f0e4'; ctx.font = 'bold 30px Georgia, serif'; ctx.fillText('Royal Business Suites', w / 2, 126);
      ctx.fillStyle = '#b4cee8'; ctx.font = '600 17px sans-serif'; ctx.fillText('1-2-1 Open Suites · Chef Dining · 81" Pitch', w / 2, 166);
      ctx.fillStyle = '#c8a96a'; ctx.fillRect(156, 198, 200, 38);
      ctx.fillStyle = '#18202c'; ctx.font = 'bold 14px sans-serif'; ctx.fillText('BHARATAIRLINES.IN', w / 2, 222);
    }

    ctx.textAlign = 'left';
    ctx.fillStyle = 'rgba(0,0,0,0.52)'; ctx.fillRect(14, 12, 114, 22);
    ctx.fillStyle = Math.floor(elapsed * 2) % 2 === 0 ? '#ff6b6b' : '#e7c47c';
    ctx.beginPath(); ctx.arc(25, 23, 3.5, 0, Math.PI * 2); ctx.fill();
    ctx.fillStyle = '#f5ecd9'; ctx.font = 'bold 10px sans-serif';
    ctx.fillText(`INFLIGHT · ${String(Math.floor(t)).padStart(2, '0')}s`, 34, 26);
    ctx.fillStyle = 'rgba(255,255,255,0.22)'; ctx.fillRect(0, h - 4, w, 4);
    ctx.fillStyle = '#c8a96a'; ctx.fillRect(0, h - 4, (t / 12) * w, 4);
    texture.needsUpdate = true;
  };

  drawFrame(1.4);
  return { texture, drawFrame, dispose: () => texture.dispose() };
}
