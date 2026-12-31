import * as THREE from 'three';

export function roundedRectShape(w: number, h: number, r: number): THREE.Shape {
  const x = -w / 2;
  const y = -h / 2;
  const s = new THREE.Shape();
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y);
  s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r);
  s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h);
  s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r);
  s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

/**
 * Smooth puffed pillow geometry with naturally pinched seams & curved center loft.
 */
export function createPlushPillowGeometry(w: number, h: number, d: number): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(w, h, d, 16, 12, 8);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const nx = x / (w / 2);
    const ny = Math.max(-1, Math.min(1, y / (h / 2)));
    // Smooth cosine bulge in center, tight pinch at perimeter seam
    const bulge = Math.max(0, Math.cos(nx * Math.PI * 0.48)) * Math.max(0, Math.cos(ny * Math.PI * 0.48));
    const seamFactor = 0.14 + Math.max(0, bulge) * 0.96;
    const cornerPinch = 1 - 0.04 * (nx * nx) * (ny * ny);
    // Slight natural slouch near bottom
    const slouch = (1 - (ny + 1) * 0.5) * 0.015;
    pos.setXYZ(i, x * cornerPinch, y * cornerPinch - slouch, z * seamFactor);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Curved ergonomic Boeing 787-9 overhead pivot bin clamshell profile.
 */
export function createOverheadBinGeometry(length: number, depth: number, height: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  // Cross-section looking along cabin X axis: smooth convex Dreamliner bin belly
  s.moveTo(-depth * 0.5, height * 0.5);
  s.lineTo(depth * 0.5, height * 0.5);
  s.quadraticCurveTo(depth * 0.56, -height * 0.05, depth * 0.42, -height * 0.44);
  s.quadraticCurveTo(0, -height * 0.62, -depth * 0.46, -height * 0.36);
  s.quadraticCurveTo(-depth * 0.55, -height * 0.02, -depth * 0.5, height * 0.5);

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: length,
    bevelEnabled: true,
    bevelThickness: 0.014,
    bevelSize: 0.01,
    bevelSegments: 3,
    curveSegments: 16,
  });
  // Center along X (extrusion ran along +Z, rotate so extrusion runs along X)
  geo.rotateY(Math.PI / 2);
  geo.translate(-length / 2, 0, 0);
  return geo;
}

/**
 * Deeply molded Dreamliner sidewall window surround with real physical oval cutout hole.
 */
export function createWindowSurroundGeometry(
  bayW: number,
  bayH: number,
  winW: number,
  winH: number,
  depth: number
): THREE.BufferGeometry {
  const outer = roundedRectShape(bayW, bayH, 0.04);
  const hole = new THREE.Path();
  const hw = winW / 2;
  const hh = winH / 2;
  const r = winW * 0.42;
  hole.moveTo(-hw + r, -hh);
  hole.lineTo(hw - r, -hh);
  hole.quadraticCurveTo(hw, -hh, hw, -hh + r);
  hole.lineTo(hw, hh - r);
  hole.quadraticCurveTo(hw, hh, hw - r, hh);
  hole.lineTo(-hw + r, hh);
  hole.quadraticCurveTo(-hw, hh, -hw, hh - r);
  hole.lineTo(-hw, -hh + r);
  hole.quadraticCurveTo(-hw, -hh, -hw + r, -hh);
  outer.holes.push(hole);

  const geo = new THREE.ExtrudeGeometry(outer, {
    depth,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.014,
    bevelSegments: 5,
    curveSegments: 24,
  });
  geo.translate(0, 0, -depth / 2);
  return geo;
}

/**
 * Contoured S-curve backrest with lumbar support & smooth wrap-around bolsters.
 */
