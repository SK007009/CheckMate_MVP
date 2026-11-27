import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

export interface ChessHero3DProps {
  /** Increment this number to replay the checkmate move from the start. */
  replayKey?: number;
  className?: string;
  /** Called when a WebGL context cannot be created, so the host can show a CSS fallback. */
  onUnavailable?: () => void;
}

/* ------------------------------- staging ------------------------------- */

/** Black king on the foreground-centre square. */
const KING_SQUARE = new THREE.Vector3(0.5, 0, 0.5);
/** White queen starts far front-left and glides two squares on the diagonal. */
const QUEEN_START = new THREE.Vector3(-2.5, 0, 1.5);
const QUEEN_END = new THREE.Vector3(-0.5, 0, -0.5);

/**
 * Macro 3/4 studio angle just above the board. With no 8-square frame left to
 * fit, the lens sits ~27% closer than a board-fitting rig would (z 12.2 → 8.9)
 * and looks across the foreground squares toward the pair. The target is pulled
 * left of the action so the Queen's whole glide and the King's cross stay in
 * the right half — crown 40% → 73%, cross ~81% at 16:10 — clear of the
 * headline column on the left.
 */
const FOV = 31;
const DESKTOP_CAMERA = new THREE.Vector3(3.0, 2.0, 8.9);
const DESKTOP_TARGET = new THREE.Vector3(-2.35, 0.92, 0.25);
const MOBILE_CAMERA = new THREE.Vector3(1.6, 2.9, 10.4);
const MOBILE_TARGET = new THREE.Vector3(-0.45, 1.0, 0.3);

const SHARD_COUNT = 55;
const IMPACT_TIME = 1.0; // seconds after the sequence starts (0.8s delay + 1.0s glide)
const SHAKE_TIME = 0.12;
const FELT_GREEN = 0x1b5e36;
const PIECE_Y = 0.014;

/** One square is one world unit — exactly the old 8x8 board's scale. */
const BOARD_TILES = 8;
/** The tiled plane is 120 units wide, so its edge sits far beyond the fog. */
const BOARD_EXTENT = 120;
const BOARD_REPEAT = BOARD_EXTENT / BOARD_TILES;
/** Linear fog: distant squares dissolve into black 7.5 → 22 units out. */
const FOG_COLOR = 0x07080a;

/* ------------------------------- helpers ------------------------------- */

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const easeInOutCubic = (x: number): number =>
  x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;

interface WoodPalette {
  base: string;
  grain: string;
  shadow: string;
  highlight: string;
}

/**
 * Paints wood grain into a canvas. `vertical` runs the grain along the canvas
 * height (how it wraps a lathed piece, v = height); `rings` adds the faint
 * horizontal lathe-turning bands of a turned piece.
 */
function paintWood(
  canvas: HTMLCanvasElement,
  palette: WoodPalette,
  rand: () => number,
  options: { vertical: boolean; rings?: boolean; lines?: number },
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const { width: w, height: h } = canvas;
  const vertical = options.vertical;
  const lines = options.lines ?? 190;

  ctx.fillStyle = palette.base;
  ctx.fillRect(0, 0, w, h);

  // Broad tonal bands.
  for (let i = 0; i < 16; i += 1) {
    ctx.globalAlpha = 0.05 + rand() * 0.11;
    ctx.fillStyle = rand() > 0.5 ? palette.highlight : palette.shadow;
    if (vertical) ctx.fillRect(rand() * w, 0, (0.02 + rand() * 0.1) * w, h);
    else ctx.fillRect(0, rand() * h, w, (0.02 + rand() * 0.1) * h);
  }

  // Wavy grain fibres.
  const steps = 26;
  for (let i = 0; i < lines; i += 1) {
    const offset = rand();
    const phase = rand() * Math.PI * 2;
    const cycles = 1 + rand() * 2.6;
    const amplitude = 0.004 + rand() * 0.022;
    ctx.beginPath();
    ctx.strokeStyle = rand() > 0.4 ? palette.grain : palette.shadow;
    ctx.lineWidth = 0.4 + rand() * 1.9;
    ctx.globalAlpha = 0.05 + rand() * 0.24;
    for (let s = 0; s <= steps; s += 1) {
      const t = s / steps;
      const wobble = Math.sin(t * Math.PI * 2 * cycles + phase) * amplitude;
      const x = vertical ? (offset + wobble) * w : t * w;
      const y = vertical ? t * h : (offset + wobble) * h;
      if (s === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }

  // Faint lathe-turning rings.
  if (options.rings) {
    ctx.globalAlpha = 0.09;
    ctx.strokeStyle = palette.shadow;
    for (let y = 0; y < h; y += 5 + rand() * 7) {
      ctx.lineWidth = 0.5 + rand() * 0.7;
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y + (rand() - 0.5) * 1.5);
      ctx.stroke();
    }
  }

  // A couple of knots.
  ctx.globalAlpha = 0.1;
  ctx.strokeStyle = palette.shadow;
  for (let k = 0; k < 3; k += 1) {
    const cx = rand() * w;
    const cy = rand() * h;
    const rx = (0.015 + rand() * 0.04) * w;
    const ry = rx * (vertical ? 2.8 : 0.42);
    for (let ring = 0; ring < 3; ring += 1) {
      ctx.beginPath();
      ctx.lineWidth = 0.8;
      ctx.ellipse(cx, cy, rx + ring * 2, ry + ring * 3, 0, 0, Math.PI * 2);
      ctx.stroke();
    }
  }
  ctx.globalAlpha = 1;
}

/** Grayscale value-noise used for the roughness map. */
function paintRoughness(
  canvas: HTMLCanvasElement,
  rand: () => number,
  base: number,
  spread: number,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const { width: w, height: h } = canvas;
  ctx.fillStyle = `rgb(${base},${base},${base})`;
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 700; i += 1) {
    const v = Math.round(base + (rand() - 0.5) * spread);
    ctx.fillStyle = `rgba(${v},${v},${v},${0.16 + rand() * 0.3})`;
    const size = 1 + rand() * (w * 0.05);
    ctx.fillRect(rand() * w, rand() * h, size, size);
  }
}

