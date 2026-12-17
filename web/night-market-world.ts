import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { NightMarketView, NightSpace } from "../shared/night-market.ts";
import { nightRoutes, nightSpaces } from "../shared/night-market.ts";
import {
  buildMarketCity,
  buildMarketCorner,
  disposeMarketModel,
  marketMaterials,
  marketSeatColors,
} from "./night-market-models.ts";
import {
  worldFrame,
  advanceWorldClock,
  worldPlan,
  worldReadyFor,
  type WorldPlan,
  type WorldPresentation,
} from "./night-market-timing.ts";
import { cityPrintCell, cityTilesAtlas } from "./night-city-art.ts";
import worldLand from "./media/market/ne-110m-land.json";

export type SceneState = {
  market: NightMarketView;
  active: number;
  own: number | null;
  routeOwner?: number | null;
  selectedTile?: number | null;
  side: boolean;
  silent?: boolean;
  fast?: boolean;
  preview?: { city: number; level: number; owner: number };
};
export type Projection = { left: number; top: number; width?: number };
export type WorldLayout = {
  tiles: Projection[];
  bank: Projection;
  preview: Projection;
  mapLabel: Projection;
  pins: Projection[];
};
export const marketWorld = Object.freeze({
  dx: 2.15,
  dz: 1.52,
  mapW: 16.55,
  mapD: 8.74,
});
export function tileAt(space: NightSpace) {
  return new T.Vector3(
    (space.col - 4.5) * marketWorld.dx,
    0,
    (space.row - 3.5) * marketWorld.dz,
  );
}
export function worldPin(lat: number, lon: number) {
  // Customized equirectangular framing: display 85°N–57°S, at map scale.
  return new T.Vector3(
    (lon * (marketWorld.mapW * 0.965)) / 360,
    0.071,
    ((14 - lat) * marketWorld.mapD) / 146,
  );
}
const sleep = 1000 / 26;
const int = (x: number) => Math.round(x * 100) / 100;
const cityPin = new Map(
  nightSpaces.flatMap((s) =>
    s.kind === "city" ? [[s.id, worldPin(...s.mapLatLon)]] : [],
  ),
);
const fixedTilt = new T.Vector3(0, 21.2, 14.4),
  sideTilt = new T.Vector3(10.8, 15.9, 20.4);
const dims = { x: 21.97, z: 12.73 };
type Tile = {
  tile: NightSpace;
  obj: T.Group;
  badge: T.Mesh;
  borders: T.Mesh[];
  bulbs: T.Mesh[];
  model: T.Group | null;
  print?: T.Mesh<T.PlaneGeometry, T.MeshBasicMaterial>;
  owner: number;
  level: number;
  tween?: {
    start: number;
    duration: number;
    purchase: boolean;
    older?: T.Group;
  };
};
type Pipe = {
  curve: T.QuadraticBezierCurve3;
  mesh: T.Mesh;
  dots: T.Points;
  owner: number;
};
const physically = (c: string, emissive?: string, e = 0.24) =>
  new T.MeshStandardMaterial({
    color: c,
    roughness: 0.77,
    emissive: emissive ?? "#000000",
    emissiveIntensity: emissive ? e : 0,
  });
const softMaterial = (c: string, opacity = 0.52) =>
  new T.MeshBasicMaterial({
    color: c,
    transparent: true,
    opacity,
    depthWrite: false,
  });