export function createSculptedBackrestGeometry(w: number, h: number, thickness: number): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(w, h, thickness, 20, 24, 6);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const nx = x / (w / 2); // -1..1
    const ny = Math.max(0, Math.min(1, (y + h / 2) / h)); // clamped 0..1 prevents NaN in Math.pow

    // Taper smoothly toward upper shoulders like reference Premium Economy seat
    const widthScale = ny > 0.72 ? 1 - (ny - 0.72) * 0.24 : 1.0 - (1 - ny) * 0.03;
    // Soft rounded upper shoulder corners
    const shoulderDrop = ny > 0.86 ? Math.pow(Math.abs(nx), 2.4) * ((ny - 0.86) / 0.14) * 0.055 : 0;
    // Ergonomic S-curve lumbar spine support
    const lumbar = Math.sin(ny * Math.PI * 1.15) * 0.038 - Math.pow(ny, 2.2) * 0.025;
    // Subtle wrap-around side bolsters cradling torso
    const bolster = Math.pow(Math.abs(nx), 2.6) * 0.048 * (0.3 + 0.7 * Math.sin(ny * Math.PI));
    // Soft pillowed rounding on front face
    const frontRound = z > 0 ? Math.cos(nx * Math.PI * 0.4) * 0.012 : 0;

    pos.setXYZ(
      i,
      x * widthScale,
      y - shoulderDrop,
      z + lumbar + (z > 0 ? bolster : bolster * 0.25) + frontRound
    );
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Contoured seat cushion with rounded waterfall front thigh edge & subtle bolster cradle.
 */
export function createSculptedCushionGeometry(w: number, depth: number, h: number): THREE.BufferGeometry {
  const geo = new THREE.BoxGeometry(w, h, depth, 18, 6, 18);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    const nx = x / (w / 2);
    const nz = Math.max(0, Math.min(1, (z + depth / 2) / depth)); // clamped 0..1 prevents NaN

    // Side thigh bolsters raise slightly
    const bolster = y > 0 ? Math.pow(Math.abs(nx), 2.5) * 0.022 : 0;
    // Smooth waterfall front lip curves gently downward
    const waterfall = nz > 0.8 ? -Math.pow((nz - 0.8) / 0.2, 2) * 0.032 : 0;
    // Slight front thigh loft
    const pan = (1 - nz) * -0.012;
    const edgeRound = 1 - Math.pow(Math.abs(nx), 4) * 0.04;

    pos.setXYZ(i, x * edgeRound, y + bolster + waterfall + pan, z);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Truly smooth pillowed aerodynamic headrest (ZERO boxy corners, gentle wrap-around side wings!).
 */
export function createWingedHeadrestGeometry(w: number, h: number, d: number): THREE.BufferGeometry {
  // Use a high-segment subdivided sphere smoothly squashed into an ergonomic pillowed headrest
  const geo = new THREE.SphereGeometry(0.5, 28, 20);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const sx = pos.getX(i) * 2; // -1..1
    const sy = pos.getY(i) * 2; // -1..1
    const sz = pos.getZ(i) * 2; // -1..1
    // Soft superellipsoid cushion shaping (smooth rounded edges, never a flat brick!)
    const signX = Math.sign(sx), signY = Math.sign(sy), signZ = Math.sign(sz);
    const rx = signX * Math.pow(Math.max(0, Math.abs(sx)), 0.62) * (w / 2);
    const ry = signY * Math.pow(Math.max(0, Math.abs(sy)), 0.68) * (h / 2);
    const rz = signZ * Math.pow(Math.max(0, Math.abs(sz)), 0.72) * (d / 2);
    // Gentle forward-hugging ergonomic side ears + slight top taper
    const taper = 1 - Math.max(-1, Math.min(1, sy)) * 0.08;
    const ear = Math.pow(Math.abs(sx), 2.1) * 0.032;
    pos.setXYZ(i, rx * taper, ry, rz + ear);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Brushed rose-gold gooseneck reading lamp curve (matching reference photo!)
 */
export function createReadingLampTube(): THREE.TubeGeometry {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0.0, 0.015, 0.04),
    new THREE.Vector3(0.018, 0.006, 0.078),
    new THREE.Vector3(0.036, -0.028, 0.095),
  ]);
  return new THREE.TubeGeometry(curve, 16, 0.009, 10, false);
}

/**
 * Curved over-ear ANC headphones headband geometry.
 */
export function createHeadphoneBandGeometry(): THREE.TubeGeometry {
  const curve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-0.072, 0.0, 0),
    new THREE.Vector3(-0.078, 0.065, 0),
    new THREE.Vector3(0, 0.11, 0),
    new THREE.Vector3(0.078, 0.065, 0),
    new THREE.Vector3(0.072, 0.0, 0),
  ]);
  return new THREE.TubeGeometry(curve, 20, 0.011, 10, false);
}

