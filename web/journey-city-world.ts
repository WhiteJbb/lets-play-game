import {
  BoxGeometry,
  Box3,
  Ray,
  Vector3,
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  ExtrudeGeometry,
  Float32BufferAttribute,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Object3D,
  Shape,
  SphereGeometry,
  type ColorRepresentation,
} from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import {
  CITY_SIZE,
  cityRiver,
  riverHalfWidth,
  journeyCityGround,
  type CityPoint,
} from "../shared/journey-city-spatial.ts";
import {
  JOURNEY_CELLS,
  JOURNEY_FORKS,
  type JourneyEffectTag,
  type JourneyLane,
} from "../shared/journey-city.ts";

const PI = Math.PI;
const xEdge = CITY_SIZE.width * 0.5,
  zEdge = CITY_SIZE.depth * 0.5;
const stone = "#c2a785",
  trim = "#dfc6a0",
  dark = "#4a4c37";
const plaster = ["#e8d4a7", "#dbc195", "#ead8b4", "#c8b691", "#ccac7d"];
const tileBase = new RoundedBoxGeometry(1, 0.23, 1, 2, 0.102);
const gateBase = new CylinderGeometry(1, 1.02, 0.21, 24);
const B = new BoxGeometry(),
  R = new RoundedBoxGeometry(1, 1, 1, 2, 0.14);
const CY = new CylinderGeometry(0.5, 0.53, 1, 9),
  CO = new ConeGeometry(0.55, 1, 7);
const ST = new IcosahedronGeometry(0.62, 1),
  SP = new SphereGeometry(0.5, 10, 7);
const seed = (i: number) => {
  const a = Math.sin(i * 312.49741 + 2.11) * 84513.33731;
  return a - Math.floor(a);
};
const matte = (color: ColorRepresentation) =>
  new MeshStandardMaterial({ color, roughness: 0.88, metalness: 0 });
const ys = (x: number, z: number) => journeyCityGround(x, z);

type Item = {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  ry: number;
  rx: number;
  tone: ColorRepresentation;
};
class Builder {
  items = new Map<BufferGeometry, Item[]>();
  add(
    g: BufferGeometry,
    tone: ColorRepresentation,
    x: number,
    y: number,
    z: number,
    sx: number,
    sy: number,
    sz: number,
    ry = 0,
    rx = 0,
  ) {
    const list = this.items.get(g) ?? [];
    list.push({ tone, x, y, z, sx, sy, sz, ry, rx });
    this.items.set(g, list);
  }
  box(
    tone: ColorRepresentation,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    yaw = 0,
    bev = false,
  ) {
    this.add(bev ? R : B, tone, x, y, z, w, h, d, yaw);
  }
  mesh(group: Group, shadow = true) {
    const dummy = new Object3D();
    const ink = new Color();
    for (const [g, items] of this.items) {
      const m = new InstancedMesh(g, matte("white"), items.length);
      for (const [i, p] of items.entries()) {
        dummy.position.set(p.x, p.y, p.z);
        dummy.rotation.set(p.rx, p.ry, 0);
        dummy.scale.set(p.sx, p.sy, p.sz);
        dummy.updateMatrix();
        m.setMatrixAt(i, dummy.matrix);
        m.setColorAt(i, ink.set(p.tone));
      }
      m.castShadow = shadow;
      m.receiveShadow = true;
      group.add(m);
    }
  }
}

function roundedShape(w: number, d: number, r: number) {
  const s = new Shape();
  const a = -w / 2,
    b = w / 2,
    c = -d / 2,
    f = d / 2;
  s.moveTo(a + r, c);
  s.lineTo(b - r, c);
  s.quadraticCurveTo(b, c, b, c + r);
  s.lineTo(b, f - r);
  s.quadraticCurveTo(b, f, b - r, f);
  s.lineTo(a + r, f);
  s.quadraticCurveTo(a, f, a, f - r);
  s.lineTo(a, c + r);
  s.quadraticCurveTo(a, c, a + r, c);
  return s;
}

function plate(scene: Group) {
  const baseGeom = new ExtrudeGeometry(
    roundedShape(CITY_SIZE.width, CITY_SIZE.depth, 2.7),
    {
      depth: 0.71,
      bevelEnabled: true,
      bevelSegments: 3,
      steps: 1,
      bevelThickness: 0.16,
      bevelSize: 0.18,
      curveSegments: 8,
    },
  );
  baseGeom.rotateX(-PI / 2);
  const base = new Mesh(baseGeom, matte("#674027"));
  base.position.y = -0.85;
  base.receiveShadow = true;
  scene.add(base);
  const lip = new ExtrudeGeometry(
    roundedShape(CITY_SIZE.width - 0.22, CITY_SIZE.depth - 0.22, 2.74),
    {
      depth: 0.08,
      bevelEnabled: true,
      bevelSegments: 2,
      steps: 1,
      bevelThickness: 0.055,
      bevelSize: 0.065,
      curveSegments: 8,
    },
  );
  lip.rotateX(-PI / 2);
  const flange = new Mesh(lip, matte("#ae784d"));
  flange.position.y = -0.14;
  flange.receiveShadow = true;
  scene.add(flange);
  const detail = new Builder();
  for (let i = 0; i < 19; i++) {
    const lineX = -33.8 + seed(i + 40) * 67;
    detail.box(
      i % 2 ? "#88532f" : "#a36a40",
      lineX,
      -0.79 + seed(i + 370) * 0.59,
      zEdge + 0.107,
      2 + seed(i + 175) * 7,
      0.018,
      0.012,
    );
    detail.box(
      i % 3 ? "#785032" : "#b3774c",
      xEdge + 0.11,
      -0.74 + seed(i + 736) * 0.57,
      -17 + seed(i + 170) * 34,
      0.015,
      0.018,
      2 + seed(i + 103) * 4,
    );
  }
  detail.mesh(scene, false);
}