const rand = (seed: number) => {
  let s = seed >>> 0;
  return () => {
    s = (1664525 * s + 1013904223) >>> 0;
    return s / 4294967296;
  };
};
export function newNightWorld(
  canvas: HTMLCanvasElement,
  onResize: (x: WorldLayout) => void,
  onPresentation: (value: WorldPresentation) => void = () => {},
) {
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: true,
    alpha: true,
    powerPreference: "high-performance",
  });
  const gl = renderer.getContext();
  const vendor = gl.getExtension("WEBGL_debug_renderer_info");
  const driver = String(
    vendor ? gl.getParameter(vendor.UNMASKED_RENDERER_WEBGL) : "",
  );
  const software = /swiftshader|llvmpipe|software/i.test(driver);
  renderer.setClearColor(0x050a18, 0);
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.19;
  // One cached key light, not per-building lights. Rebuild its shadow map on
  // accepted geometry changes, then let the dice and route effects use it.
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  const camera = new T.OrthographicCamera(-12.2, 12.2, 7, -7, 0.1, 120);
  camera.position.copy(fixedTilt);
  camera.lookAt(0, 0, 0);
  const scene = new T.Scene();
  scene.add(new T.HemisphereLight(0xbcd6ec, 0x202960, 2.05));
  const key = new T.DirectionalLight(0xffdaa6, 2.7);
  key.position.set(-8, 15, 10);
  key.castShadow = true;
  key.shadow.mapSize.set(software ? 512 : 1024, software ? 512 : 1024);
  Object.assign(key.shadow.camera, {
    left: -15,
    right: 15,
    top: 11,
    bottom: -11,
    near: 1,
    far: 35,
  });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.bias = -0.00035;
  key.shadow.normalBias = 0.024;
  key.shadow.radius = 2;
  scene.add(key);
  const edge = new T.DirectionalLight(0x65a4ff, 1.55);
  edge.position.set(8, 4, -9);
  scene.add(edge);
  const board = new T.Group();
  scene.add(board);
  const previewStage = new T.Group();
  previewStage.position.set(5.82, 0.096, 3.04);
  previewStage.visible = false;
  board.add(previewStage);
  let previewModel: T.Group | null = null,
    previewKey = "";
  const colors = marketSeatColors.map((c) => physically(c, c, 0.43));
  const aura = marketSeatColors.map((c) => softMaterial(c, 0.12));
  const models = marketSeatColors.map(marketMaterials);
  const neutral = marketMaterials("#6399cd");
  const tiles: Tile[] = [];
  const mapPins = new Map<
    number,
    {
      root: T.Group;
      pos: T.Vector3;
      mat: T.MeshBasicMaterial;
      glow: T.MeshBasicMaterial;
      cluster: T.Points;
    }
  >();
  let data: SceneState | null = null;
  let width = 0,
    height = 0,
    dirty = true,
    lastPaint = 0,
    raf = 0;
  let plan: WorldPlan | undefined;
  let presentationKey = "";
  let lastFrameAt = 0;
  let presentationElapsed = 0;
  let ready = false,
    sourcesOff = false,
    lost = false;
  function present(value: WorldPresentation) {
    const key = JSON.stringify(value);
    if (key !== presentationKey) {
      presentationKey = key;
      onPresentation(value);
    }
  }
  let pipes: Pipe[] = [];
  let routeHash = "";
  let push: { start: number; length: number; target: T.Vector3 } | null = null;
  let pushed = false;
  let projectionAt = 0;
  const zen = { zoom: 1, center: new T.Vector3() };
  const topProfiles = new WeakMap<
    T.BufferGeometry,
    { ys: Float32Array; low: boolean }
  >();
  function profileHeight(model: T.Object3D, lower: boolean) {
    model.traverse((o) => {
      const g = (o as T.Mesh).geometry;
      if (!g) return;
      const p = g.getAttribute("position");
      let state = topProfiles.get(g);
      if (!state) {
        if (!lower) return;
        state = {
          ys: Float32Array.from({ length: p.count }, (_, i) => p.getY(i)),
          low: false,
        };
        topProfiles.set(g, state);
      }
      if (state.low === lower) return;
      for (let i = 0; i < p.count; i++) {
        const y = state.ys[i];
        p.setY(i, lower && y > 0.91 ? 0.91 + (y - 0.91) * 0.68 : y);
      }
      p.needsUpdate = true;
      g.computeBoundingSphere();
      state.low = lower;
    });
  }
  const motionQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  const now = () => performance.now();
  const look = () => {
    camera.lookAt(zen.center);
    camera.zoom = zen.zoom;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
  };
  const square = (w: number, d: number, r: number) => {
    const a = -w / 2,
      b = -d / 2,
      c = w / 2,
      e = d / 2;
    const s = new T.Shape();
    s.moveTo(a + r, b);
    s.lineTo(c - r, b);
    s.quadraticCurveTo(c, b, c, b + r);
    s.lineTo(c, e - r);
    s.quadraticCurveTo(c, e, c - r, e);
    s.lineTo(a + r, e);
    s.quadraticCurveTo(a, e, a, e - r);
    s.lineTo(a, b + r);
    s.quadraticCurveTo(a, b, a + r, b);
    return s;
  };
  const slab = (w: number, d: number, h: number, r: number) =>
    new T.ExtrudeGeometry(square(w, d, r), {
      steps: 1,
      depth: h,
      bevelEnabled: true,
      bevelSegments: 2,
      bevelSize: 0.035,
      bevelThickness: 0.025,
      curveSegments: 4,
    }).rotateX(-Math.PI / 2);
  const plane = (
    geo: T.BufferGeometry,
    mat: T.Material,
    parent: T.Object3D,
    x = 0,
    y = 0,
    z = 0,
  ) => {
    const m = new T.Mesh(geo, mat);
    m.receiveShadow = mat instanceof T.MeshStandardMaterial;
    m.position.set(x, y, z);
    parent.add(m);
    return m;
  };
  plane(
    slab(dims.x, dims.z, 0.282, 0.41),
    physically("#090e20"),
    board,
    0,
    -0.61,
  );
  plane(
    slab(dims.x - 0.14, dims.z - 0.14, 0.059, 0.4),
    physically("#b48b62"),
    board,
    0,
    -0.328,
  );
  plane(
    slab(dims.x - 0.2, dims.z - 0.2, 0.215, 0.39),
    physically("#14213b"),
    board,
    0,
    -0.264,
  );
  plane(
    slab(1.94, 1.22, 0.063, 0.1),
    physically("#a37442"),
    previewStage,
    0,
    0.009,
  );
  plane(
    slab(1.85, 1.137, 0.04, 0.1),
    physically("#8c7960"),
    previewStage,
    0,
    0.068,
  );
  const blueWash = new T.ShaderMaterial({
    uniforms: {},
    vertexShader: `varying vec2 vUV; void main(){vUV=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader: `varying vec2 vUV;
    float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
    void main(){vec2 uv=vUV; vec3 color=vec3(.0029,.0078,.022);
      float glow=exp(-8.0*dot(uv-vec2(.58,.5),uv-vec2(.58,.5)));
      float graze=pow(max(0.,1.-abs(uv.y-.44)*2.),2.);
      color+=vec3(.0022,.013,.031)*(glow+.36*graze);
      color+=vec3(.0017,.0035,.007)*(.42+hash(floor(uv*vec2(1100.,880.)))*.6);
      color+=vec3(.0014,.0038,.009)*(sin(uv.x*42.+cos(uv.y*23.)*1.2)*.5+.5);
      float frame=smoothstep(.39,.5,max(abs(uv.x-.5),abs(uv.y-.5)));
      color*=1.-.47*frame;
      gl_FragColor=vec4(color,1.);
      #include <colorspace_fragment>
    }`,
  });
  plane(
    new T.PlaneGeometry(
      marketWorld.mapW + 0.73,
      marketWorld.mapD + 0.28,
    ).rotateX(-Math.PI / 2),
    blueWash,
    board,
    0,
    0.011,
    0,
  );
  const landMat = new T.MeshBasicMaterial({
    color: "#173756",
    toneMapped: false,
    transparent: true,
    opacity: 0.81,
  });
  const landL = new T.LineBasicMaterial({
    color: "#387bb9",
    transparent: true,
    opacity: 0.73,
  });
  const linePositions: number[] = [];
  const landPieces: T.BufferGeometry[] = [];
  for (const ring of worldLand) {
    const projected = ring.map(([lon, lat]) => worldPin(lat, lon));
    const shape = new T.Shape(projected.map((p) => new T.Vector2(p.x, -p.z)));
    landPieces.push(new T.ShapeGeometry(shape).rotateX(-Math.PI / 2));
    for (let i = 1; i < projected.length; i++) {
      const a = projected[i - 1],
        b = projected[i];
      if (Math.abs(a.x - b.x) > 5) continue;
      linePositions.push(a.x, 0.042, a.z, b.x, 0.042, b.z);
    }
  }
  const filled = mergeGeometries(landPieces);
  if (filled) plane(filled, landMat, board, 0, 0.029);
  landPieces.forEach((p) => p.dispose());
  const geoLines = new T.BufferGeometry().setAttribute(
    "position",
    new T.Float32BufferAttribute(linePositions, 3),
  );
  const coast = new T.LineSegments(geoLines, landL);
  board.add(coast);
  const gridPositions: number[] = [];
  for (let i = -6; i <= 6; i++)
    gridPositions.push(i * 1.27, 0.018, -4.42, i * 1.27, 0.018, 4.42);
  for (let i = -5; i <= 5; i++)
    gridPositions.push(-8.45, 0.018, i * 0.87, 8.45, 0.018, i * 0.87);
  const gridded = new T.LineSegments(
    new T.BufferGeometry().setAttribute(
      "position",
      new T.Float32BufferAttribute(gridPositions, 3),
    ),
    new T.LineBasicMaterial({
      color: "#73b1ff",
      opacity: 0.105,
      transparent: true,
    }),
  );
  board.add(gridded);

  const tileGeo = slab(2.045, 1.421, 0.104, 0.13),
    lowerGeo = slab(2.108, 1.476, 0.067, 0.14);
  const insetGeo = slab(1.95, 1.31, 0.026, 0.115);
  const insetOriginY = 0.122;
  // Extrusion bevels rise above the nominal depth after rotating the slab.
  // Derive the print position from the real mesh, not from the tile origin:
  // placing it under the bevel made every illustration fail the depth test.
  insetGeo.computeBoundingBox();
  const printY = insetOriginY + insetGeo.boundingBox!.max.y + 0.003;
  const long = new T.BoxGeometry(1.91, 0.025, 0.018),
    short = new T.BoxGeometry(0.018, 0.025, 1.29),
    lens = new T.SphereGeometry(0.039, 8, 6);
  const plate = physically("#26374a");
  const empty = physically("#172739");
  const plotL = physically("#30405d");
  const contourGeo = (() => {
    const q = [
      [-0.64, -0.22],
      [-0.63, 0.1],
      [-0.48, 0.1],
      [-0.48, -0.05],
      [-0.32, -0.05],
      [-0.32, 0.155],
      [-0.18, 0.155],
      [-0.18, 0.08],
      [-0.1, 0.08],
      [-0.1, 0.231],
      [0.056, 0.231],
      [0.056, -0.115],
      [0.189, -0.115],
      [0.189, 0.067],
      [0.303, 0.067],
      [0.303, 0.144],
      [0.439, 0.144],
      [0.439, -0.035],
      [0.56, -0.035],
      [0.56, 0.105],
      [0.677, 0.105],
      [0.677, -0.22],
      [-0.64, -0.22],
    ];
    return new T.BufferGeometry().setFromPoints(
      q.map(([x, z]) => new T.Vector3(x, 0.126, z - 0.12)),
    );
  })();
  const sharedContour = new T.LineBasicMaterial({
    color: "#537087",
    transparent: true,
    opacity: 0.59,
  });
  const instanced = (
    geometry: T.BufferGeometry,
    m: T.Material,
    locations: T.Vector3[],
  ) => {
    const mesh = new T.InstancedMesh(geometry, m, locations.length),
      matrix = new T.Matrix4();
    locations.forEach((pt, i) =>
      mesh.setMatrixAt(i, matrix.makeTranslation(pt.x, pt.y, pt.z)),
    );
    mesh.instanceMatrix.needsUpdate = true;
    mesh.receiveShadow = m instanceof T.MeshStandardMaterial;
    board.add(mesh);
    return mesh;
  };
  const anchors = nightSpaces.map(tileAt),
    cities = nightSpaces.filter((x) => x.kind === "city").map(tileAt),
    specials = nightSpaces.filter((x) => x.kind !== "city").map(tileAt);
  const offset = (p: T.Vector3, x: number, y: number, z: number) =>
    new T.Vector3(p.x + x, y, p.z + z);
  instanced(
    lowerGeo,
    plate,
    anchors.map((p) => offset(p, 0, -0.001, 0)),
  );
  instanced(
    tileGeo,
    empty,
    anchors.map((p) => offset(p, 0, 0.037, 0)),
  );
  instanced(
    insetGeo,
    physically("#0f1e30"),
    cities.map((p) => offset(p, 0, insetOriginY, 0)),
  );
  instanced(
    insetGeo,
    physically("#152645"),
    specials.map((p) => offset(p, 0, insetOriginY, 0)),
  );
  for (const [pts, m] of [
    [cities, physically("#53637a")],
    [specials, physically("#6280a2")],
  ] as const) {
    instanced(
      long,
      m,
      pts.flatMap((p) => [-0.653, 0.653].map((z) => offset(p, 0, 0.145, z))),
    );
    instanced(
      short,
      m,
      pts.flatMap((p) => [-0.951, 0.951].map((x) => offset(p, x, 0.145, 0))),
    );
    instanced(
      lens,
      m,
      pts.flatMap((p) =>
        [-0.942, 0.942].flatMap((x) =>
          [-0.635, 0.635].map((z) => offset(p, x, 0.175, z)),
        ),
      ),
    );
  }
  const cityContours: number[] = [];
  const linePosition = contourGeo.getAttribute("position");
  for (const p of cities)
    for (let i = 1; i < linePosition.count; i++)
      cityContours.push(
        p.x + linePosition.getX(i - 1),
        0.189,
        p.z + linePosition.getZ(i - 1),
        p.x + linePosition.getX(i),
        0.189,
        p.z + linePosition.getZ(i),
      );
  board.add(
    new T.LineSegments(
      new T.BufferGeometry().setAttribute(
        "position",
        new T.Float32BufferAttribute(cityContours, 3),
      ),
      sharedContour,
    ),
  );
  contourGeo.dispose();
  const lookups = {
    arrival: "airport",
    card: "travel_card",
    transfer: "transfer",
    fair: "expo",
    water: "cruise",
    auction: "auction",
  } as const;
  // One texture for every small board print. A level-zero deed lights its
  // original sheet; only real buildings replace it after construction.
  let cityTexture: T.Texture | undefined;
  if (cityTilesAtlas) {
    cityTexture = new T.TextureLoader().load(cityTilesAtlas, () => {
      if (sourcesOff) return;
      dirty = true;
      canvas.dataset.cityPrints = String(tiles.filter((tile) => !!tile.print).length);
    });
    cityTexture.colorSpace = T.SRGBColorSpace;
    cityTexture.anisotropy = Math.min(4, renderer.capabilities.getMaxAnisotropy());
  }
  const printMaterial = (ink: string) => new T.MeshBasicMaterial({
    color: ink, map: cityTexture, toneMapped: false,
  });
  const freePrint = printMaterial("#c1cfe1"), ownedPrint = printMaterial("#fff1da");
  for (const sp of nightSpaces) {
    const spot = tileAt(sp),
      obj = new T.Group();
    obj.position.copy(spot);
    board.add(obj);
    // Colored owner outlines sit just above the batched metal framing.
    const borders = [
      plane(long, plotL, obj, 0, 0.151, -0.653),
      plane(long, plotL, obj, 0, 0.151, 0.653),
      plane(short, plotL, obj, -0.951, 0.151, 0),
      plane(short, plotL, obj, 0.951, 0.151, 0),
    ];
    const bulbs = [
      ...[-1, 1].flatMap((x) =>
        [-1, 1].map((z) =>
          plane(lens, plotL, obj, x * 0.942, 0.184, z * 0.635),
        ),
      ),
    ];
    for (const detail of [...borders, ...bulbs]) detail.visible = false;
    const badge = plane(
      new T.RingGeometry(0.57, 0.589, 28).rotateX(-Math.PI / 2),
      softMaterial("#64aaff", 0.41),
      obj,
      0,
      0.167,
      -0.118,
    );
    badge.visible = false;
    let print: Tile["print"];
    const cell = cityPrintCell(sp.id);
    if (cityTexture && cell) {
      const paper = new T.PlaneGeometry(1.82, 1.01).rotateX(-Math.PI / 2);
      const uv = paper.attributes.uv;
      const pad = 0.009; // Trim just the cell edge; native atlas rows start at the top.
      for (let i = 0; i < uv.count; i++) {
        uv.setXY(i, (cell.col + pad + uv.getX(i) * (1 - 2 * pad)) / 5,
          (3 - cell.row + pad + uv.getY(i) * (1 - 2 * pad)) / 4);
      }
      print = new T.Mesh(paper, freePrint);
      print.position.set(0, printY, -0.102);
      obj.add(print);
    }
    if (sp.kind === "city") {
      const p = cityPin.get(sp.id)!;
      const mk = new T.Group();
      mk.position.copy(p);
      board.add(mk);
      const mat = new T.MeshBasicMaterial({ color: "#7d9fbe" }),
        glow = softMaterial("#5993c9", 0.18);
      plane(
        new T.CircleGeometry(0.047, 16).rotateX(-Math.PI / 2),
        mat,
        mk,
        0,
        0.013,
      );
      plane(
        new T.RingGeometry(0.102, 0.121, 22).rotateX(-Math.PI / 2),
        glow,
        mk,
        0,
        0.01,
      );
      const dataPos: number[] = [];
      const random = rand(sp.id * 251 + 701);
      for (let i = 0; i < 42; i++) {
        const a = random() * Math.PI * 2,
          r = Math.pow(random(), 1.6) * 0.44;
        dataPos.push(Math.cos(a) * r, 0.006, Math.sin(a) * r * 0.69);
      }
      const cluster = new T.Points(
        new T.BufferGeometry().setAttribute(
          "position",
          new T.Float32BufferAttribute(dataPos, 3),
        ),
        new T.PointsMaterial({
          color: "#ffcc84",
          size: 0.029,
          transparent: true,
          opacity: 0.12,
          sizeAttenuation: true,
          depthWrite: false,
        }),
      );
      mk.add(cluster);
      cluster.visible = false;
      mapPins.set(sp.id, { root: mk, pos: p, mat, glow, cluster });
    } else if (Object.values(lookups).includes(sp.kind)) {
      if (sp.kind === "travel_card" || sp.kind === "transfer") {
        for (let i = 0; i < (sp.kind === "travel_card" ? 3 : 2); i++) {
          const piece = plane(
            slab(0.57, 0.36, 0.031, 0.038),
            physically(sp.kind === "travel_card" ? "#b3ae84" : "#6997b7"),
            obj,
            (i - 1) * 0.245,
            0.203 + i * 0.023,
            -0.17 + i * 0.037,
          );
          piece.rotation.y = 0.18 + i * 0.143;
          plane(
            new T.BoxGeometry(0.32, 0.012, 0.053),
            physically(i % 2 ? "#e0b66e" : "#345163"),
            piece,
            0,
            0.048,
            -0.04,
          );
        }
      } else {
        const corner = buildMarketCorner(sp.kind, neutral);
        corner.scale.set(0.98, 0.87, 0.94);
        corner.position.set(0, 0.169, -0.165);
        obj.add(corner);
      }
    }
    tiles.push({
      tile: sp,
      obj,
      badge,
      borders,
      bulbs,
      model: null,
      print,
      owner: -1,
      level: -1,
    });
  }
  // Four indicators read as airfield equipment rather than suspended light sources.
  for (const [x, z] of [
    [-10.46, -6],
    [10.46, -6],
    [10.46, 6],
    [-10.46, 6],
  ]) {
    const column = plane(
      new T.CylinderGeometry(0.028, 0.051, 0.143, 7),
      physically("#b48b62"),
      board,
      x,
      0.06,
      z,
    );
    const lamp = plane(
      new T.SphereGeometry(0.046, 8, 7),
      new T.MeshBasicMaterial({ color: "#efb87c" }),
      column,
      0,
      0.116,
      0,
    );
    lamp.scale.y = 0.6;
  }
  // Restrained pawn silhouettes with grounded colored halo and a porcelain-engraved number.
  const pawnBody = new T.LatheGeometry(
    [
      new T.Vector2(0, 0.015),
      new T.Vector2(0.207, 0.018),
      new T.Vector2(0.225, 0.05),
      new T.Vector2(0.19, 0.091),
      new T.Vector2(0.11, 0.148),
      new T.Vector2(0.073, 0.245),
      new T.Vector2(0.092, 0.3),
      new T.Vector2(0.126, 0.321),
      new T.Vector2(0.134, 0.375),
      new T.Vector2(0.11, 0.434),
      new T.Vector2(0, 0.463),
    ],
    16,
  );
  const pawns = colors.map((color, i) => {
    const g = new T.Group();
    g.visible = false;
    board.add(g);
    plane(pawnBody, color, g);
    plane(
      new T.CircleGeometry(0.233, 24).rotateX(-Math.PI / 2),
      aura[i],
      g,
      0,
      0.014,
      0,
    );
    const label = document.createElement("canvas");
    label.width = 64;
    label.height = 64;
    const context = label.getContext("2d")!;
    context.fillStyle = "#0c1927";
    context.font = "bold 48px sans-serif";
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillText(String(i + 1), 32, 34);
    const texture = new T.CanvasTexture(label);
    const marker = plane(
      new T.PlaneGeometry(0.21, 0.21),
      new T.MeshBasicMaterial({
        map: texture,
        transparent: true,
        depthWrite: false,
      }),
      g,
      0,
      0.365,
      0.114,
    );
    marker.rotation.x = -0.29;
    return g;
  });
  const planeG = new T.Group();
  board.add(planeG);
  planeG.visible = false;
  const planeMat = new T.MeshStandardMaterial({
    color: "#dbe5e5",
    roughness: 0.64,
    metalness: 0.23,
  });
  plane(
    new T.CapsuleGeometry(0.061, 0.32, 4, 7).rotateX(Math.PI / 2),
    planeMat,
    planeG,
    0,
    0,
    0,
  );
  const wingShape = new T.Shape([
    new T.Vector2(-0.39, -0.052),
    new T.Vector2(-0.33, 0.044),
    new T.Vector2(0, 0.12),
    new T.Vector2(0.33, 0.044),
    new T.Vector2(0.39, -0.052),
    new T.Vector2(0, -0.013),
  ]);
  plane(
    new T.ShapeGeometry(wingShape).rotateX(-Math.PI / 2),
    new T.MeshBasicMaterial({ color: "#d9e7eb", side: T.DoubleSide }),
    planeG,
    0,
    -0.01,
    -0.012,
  );
  plane(
    new T.BoxGeometry(0.238, 0.033, 0.07),
    planeMat,
    planeG,
    0,
    0.033,
    0.156,
  );
  plane(
    new T.BoxGeometry(0.035, 0.097, 0.09),
    planeMat,
    planeG,
    0,
    0.065,
    0.172,
  );
  const beacon = plane(
    new T.SphereGeometry(0.032, 8, 6),
    new T.MeshBasicMaterial({ color: "#64edff" }),
    planeG,
    0,
    -0.023,
    -0.217,
  );
  beacon.scale.y = 0.65;

  function diceBody() {
    const group = new T.Group(),
      diceGeo = new T.BoxGeometry(0.61, 0.61, 0.61, 2, 2, 2);
    const pos = diceGeo.getAttribute("position");
    for (let i = 0; i < pos.count; i++) {
      const v = new T.Vector3().fromBufferAttribute(pos, i);
      const core = v.clone().clampScalar(-0.242, 0.242);
      const n = v.sub(core).normalize().multiplyScalar(0.063).add(core);
      pos.setXYZ(i, n.x, n.y, n.z);
    }
    diceGeo.computeVertexNormals();
    plane(
      diceGeo,
      new T.MeshStandardMaterial({ color: "#f4e0af", roughness: 0.4 }),
      group,
    );
    const ink = new T.MeshBasicMaterial({
      color: "#2c2831",
      side: T.DoubleSide,
    });
    const dots = new T.CircleGeometry(0.043, 12);
    const faces = [
      [[0, 0]],
      [
        [-1, 1],
        [1, -1],
      ],
      [
        [-1, 1],
        [0, 0],
        [1, -1],
      ],
      [
        [-1, -1],
        [-1, 1],
        [1, -1],
        [1, 1],
      ],
      [
        [-1, -1],
        [-1, 1],
        [1, -1],
        [1, 1],
        [0, 0],
      ],
      [
        [-1, -1],
        [-1, 0],
        [-1, 1],
        [1, -1],
        [1, 0],
        [1, 1],
      ],
    ];
    const normals = [
      new T.Vector3(0, 1, 0),
      new T.Vector3(0, 0, 1),
      new T.Vector3(1, 0, 0),
      new T.Vector3(-1, 0, 0),
      new T.Vector3(0, 0, -1),
      new T.Vector3(0, -1, 0),
    ];
    const dotPieces: T.BufferGeometry[] = [];
    for (let i = 0; i < 6; i++) {
      const n = normals[i],
        ref = new T.Vector3(0, 0, 1);
      const plane = new T.Quaternion().setFromUnitVectors(ref, n);
      const basis = new T.Matrix4().makeRotationFromQuaternion(plane);
      basis.setPosition(n.clone().multiplyScalar(0.306));
      for (const [x, y] of faces[i])
        dotPieces.push(
          dots
            .clone()
            .translate(x * 0.135, y * 0.135, 0)
            .applyMatrix4(basis),
        );
    }
    const inkGeometry = mergeGeometries(dotPieces)!;
    group.add(new T.Mesh(inkGeometry, ink));
    dots.dispose();
    dotPieces.forEach((g) => g.dispose());
    return { obj: group, normals };
  }
  const dice = [diceBody(), diceBody()];
  for (const [i, d] of dice.entries()) {
    board.add(d.obj);
    d.obj.position.set(-0.45 + i * 0.82, 0.31, 3.028 - i * 0.31);
    d.obj.visible = false;
  }
  function resyncRoutes(hash: string, state: SceneState) {
    routeHash = hash;
    for (const old of pipes) {
      board.remove(old.mesh, old.dots);
      old.mesh.geometry.dispose();
      old.dots.geometry.dispose();
      (old.mesh.material as T.Material).dispose();
      (old.dots.material as T.Material).dispose();
    }
    pipes = state.market.routes.flatMap((r) => {
      const r0 = nightRoutes.find((x) => x.id === r.id);
      if (!r0) return [];
      const a = cityPin.get(r0.cityIds[0])!,
        b = cityPin.get(r0.cityIds[1])!;
      const mid = a.clone().lerp(b, 0.5),
        distance = a.distanceTo(b);
      mid.y = 0.465 + Math.min(1.3, distance * 0.085);
      mid.z -= Math.min(0.64, distance * 0.04);
      const curve = new T.QuadraticBezierCurve3(
        a.clone().setY(0.159),
        mid,
        b.clone().setY(0.159),
      );
      const color = marketSeatColors[r.owner] ?? "#7ee9ff";
      const tube = new T.TubeGeometry(curve, 32, 0.011, 6, false);
      const mesh = plane(tube, softMaterial(color, 0.4), board);
      const arr = curve
        .getPoints(Math.max(13, Math.ceil(distance * 5)))
        .flatMap((p) => [p.x, p.y + 0.008, p.z]);
      const dots = new T.Points(
        new T.BufferGeometry().setAttribute(
          "position",
          new T.Float32BufferAttribute(arr, 3),
        ),
        new T.PointsMaterial({
          color,
          size: 0.048,
          transparent: true,
          opacity: 0.92,
          depthWrite: false,
        }),
      );
      board.add(dots);
      return [{ curve, mesh, dots, owner: r.owner }];
    });
  }
  const project = (x: number, y: number, z: number): Projection => {
    const p = new T.Vector3(x, y, z).project(camera);
    return {
      left: int((p.x * 0.5 + 0.5) * 100),
      top: int((0.5 - p.y * 0.5) * 100),
    };
  };
  function report() {
    onResize({
      tiles: nightSpaces.map((sp) => {
        const p = tileAt(sp),
          rt = project(p.x + 0.99, 0.163, p.z + 0.471),
          lt = project(p.x - 0.99, 0.163, p.z + 0.471);
        return {
          ...project(p.x, 0.163, p.z + 0.471),
          width: int(Math.max(1, rt.left - lt.left) * 0.986),
        };
      }),
      pins: nightSpaces.map((sp) => {
        const p = cityPin.get(sp.id);
        return p ? project(p.x, 0.22, p.z) : { left: 0, top: 0 };
      }),
      bank: project(0, 0.08, 4.32),
      preview: project(
        previewStage.position.x,
        0.24,
        previewStage.position.z + 0.55,
      ),
      mapLabel: project(-7.94, 0.062, -4.34),
    });
  }
  function size() {
    if (lost) return;
    const rect = canvas.getBoundingClientRect(),
      w = Math.round(rect.width),
      h = Math.round(rect.height);
    if (w === 0 || h === 0 || (w === width && h === height)) return;
    width = w;
    height = h;
    renderer.setPixelRatio(
      software ? 0.65 : Math.min(window.devicePixelRatio || 1, 1.5),
    );
    renderer.setSize(w, h, false);
    const aspect = w / h,
      cameraH = Math.max(
        data?.side ? 15.7 : 11.35,
        (data?.side ? 25.6 : 22.5) / aspect,
      );
    camera.left = (-cameraH * aspect) / 2;
    camera.right = (cameraH * aspect) / 2;
    camera.top = cameraH / 2;
    camera.bottom = -cameraH / 2;
    camera.updateProjectionMatrix();
    look();
    report();
    dirty = true;
  }
  const observer = new ResizeObserver(size);
  observer.observe(canvas);
  function frame(t: number) {
    if (lost) return;
    raf = requestAnimationFrame(frame);
    if (!data || document.hidden || width === 0 || height === 0) return;
    const wallReduced = motionQuery.matches || data.fast;
    if (plan) {
      const next = wallReduced
        ? null
        : advanceWorldClock(plan, presentationElapsed, lastFrameAt, t);
      if (next === null) {
        plan = undefined;
        dirty = true;
      } else presentationElapsed = next;
    }
    lastFrameAt = t;
    const animated = plan && worldFrame(plan, plan.start + presentationElapsed);
    const moving = animated?.state.phase === "travel";
    const spinning = animated?.state.phase === "dice";
    if (animated?.state.phase === "ready") {
      present(animated.state);
      plan = undefined;
      dirty = true;
    } else if (animated) {
      present(animated.state);
    } else if (!presentationKey.includes('"ready"')) {
      if (data) present(worldReadyFor(data.market, data.active));
    }
    const inPresentation = !!plan;
    const curveFlying = !inPresentation && pipes.length > 0 && !wallReduced;
    const anims = tiles.some((x) => x.tween);
    if (push && !wallReduced && !data.side) {
      const progress = Math.min(1, (t - push.start) / push.length),
        u = Math.sin(Math.PI * progress) ** 2;
      zen.zoom = 1 + u * 0.034;
      zen.center.copy(push.target).multiplyScalar(u * 0.023);
      look();
      pushed = true;
      if (t - projectionAt > 42 || progress === 1) {
        report();
        projectionAt = t;
      }
      if (progress === 1) push = null;
    } else if (pushed) {
      zen.zoom = 1;
      zen.center.set(0, 0, 0);
      look();
      report();
      pushed = false;
      push = null;
      dirty = true;
    }
    const budget = curveFlying && !moving && !spinning && !anims ? sleep : 0;
    if (!dirty && !(inPresentation || curveFlying || anims || pushed)) return;
    if (!dirty && budget && t - lastPaint < budget) return;
    dirty = false;
    lastPaint = t;
    const { market } = data;
    for (const [i, pawn] of pawns.entries()) {
      const id = market.positions[i];
      pawn.visible = id !== undefined && !market.bankrupt[i];
      if (!pawn.visible) continue;
      let pos = tileAt(nightSpaces[id]);
      let jump = 0;
      if (plan && animated && i === plan.actor && plan.path.length > 1) {
        if (plan.kind === "flight") {
          if (moving) pawn.visible = false;
        } else if (moving) {
          const a = tileAt(nightSpaces[plan.path[animated.k]]);
          const b = tileAt(nightSpaces[plan.path[animated.k + 1]]);
          const frac = animated.fraction;
          pos = a.lerp(b, frac * frac * (3 - 2 * frac));
          jump =
            Math.sin(frac * Math.PI) * (plan.kind === "cruise" ? 0.1 : 0.19);
        }
        if (!moving && (spinning || animated.state.phase === "windup")) {
          pos = tileAt(nightSpaces[plan.path[0]]);
        }
      }
      pawn.position.set(pos.x - 0.54 + i * 0.27, 0.169 + jump, pos.z + 0.187);
    }
    for (const plot of tiles) {
      const activeTile = plan
        ? (animated?.state.tile ?? market.positions[plan.actor])
        : market.positions[data.active];
      plot.badge.visible =
        data.selectedTile === plot.tile.id || activeTile === plot.tile.id;
      if (plot.badge.visible)
        (plot.badge.material as T.MeshBasicMaterial).color.set(
          data.selectedTile === plot.tile.id
            ? "#ffe49e"
            : (marketSeatColors[plan?.actor ?? data.active] ?? "#8fd6ff"),
        );
      const occluded = market.positions.some(
        (id, i) => id === plot.tile.id && !market.bankrupt[i],
      );
      // Lower only the upper envelope of the occupied tile's tall structure.
      if (!plot.tween && plot.model && plot.level === 3)
        profileHeight(plot.model, occluded);
      const anim = plot.tween;
      if (!anim) continue;
      const p = wallReduced
        ? 1
        : T.MathUtils.clamp((t - anim.start) / anim.duration, 0, 1);
      if (anim.purchase) {
        for (let i = 0; i < 4; i++) {
          plot.borders[i].visible = p >= i * 0.145;
          plot.bulbs[i].scale.setScalar(0.45 + Math.max(0, p - i * 0.1) * 0.57);
        }
      }
      if (plot.model) {
        const levels = ["ground", "frame", "roof", "lamps"];
        for (let i = 0; i < levels.length; i++) {
          const slot = plot.model.getObjectByName(levels[i]);
          if (!slot) continue;
          const amount = T.MathUtils.clamp((p - i * 0.142) / 0.56, 0, 1),
            smooth = 1 - (1 - amount) * (1 - amount) * (1 - amount);
          slot.visible = amount > 0;
          slot.scale.y = 0.07 + 0.93 * smooth;
          slot.position.y = i === 2 ? (1 - smooth) * 0.23 : 0;
        }
      }
      if (anim.older) {
        anim.older.position.y = 0.164 - Math.min(0.35, p * 0.58);
        anim.older.scale.y = 0.92 * (1 - Math.min(0.96, p * 1.7));
        if (p > 0.26) anim.older.visible = false;
      }
      if (p >= 1) {
        renderer.shadowMap.needsUpdate = true;
        plot.tween = undefined;
        if (anim.older) {
          plot.obj.remove(anim.older);
          disposeMarketModel(anim.older);
        }
      }
    }
    planeG.visible = false;
    if (!wallReduced && moving && plan?.kind === "flight" && animated) {
      const a = tileAt(nightSpaces[plan.path[0]]),
        b = tileAt(nightSpaces[plan.path[plan.path.length - 1]]);
      const q = animated.travelProgress;
      planeG.visible = true;
      planeG.position.copy(a.clone().lerp(b, q));
      planeG.position.y = 0.58 + Math.sin(q * Math.PI) * 1.9;
      planeG.rotation.y = Math.atan2(a.x - b.x, a.z - b.z) + 0.09;
    } else if (curveFlying) {
      const eligible = pipes.filter(
        (p) =>
          data?.routeOwner === null ||
          data?.routeOwner === undefined ||
          p.owner === data.routeOwner,
      );
      if (eligible.length) {
        const k = t / 7700,
          pipe = eligible[Math.floor(k) % eligible.length],
          q = k % 1;
        const tangent = pipe.curve.getTangent(q);
        planeG.position.copy(pipe.curve.getPoint(q));
        planeG.position.y += 0.26;
        planeG.rotation.y = Math.atan2(-tangent.x, -tangent.z);
        planeG.visible = true;
      }
    }
    const windup = animated?.state.phase === "windup";
    if (!windup) {
      delete canvas.dataset.settledDieOne;
      delete canvas.dataset.settledDieTwo;
    }
    for (const [index, d] of dice.entries()) {
      const values = plan?.dice;
      const hero = !!values && (spinning || windup);
      const recess = hero
        ? 0
        : values && animated && moving
          ? Math.min(1, (animated.travelProgress * plan!.travel) / 150)
          : 1;
      d.obj.visible =
        Boolean(values ?? market.dice) &&
        (!plan || !!values) &&
        (market.phase !== "done" || hero);
      if (!d.obj.visible) continue;
      const value = (values ?? market.dice)![index];
      const top = new T.Quaternion().setFromUnitVectors(
        d.normals[value - 1],
        new T.Vector3(0, 1, 0),
      );
      const q =
        spinning && plan ? Math.min(1, presentationElapsed / plan.tumble) : 1;
      const drift = 1 - q;
      const bounce = Math.abs(Math.sin(q * Math.PI * 3)) * drift;
      const tilt = new T.Quaternion().setFromEuler(
        new T.Euler(
          drift * Math.PI * (index ? -5 : 5),
          drift * Math.PI * (index ? 3.2 : 2.2),
          drift * Math.PI * (index ? -2.6 : 2.7),
        ),
      );
      d.obj.quaternion.copy(q === 1 ? top : tilt.multiply(top));
      const zoom = T.MathUtils.lerp(2.02, 1.15, recess);
      d.obj.scale.setScalar(zoom);
      d.obj.position.set(
        T.MathUtils.lerp(index ? 0.91 : -0.91, -0.55 + index * 1.1, recess) +
          drift * (index ? -1.2 : 1.2),
        zoom * 0.31 + bounce * 1.15,
        T.MathUtils.lerp(0.85, 3.04 - index * 0.29, recess) +
          drift * (index ? -0.45 : 0.34),
      );
      if (windup) {
        const upright =
          d.normals.findIndex(
            (n) => n.clone().applyQuaternion(d.obj.quaternion).y > 0.99,
          ) + 1;
        const key = index === 0 ? "settledDieOne" : "settledDieTwo";
        if (canvas.dataset[key] !== String(upright))
          canvas.dataset[key] = String(upright);
      }
    }
    renderer.render(scene, camera);
    if (!canvas.dataset.nightRenderReady) {
      canvas.dataset.nightRenderReady = "true";
      if (import.meta.env.DEV)
        canvas.dataset.nightFirstDrawCalls = String(renderer.info.render.calls);
    }
  }
  function set(state: SceneState) {
    const before = data;
    const changedCamera = before?.side !== state.side;
    data = state;
    dirty = true;
    const animateChanges =
      ready &&
      !!canvas.dataset.nightRenderReady &&
      !document.hidden &&
      !motionQuery.matches &&
      !state.silent &&
      !state.fast;
    if (!animateChanges) {
      plan = undefined;
      push = null;
      if (data) present(worldReadyFor(data.market, data.active));
    } else if (before) {
      const next = worldPlan(
        { ...before.market, active: before.active },
        { ...state.market, active: state.active },
        now(),
      );
      if (next) {
        plan = next;
        presentationElapsed = 0;
        present(worldFrame(next, next.start).state);
      } else if (
        before.market.phase !== state.market.phase ||
        before.market.history.at(-1)?.id !== state.market.history.at(-1)?.id ||
        before.active !== state.active
      ) {
        plan = undefined;
        if (data) present(worldReadyFor(data.market, data.active));
      }
    }
    if (changedCamera) {
      push = null;
      zen.zoom = 1;
      zen.center.set(0, 0, 0);
      camera.position.copy(state.side ? sideTilt : fixedTilt);
      look();
      width = 0;
      size();
    }
    const { market, preview } = state;
    const nextPreview = preview
      ? `${preview.city}:${preview.level}:${preview.owner}`
      : "";
    if (previewKey !== nextPreview) {
      if (previewModel) {
        previewStage.remove(previewModel);
        disposeMarketModel(previewModel);
        previewModel = null;
      }
      previewKey = nextPreview;
      previewStage.visible = !!preview;
      if (preview) {
        previewModel = buildMarketCity(
          preview.city,
          preview.level,
          models[preview.owner] ?? neutral,
        );
        previewModel.position.set(0, 0.128, -0.05);
        previewModel.scale.setScalar(0.9);
        previewStage.add(previewModel);
      }
      renderer.shadowMap.needsUpdate = true;
    }
    const current = (t: number) => market.titles[t] ?? null;
    for (const plot of tiles) {
      const title = current(plot.tile.id),
        o = title?.owner ?? -1,
        l = title?.level ?? -1;
      const fresh = plot.owner !== o || plot.level !== l;
      if (plot.print) {
        plot.print.visible = l <= 0;
        plot.print.material = o < 0 ? freePrint : ownedPrint;
      }
      if (fresh) {
        renderer.shadowMap.needsUpdate = true;
        if (plot.tween?.older) {
          plot.obj.remove(plot.tween.older);
          disposeMarketModel(plot.tween.older);
        }
        const old = plot.model;
        const active = animateChanges && l >= 0,
          purchase = active && plot.owner !== o;
        const mats = models[o] ?? neutral,
          b = colors[o] ?? plotL;
        for (const marker of [...plot.borders, ...plot.bulbs]) {
          marker.material = b;
          marker.visible = o >= 0;
        }
        if (old && (!active || purchase)) {
          plot.obj.remove(old);
          disposeMarketModel(old);
        }
        plot.model = null;
        plot.tween = undefined;
        if (l >= 1) {
          const model = buildMarketCity(plot.tile.id, l, mats);
          model.position.set(0, 0.164, -0.115);
          model.scale.set(0.99, 0.92, 0.92);
          plot.obj.add(model);
          plot.model = model;
        }
        if (active && (purchase || l > plot.level)) {
          const start = now(),
            duration = purchase ? 400 : [0, 650, 850, 1100][l];
          plot.tween = {
            start,
            duration,
            purchase,
            older: old && !purchase ? old : undefined,
          };
          if (!purchase && duration && !state.side)
            push = {
              start,
              length: duration,
              target: plot.obj.position.clone(),
            };
        } else if (old && active && !purchase) {
          plot.obj.remove(old);
          disposeMarketModel(old);
        }
        const pin = mapPins.get(plot.tile.id);
        if (pin) {
          pin.mat.color.set(marketSeatColors[o] ?? "#7d9fbe");
          pin.glow.color.set(marketSeatColors[o] ?? "#5993c9");
          pin.glow.opacity = o < 0 ? 0.16 : 0.79;
          pin.root.scale.setScalar(o < 0 ? 1 : 1.15 + l * 0.15);
          pin.cluster.visible = o >= 0;
          (pin.cluster.material as T.PointsMaterial).opacity =
            o < 0 ? 0.09 : 0.22 + l * 0.215;
        }
        plot.owner = o;
        plot.level = l;
      }
    }
    const routeKey = market.routes.map((r) => r.id + ":" + r.owner).join(",");
    if (routeKey !== routeHash) resyncRoutes(routeKey, state);
    for (const p of pipes) {
      const focus =
        state.routeOwner === null ||
        state.routeOwner === undefined ||
        state.routeOwner === p.owner;
      (p.mesh.material as T.MeshBasicMaterial).opacity = focus ? 0.49 : 0.12;
      (p.dots.material as T.PointsMaterial).opacity = focus ? 0.93 : 0.21;
    }
    ready = true;
    scene.updateMatrixWorld();
  }
  const skipPresentation = () => {
    plan = undefined;
    push = null;
    dirty = true;
    if (data) present(worldReadyFor(data.market, data.active));
  };
  const repaint = () => {
    if (document.hidden || motionQuery.matches) skipPresentation();
    dirty = true;
  };
  const contextLost = (event: Event) => {
    event.preventDefault();
    lost = true;
    cancelAnimationFrame(raf);
    canvas.dispatchEvent(new Event("night-market-context-lost"));
  };
  canvas.addEventListener("webglcontextlost", contextLost);
  document.addEventListener("visibilitychange", repaint);
  motionQuery.addEventListener("change", repaint);
  size();
  raf = requestAnimationFrame(frame);
  return {
    set,
    skipPresentation,
    dispose: () => {
      if (sourcesOff) return;
      sourcesOff = true;
      lost = true;
      cancelAnimationFrame(raf);
      observer.disconnect();
      canvas.removeEventListener("webglcontextlost", contextLost);
      document.removeEventListener("visibilitychange", repaint);
      motionQuery.removeEventListener("change", repaint);
      const geometry = new Set<T.BufferGeometry>(),
        mats = new Set<T.Material>(),
        textures = new Set<T.Texture>();
      scene.traverse((o) => {
        const mesh = o as T.Mesh;
        if (mesh.geometry) geometry.add(mesh.geometry);
        const mat = mesh.material;
        if (!mat) return;
        for (const m of Array.isArray(mat) ? mat : [mat]) {
          mats.add(m);
          const map = (m as T.MeshBasicMaterial).map;
          if (map) textures.add(map);
        }
      });
      for (const m of [...models, neutral])
        for (const slot of Object.values(m)) mats.add(slot);
      mats.add(freePrint);
      mats.add(ownedPrint);
      if (cityTexture) textures.add(cityTexture);
      geometry.forEach((g) => g.dispose());
      mats.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
      key.shadow.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