export interface SharedCabinGeometries {
  peBack: THREE.BufferGeometry;
  peShell: THREE.BufferGeometry;
  peCushion: THREE.BufferGeometry;
  peHeadrest: THREE.BufferGeometry;
  pePillow: THREE.BufferGeometry;
  bizPillow: THREE.BufferGeometry;
  bizBack: THREE.BufferGeometry;
  bizCushion: THREE.BufferGeometry;
  ecoBack: THREE.BufferGeometry;
  ecoCushion: THREE.BufferGeometry;
  sideBin: THREE.BufferGeometry;
  centerBin: THREE.BufferGeometry;
  windowSurround: THREE.BufferGeometry;
  lampTube: THREE.TubeGeometry;
  hpBand: THREE.TubeGeometry;
  blanketFold: THREE.BufferGeometry;
  amenityCase: THREE.BufferGeometry;
  peArmWing: THREE.BufferGeometry;
  bizCurvedShell: THREE.BufferGeometry;
  bizSideRibbon: THREE.BufferGeometry;
  curtainPanel: THREE.BufferGeometry;
  ecoRearShell: THREE.BufferGeometry;
  dispose: () => void;
}

/**
 * Smooth sweeping curved armrest side wing (replaces rectangular side boxes on Premium Economy!)
 */
export function createCurvedArmWingGeometry(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(-0.30, 0.04);
  s.quadraticCurveTo(-0.32, 0.56, -0.14, 0.62);
  s.lineTo(0.24, 0.60);
  s.quadraticCurveTo(0.32, 0.54, 0.30, 0.24);
  s.quadraticCurveTo(0.28, 0.06, 0.14, 0.04);
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.052,
    bevelEnabled: true,
    bevelThickness: 0.014,
    bevelSize: 0.012,
    bevelSegments: 4,
    curveSegments: 20,
  });
  geo.rotateY(Math.PI / 2);
  geo.translate(-0.026, 0, 0);
  return geo;
}

/**
 * Sweeping curved Emirates / Qatar 787-9 Business Suite outer ribbon wall (ZERO boxy corners!)
 */
export function createBizSideRibbonGeometry(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(-0.92, 0.0);
  s.lineTo(-0.92, 1.18);
  s.quadraticCurveTo(-0.42, 1.24, -0.05, 0.88);
  s.quadraticCurveTo(0.28, 0.58, 0.72, 0.72);
  s.quadraticCurveTo(0.92, 0.78, 0.94, 1.02);
  s.lineTo(0.94, 0.0);
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.044,
    bevelEnabled: true,
    bevelThickness: 0.014,
    bevelSize: 0.012,
    bevelSegments: 4,
    curveSegments: 24,
  });
  geo.rotateY(Math.PI / 2);
  geo.translate(-0.022, 0, 0);
  return geo;
}

/**
 * Curved wrap-around tall rear shell for Business Suite (high headrest cocoon, smooth shoulders).
 */
export function createBizCurvedShellGeometry(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(-0.46, 0);
  s.lineTo(-0.46, 1.12);
  s.quadraticCurveTo(-0.46, 1.28, -0.22, 1.32);
  s.lineTo(0.22, 1.32);
  s.quadraticCurveTo(0.46, 1.28, 0.46, 1.12);
  s.lineTo(0.46, 0);
  s.closePath();
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.05,
    bevelEnabled: true,
    bevelThickness: 0.018,
    bevelSize: 0.014,
    bevelSegments: 4,
    curveSegments: 20,
  });
  geo.translate(0, 0, -0.025);
  return geo;
}

/**
 * Sculpted pleated velvet divider curtain pinched toward one side for an open regal tieback drape!
 */
export function createPleatedCurtainGeometry(width: number, height: number): THREE.BufferGeometry {
  const geo = new THREE.PlaneGeometry(width, height, 28, 22);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i); // -w/2 .. w/2
    const y = pos.getY(i); // -h/2 .. h/2
    const u = Math.max(0, Math.min(1, (x + width / 2) / width));
    const v = Math.max(0, Math.min(1, (y + height / 2) / height)); // 0 bottom .. 1 top
    // Gather softly rightward near waist height (tieback at v=0.38)
    const pinch = Math.exp(-Math.pow((v - 0.38) * 3.2, 2));
    const xGathered = x * (1 - pinch * 0.42) + pinch * width * 0.22;
    const pleatZ = Math.sin(u * Math.PI * 10) * (0.045 + pinch * 0.02);
    pos.setXYZ(i, xGathered, y, pleatZ);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Rounded sculpted Economy rear composite shell (Emirates / Singapore Airlines contoured back!)
 */