/** High-contrast grain used as a bump map (dark lines = grooves). */
function paintBump(
  canvas: HTMLCanvasElement,
  rand: () => number,
  vertical: boolean,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  const { width: w, height: h } = canvas;
  ctx.fillStyle = '#808080';
  ctx.fillRect(0, 0, w, h);
  for (let i = 0; i < 200; i += 1) {
    const offset = rand();
    const phase = rand() * Math.PI * 2;
    ctx.beginPath();
    ctx.strokeStyle = rand() > 0.5 ? '#2c2c2c' : '#d6d6d6';
    ctx.lineWidth = 0.6 + rand() * 1.3;
    ctx.globalAlpha = 0.1 + rand() * 0.3;
    const steps = 16;
    for (let s = 0; s <= steps; s += 1) {
      const t = s / steps;
      const wobble = Math.sin(t * Math.PI * 2 * (1 + rand() * 0.4) + phase) * 0.012;
      const x = vertical ? (offset + wobble) * w : t * w;
      const y = vertical ? t * h : (offset + wobble) * h;
      if (s === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }
  ctx.globalAlpha = 1;
}

/** Turned profiles: [radius, height] pairs, lathed at 64 radial segments. */
function latheFrom(points: Array<[number, number]>): THREE.LatheGeometry {
  const vectors = points.map(([x, y]) => new THREE.Vector2(Math.max(x, 0.0001), y));
  return new THREE.LatheGeometry(vectors, 64);
}

const PROFILES: Record<'king' | 'queen' | 'rook' | 'bishop' | 'pawn', Array<[number, number]>> = {
  queen: [
    [0.001, 0], [0.4, 0], [0.412, 0.028], [0.418, 0.062], [0.402, 0.1], [0.348, 0.132],
    [0.31, 0.158], [0.292, 0.188], [0.248, 0.212], [0.204, 0.256], [0.17, 0.322],
    [0.15, 0.402], [0.138, 0.492], [0.133, 0.596], [0.143, 0.694], [0.168, 0.782],
    [0.202, 0.852], [0.248, 0.898], [0.272, 0.922], [0.277, 0.949], [0.256, 0.972],
    [0.212, 0.996], [0.198, 1.024], [0.214, 1.074], [0.243, 1.144], [0.236, 1.212],
    [0.258, 1.272], [0.303, 1.352], [0.338, 1.444], [0.352, 1.518], [0.346, 1.578],
    [0.316, 1.618], [0.262, 1.648], [0.234, 1.668],
  ],
  king: [
    [0.001, 0], [0.428, 0], [0.44, 0.03], [0.446, 0.068], [0.43, 0.108], [0.372, 0.14],
    [0.332, 0.168], [0.302, 0.198], [0.248, 0.238], [0.202, 0.292], [0.168, 0.372],
    [0.148, 0.474], [0.137, 0.584], [0.133, 0.702], [0.146, 0.818], [0.172, 0.918],
    [0.208, 1.0], [0.252, 1.052], [0.277, 1.082], [0.282, 1.112], [0.258, 1.142],
    [0.218, 1.172], [0.202, 1.212], [0.222, 1.272], [0.252, 1.362], [0.272, 1.452],
    [0.277, 1.552], [0.262, 1.662], [0.232, 1.762], [0.198, 1.852], [0.178, 1.942],
    [0.188, 2.0], [0.232, 2.048], [0.268, 2.09], [0.272, 2.118], [0.25, 2.148],
    [0.152, 2.178], [0.088, 2.222], [0.072, 2.3],
  ],
  rook: [
    [0.001, 0], [0.352, 0], [0.364, 0.028], [0.37, 0.062], [0.356, 0.1], [0.306, 0.132],
    [0.272, 0.162], [0.248, 0.198], [0.226, 0.252], [0.212, 0.336], [0.208, 0.44],
    [0.214, 0.55], [0.228, 0.664], [0.246, 0.78], [0.262, 0.892], [0.276, 0.99],
    [0.288, 1.072], [0.294, 1.13], [0.288, 1.166], [0.242, 1.186], [0.234, 1.164],
  ],
  bishop: [
    [0.001, 0], [0.336, 0], [0.348, 0.028], [0.354, 0.062], [0.34, 0.1], [0.292, 0.132],
    [0.258, 0.164], [0.232, 0.208], [0.205, 0.28], [0.182, 0.372], [0.166, 0.472],
    [0.158, 0.58], [0.16, 0.686], [0.172, 0.786], [0.192, 0.872], [0.222, 0.938],
    [0.256, 0.984], [0.272, 1.014], [0.256, 1.048], [0.216, 1.082], [0.196, 1.14],
    [0.2, 1.216], [0.208, 1.306], [0.2, 1.398], [0.176, 1.486], [0.138, 1.564],
    [0.094, 1.628], [0.052, 1.678], [0.026, 1.716], [0.001, 1.742],
  ],
  pawn: [
    [0.001, 0], [0.286, 0], [0.298, 0.026], [0.303, 0.056], [0.288, 0.088], [0.244, 0.114],
    [0.212, 0.148], [0.19, 0.196], [0.166, 0.27], [0.152, 0.36], [0.146, 0.452],
    [0.152, 0.536], [0.172, 0.604], [0.204, 0.652], [0.226, 0.688], [0.226, 0.714],
    [0.2, 0.744], [0.168, 0.782], [0.146, 0.832], [0.14, 0.892], [0.152, 0.958],
    [0.178, 1.018], [0.196, 1.086], [0.192, 1.152], [0.17, 1.208], [0.13, 1.246],
    [0.07, 1.268], [0.001, 1.276],
  ],
};

/* ------------------------------ component ------------------------------ */

export function ChessHero3D({ replayKey = 0, className = '', onUnavailable }: ChessHero3DProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const replayRef = useRef<(() => void) | null>(null);
  const lastKey = useRef(replayKey);
  const unavailableRef = useRef(onUnavailable);
  unavailableRef.current = onUnavailable;

  // Replay is driven by the prop; the scene itself is built only once.
  useEffect(() => {
    if (lastKey.current === replayKey) return;
    lastKey.current = replayKey;
    replayRef.current?.();
  }, [replayKey]);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    // The component owns its canvas so a remount (React StrictMode runs effects
    // twice in development) always starts from a fresh WebGL context.
    const canvas = document.createElement('canvas');
    canvas.style.display = 'block';
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.setAttribute('aria-hidden', 'true');
    host.appendChild(canvas);

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    } catch {
      canvas.remove();
      unavailableRef.current?.();
      return;
    }

    const rand = mulberry32(0x5eed);
    const maxAniso = Math.min(renderer.capabilities.getMaxAnisotropy(), 8);

    const disposables = {
      geometries: [] as THREE.BufferGeometry[],
      materials: [] as THREE.Material[],
      textures: [] as THREE.Texture[],
    };
    const track = <T extends THREE.BufferGeometry>(geometry: T): T => {
      disposables.geometries.push(geometry);
      return geometry;
    };
    const trackMaterial = <T extends THREE.Material>(material: T): T => {
      disposables.materials.push(material);
      return material;
    };
    const trackTexture = <T extends THREE.Texture>(texture: T): T => {
      disposables.textures.push(texture);
      return texture;
    };

    /* ------------------------------- renderer ------------------------------ */

    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.02;
    renderer.shadowMap.enabled = true;
    // three r187 removed PCFSoftShadowMap; PCFShadowMap honours shadow.radius,
    // which is what softens the contact edges here.
    renderer.shadowMap.type = THREE.PCFShadowMap;

    const scene = new THREE.Scene();
    // The endless board has no edge to hide, only a horizon: everything past
    // 22 units is pure black, so the squares simply stop existing out there.
    scene.fog = new THREE.Fog(FOG_COLOR, 7.5, 22);

    const camera = new THREE.PerspectiveCamera(FOV, 1, 0.1, 140);

    /* ----------------------------- studio horizon -------------------------- */

    // Vertical gradient sky, drawn as the scene background: charcoal-slate
    // (#14161b) hugging the horizon line and falling to pure black at the top
    // of the viewport. No flat grey wall, no hard skyline.
    const skyCanvas = document.createElement('canvas');
    skyCanvas.width = 4;
    skyCanvas.height = 256;
    const skyContext = skyCanvas.getContext('2d');
    if (skyContext) {
      const sky = skyContext.createLinearGradient(0, 0, 0, 256);
      sky.addColorStop(0, '#000000');
      sky.addColorStop(0.12, '#040506');
      sky.addColorStop(0.22, '#0f1116');
      sky.addColorStop(0.28, '#14161b');
      // Lands within a hair of the fog colour (0x07080a) where the board's
      // furthest squares meet the sky, so the horizon line has no seam.
      sky.addColorStop(0.31, '#0b0d10');
      sky.addColorStop(0.4, '#090a0d');
      sky.addColorStop(1, '#050608');
      skyContext.fillStyle = sky;
      skyContext.fillRect(0, 0, 4, 256);
    }
    const skyTexture = trackTexture(new THREE.CanvasTexture(skyCanvas));
    skyTexture.colorSpace = THREE.SRGBColorSpace;
    scene.background = skyTexture;

    /* ------------------------- environment + lights ------------------------ */

    const pmrem = new THREE.PMREMGenerator(renderer);
    const room = new RoomEnvironment();
    const envTarget = pmrem.fromScene(room, 0.04);
    scene.environment = envTarget.texture;
    scene.environmentIntensity = 0.85;
    room.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh) return;
      mesh.geometry?.dispose();
      const material = mesh.material as THREE.Material | THREE.Material[] | undefined;
      if (Array.isArray(material)) material.forEach((entry) => entry.dispose());
      else material?.dispose();
    });

    // Warm golden key: a sculpting pool of light over the Queen and the King.
    // decay 0 keeps the requested 3.0 intensity legible at ~9 units, where a
    // physical inverse-square falloff would leave the pieces nearly black.
    const key = new THREE.SpotLight(0xfff2d6, 3.0, 0, 0.74, 0.6, 0);
    key.position.set(2.4, 7.4, 3.6);
    key.target.position.set(-0.3, 0.9, 0.0);
    key.castShadow = true;
    key.shadow.mapSize.set(2048, 2048);
    key.shadow.bias = -0.0004;
    key.shadow.normalBias = 0.02;
    key.shadow.radius = 4;
    key.shadow.camera.near = 1;
    key.shadow.camera.far = 24;
    scene.add(key);
    scene.add(key.target);

    // Low cool fill so the shadow side of the walnut grain never goes black.
    const fill = new THREE.DirectionalLight(0x9fb4d8, 0.55);
    fill.position.set(-7.2, 3.6, 4.8);
    scene.add(fill);

    // Warm-amber rim from behind-right: catches the coronet, the walnut grain
    // and every flying shard against the sky fading to black.
    const rim = new THREE.DirectionalLight(0xfbbf24, 1.4);
    rim.position.set(4.2, 3.4, -6.4);
    rim.target.position.set(-0.3, 1.0, 0.1);
    scene.add(rim);
    scene.add(rim.target);

    const hemisphere = new THREE.HemisphereLight(0x6b7688, 0x1a1512, 0.22);
    scene.add(hemisphere);

    // Short crimson flash at impact.
    const flash = new THREE.PointLight(0xef4444, 0, 9, 2);
    flash.position.set(QUEEN_END.x, 1.5, QUEEN_END.z);
    scene.add(flash);

    /* ------------------------------- textures ------------------------------ */

    const makeWoodSet = (
      palette: WoodPalette,
      options: { vertical: boolean; rings?: boolean; lines?: number; roughBase: number; roughSpread: number },
    ) => {
      const size = 512;

      const colorCanvas = document.createElement('canvas');
      colorCanvas.width = size;
      colorCanvas.height = size;
      paintWood(colorCanvas, palette, rand, options);

      const roughCanvas = document.createElement('canvas');
      roughCanvas.width = size;
      roughCanvas.height = size;
      paintRoughness(roughCanvas, rand, options.roughBase, options.roughSpread);

      const bumpCanvas = document.createElement('canvas');
      bumpCanvas.width = 512;
      bumpCanvas.height = 512;
      paintBump(bumpCanvas, rand, options.vertical);

      const map = trackTexture(new THREE.CanvasTexture(colorCanvas));
      map.colorSpace = THREE.SRGBColorSpace;
      map.wrapS = THREE.RepeatWrapping;
      map.wrapT = THREE.RepeatWrapping;
      map.anisotropy = maxAniso;

      const roughnessMap = trackTexture(new THREE.CanvasTexture(roughCanvas));
      roughnessMap.colorSpace = THREE.NoColorSpace;
      roughnessMap.wrapS = THREE.RepeatWrapping;
      roughnessMap.wrapT = THREE.RepeatWrapping;

      const bumpMap = trackTexture(new THREE.CanvasTexture(bumpCanvas));
      bumpMap.colorSpace = THREE.NoColorSpace;
      bumpMap.wrapS = THREE.RepeatWrapping;
      bumpMap.wrapT = THREE.RepeatWrapping;

      return { map, roughnessMap, bumpMap };
    };

    const boxwood = makeWoodSet(
      { base: '#e6cfa8', grain: '#c9a876', shadow: '#a98a63', highlight: '#f6e8cd' },
      { vertical: true, rings: true, lines: 210, roughBase: 112, roughSpread: 66 },
    );
    const walnut = makeWoodSet(
      { base: '#3a2214', grain: '#59351f', shadow: '#1e1008', highlight: '#6f4527' },
      { vertical: true, rings: true, lines: 180, roughBase: 96, roughSpread: 54 },
    );
    const frameWalnut = makeWoodSet(
      { base: '#3f2617', grain: '#5f3a22', shadow: '#20120a', highlight: '#754a2b' },
      { vertical: false, lines: 190, roughBase: 108, roughSpread: 58 },
    );

    /* ------------------------------- materials ----------------------------- */

    const boxwoodMaterial = trackMaterial(
      new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        map: boxwood.map,
        roughnessMap: boxwood.roughnessMap,
        bumpMap: boxwood.bumpMap,
        bumpScale: 0.015,
        roughness: 0.34,
        metalness: 0,
        clearcoat: 0.42,
        clearcoatRoughness: 0.28,
        envMapIntensity: 1,
        sheen: 0.2,
        sheenColor: new THREE.Color(0xfff1d6),
        sheenRoughness: 0.8,
      }),
    );

    const walnutMaterial = trackMaterial(
      new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        map: walnut.map,
        roughnessMap: walnut.roughnessMap,
        bumpMap: walnut.bumpMap,
        bumpScale: 0.015,
        roughness: 0.3,
        metalness: 0,
        clearcoat: 0.5,
        clearcoatRoughness: 0.24,
        envMapIntensity: 1.15,
      }),
    );

    const feltMaterial = trackMaterial(
      new THREE.MeshStandardMaterial({ color: FELT_GREEN, roughness: 0.95, metalness: 0 }),
    );

    // Split-face shard materials: walnut shell, raw pale wood, amber, ember.
    const shardWalnut = trackMaterial(
      new THREE.MeshPhysicalMaterial({
        color: 0xffffff,
        map: walnut.map,
        bumpMap: walnut.bumpMap,
        bumpScale: 0.02,
        roughness: 0.4,
        clearcoat: 0.32,
        clearcoatRoughness: 0.35,
        flatShading: true,
        envMapIntensity: 1.05,
      }),
    );
    const shardSplinter = trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0xd9b184,
        roughness: 0.62,
        metalness: 0,
        flatShading: true,
        emissive: new THREE.Color(0x3a2a17),
        emissiveIntensity: 0.25,
      }),
    );
    const shardAmber = trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0xc98a45,
        emissive: new THREE.Color(0x8a4b12),
        emissiveIntensity: 0.45,
        roughness: 0.5,
        flatShading: true,
      }),
    );
    const shardEmber = trackMaterial(
      new THREE.MeshStandardMaterial({
        color: 0xef4444,
        emissive: new THREE.Color(0xef4444),
        emissiveIntensity: 0.95,
        roughness: 0.45,
        flatShading: true,
      }),
    );

    /* -------------------------------- board -------------------------------- */

    const boardGroup = new THREE.Group();
    scene.add(boardGroup);

    // Only one 8x8 block is painted; the material repeats it outward, so the
    // squares keep the pieces' scale and never reveal a board edge.
    const boardCanvas = document.createElement('canvas');
    const boardSize = 1024;
    boardCanvas.width = boardSize;
    boardCanvas.height = boardSize;
    const boardContext = boardCanvas.getContext('2d');

    const boardRoughCanvas = document.createElement('canvas');
    boardRoughCanvas.width = boardSize;
    boardRoughCanvas.height = boardSize;
    const boardRoughContext = boardRoughCanvas.getContext('2d');

    if (boardContext && boardRoughContext) {
      const cell = boardSize / BOARD_TILES;
      boardContext.fillStyle = '#241d19';
      boardContext.fillRect(0, 0, boardSize, boardSize);

      for (let file = 0; file < BOARD_TILES; file += 1) {
        for (let rank = 0; rank < BOARD_TILES; rank += 1) {
          const light = (file + rank) % 2 === 0;
          const tile = document.createElement('canvas');
          tile.width = cell;
          tile.height = cell;
          paintWood(
            tile,
            light
              ? { base: '#dfd3be', grain: '#c7b596', shadow: '#a9977a', highlight: '#f2e9d8' }
              : { base: '#2c2420', grain: '#463830', shadow: '#1a1411', highlight: '#59483d' },
            rand,
            { vertical: false, lines: 34 },
          );

          const x = file * cell;
          const y = rank * cell;
          boardContext.drawImage(tile, x, y);

          // Bevel gap: dark seam, then a light inner edge on the top/left.
          boardContext.strokeStyle = 'rgba(12,9,7,0.75)';
          boardContext.lineWidth = 2.5;
          boardContext.strokeRect(x + 1.25, y + 1.25, cell - 2.5, cell - 2.5);
          boardContext.strokeStyle = light ? 'rgba(255,248,235,0.22)' : 'rgba(255,238,220,0.1)';
          boardContext.lineWidth = 1.5;
          boardContext.beginPath();
          boardContext.moveTo(x + 3, y + cell - 3);
          boardContext.lineTo(x + 3, y + 3);
          boardContext.lineTo(x + cell - 3, y + 3);
          boardContext.stroke();

          const value = Math.round(light ? 118 + rand() * 22 : 104 + rand() * 24);
          boardRoughContext.fillStyle = `rgb(${value},${value},${value})`;
          boardRoughContext.fillRect(x, y, cell, cell);
          for (let speck = 0; speck < 90; speck += 1) {
            const s = Math.round(value + (rand() - 0.5) * 34);
            boardRoughContext.fillStyle = `rgba(${s},${s},${s},${0.2 + rand() * 0.3})`;
            boardRoughContext.fillRect(x + rand() * cell, y + rand() * cell, 3, 3);
          }
        }
      }
    }

    const boardMap = trackTexture(new THREE.CanvasTexture(boardCanvas));
    boardMap.colorSpace = THREE.SRGBColorSpace;
    boardMap.wrapS = THREE.RepeatWrapping;
    boardMap.wrapT = THREE.RepeatWrapping;
    boardMap.repeat.set(BOARD_REPEAT, BOARD_REPEAT);
    boardMap.anisotropy = maxAniso;

    const boardRoughMap = trackTexture(new THREE.CanvasTexture(boardRoughCanvas));
    boardRoughMap.colorSpace = THREE.NoColorSpace;
    boardRoughMap.wrapS = THREE.RepeatWrapping;
    boardRoughMap.wrapT = THREE.RepeatWrapping;
    boardRoughMap.repeat.set(BOARD_REPEAT, BOARD_REPEAT);

    // The border frame's horizontal grain now services the whole plane.
    frameWalnut.bumpMap.wrapS = THREE.RepeatWrapping;
    frameWalnut.bumpMap.wrapT = THREE.RepeatWrapping;
    frameWalnut.bumpMap.repeat.set(BOARD_REPEAT, BOARD_REPEAT);

    const boardTop = new THREE.Mesh(
      track(new THREE.PlaneGeometry(BOARD_EXTENT, BOARD_EXTENT)),
      trackMaterial(
        new THREE.MeshPhysicalMaterial({
          map: boardMap,
          roughnessMap: boardRoughMap,
          bumpMap: frameWalnut.bumpMap,
          bumpScale: 0.01,
          roughness: 0.34,
          metalness: 0,
          clearcoat: 0.22,
          clearcoatRoughness: 0.4,
          envMapIntensity: 0.7,
        }),
      ),
    );
    boardTop.rotation.x = -Math.PI / 2;
    boardTop.position.y = 0.004;
    boardTop.receiveShadow = true;
    boardGroup.add(boardTop);

    // No slab and no border frame: the plane itself is the board, and its
    // nearest edge is behind the camera while its far edge is past the fog.

    /* ---------------------------- contact shadows --------------------------- */

    const contactCanvas = document.createElement('canvas');
    contactCanvas.width = 128;
    contactCanvas.height = 128;
    const contactContext = contactCanvas.getContext('2d');
    if (contactContext) {
      const gradient = contactContext.createRadialGradient(64, 64, 0, 64, 64, 64);
      gradient.addColorStop(0, 'rgba(0,0,0,0.78)');
      gradient.addColorStop(0.45, 'rgba(0,0,0,0.42)');
      gradient.addColorStop(1, 'rgba(0,0,0,0)');
      contactContext.fillStyle = gradient;
      contactContext.fillRect(0, 0, 128, 128);
    }
    const contactTexture = trackTexture(new THREE.CanvasTexture(contactCanvas));
    const contactGeometry = track(new THREE.PlaneGeometry(1, 1));
    const contactMaterial = trackMaterial(
      new THREE.MeshBasicMaterial({
        map: contactTexture,
        transparent: true,
        opacity: 0.55,
        depthWrite: false,
        color: 0x000000,
      }),
    );

    /* -------------------------------- pieces ------------------------------- */

    const latheCache = new Map<string, THREE.LatheGeometry>();
    const latheFor = (kind: keyof typeof PROFILES) => {
      let geometry = latheCache.get(kind);
      if (!geometry) {
        geometry = track(latheFrom(PROFILES[kind]));
        latheCache.set(kind, geometry);
      }
      return geometry;
    };

    const feltGeometryCache = new Map<number, THREE.CylinderGeometry>();
    const feltFor = (radius: number) => {
      const key = Math.round(radius * 1000);
      let geometry = feltGeometryCache.get(key);
      if (!geometry) {
        geometry = track(new THREE.CylinderGeometry(radius, radius, 0.008, 48));
        feltGeometryCache.set(key, geometry);
      }
      return geometry;
    };

    // Small carved peaks for the Queen's coronet.
    const peakGeometry = track(new THREE.ConeGeometry(0.042, 0.19, 6));
    const domeGeometry = track(
      new THREE.SphereGeometry(0.3, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2),
    );
    const orbGeometry = track(new THREE.SphereGeometry(0.048, 24, 18));
    const crenelGeometry = track(new THREE.BoxGeometry(0.1, 0.1, 0.1));
    const bishopFinial = track(new THREE.SphereGeometry(0.045, 20, 14));

    // Beveled Staunton cross for the Black King.
    const crossShape = new THREE.Shape();
    const barHalf = 0.042;
    const barHalfLong = 0.155;
    const armHalf = 0.115;
    const armHalfShort = 0.044;
    crossShape.moveTo(-barHalf, -barHalfLong);
    crossShape.lineTo(barHalf, -barHalfLong);
    crossShape.lineTo(barHalf, -armHalfShort);
    crossShape.lineTo(armHalf, -armHalfShort);
    crossShape.lineTo(armHalf, armHalfShort);
    crossShape.lineTo(barHalf, armHalfShort);
    crossShape.lineTo(barHalf, barHalfLong);
    crossShape.lineTo(-barHalf, barHalfLong);
    crossShape.lineTo(-barHalf, armHalfShort);
    crossShape.lineTo(-armHalf, armHalfShort);
    crossShape.lineTo(-armHalf, -armHalfShort);
    crossShape.lineTo(-barHalf, -armHalfShort);
    crossShape.closePath();

    const crossGeometry = track(
      new THREE.ExtrudeGeometry(crossShape, {
        depth: 0.055,
        bevelEnabled: true,
        bevelThickness: 0.012,
        bevelSize: 0.012,
        bevelSegments: 2,
        curveSegments: 1,
      }),
    );
    crossGeometry.translate(0, 0, -0.0275);

    const makePiece = (
      kind: keyof typeof PROFILES,
      material: THREE.MeshPhysicalMaterial,
      baseRadius: number,
    ) => {
      const group = new THREE.Group();

      const body = new THREE.Mesh(latheFor(kind), material);
      body.castShadow = true;
      body.receiveShadow = true;
      group.add(body);

      // Baize felt disc, recessed just under the base.
      const felt = new THREE.Mesh(feltFor(baseRadius * 1.03), feltMaterial);
      felt.position.y = -0.004;
      felt.receiveShadow = true;
      group.add(felt);

      // Soft contact shadow so the piece reads as heavy on the square.
      const shadow = new THREE.Mesh(contactGeometry, contactMaterial);
      shadow.rotation.x = -Math.PI / 2;
      shadow.position.y = -0.008;
      shadow.scale.setScalar(baseRadius * 3.4);
      group.add(shadow);

      if (kind === 'king') {
        const cross = new THREE.Mesh(crossGeometry, material);
        cross.position.y = 2.43;
        cross.rotation.y = -0.18;
        cross.castShadow = true;
        group.add(cross);
      }

      if (kind === 'queen') {
        for (let i = 0; i < 9; i += 1) {
          const angle = (i / 9) * Math.PI * 2;
          const peak = new THREE.Mesh(peakGeometry, material);
          peak.position.set(Math.cos(angle) * 0.315, 1.705, Math.sin(angle) * 0.315);
          peak.rotation.z = Math.cos(angle) * -0.2;
          peak.rotation.x = Math.sin(angle) * 0.2;
          peak.castShadow = true;
          group.add(peak);
        }
        const dome = new THREE.Mesh(domeGeometry, material);
        dome.position.y = 1.6;
        dome.scale.y = 0.52;
        dome.castShadow = true;
        group.add(dome);
        const orb = new THREE.Mesh(orbGeometry, material);
        orb.position.y = 1.82;
        orb.castShadow = true;
        group.add(orb);
      }

      if (kind === 'rook') {
        for (let i = 0; i < 6; i += 1) {
          const angle = (i / 6) * Math.PI * 2;
          const crenel = new THREE.Mesh(crenelGeometry, material);
          crenel.position.set(Math.cos(angle) * 0.238, 1.235, Math.sin(angle) * 0.238);
          crenel.rotation.y = -angle;
          crenel.castShadow = true;
          group.add(crenel);
        }
      }

      if (kind === 'bishop') {
        const finial = new THREE.Mesh(bishopFinial, material);
        finial.position.y = 1.775;
        finial.castShadow = true;
        group.add(finial);
      }

      return group;
    };

    const king = makePiece('king', walnutMaterial, 0.44);
    king.position.set(KING_SQUARE.x, PIECE_Y, KING_SQUARE.z);
    king.rotation.y = -0.32;
    scene.add(king);

    const queen = makePiece('queen', boxwoodMaterial, 0.42);
    queen.position.set(QUEEN_START.x, PIECE_Y, QUEEN_START.z);
    queen.rotation.y = 0.38;
    scene.add(queen);

    // Background framing pieces: light and dark wood, further back on the board.
    const background: Array<{
      kind: keyof typeof PROFILES;
      x: number;
      z: number;
      dark: boolean;
      rotation: number;
      base: number;
    }> = [
      { kind: 'bishop', x: -2.5, z: -3.5, dark: false, rotation: 0.4, base: 0.35 },
      { kind: 'rook', x: -3.5, z: -1.5, dark: true, rotation: -0.2, base: 0.37 },
      { kind: 'pawn', x: 3.5, z: -2.5, dark: false, rotation: 0.15, base: 0.3 },
      { kind: 'pawn', x: 2.5, z: -3.5, dark: true, rotation: -0.5, base: 0.3 },
      { kind: 'pawn', x: -1.5, z: -2.5, dark: true, rotation: 0.85, base: 0.3 },
    ];
    for (const entry of background) {
      const piece = makePiece(entry.kind, entry.dark ? walnutMaterial : boxwoodMaterial, entry.base);
      piece.position.set(entry.x, PIECE_Y, entry.z);
      piece.rotation.y = entry.rotation;
      scene.add(piece);
    }

    /* -------------------------------- shards ------------------------------- */

    const shardGeometries: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 6; i += 1) {
      const geometry =
        i % 2 === 0
          ? new THREE.IcosahedronGeometry(0.1 + i * 0.006, 0)
          : new THREE.TetrahedronGeometry(0.12 + i * 0.006, 0);
      shardGeometries.push(track(geometry));
    }

    /** Approximate radius of the king silhouette at a given height. */
    const kingRadiusAt = (height: number): number => {
      if (height < 0.18) return 0.43;
      if (height < 1.0) return 0.45 - 0.29 * ((height - 0.18) / 0.82);
      if (height < 1.2) return 0.2 + (height - 1.0) * 0.35;
      if (height < 2.2) {
        const t = (height - 1.6) / 0.62;
        return Math.max(0.09, 0.3 * Math.sqrt(Math.max(0.04, 1 - t * t)));
      }
      return 0.12;
    };

    const advance = new THREE.Vector3().subVectors(QUEEN_END, QUEEN_START).normalize();

    interface Shard {
      mesh: THREE.Mesh;
      spawn: THREE.Vector3;
      velocity: THREE.Vector3;
      spin: THREE.Vector3;
      radius: number;
      resting: boolean;
    }

    const shards: Shard[] = [];
    for (let i = 0; i < SHARD_COUNT; i += 1) {
      const material =
        i % 11 === 3
          ? shardEmber
          : i % 11 === 7
            ? shardAmber
            : i % 3 === 0
              ? shardSplinter
              : shardWalnut;

      const mesh = new THREE.Mesh(shardGeometries[i % shardGeometries.length], material);
      const height = 0.06 + Math.pow(rand(), 0.8) * 2.3;
      const angle = rand() * Math.PI * 2;
      const radius = kingRadiusAt(height) * (0.55 + rand() * 0.55);
      const spawn = new THREE.Vector3(
        KING_SQUARE.x + Math.cos(angle) * radius,
        height,
        KING_SQUARE.z + Math.sin(angle) * radius,
      );
      const outward = new THREE.Vector3(Math.cos(angle), 0, Math.sin(angle))
        .addScaledVector(advance, 0.45)
        .normalize();
      const speed = 1.15 + rand() * 2.2;
      const velocity = new THREE.Vector3(
        outward.x * speed,
        1.2 + rand() * 2.6,
        outward.z * speed,
      );
      const spin = new THREE.Vector3(
        (rand() - 0.5) * 14,
        (rand() - 0.5) * 14,
        (rand() - 0.5) * 14,
      );
      const scale = 0.7 + rand() * 1.5;
      mesh.scale.set(
        scale * (0.6 + rand() * 0.8),
        scale * (0.7 + rand() * 0.9),
        scale * (0.6 + rand() * 0.9),
      );
      mesh.geometry.computeBoundingSphere();
      const shardRadius = (mesh.geometry.boundingSphere?.radius ?? 0.1) * scale * 0.55;
      mesh.position.copy(spawn);
      mesh.rotation.set(rand() * Math.PI, rand() * Math.PI, rand() * Math.PI);
      mesh.castShadow = true;
      mesh.visible = false;
      scene.add(mesh);
      shards.push({
        mesh,
        spawn,
        velocity,
        spin,
        radius: Math.max(0.03, shardRadius),
        resting: false,
      });
    }

    /* ------------------------------ interaction ---------------------------- */

    const pointer = { x: 0, y: 0 };
    const damped = { x: 0, y: 0 };
    const basePosition = new THREE.Vector3();
    const baseTarget = new THREE.Vector3();

    const onPointerMove = (event: PointerEvent) => {
      pointer.x = (event.clientX / window.innerWidth) * 2 - 1;
      pointer.y = (event.clientY / window.innerHeight) * 2 - 1;
    };
    window.addEventListener('pointermove', onPointerMove, { passive: true });

    const onContextLost = () => unavailableRef.current?.();
    canvas.addEventListener('webglcontextlost', onContextLost);

    const applyFraming = () => {
      const width = host.clientWidth || window.innerWidth;
      const height = host.clientHeight || window.innerHeight;
      const compact = window.innerWidth < 768;
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
      renderer.setSize(width, height, false);
      camera.fov = FOV;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      basePosition.copy(compact ? MOBILE_CAMERA : DESKTOP_CAMERA);
      baseTarget.copy(compact ? MOBILE_TARGET : DESKTOP_TARGET);
    };
    applyFraming();
    window.addEventListener('resize', applyFraming);

    /* ------------------------------- sequence ------------------------------ */

    let sequenceTime = -0.8; // negative = waiting before the move starts
    let impact = false;
    let rafId = 0;
    let lastFrame = performance.now();

    const resetShards = () => {
      for (const shard of shards) {
        shard.mesh.visible = false;
        shard.mesh.position.copy(shard.spawn);
        shard.resting = false;
      }
    };
    resetShards();

    const restart = (delay: number) => {
      sequenceTime = -delay;
      impact = false;
      flash.intensity = 0;
      king.visible = true;
      queen.position.set(QUEEN_START.x, PIECE_Y, QUEEN_START.z);
      queen.rotation.set(0, 0.38, 0);
      resetShards();
    };

    replayRef.current = () => restart(0.3);

    const triggerImpact = () => {
      impact = true;
      king.visible = false;
      flash.intensity = 90;
      for (const shard of shards) {
        shard.mesh.visible = true;
        shard.mesh.position.copy(shard.spawn);
        shard.resting = false;
      }
    };

    const tempEuler = new THREE.Euler();
    const tempQuat = new THREE.Quaternion();

    const updateShards = (delta: number) => {
      const since = Math.max(0, sequenceTime - IMPACT_TIME);
      // 0.35x burst easing back to real time over ~1.3s.
      const timeScale = 0.35 + 0.65 * THREE.MathUtils.smoothstep(since, 0, 1.3);
      const step = Math.min(delta, 0.033) * timeScale;

      for (const shard of shards) {
        const { mesh } = shard;
        if (!mesh.visible) continue;

        if (!shard.resting) {
          shard.velocity.y -= 9.4 * step;
          mesh.position.addScaledVector(shard.velocity, step);

          tempEuler.set(shard.spin.x * step, shard.spin.y * step, shard.spin.z * step);
          tempQuat.setFromEuler(tempEuler);
          mesh.quaternion.premultiply(tempQuat);

          if (mesh.position.y <= shard.radius) {
            mesh.position.y = shard.radius;
            if (Math.abs(shard.velocity.y) > 0.32) {
              shard.velocity.y = -shard.velocity.y * 0.33;
              shard.velocity.x *= 0.68;
              shard.velocity.z *= 0.68;
              shard.spin.multiplyScalar(0.68);
            } else {
              shard.velocity.set(0, 0, 0);
              shard.resting = true;
            }
          }
        } else {
          // Friction while skidding to a stop on the board.
          shard.velocity.x *= 1 - Math.min(1, step * 5);
          shard.velocity.z *= 1 - Math.min(1, step * 5);
          mesh.position.x += shard.velocity.x * step;
          mesh.position.z += shard.velocity.z * step;
        }
      }
    };

    const render = (now: number) => {
      rafId = requestAnimationFrame(render);
      const delta = Math.min((now - lastFrame) / 1000, 0.05);
      lastFrame = now;
      sequenceTime += delta;

      // Phase 1 — the queen glides two squares on the diagonal with a slight lift.
      const progress = THREE.MathUtils.clamp(sequenceTime / 1.0, 0, 1);
      const eased = easeInOutCubic(progress);
      queen.position.x = THREE.MathUtils.lerp(QUEEN_START.x, QUEEN_END.x, eased);
      queen.position.z = THREE.MathUtils.lerp(QUEEN_START.z, QUEEN_END.z, eased);
      queen.position.y = PIECE_Y + Math.sin(Math.PI * progress) * 0.16;
      queen.rotation.y = 0.38 + Math.sin(Math.PI * progress) * 0.1;

      if (!impact && sequenceTime >= IMPACT_TIME) triggerImpact();
      if (impact) {
        updateShards(delta);
        flash.intensity = 90 * Math.exp(-Math.max(0, sequenceTime - IMPACT_TIME) * 6.5);
      }

      // Camera drift + impact micro-shake.
      const follow = 1 - Math.exp(-delta * 3.2);
      damped.x += (pointer.x * 0.3 - damped.x) * follow;
      damped.y += (pointer.y * 0.14 - damped.y) * follow;

      const shakeAge = sequenceTime - IMPACT_TIME;
      const shake =
        impact && shakeAge >= 0 && shakeAge <= SHAKE_TIME
          ? Math.pow(1 - shakeAge / SHAKE_TIME, 2)
          : 0;

      camera.position.set(
        basePosition.x + damped.x + (Math.random() - 0.5) * 0.09 * shake,
        basePosition.y - damped.y + (Math.random() - 0.5) * 0.06 * shake,
        basePosition.z,
      );
      camera.lookAt(
        baseTarget.x + damped.x * 0.3,
        baseTarget.y - damped.y * 0.25,
        baseTarget.z,
      );

      renderer.render(scene, camera);
    };

    // Paint one frame immediately so the hero is never blank (and any shader
    // error surfaces at init rather than on the first throttled frame).
    camera.position.copy(basePosition);
    camera.lookAt(baseTarget);
    renderer.render(scene, camera);

    rafId = requestAnimationFrame(render);

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', applyFraming);
      window.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      replayRef.current = null;

      for (const texture of disposables.textures) texture.dispose();
      for (const material of disposables.materials) material.dispose();
      for (const geometry of disposables.geometries) geometry.dispose();
      scene.clear();

      envTarget.dispose();
      pmrem.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    };
  }, []);

  return <div ref={hostRef} className={className} aria-hidden="true" />;
}