function coloredSurface(
  rows: number,
  cols: number,
  pick: (i: number, j: number) => [number, number, number, Color],
  rough = 0.9,
) {
  const geom = new BufferGeometry(),
    positions: number[] = [],
    colors: number[] = [],
    index: number[] = [];
  for (let i = 0; i <= rows; i++)
    for (let j = 0; j <= cols; j++) {
      const [x, y, z, ink] = pick(i, j);
      positions.push(x, y, z);
      colors.push(ink.r, ink.g, ink.b);
      if (i < rows && j < cols) {
        const a = i * (cols + 1) + j,
          b = a + cols + 1;
        index.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
  geom.setIndex(index);
  geom.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geom.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geom.computeVertexNormals();
  // Top normals remain up even if the caller enumerates a bank in its opposite direction.
  const n = geom.getAttribute("normal");
  if (n.getY(7) < 0) {
    const a = geom.index!.array;
    for (let k = 0; k < a.length; k += 3) {
      const swap = a[k + 1];
      a[k + 1] = a[k + 2];
      a[k + 2] = swap;
    }
    geom.computeVertexNormals();
  }
  const m = new Mesh(
    geom,
    new MeshStandardMaterial({ vertexColors: true, roughness: rough }),
  );
  m.receiveShadow = true;
  return m;
}
function landscape(g: Group) {
  const mx = xEdge - 0.44,
    edge = zEdge - 0.43;
  const colors = [
    "#7c8b4d",
    "#819353",
    "#8f9b54",
    "#879957",
    "#6a854e",
    "#91965d",
  ].map((c) => new Color(c));
  for (const side of [-1, 1]) {
    const ground = coloredSurface(58, 23, (i, j) => {
      const x = -mx + (mx * 2 * i) / 58,
        shore = cityRiver(x) + side * riverHalfWidth(x);
      const round =
        Math.abs(x) > mx - 1.9 ? (Math.abs(x) - (mx - 1.9)) ** 2 * 0.43 : 0;
      const z = shore + ((side * (edge - round) - shore) * j) / 23;
      const mottled =
        (seed(i * 49 + j * 7 + side * 400) +
          Math.sin(i * 0.9 + j * 0.3) * 0.6 +
          1) *
        2;
      const ink = colors[Math.abs(Math.floor(mottled)) % colors.length].clone();
      if (j < 2) ink.lerp(new Color("#ac9f6b"), (2 - j) * 0.25);
      return [x, ys(x, z), z, ink];
    });
    g.add(ground);
  }
  g.add(
    coloredSurface(
      75,
      14,
      (i, j) => {
        const x = -mx + (mx * 2 * i) / 75,
          p = (j / 14) * 2 - 1;
        const z = cityRiver(x) + p * (riverHalfWidth(x) + 0.045);
        const shimmer =
          Math.cos(x * 2.31 + j * 0.75) * 0.06 + seed(i * 13 + j * 64) * 0.1;
        const ink = new Color("#267e85").lerp(
          new Color("#89bfb6"),
          Math.abs(p) * 0.59 + shimmer,
        );
        return [x, 0.043, z, ink];
      },
      0.68,
    ),
  );
  const spray = new Builder();
  for (let i = 0; i < 155; i++) {
    const x = -mx + mx * 2 * seed(977 + i * 14),
      side = i % 2 ? 1 : -1,
      off = (seed(33 + i * 3) - 0.5) * 1.6;
    const z = cityRiver(x) + side * (riverHalfWidth(x) - 0.35) + off;
    if (i < 78) {
      const s = 0.12 + seed(i * 5) * 0.23;
      spray.add(
        ST,
        i % 3 === 0 ? "#a89c83" : "#928f77",
        x,
        0.018,
        z + side * 0.29,
        s,
        0.68 * s,
        s * 0.91,
        seed(i + 30) * PI,
      );
    } else if (Math.abs(z - cityRiver(x)) < riverHalfWidth(x) - 0.12) {
      spray.box(
        i % 4 ? "#64a9ab" : "#b6d4c2",
        x,
        0.052,
        z,
        0.16 + seed(i) * 0.53,
        0.009,
        0.014,
        seed(i + 394) * 0.51,
      );
    }
  }
  for (let i = 0; i < 108; i++) {
    const x = -38.1 + i * 0.709;
    for (const side of [-1, 1]) {
      const z = cityRiver(x) + side * (riverHalfWidth(x) + 0.12);
      const stoneTone =
        i % 4 === 0 ? "#c3b49a" : i % 7 === 0 ? "#8f9a73" : "#a79d83";
      spray.add(
        ST,
        stoneTone,
        x,
        0.046 + seed(i + 14) * 0.035,
        z,
        0.48 + seed(i * 20) * 0.24,
        0.18 + seed(i + 38) * 0.12,
        0.34,
        seed(i + 34) * 1.78,
      );
      if (i % 3 === 1) {
        const bankZ = z + side * (0.38 + seed(i + 2) * 0.2);
        spray.add(
          ST,
          "#829a5a",
          x + 0.1,
          ys(x, bankZ) + 0.12,
          bankZ,
          0.22,
          0.29,
          0.21,
          seed(i + 12) * 2,
        );
      }
    }
  }
  spray.mesh(g, false);
}
function facade(
  b: Builder,
  x: number,
  z: number,
  w: number,
  d: number,
  h: number,
  wall: string,
  roof: string,
  levels: number,
  flavor: number,
) {
  const y = ys(x, z),
    story = h / levels;
  b.box(stone, x, y + 0.05, z, w + 0.15, 0.12, d + 0.14, 0, true);
  b.box(wall, x, y + h * 0.5 + 0.08, z, w, h, d);
  const cols = Math.ceil(w / 0.46);
  for (let floor = 0; floor < levels; floor++)
    for (let i = 0; i < cols; i++) {
      const px = x + ((i + 0.5) / cols - 0.5) * (w - 0.14);
      if (flavor === 1 && floor === 0 && i === Math.floor(cols / 2)) continue;
      const py = y + (floor + 0.52) * story + 0.1;
      const wide = Math.min(0.26, (w / cols) * 0.63),
        wh = story * 0.48;
      b.box(
        "#b6996c",
        px,
        py - 0.044,
        z + d / 2 + 0.025,
        wide + 0.08,
        wh + 0.07,
        0.06,
        true as never,
      );
      b.box(
        i % 5 === 1 && floor === 0 ? "#c9a765" : "#71837b",
        px,
        py,
        z + d / 2 + 0.064,
        wide,
        wh,
        0.028,
      );
      b.box("#394b45", px, py, z + d / 2 + 0.078, 0.023, wh, 0.018);
      b.box(
        trim,
        px,
        py - wh * 0.5,
        z + d / 2 + 0.083,
        wide + 0.055,
        0.025,
        0.071,
      );
      if (i % 2 === 0)
        b.box("#747b68", px, py, z - d / 2 - 0.031, wide, wh, 0.05);
    }
  for (let f = 0; f < levels; f++) {
    const py = y + (f + 0.39) * story + 0.1;
    for (const sign of [-1, 1])
      for (const off of [-0.22, 0.2]) {
        b.box(
          "#8b917f",
          x + sign * (w / 2 + 0.018),
          py,
          z + d * off,
          0.055,
          story * 0.38,
          0.21,
        );
      }
  }
  b.box(trim, x, y + h + 0.07, z, w + 0.045, 0.078, d + 0.045);
  if (flavor === 2) {
    b.box(roof, x, y + h + 0.145, z, w + 0.11, 0.15, d + 0.11);
    b.box(roof, x, y + h + 0.27, z, w * 0.29, 0.18, d * 0.32);
  } else {
    b.box(roof, x, y + h + 0.18, z + 0.22, w + 0.2, 0.14, d * 0.62, 0, true);
    b.box(roof, x, y + h + 0.18, z - 0.22, w + 0.2, 0.14, d * 0.62, 0, true);
    b.add(
      B,
      roof,
      x,
      y + h + 0.31,
      z + 0.254,
      w + 0.19,
      0.09,
      d * 0.55,
      0,
      0.32,
    );
    b.add(
      B,
      roof,
      x,
      y + h + 0.31,
      z - 0.254,
      w + 0.19,
      0.09,
      d * 0.55,
      0,
      -0.32,
    );
    b.box(dark, x, y + h + 0.45, z, w * 0.98, 0.075, 0.083, 0, true);
    for (let row = 0; row < 3; row++) {
      const dz = 0.17 + row * 0.155;
      b.box(
        roof,
        x,
        y + h + 0.32 - row * 0.057,
        z + dz,
        w + 0.2,
        0.045,
        0.062,
        0,
        true,
      );
      b.box(
        roof,
        x,
        y + h + 0.32 - row * 0.057,
        z - dz,
        w + 0.2,
        0.045,
        0.062,
        0,
        true,
      );
    }
  }
  if (flavor !== 2) {
    b.box(
      "#836042",
      x,
      y + 0.32,
      z + d / 2 + 0.055,
      0.32,
      0.47,
      0.102,
      0,
      true,
    );
    b.box("#cda173", x, y + 0.6, z + d / 2 + 0.068, 0.42, 0.1, 0.15);
  }
}

function shop(b: Builder, x: number, z: number, i: number) {
  const y = ys(x, z),
    trimColor = ["#b04d39", "#557457", "#b68a36", "#6f5949"][i % 4];
  facade(
    b,
    x,
    z,
    1.65,
    1.03,
    1.0,
    plaster[i % plaster.length],
    i % 2 ? "#536861" : "#444949",
    1,
    1,
  );
  for (let p = 0; p < 12; p++)
    b.add(
      B,
      p % 2 ? "#f2dec0" : trimColor,
      x - 0.73 + p * 0.132,
      y + 0.7,
      z + 0.75,
      0.135,
      0.047,
      0.46,
      0,
      0.14,
    );
  b.box("#c3946c", x, y + 0.22, z + 0.82, 1.5, 0.12, 0.35);
  for (let k = 0; k < 8; k++)
    b.add(
      SP,
      k % 3 === 0 ? "#bd684a" : "#d9a456",
      x - 0.56 + k * 0.16,
      y + 0.37,
      z + 0.83,
      0.15,
      0.16,
      0.16,
    );
  for (const p of [-0.7, 0.7]) {
    b.add(CY, "#614a33", x + p, y + 0.47, z + 0.94, 0.04, 0.73, 0.04);
    b.add(SP, "#e6bd71", x + p, y + 0.74, z + 0.97, 0.155, 0.18, 0.14);
  }
}
function tree(b: Builder, x: number, z: number, size: number, tint: number) {
  const y = ys(x, z),
    bark = "#674d37";
  b.add(CY, bark, x, y + 0.31 * size, z, 0.18 * size, 0.7 * size, 0.17 * size);
  const tone = [
    ["#4c6137", "#5d7846", "#758846"],
    ["#bd944c", "#caa450", "#dac362"],
    ["#a86c56", "#c39480", "#deab86"],
    ["#526e53", "#5c7550", "#82995f"],
  ][tint % 4];
  for (let j = 0; j < 5; j++) {
    const angle = j * 2.4,
      s = (0.53 + seed(j + x * 8 + z) * 0.29) * size,
      r = 0.28 * size;
    b.add(
      ST,
      tone[j % 3],
      x + Math.cos(angle) * r,
      y + (0.64 + j * 0.068) * size,
      z + Math.sin(angle) * r,
      s,
      s * 0.71,
      s,
      angle,
    );
  }
}
function plaza(b: Builder, x: number, z: number, beacon = false) {
  const y = ys(x, z);
  b.add(CY, "#b59570", x, y + 0.22, z, 3.0, 0.22, 3.0);
  b.add(CY, "#e0caa3", x, y + 0.35, z, 2.72, 0.07, 2.72);
  b.add(CY, "#927054", x, y + 0.38, z, 1.88, 0.045, 1.88);
  b.add(CY, "#ddc19a", x, y + 0.41, z, 1.7, 0.075, 1.7);
  const f = x + 0.83;
  b.add(CY, "#b08345", f, y + 0.4, z, 0.57, 0.16, 0.57);
  b.add(CY, "#663f2e", f, y + 1.25, z, 0.059, 1.72, 0.059);
  b.box(
    beacon ? "#a74239" : "#a87636",
    f + 0.3,
    y + 1.93,
    z,
    0.57,
    0.37,
    0.07,
    0,
    true,
  );
}
function bridge(b: Builder, x: number, span = 6.9) {
  const z = cityRiver(x),
    length = span;
  for (const side of [-1, 1]) {
    const sx = x + side * 0.7;
    for (let i = 0; i < 19; i++) {
      const a = (i / 18) * 2 - 1;
      const zz = z + a * length * 0.52;
      const h = 0.74 + (1 - Math.abs(a) ** 1.8) * 0.63;
      b.box(
        i % 3 === 1 ? "#c7ab87" : "#dac2a1",
        sx,
        h,
        zz,
        0.2,
        0.25,
        0.396,
        0,
        true,
      );
      if (i % 3 === 0) b.add(CY, "#e2c7a3", sx, h + 0.14, zz, 0.24, 0.12, 0.24);
    }
    for (const f of [-0.47, 0, 0.47])
      b.box(stone, sx, 0.4, z + f * length, 0.38, 0.82, 0.46, 0, true);
  }
  for (let i = 0; i < 21; i++) {
    const t = (i / 20) * 2 - 1,
      zz = z + (t * length) / 2;
    const h = 0.35 + (1 - Math.abs(t) ** 1.8) * 0.45;
    b.box(
      i % 4 ? "#cbb38f" : "#ddc6aa",
      x,
      h,
      zz,
      1.63,
      0.19,
      length / 20 + 0.019,
      0,
      true,
    );
  }
}
function drawBuildings(g: Group) {
  const b = new Builder();
  const foreground: { group: Group; bounds: Box3; faded: boolean }[] = [];
  function frontBuilding(make: (builder: Builder) => void) {
    const box = new Group(),
      b = new Builder();
    make(b);
    b.mesh(box);
    g.add(box);
    box.updateWorldMatrix(true, true);
    foreground.push({
      group: box,
      bounds: new Box3().setFromObject(box),
      faded: false,
    });
  }
  // The front of the board is low: a miniature has foreground detail but no wall enclosing the route.
  frontBuilding((f) =>
    facade(f, -36, 17.9, 2.75, 1.72, 1.67, "#dfc9a0", "#3c685b", 1, 1),
  );
  b.box("#897457", -36, 0.15, 19.33, 2.7, 0.22, 0.79, 0, true);
  for (let i = 0; i < 14; i++)
    b.box("#77604b", -37.9 + i * 0.26, 0.12, 20.85, 0.095, 0.08, 0.9);
  for (const z of [20.59, 21.11])
    b.box("#7a796c", -35.98, 0.188, z, 4, 0.073, 0.043);
  for (let i = 0; i < 5; i++)
    frontBuilding((f) => shop(f, -30.94 + i * 1.64, 19.34 + (i % 2) * 0.15, i));
  // Red-brick university, tiered court and clock-tower.
  const ux = -30.1,
    uz = 3.82,
    uy = ys(ux, uz);
  b.box("#aa8b66", ux, uy + 0.03, uz, 6.55, 0.17, 3.28, 0, true);
  facade(b, ux - 1.84, uz, 2.2, 1.07, 1.63, "#ad6049", "#45655c", 2, 0);
  facade(b, ux + 1.81, uz, 2.2, 1.07, 1.63, "#a55c47", "#45655c", 2, 0);
  facade(b, ux, uz + 0.11, 1.32, 1.31, 2.13, "#be7458", "#44675d", 3, 1);
  b.add(CY, "#eee1bb", ux, uy + 2.03, uz + 0.797, 0.46, 0.09, 0.46, 0, PI / 2);
  b.box("#6b5944", ux, uy + 2.09, uz + 0.86, 0.022, 0.18, 0.015);
  b.box("#6b5944", ux + 0.045, uy + 2.04, uz + 0.86, 0.1, 0.021, 0.018);
  for (let i = 0; i < 4; i++)
    b.box(
      "#c4a982",
      ux,
      uy + 0.01 + i * 0.09,
      uz + 1.19 - i * 0.177,
      1.61 - i * 0.08,
      0.11,
      0.34,
    );
  b.add(CO, "#3f6561", ux, uy + 2.69, uz + 0.1, 1.09, 0.47, 1.08);
  b.add(SP, "#be9254", ux, uy + 2.98, uz + 0.1, 0.15, 0.14, 0.15);
  // Transitional bridges and lower downtown.
  bridge(b, -17.35, 5.68);
  bridge(b, 8.3, 6.6);
  for (let i = 0; i < 4; i++) shop(b, -8.3 + i * 1.64, 18.36, i + 2);
  for (let i = 0; i < 4; i++) {
    facade(
      b,
      -9.25 + i * 2.62,
      6.4 + seed(i) * 1.45,
      1.56,
      1.35,
      1.47 + seed(i + 5) * 0.92,
      plaster[i],
      "#6b7c76",
      2,
      2,
    );
    facade(
      b,
      10.4 + i * 2.64,
      6.4 + seed(i + 6) * 1.45,
      1.51,
      1.25,
      1.7 + seed(i + 9) * 0.94,
      plaster[i],
      "#6b7c76",
      3,
      2,
    );
  }
  for (let i = 0; i < 5; i++)
    facade(
      b,
      13.3 + i * 2.33,
      18.75 + seed(i + 96) * 0.4,
      1.34,
      1.23,
      1.18 + seed(i + 18) * 0.36,
      plaster[i],
      i % 2 ? "#9c654a" : "#5a7064",
      1,
      0,
    );
  // Northern banks: forge sheds, savings quarters, harbor facilities.
  for (let i = 0; i < 7; i++)
    facade(
      b,
      15.0 + i * 2.72,
      -17.5 + seed(i + 55) * 2.5,
      1.52,
      1.28,
      1.23 + seed(i + 3) * 1.24,
      plaster[(i + 2) % 5],
      i % 2 ? "#4d6b67" : "#876451",
      i % 2 ? 3 : 2,
      2,
    );
  for (let i = 0; i < 4; i++)
    facade(
      b,
      3.2 + i * 2.55,
      -8.3,
      1.58,
      1.36,
      1.45 + seed(i + 51) * 0.57,
      plaster[i],
      "#526668",
      2,
      2,
    );
  for (let i = 0; i < 5; i++)
    shop(b, -12.8 + i * 1.65, -19.2 + seed(i + 89) * 0.55, i + 3);
  for (let i = 0; i < 5; i++)
    facade(
      b,
      -32.4 + i * 2.83,
      -19.0 + seed(i + 197) * 0.52,
      1.33,
      1.06,
      1.15 + seed(i + 14) * 0.3,
      plaster[i],
      i % 2 ? "#a46a50" : "#526d65",
      1,
      0,
    );
  // Carrier ferries and small weathered piers.
  for (let i = 0; i < 3; i++) {
    const x = -24.4 + i * 7.4,
      z = cityRiver(x) - 0.37;
    b.box("#7e5941", x, 0.11, z, 1.58, 0.24, 0.45, 0.23, true);
    b.box(
      i % 2 ? "#ac6a49" : "#cfb68a",
      x - 0.22,
      0.29,
      z,
      0.67,
      0.21,
      0.38,
      0.23,
      true,
    );
  }
  for (let i = 0; i < 15; i++) {
    b.box(
      i % 3 ? "#9f7753" : "#886749",
      -29.1 + i * 0.18,
      0.09,
      -2.2,
      0.165,
      0.11,
      1.65,
      0.01,
      true,
    );
  }
  const lx = -35.4,
    lz = -17.16,
    ly = ys(lx, lz);
  b.add(CY, "#9a8b72", lx, ly + 0.11, lz, 1.48, 0.23, 1.51);
  b.add(CY, "#e7d7b7", lx, ly + 1.18, lz, 0.78, 2.26, 0.75);
  b.add(CY, "#b75e46", lx, ly + 1.72, lz, 0.799, 0.38, 0.79);
  b.add(CY, "#dbc297", lx, ly + 2.33, lz, 1.01, 0.16, 1.01);
  b.add(CY, "#688b8c", lx, ly + 2.58, lz, 0.72, 0.35, 0.72);
  b.add(CO, "#b66e51", lx, ly + 2.92, lz, 0.9, 0.34, 0.9);
  b.add(SP, "#d6a456", lx, ly + 3.14, lz, 0.13, 0.18, 0.13);

  for (const f of JOURNEY_FORKS) {
    const { x, z } = JOURNEY_CELLS[f.stop].position;
    plaza(b, x, z, f.segment === 7);
  }
  // Family park arches, benches, pale flower beds and a moving-route ribbon nearby.
  const child = JOURNEY_CELLS["J4-B03"]?.position;
  if (child) {
    const x = child.x + 1.43,
      z = child.z + 0.12,
      y = ys(x, z);
    for (const t of [-1, 1]) {
      b.add(CY, "#eac2a7", x + t * 0.6, y + 0.7, z, 0.135, 1.42, 0.135);
      b.add(SP, "#cb866f", x + t * 0.6, y + 1.48, z, 0.24, 0.26, 0.24);
    }
    b.box("#bc755a", x, y + 1.48, z, 1.5, 0.16, 0.26, 0, true);
    b.box("#b18a58", x - 0.8, y + 0.27, z + 1.7, 0.9, 0.13, 0.31, 0, true);
    for (let i = 0; i < 12; i++)
      b.add(
        ST,
        i % 2 ? "#cfa475" : "#c28375",
        x - 0.48 + seed(i + 801) * 1.3,
        y + 0.18,
        z + 0.8 + seed(i + 282) * 1.27,
        0.24,
        0.33,
        0.22,
      );
  }
  const nearRoad = (x: number, z: number, d: number) =>
    Object.values(JOURNEY_CELLS).some(
      (p) => (p.position.x - x) ** 2 + (p.position.z - z) ** 2 < d * d,
    );
  for (let i = 0; i < 260; i++) {
    const x = -37 + seed(i + 992) * 74,
      z = -20.6 + seed(i * 18 + 693) * 41.2;
    if (
      Math.abs(z - cityRiver(x)) < riverHalfWidth(x) + 0.65 ||
      nearRoad(x, z, 1.04)
    )
      continue;
    if (i < 105)
      tree(
        b,
        x,
        z,
        0.58 + seed(i * 33) * 0.76,
        i % 11 === 0 ? 2 : i % 7 === 0 ? 1 : i % 3 === 1 ? 3 : 0,
      );
    else {
      const sy = 0.09 + seed(i + 155) * 0.26;
      b.add(
        ST,
        i % 5 === 0 ? "#d4ab7b" : i % 6 === 0 ? "#bd8f7e" : "#6d8449",
        x,
        ys(x, z) + sy * 0.36,
        z,
        sy * 0.8,
        sy,
        sy * 0.81,
      );
    }
  }
  for (const [x, z] of [
    [-35.7, 7.1],
    [-27.5, 3.9],
    [-33.7, 2.75],
    [-22.4, 16.5],
    [-32.7, 18.8],
    [-25.7, 20.8],
    [-12.9, 15.8],
    [4.7, 8.3],
    [34, 6.7],
    [-35, -16.2],
  ] as const)
    tree(b, x, z, 1.18, (Math.round(x) + 49) % 4);
  b.mesh(g);
  return foreground;
}

function rayRoute(a: CityPoint, c: CityPoint, width: number) {
  const length = Math.hypot(c.x - a.x, c.z - a.z);
  const ydiff = c.y - a.y;
  const plane = new BufferGeometry();
  const dx = ((c.z - a.z) / length) * width * 0.5,
    dz = (-(c.x - a.x) / length) * width * 0.5;
  plane.setAttribute(
    "position",
    new Float32BufferAttribute(
      [
        a.x - dx,
        a.y - 0.024,
        a.z - dz,
        a.x + dx,
        a.y - 0.024,
        a.z + dz,
        c.x - dx,
        a.y + ydiff - 0.024,
        c.z - dz,
        c.x + dx,
        a.y + ydiff - 0.024,
        c.z + dz,
      ],
      3,
    ),
  );
  plane.setIndex([0, 1, 2, 1, 3, 2]);
  plane.computeVertexNormals();
  if (plane.getAttribute("normal").getY(0) < 0) {
    plane.setIndex([0, 2, 1, 1, 2, 3]);
    plane.computeVertexNormals();
  }
  return plane;
}
type RoadAppearance = {
  base: Color;
  branch?: JourneyLane;
  segment: number;
  mesh?: InstancedMesh;
  slot?: number;
  linkOffset?: number;
};
function laneColor(lane: string) {
  return lane === "A" ? "#e7be85" : lane === "B" ? "#d3dfc1" : "#e7d1aa";
}
function icon(
  b: Builder,
  k: JourneyEffectTag | undefined,
  x: number,
  y: number,
  z: number,
) {
  if (k === "salary") {
    b.box("#8d542d", x, y, z, 0.47, 0.036, 0.33, 0, true);
    b.box("#efc575", x, y + 0.027, z, 0.416, 0.025, 0.274, 0, true);
    for (const s of [-1, 1])
      b.box(
        "#ac7438",
        x + s * 0.092,
        y + 0.042,
        z - 0.011,
        0.225,
        0.023,
        0.027,
        s * 0.54,
      );
  } else if (k === "event") {
    b.box("#6f6a6b", x, y, z, 0.41, 0.047, 0.3, -0.17, true);
    b.box("#f0dac0", x, y + 0.028, z, 0.35, 0.032, 0.246, 0.1, true);
    b.box("#987554", x, y + 0.055, z, 0.14, 0.017, 0.045, 0.1, true);
  } else if (k === "baby" || k === "spouse" || k === "twins") {
    if (k !== "twins")
      for (const l of [-0.29, 0.29])
        b.box("#b67961", x + l, y - 0.025, z, 0.16, 0.045, 0.65, 0, true);
    const paint = k === "twins" ? "#bd775b" : "#d9b28c";
    b.add(SP, paint, x, y + 0.04, z, 0.28, 0.23, 0.32);
    if (k === "twins")
      b.add(SP, "#dfb486", x + 0.22, y + 0.03, z + 0.1, 0.21, 0.21, 0.24);
  } else if (k === "shop") {
    b.box("#8b5a40", x, y + 0.07, z, 0.44, 0.14, 0.38, 0, true);
    b.add(CO, "#a56c51", x, y + 0.21, z, 0.42, 0.17, 0.39);
  }
}

export function createCityWorld() {
  const scene = new Group(),
    marks = new Builder(),
    paths: RoadAppearance[] = [],
    routeTargets = new Map<string, Mesh>();
  plate(scene);
  landscape(scene);
  const foreground = drawBuildings(scene);
  const cells = Object.values(JOURNEY_CELLS);
  const roadPositions: number[] = [],
    roadRgb: number[] = [],
    roadIndices: number[] = [];
  const pickingMaterial = new MeshBasicMaterial({ visible: false });
  const pickingGeometry = new BoxGeometry(1.66, 0.4, 1.34);
  const tileMat = matte("white");
  const squares = new InstancedMesh(tileBase, tileMat, cells.length);
  const gatesMesh = new InstancedMesh(gateBase, matte("white"), 8);
  const dummy = new Object3D();
  let gate = 0;
  for (const [i, cell] of cells.entries()) {
    const p = cell.position,
      next = JOURNEY_CELLS[cell.next[0]];
    const yaw = next
      ? -Math.atan2(next.position.z - p.z, next.position.x - p.x)
      : 0;
    const major =
      cell.lane === "start" ||
      cell.effects.includes("stop") ||
      cell.effects.includes("retire");
    const salary = cell.effects.includes("salary");
    // The tile count and all links come from the server graph, not the illustration.
    dummy.position.set(p.x, p.y + 0.096, p.z);
    dummy.rotation.set(0, yaw, 0);
    dummy.scale.set(major ? 1.17 : 1.13, 0.87, major ? 1.17 : 0.9);
    dummy.updateMatrix();
    const tone = new Color(salary ? "#efc270" : laneColor(cell.lane));
    const branch =
      cell.lane === "A" || cell.lane === "B" ? cell.lane : undefined;
    paths.push({
      base: tone,
      branch,
      segment: cell.segment,
      mesh: squares,
      slot: i,
    });
    squares.setMatrixAt(i, dummy.matrix);
    squares.setColorAt(i, tone);
    if (major) {
      dummy.scale.set(0.72, 1, 0.72);
      dummy.position.y = p.y + 0.13;
      dummy.updateMatrix();
      gatesMesh.setMatrixAt(gate, dummy.matrix);
      gatesMesh.setColorAt(gate++, new Color("#dfba8c"));
    }
    icon(
      marks,
      salary
        ? "salary"
        : cell.effects.find((e) => e !== "stop" && e !== "retire"),
      p.x,
      p.y + 0.235,
      p.z,
    );
    for (const to of cell.next) {
      const dest = JOURNEY_CELLS[to];
      const linked = cell.lane === "A" || cell.lane === "B" ? cell : dest;
      const k =
        linked.lane === "A" || linked.lane === "B" ? linked.lane : undefined;
      const ink = new Color(
        k === "A" ? "#af9271" : k === "B" ? "#9da78a" : "#b7a184",
      );
      const floor = rayRoute(p, dest.position, 0.97);
      const linkOffset = roadPositions.length / 3;
      for (const vertex of floor.getAttribute("position").array)
        roadPositions.push(vertex);
      for (const index of floor.index!.array)
        roadIndices.push(index + linkOffset);
      for (let i = 0; i < 4; i++) roadRgb.push(ink.r, ink.g, ink.b);
      floor.dispose();
      paths.push({ base: ink, branch: k, segment: linked.segment, linkOffset });
      if (k) {
        const center = dest.lane === k ? dest : cell;
        if (!routeTargets.has(center.id)) {
          const target = new Mesh(pickingGeometry, pickingMaterial);
          target.position.set(
            center.position.x,
            center.position.y + 0.21,
            center.position.z,
          );
          target.userData.branch = k;
          target.userData.segment = center.segment;
          routeTargets.set(center.id, target);
          scene.add(target);
        }
      }
    }
  }
  // All 147 public road links share one geometry and one material. Highlight
  // changes only the small color buffer; it never rebuilds scenery.
  const roadGeometry = new BufferGeometry();
  const roadColor = new Float32BufferAttribute(roadRgb, 3);
  roadGeometry.setAttribute(
    "position",
    new Float32BufferAttribute(roadPositions, 3),
  );
  roadGeometry.setAttribute("color", roadColor);
  roadGeometry.setIndex(roadIndices);
  roadGeometry.computeVertexNormals();
  const paved = new Mesh(
    roadGeometry,
    new MeshStandardMaterial({ vertexColors: true, roughness: 0.91 }),
  );
  paved.receiveShadow = true;
  scene.add(paved);
  squares.castShadow = true;
  squares.receiveShadow = true;
  gatesMesh.receiveShadow = true;
  scene.add(squares, gatesMesh);
  marks.mesh(scene);
  function highlight(segment: number, branch?: JourneyLane) {
    const color = new Color();
    for (const p of paths) {
      const current = p.segment === segment && p.branch;
      color.copy(p.base);
      if (current && branch) {
        if (p.branch === branch)
          color
            .lerp(new Color(branch === "A" ? "#ffe4a6" : "#e4f4cd"), 0.66)
            .multiplyScalar(1.06);
        else color.multiplyScalar(0.72);
      }
      if (p.linkOffset !== undefined) {
        for (let i = 0; i < 4; i++)
          roadColor.setXYZ(p.linkOffset + i, color.r, color.g, color.b);
      } else p.mesh?.setColorAt(p.slot!, color);
    }
    roadColor.needsUpdate = true;
    if (squares.instanceColor) squares.instanceColor.needsUpdate = true;
  }
  const ray = new Ray(),
    hit = new Vector3(),
    head = new Vector3(),
    direction = new Vector3();
  function clearView(eye: Vector3, target?: Vector3) {
    let changed = false;
    if (target) {
      head.copy(target).y += 0.56;
      direction.subVectors(head, eye).normalize();
      ray.set(eye, direction);
    }
    for (const block of foreground) {
      const fade =
        !!target &&
        !!ray.intersectBox(block.bounds, hit) &&
        eye.distanceToSquared(hit) + 0.23 < eye.distanceToSquared(head);
      if (fade === block.faded) continue;
      changed = true;
      block.faded = fade;
      block.group.traverse((node) => {
        if (node instanceof Mesh) {
          const m = node.material as MeshStandardMaterial;
          m.opacity = fade ? 0.31 : 1;
          m.transparent = fade;
          m.depthWrite = !fade;
          node.castShadow = !fade;
          m.needsUpdate = true;
        }
      });
    }
    return changed;
  }
  return { object: scene, routeTargets, highlight, clearView };
}