export function createEcoRearShellGeometry(): THREE.BufferGeometry {
  const s = roundedRectShape(0.41, 0.59, 0.075);
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.022,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.01,
    bevelSegments: 4,
    curveSegments: 16,
  });
  geo.translate(0, 0, -0.011);
  return geo;
}

export function createSharedCabinGeometries(): SharedCabinGeometries {
  const peBack = createSculptedBackrestGeometry(0.51, 0.78, 0.085);
  const peShell = createSculptedBackrestGeometry(0.53, 0.80, 0.055);
  const peCushion = createSculptedCushionGeometry(0.51, 0.50, 0.105);
  const peHeadrest = createWingedHeadrestGeometry(0.32, 0.19, 0.065);
  const pePillow = createPlushPillowGeometry(0.34, 0.21, 0.11);
  const bizPillow = createPlushPillowGeometry(0.42, 0.25, 0.13);
  const bizBack = createSculptedBackrestGeometry(0.56, 0.84, 0.10);
  const bizCushion = createSculptedCushionGeometry(0.56, 0.62, 0.12);
  const ecoBack = createSculptedBackrestGeometry(0.43, 0.66, 0.065);
  const ecoCushion = createSculptedCushionGeometry(0.43, 0.44, 0.085);
  // Real Boeing 787-9 curved overhead bins (segmented every 1.6m)
  const sideBin = createOverheadBinGeometry(1.56, 0.86, 0.44);
  const centerBin = createOverheadBinGeometry(1.56, 1.38, 0.36);
  // Real oversized 787-9 window molding bay (`0.28 × 0.47 m` inner oval cutout!)
  const windowSurround = createWindowSurroundGeometry(0.96, 1.15, 0.30, 0.46, 0.095);
  const lampTube = createReadingLampTube();
  const hpBand = createHeadphoneBandGeometry();
  const blanketFold = new THREE.ExtrudeGeometry(roundedRectShape(0.28, 0.26, 0.03), {
    depth: 0.034,
    bevelEnabled: true,
    bevelThickness: 0.012,
    bevelSize: 0.012,
    bevelSegments: 3,
  });
  blanketFold.rotateX(-Math.PI / 2);

  const amenityCase = new THREE.ExtrudeGeometry(roundedRectShape(0.16, 0.11, 0.025), {
    depth: 0.055,
    bevelEnabled: true,
    bevelThickness: 0.014,
    bevelSize: 0.012,
    bevelSegments: 4,
  });
  amenityCase.rotateX(-Math.PI / 2);

  const peArmWing = createCurvedArmWingGeometry();
  const bizCurvedShell = createBizCurvedShellGeometry();
  const bizSideRibbon = createBizSideRibbonGeometry();
  const curtainPanel = createPleatedCurtainGeometry(0.42, 2.04);
  const ecoRearShell = createEcoRearShellGeometry();

  const all = [
    peBack,
    peShell,
    peCushion,
    peHeadrest,
    pePillow,
    bizPillow,
    bizBack,
    bizCushion,
    ecoBack,
    ecoCushion,
    sideBin,
    centerBin,
    windowSurround,
    lampTube,
    hpBand,
    blanketFold,
    amenityCase,
    peArmWing,
    bizCurvedShell,
    bizSideRibbon,
    curtainPanel,
    ecoRearShell,
  ];
  return {
    peBack,
    peShell,
    peCushion,
    peHeadrest,
    pePillow,
    bizPillow,
    bizBack,
    bizCushion,
    ecoBack,
    ecoCushion,
    sideBin,
    centerBin,
    windowSurround,
    lampTube,
    hpBand,
    blanketFold,
    amenityCase,
    peArmWing,
    bizCurvedShell,
    bizSideRibbon,
    curtainPanel,
    ecoRearShell,
    dispose: () => all.forEach((g) => g.dispose()),
  };
}
