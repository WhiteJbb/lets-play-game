import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

export { marketSeatColors } from "./night-market-colors.ts";

const palette = {
  stone: "#c2bda6",
  limestone: "#dfcba0",
  slate: "#26394a",
  tile: "#653c36",
  wood: "#70472f",
  brass: "#dea957",
  metal: "#a2c0de",
  glass: "#233e62",
  water: "#123951",
  leaf: "#395a41",
  sail: "#e4e9e0",
  red: "#984c46",
  amber: "#ffd87b",
  warm: "#ffb864",
  cyan: "#7bddf4",
  dim: "#687e77",
} as const;
type Material = keyof typeof palette | "seat";
type Layer = "ground" | "frame" | "roof" | "lamps";
type Bucket = {
  layer: Layer;
  material: Material;
  geometry: T.BufferGeometry[];
};
type Kit = ReturnType<typeof kit>;

function kit() {
  const buckets = new Map<string, Bucket>();
  let layer: Layer = "frame";
  function add(
    m: Material,
    shape: T.BufferGeometry,
    x = 0,
    y = 0,
    z = 0,
    rx = 0,
    ry = 0,
    rz = 0,
  ) {
    shape.rotateX(rx).rotateY(ry).rotateZ(rz).translate(x, y, z);
    const k = layer + ":" + m;
    if (!buckets.has(k)) buckets.set(k, { layer, material: m, geometry: [] });
    buckets.get(k)!.geometry.push(shape);
  }
  const box = (
    m: Material,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    ry = 0,
    rz = 0,
  ) => add(m, new T.BoxGeometry(w, h, d), x, y, z, 0, ry, rz);
  const column = (
    m: Material,
    x: number,
    y: number,
    z: number,
    b: number,
    t: number,
    h: number,
    n = 12,
    ry = 0,
  ) => add(m, new T.CylinderGeometry(t, b, h, n, 1, false), x, y, z, 0, ry);
  const globe = (
    m: Material,
    x: number,
    y: number,
    z: number,
    rx: number,
    ry: number,
    rz: number,
    angle = 0,
  ) =>
    add(
      m,
      new T.SphereGeometry(1, 12, 7).scale(rx, ry, rz),
      x,
      y,
      z,
      0,
      0,
      angle,
    );
  function beam(
    m: Material,
    a: readonly number[],
    b: readonly number[],
    r = 0.018,
  ) {
    const va = new T.Vector3(...a),
      vb = new T.Vector3(...b),
      d = vb.clone().sub(va);
    const g = new T.CylinderGeometry(r, r, d.length(), 6);
    g.applyQuaternion(
      new T.Quaternion().setFromUnitVectors(
        new T.Vector3(0, 1, 0),
        d.normalize(),
      ),
    );
    const at = va.add(vb).multiplyScalar(0.5);
    add(m, g, at.x, at.y, at.z);
  }
  function outline(
    m: Material,
    coords: [number, number][],
    height: number,
    base: number,
    x = 0,
    z = 0,
  ) {
    const s = new T.Shape(coords.map(([a, b]) => new T.Vector2(a, -b)));
    const g = new T.ExtrudeGeometry(s, {
      depth: height,
      bevelEnabled: false,
    }).rotateX(-Math.PI / 2);
    add(m, g, x, base, z);
  }
  function gable(
    m: Material,
    x: number,
    y: number,
    z: number,
    w: number,
    d: number,
    h: number,
  ) {
    // Extrude a triangular gable along the ridge's depth.
    const s = new T.Shape([
      new T.Vector2(-w / 2, 0),
      new T.Vector2(w / 2, 0),
      new T.Vector2(0, h),
    ]);
    add(
      m,
      new T.ExtrudeGeometry(s, { depth: d, bevelEnabled: false }).translate(
        0,
        0,
        -d / 2,
      ),
      x,
      y,
      z,
    );
  }
  function mansard(
    m: Material,
    x: number,
    y: number,
    z: number,
    w: number,
    d: number,
    h: number,
  ) {
    const a = new T.CylinderGeometry(0.6, 1, 1, 4, 1, false, Math.PI / 4).scale(
      w * 0.707,
      h,
      d * 0.707,
    );
    add(m, a, x, y + h / 2, z);
  }
  function arch(
    m: Material,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d = 0.09,
  ) {
    const r = w * 0.45,
      cut = new T.Shape();
    cut.moveTo(-w / 2, 0);
    cut.lineTo(-w / 2, h - r);
    cut.quadraticCurveTo(0, h + r * 0.63, w / 2, h - r);
    cut.lineTo(w / 2, 0);
    cut.lineTo(r * 0.71, 0);
    cut.lineTo(r * 0.71, h - r);
    cut.quadraticCurveTo(0, h + r * 0.19, -r * 0.71, h - r);
    cut.lineTo(-r * 0.71, 0);
    cut.lineTo(-w / 2, 0);
    add(
      m,
      new T.ExtrudeGeometry(cut, { depth: d, bevelEnabled: false }).translate(
        0,
        0,
        -d / 2,
      ),
      x,
      y,
      z,
    );
  }
  function ring(
    m: Material,
    x: number,
    y: number,
    z: number,
    r: number,
    rr: number,
    vertical = false,
  ) {
    add(
      m,
      new T.TorusGeometry(r, rr, 6, 24),
      x,
      y,
      z,
      vertical ? 0 : -Math.PI / 2,
    );
  }
  return {
    buckets,
    box,
    column,
    globe,
    beam,
    outline,
    gable,
    mansard,
    arch,
    ring,
    add,
    at: (s: Layer) => {
      layer = s;
    },
    with: (s: Layer, fn: () => void) => {
      const prev = layer;
      layer = s;
      fn();
      layer = prev;
    },
  };
}
const woods = (k: Kit, x: number, z: number, r = 0.08) =>
  k.with("ground", () => {
    k.column("wood", x, 0.095, z, r * 0.19, r * 0.13, 0.19, 6);
    k.globe("leaf", x, 0.22, z, r, r * 1.15, r);
    k.globe(
      "leaf",
      x - r * 0.35,
      0.18,
      z - r * 0.35,
      r * 0.75,
      r * 0.86,
      r * 0.73,
    );
  });
function roofline(
  k: Kit,
  x: number,
  y: number,
  z: number,
  w: number,
  d: number,
  step = 0.13,
) {
  for (let a = -w / 2 + step / 2; a < w / 2; a += step) {
    k.box("brass", x + a, y, z + d / 2, 0.037, 0.068, 0.022);
    k.box("brass", x + a, y, z - d / 2, 0.037, 0.068, 0.022);
  }
  for (let a = -d / 2 + step / 2; a < d / 2; a += step) {
    k.box("brass", x + w / 2, y, z + a, 0.022, 0.068, 0.037);
    k.box("brass", x - w / 2, y, z + a, 0.022, 0.068, 0.037);
  }
}
function litFloors(
  k: Kit,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  rows: number,
  cols: number,
  tone: Material = "amber",
) {
  k.with("lamps", () => {
    for (let row = 0; row < rows; row++) {
      const yy = y + ((row + 0.54) * h) / rows;
      for (let col = 0; col < cols; col++) {
        const xx = x + ((col + 0.5) * w) / cols - w / 2,
          lit = (row * 7 + col) % 6 !== 5 ? tone : "dim";
        for (const side of [-1, 1])
          k.box(
            lit,
            xx,
            yy,
            z + side * (d / 2 + 0.006),
            (w / cols) * 0.52,
            (h / rows) * 0.38,
            0.016,
          );
      }
      const sd = Math.max(2, Math.round((cols * d) / w));
      for (let col = 0; col < sd; col++) {
        const zz = z + ((col + 0.5) * d) / sd - d / 2;
        for (const side of [-1, 1])
          k.box(
            (row * 3 + col) % 5 ? tone : "dim",
            x + side * (w / 2 + 0.006),
            yy,
            zz,
            0.016,
            (h / rows) * 0.37,
            (d / sd) * 0.48,
          );
      }
    }
  });
}
function volume(
  k: Kit,
  m: Material,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  rows: number,
  cols: number,
  tone: Material = "amber",
) {
  k.box(m, x, y + h / 2, z, w, h, d);
  litFloors(k, x, y, z, w, h, d, rows, cols, tone);
  k.with("roof", () =>
    k.box("slate", x, y + h + 0.018, z, w + 0.058, 0.038, d + 0.055),
  );
}
function bands(
  k: Kit,
  m: Material,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  n: number,
) {
  k.with("roof", () => {
    for (let i = 0; i < n; i++)
      k.box(m, x, y + (h * (i + 1)) / n, z, w + 0.055, 0.037, d + 0.055);
  });
}
function tiled(
  k: Kit,
  x: number,
  y: number,
  z: number,
  w: number,
  d: number,
  h: number,
) {
  // Upturned ridge and deep stepped eaves, assembled separately from the frame.
  k.with("roof", () => {
    for (let j = 0; j < 6; j++) {
      const q = j / 6,
        f = 1 - q * 0.78;
      k.box(
        "slate",
        x,
        y + h * (q * q * 0.78 + 0.13),
        z,
        w * (1 - q * 0.19),
        0.052,
        d * f,
      );
      for (const zz of [-d * f * 0.49, d * f * 0.49])
        k.box(
          "tile",
          x,
          y + h * (q * q * 0.78 + 0.162),
          z + zz,
          w * (1 - q * 0.19),
          0.022,
          0.027,
        );
    }
    k.box("slate", x, y + h + 0.016, z, w * 0.84, 0.058, 0.058);
    for (const side of [-1, 1]) {
      k.beam(
        "brass",
        [x + side * w * 0.39, y + h, z],
        [x + side * w * 0.465, y + h + 0.075, z],
        0.022,
      );
      k.beam(
        "brass",
        [x + side * w * 0.42, y + 0.02, z - d * 0.48],
        [x + side * w * 0.535, y + 0.08, z - d * 0.48],
        0.018,
      );
      k.beam(
        "brass",
        [x + side * w * 0.42, y + 0.02, z + d * 0.48],
        [x + side * w * 0.535, y + 0.08, z + d * 0.48],
        0.018,
      );
    }
  });
}
function landscape(k: Kit) {
  k.with("ground", () => {
    k.box("leaf", 0, 0.016, 0, 1.5, 0.034, 0.89);
    k.box("limestone", 0, 0.039, 0.31, 1.4, 0.025, 0.148);
    k.box("limestone", -0.035, 0.035, 0.11, 0.2, 0.035, 0.59);
    k.box("seat", 0, 0.043, 0.398, 1.35, 0.021, 0.041);
  });
}
function awning(
  k: Kit,
  x: number,
  y: number,
  z: number,
  w: number,
  d = 0.21,
  m: Material = "red",
) {
  k.with("roof", () => {
    k.box(m, x, y, z, w, 0.046, d);
    k.box("brass", x, y - 0.034, z + d / 2, w, 0.031, 0.021);
    for (const side of [-1, 1])
      k.box(
        "metal",
        x + side * (w / 2 - 0.04),
        y / 2,
        z + d * 0.4,
        0.025,
        y,
        0.025,
      );
  });
}
function pergola(
  k: Kit,
  x: number,
  y: number,
  z: number,
  w: number,
  d: number,
) {
  k.with("roof", () => {
    for (const sx of [-1, 1])
      for (const sz of [-1, 1])
        k.box(
          "limestone",
          x + sx * w * 0.45,
          y + 0.12,
          z + sz * d * 0.45,
          0.025,
          0.25,
          0.025,
        );
    for (let a = -w / 2; a < w / 2 + 0.005; a += w / 4)
      k.box("brass", x + a, y + 0.25, z, 0.025, 0.028, d);
    k.box("leaf", x, y + 0.017, z, w, 0.035, d);
  });
}
function terraced(
  k: Kit,
  m: Material,
  w: number,
  d: number,
  heights: number[],
  centers: number[] = [0, 0, 0],
  tone: Material = "warm",
) {
  let y = 0.04;
  heights.forEach((h, i) => {
    const sw = w * (1 - i * 0.15),
      sd = d * (1 - i * 0.13);
    volume(
      k,
      m,
      centers[i] ?? 0,
      y,
      0,
      sw,
      h,
      sd,
      Math.max(2, Math.round(h * 7)),
      Math.max(2, Math.round(sw * 5)),
      tone,
    );
    y += h;
    roofline(k, centers[i] ?? 0, y + 0.033, 0, sw, sd);
  });
  return y;
}
function tower(
  k: Kit,
  x: number,
  z: number,
  y: number,
  h: number,
  w: number,
  d: number,
  m: Material = "glass",
  tone: Material = "cyan",
) {
  volume(
    k,
    m,
    x,
    y,
    z,
    w,
    h,
    d,
    Math.max(3, Math.round(h * 8)),
    Math.max(2, Math.round(w * 7)),
    tone,
  );
  k.with("roof", () => {
    for (const sx of [-1, 1]) {
      k.box(
        "metal",
        x + sx * w * 0.47,
        y + h / 2,
        z + d * 0.505,
        0.036,
        h,
        0.03,
      );
      k.box("seat", x + sx * w * 0.48, y + h + 0.05, z, 0.043, 0.1, d);
    }
  });
}
const base = 0.06;
const plans: Record<
  number,
  readonly [(k: Kit) => void, (k: Kit) => void, (k: Kit) => void]
> = {
  2: [
    (k) => {
      // Seoul: two wings and open, illuminated Hanok courtyard.
      for (const x of [-0.43, 0.43]) {
        volume(k, "wood", x, base, 0.02, 0.38, 0.3, 0.64, 2, 3, "warm");
        tiled(k, x, 0.37, 0.02, 0.52, 0.79, 0.16);
      }
      volume(k, "limestone", 0, base, -0.22, 0.52, 0.27, 0.28, 1, 4);
      tiled(k, 0, 0.34, -0.22, 0.66, 0.41, 0.15);
      k.with("ground", () => {
        k.box("stone", 0, 0.05, 0.14, 0.39, 0.033, 0.28);
        k.ring("brass", 0, 0.078, 0.14, 0.061, 0.012);
      });
      woods(k, 0.56, 0.32);
    },
    (k) => {
      volume(k, "glass", -0.21, base, 0, 1.1, 0.48, 0.68, 4, 6);
      bands(k, "metal", -0.21, base, 0, 1.1, 0.48, 0.68, 3);
      tower(k, 0.34, -0.094, 0.31, 0.68, 0.58, 0.48, "glass", "warm");
      pergola(k, -0.42, 0.56, 0.06, 0.59, 0.37);
      k.with("roof", () => k.box("leaf", 0.37, 1.015, -0.1, 0.47, 0.027, 0.38));
      woods(k, -0.6, 0.29);
    },
    (k) => {
      volume(k, "glass", 0, 0.04, 0.01, 1.22, 0.31, 0.64, 2, 6);
      for (const side of [-1, 1]) {
        k.outline(
          "metal",
          [
            [side * 0.06, -0.23],
            [side * 0.38, -0.24],
            [side * 0.37, 0.16],
            [side * 0.09, 0.2],
          ],
          1.02,
          0.35,
        );
        k.beam(
          "metal",
          [side * 0.41, 0.35, 0.2],
          [side * 0.125, 1.91, 0.08],
          0.075,
        );
        k.beam(
          "seat",
          [side * 0.398, 0.42, 0.205],
          [side * 0.106, 1.92, 0.11],
          0.02,
        );
        k.beam(
          "metal",
          [side * 0.11, 1.26, -0.13],
          [side * 0.16, 1.96, -0.06],
          0.05,
        );
        for (let i = 0; i < 9; i++)
          k.with("lamps", () =>
            k.box(
              i % 3 ? "warm" : "cyan",
              side * (0.288 - i * 0.016),
              0.42 + i * 0.108,
              0.202,
              0.085,
              0.018,
              0.022,
            ),
          );
      }
      k.with("roof", () =>
        k.column("metal", 0, 1.14, 0.006, 0.3, 0.28, 0.11, 16),
      );
      k.with("lamps", () => k.ring("seat", 0, 1.205, 0, 0.29, 0.015));
    },
  ],
  3: [
    (k) => {
      volume(k, "wood", 0, base, 0, 1.14, 0.37, 0.63, 2, 6, "warm");
      tiled(k, 0, 0.43, 0, 1.38, 0.81, 0.24);
      awning(k, 0, 0.31, 0.37, 1.13, 0.18);
      k.with("lamps", () => {
        for (const x of [-0.44, -0.15, 0.15, 0.44]) {
          k.globe("warm", x, 0.24, 0.469, 0.044, 0.053, 0.038);
          k.globe("red", x, 0.266, 0.462, 0.052, 0.024, 0.047);
        }
      });
    },
    (k) => {
      volume(k, "stone", 0, base, -0.08, 1.28, 0.62, 0.54, 5, 7);
      k.globe("glass", 0, 0.33, 0.226, 0.49, 0.46, 0.388);
      for (const x of [-0.38, -0.19, 0, 0.19, 0.38])
        k.beam("metal", [x, 0.06, 0.326], [x * 0.43, 0.752, 0.226], 0.023);
      k.with("roof", () => k.ring("seat", 0, 0.63, 0.209, 0.32, 0.021));
    },
    (k) => {
      let y = 0.08;
      for (let i = 0; i < 6; i++) {
        const w = 0.74 - i * 0.069;
        const h = 0.237;
        k.column("glass", 0, y + h / 2, 0, w * 0.5, w * 0.55, h, 8);
        k.column("metal", 0, y + 0.028, 0, w * 0.57, w * 0.57, 0.056, 8);
        k.with("lamps", () =>
          k.ring(i % 2 ? "warm" : "seat", 0, y + 0.031, 0, w * 0.54, 0.015),
        );
        y += h;
      }
      k.beam("metal", [0, y, 0], [0, y + 0.315, 0], 0.029);
      woods(k, 0.56, 0.24);
    },
  ],
  4: [
    (k) => {
      for (let i = 0; i < 3; i++)
        volume(
          k,
          i % 2 ? "glass" : "stone",
          (i - 1) * 0.41,
          base,
          -0.04,
          0.36,
          0.4 + i * 0.09,
          0.55,
          3,
          2,
          "warm",
        );
      k.with("lamps", () => {
        k.box("seat", -0.39, 0.47, 0.256, 0.28, 0.068, 0.024);
        k.box("warm", 0.34, 0.59, 0.256, 0.21, 0.052, 0.022);
      });
    },
    (k) => {
      volume(k, "glass", 0, base, 0.1, 1.36, 0.28, 0.62, 2, 7);
      tower(k, -0.43, -0.06, 0.22, 0.69, 0.4, 0.58);
      tower(k, 0.43, -0.06, 0.22, 0.83, 0.4, 0.58);
      k.with("roof", () => k.box("metal", 0, 0.742, -0.09, 0.67, 0.085, 0.22));
    },
    (k) => {
      tower(k, 0, 0, 0.04, 1.66, 0.69, 0.61);
      for (const side of [-1, 1])
        for (let i = 0; i < 4; i++) {
          const a = 0.15 + i * 0.35,
            b = a + 0.34;
          k.beam(
            "seat",
            [side * 0.331, a, -0.32],
            [side * 0.331, b, 0.32],
            0.024,
          );
          k.beam(
            "metal",
            [-0.344, a, side * 0.316],
            [0.344, b, side * 0.316],
            0.038,
          );
        }
      k.box("metal", 0.225, 1.74, -0.17, 0.075, 0.2, 0.075);
    },
  ],
  5: [
    (k) => {
      for (let i = 0; i < 3; i++) {
        const x = (i - 1) * 0.4;
        volume(
          k,
          i % 2 ? "tile" : "limestone",
          x,
          base,
          0,
          0.35,
          0.43 + i * 0.053,
          0.53,
          3,
          2,
        );
        for (let q = 0; q < 2; q++) {
          k.box("metal", x, 0.2 + q * 0.19, 0.3, 0.32, 0.024, 0.093);
          roofline(k, x, 0.227 + q * 0.19, 0.295, 0.32, 0.087, 0.085);
        }
        k.with("roof", () =>
          k.gable("slate", x, 0.49 + i * 0.053, 0, 0.39, 0.59, 0.11),
        );
      }
    },
    (k) => {
      volume(k, "limestone", 0, base, -0.14, 1.25, 0.49, 0.42, 4, 7);
      for (const x of [-0.52, -0.26, 0, 0.26, 0.52])
        k.arch("stone", x, 0.08, 0.31, 0.24, 0.36, 0.125);
      k.with("ground", () =>
        k.box("water", 0, 0.063, 0.355, 1.39, 0.029, 0.17),
      );
      k.with("roof", () => k.box("tile", 0, 0.489, 0.27, 1.36, 0.065, 0.23));
    },
    (k) => {
      k.column("stone", 0, 0.13, 0, 0.64, 0.55, 0.26, 12);
      k.column("metal", 0, 0.5, 0, 0.17, 0.094, 0.62, 12);
      for (let i = 0; i < 9; i++) {
        const a = (i * Math.PI * 2) / 9;
        const g = new T.SphereGeometry(1, 9, 7).scale(0.16, 0.35, 0.076);
        g.rotateZ(-0.46).rotateY(a);
        k.add(
          i % 2 ? "sail" : "metal",
          g,
          Math.cos(a) * 0.265,
          0.947,
          Math.sin(a) * 0.265,
        );
        k.with("lamps", () =>
          k.globe(
            "warm",
            Math.cos(a) * 0.28,
            0.713,
            Math.sin(a) * 0.28,
            0.055,
            0.048,
            0.055,
          ),
        );
      }
      k.column("brass", 0, 0.89, 0, 0.253, 0.28, 0.115, 12);
    },
  ],
  7: [
    (k) => {
      k.with("ground", () => k.box("water", 0, 0.053, 0, 1.35, 0.023, 0.76));
      for (const x of [-0.43, 0.43])
        for (const z of [-0.23, 0.23])
          k.column("wood", x, 0.15, z, 0.041, 0.033, 0.27, 6);
      volume(k, "wood", 0, 0.27, 0, 1.08, 0.24, 0.61, 2, 5, "warm");
      tiled(k, 0, 0.52, 0, 1.3, 0.77, 0.32);
    },
    (k) => {
      k.with("ground", () => k.box("water", 0, 0.057, 0.28, 1.4, 0.03, 0.31));
      volume(k, "wood", -0.29, 0.06, -0.08, 0.63, 0.76, 0.52, 5, 5);
      volume(k, "stone", 0.38, 0.06, -0.12, 0.62, 0.49, 0.46, 4, 4, "warm");
      k.column("brass", 0.4, 0.632, -0.11, 0.3, 0.063, 0.185, 8);
      k.beam("wood", [-0.63, 0.15, 0.28], [0.63, 0.15, 0.28], 0.027);
      for (let i = 0; i < 5; i++)
        k.column("wood", -0.5 + i * 0.25, 0.13, 0.32, 0.022, 0.017, 0.23, 6);
    },
    (k) => {
      k.column("brass", 0, 0.76, 0, 0.365, 0.14, 1.44, 12);
      k.column("metal", 0, 0.14, 0, 0.591, 0.47, 0.22, 12);
      let before = new T.Vector3(0.38, 0.22, 0);
      for (let i = 1; i <= 68; i++) {
        const t = i / 68,
          a = t * Math.PI * 8,
          r = 0.37 - t * 0.228,
          point = new T.Vector3(
            Math.cos(a) * r,
            0.22 + t * 1.225,
            Math.sin(a) * r,
          );
        k.beam("warm", before.toArray(), point.toArray(), 0.02);
        before = point;
      }
      k.column("brass", 0, 1.52, 0, 0.205, 0.085, 0.245, 12);
      k.with("lamps", () => k.globe("seat", 0, 1.65, 0, 0.07, 0.03, 0.07));
    },
  ],
  8: [
    (k) => {
      volume(k, "limestone", -0.27, base, -0.04, 0.74, 0.38, 0.57, 2, 4);
      volume(k, "glass", 0.36, base, 0.04, 0.43, 0.29, 0.53, 2, 4);
      k.with("roof", () =>
        k.box("leaf", -0.27, 0.483, -0.04, 0.68, 0.046, 0.49),
      );
      woods(k, 0.55, -0.26, 0.11);
      woods(k, 0.53, 0.28, 0.105);
    },
    (k) => {
      tower(k, -0.36, -0.02, 0.06, 0.92, 0.47, 0.57);
      tower(k, 0.34, 0.05, 0.06, 0.77, 0.43, 0.59);
      k.with("roof", () => {
        k.box("leaf", -0.023, 0.625, 0.061, 1.16, 0.075, 0.49);
        roofline(k, -0.023, 0.702, 0.061, 1.16, 0.49);
        k.box("leaf", -0.35, 1.018, -0.014, 0.49, 0.06, 0.52);
      });
      k.with("lamps", () => k.box("warm", 0, 0.63, 0.326, 0.91, 0.03, 0.024));
    },
    (k) => {
      for (const x of [-0.49, 0, 0.49])
        tower(k, x, 0, 0.05, 1.03, 0.29, 0.52, "metal", "warm");
      k.with("roof", () => {
        k.globe("sail", 0, 1.192, 0, 0.83, 0.135, 0.34);
        k.globe("leaf", -0.01, 1.295, 0, 0.711, 0.069, 0.299);
      });
      k.with("lamps", () => {
        for (let i = 0; i < 12; i++)
          k.box("cyan", -0.67 + i * 0.12, 1.2, 0.22, 0.063, 0.021, 0.04);
      });
    },
  ],
  10: [
    (k) => {
      volume(k, "wood", 0, base, 0, 0.99, 0.31, 0.53, 2, 5);
      k.with("roof", () => k.gable("tile", 0, 0.38, 0, 1.25, 0.73, 0.51));
      woods(k, -0.6, 0.18, 0.095);
      woods(k, 0.55, -0.23, 0.08);
    },
    (k) => {
      terraced(
        k,
        "limestone",
        1.22,
        0.66,
        [0.32, 0.29, 0.18],
        [0, -0.09, -0.16],
      );
      for (const sx of [-1, 1]) {
        k.beam("wood", [sx * 0.51, 0.07, 0.3], [sx * 0.58, 0.46, 0.29], 0.035);
        k.globe("leaf", sx * 0.58, 0.46, 0.29, 0.18, 0.035, 0.089, 0.13);
      }
      pergola(k, 0.11, 0.67, 0.04, 0.35, 0.36);
    },
    (k) => {
      k.column("stone", 0, 0.147, 0, 0.58, 0.51, 0.29, 12);
      k.column("brass", 0, 0.718, 0, 0.288, 0.185, 1.03, 10);
      k.column("metal", 0, 1.132, 0, 0.383, 0.4, 0.2, 10);
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI) / 4;
        k.beam(
          "seat",
          [Math.cos(a) * 0.287, 1.15, Math.sin(a) * 0.287],
          [Math.cos(a) * 0.384, 1.6, Math.sin(a) * 0.384],
          0.035,
        );
      }
      k.with("lamps", () => k.ring("amber", 0, 1.234, 0, 0.392, 0.026));
    },
  ],
  11: [
    (k) => {
      volume(k, "wood", -0.25, base, -0.05, 0.76, 0.37, 0.62, 2, 4);
      k.with("roof", () =>
        k.gable("slate", -0.25, 0.43, -0.05, 0.88, 0.7, 0.22),
      );
      awning(k, 0.35, 0.27, 0.25, 0.55, 0.2, "sail");
      k.with("ground", () =>
        k.box("water", 0.43, 0.058, -0.135, 0.52, 0.032, 0.42),
      );
    },
    (k) => {
      volume(k, "sail", -0.46, 0.05, -0.06, 0.49, 0.48, 0.69, 4, 4);
      volume(k, "glass", 0.38, 0.05, -0.08, 0.62, 0.67, 0.48, 5, 4);
      k.with("ground", () => k.box("water", 0, 0.052, 0.12, 0.46, 0.028, 0.58));
      k.with("roof", () =>
        k.box("wood", -0.03, 0.079, 0.25, 0.61, 0.038, 0.077),
      );
    },
    (k) => {
      k.box("limestone", 0, 0.114, 0, 1.48, 0.194, 0.79);
      k.box("stone", 0, 0.232, 0, 1.23, 0.087, 0.66);
      for (let i = 0; i < 4; i++) {
        const x = -0.57 + i * 0.37;
        const g = new T.SphereGeometry(
          1,
          18,
          9,
          0,
          Math.PI * 2,
          0,
          Math.PI / 2,
        ).scale(0.245 + i * 0.031, 0.69 - i * 0.074, 0.285);
        g.rotateZ(-0.32);
        k.add("sail", g, x, 0.265, -0.033);
        k.with("lamps", () =>
          k.box("cyan", x, 0.258, 0.228, 0.277, 0.028, 0.019),
        );
      }
    },
  ],
  13: [
    (k) => {
      volume(k, "wood", 0.05, base, -0.07, 0.8, 0.24, 0.53, 2, 4);
      k.with("roof", () =>
        k.mansard("tile", 0.05, 0.31, -0.07, 1.03, 0.7, 0.34),
      );
      pergola(k, -0.48, 0.05, 0.05, 0.4, 0.45);
      k.with("ground", () =>
        k.box("water", 0.41, 0.05, 0.29, 0.57, 0.022, 0.22),
      );
    },
    (k) => {
      volume(k, "limestone", -0.4, base, -0.03, 0.5, 0.57, 0.65, 5, 3);
      volume(k, "sail", 0.43, base, -0.08, 0.52, 0.39, 0.62, 3, 3);
      k.with("ground", () => {
        k.globe("water", 0, 0.061, 0.12, 0.37, 0.022, 0.29);
        k.ring("seat", 0, 0.086, 0.12, 0.204, 0.018);
      });
      woods(k, -0.01, -0.23, 0.09);
    },
    (k) => {
      volume(k, "glass", 0, 0.04, 0, 1.37, 0.4, 0.61, 3, 7);
      const points: number[][] = [];
      for (let i = 0; i <= 20; i++) {
        let x = -0.68 + (i * 1.36) / 20;
        points.push([x, 0.685 + 0.254 * Math.sin(i * 0.21), 0.32]);
      }
      for (let i = 1; i < points.length; i++) {
        k.beam("sail", points[i - 1], points[i], 0.063);
        k.beam(
          "cyan",
          points[i - 1].map((v, j) => (j === 2 ? -0.26 : v)),
          points[i].map((v, j) => (j === 2 ? -0.26 : v)),
          0.027,
        );
        k.beam(
          "metal",
          points[i],
          points[i].map((v, j) => (j === 2 ? -0.26 : v)),
          0.033,
        );
      }
      for (let i = 0; i < points.length; i += 3)
        k.beam("glass", [points[i][0], 0.4, 0.3], points[i], 0.042);
    },
  ],
  15: [
    (k) => {
      for (let i = 0; i < 3; i++) {
        const x = (i - 1) * 0.41,
          y = 0.06 + i * 0.077,
          m = (["red", "limestone", "sail"] as const)[i];
        k.box("stone", x, y / 2, 0.02, 0.42, y, 0.74);
        volume(k, m, x, y, -0.04, 0.36, 0.39, 0.58, 3, 3);
        k.with("roof", () =>
          k.gable("slate", x, y + 0.4, -0.04, 0.433, 0.69, 0.178),
        );
      }
    },
    (k) => {
      volume(k, "red", -0.32, base, -0.03, 0.7, 0.65, 0.65, 5, 4);
      volume(k, "wood", 0.39, base, 0.04, 0.58, 0.47, 0.62, 4, 3);
      for (const x of [-0.46, -0.19, 0.27, 0.51])
        k.arch("limestone", x, base, 0.331, 0.206, 0.29, 0.09);
      k.with("roof", () =>
        k.box("brass", -0.32, 0.722, -0.04, 0.78, 0.045, 0.7),
      );
    },
    (k) => {
      k.with("ground", () =>
        k.box("water", 0, 0.057, 0.015, 1.45, 0.027, 0.77),
      );
      k.box("red", 0.006, 0.164, 0.033, 1.52, 0.091, 0.334);
      for (const x of [-0.44, 0.42])
        for (const z of [-0.12, 0.18]) {
          k.box("red", x, 0.438, z, 0.113, 0.836, 0.101);
          k.with("lamps", () =>
            k.globe("warm", x, 0.866, z, 0.048, 0.025, 0.044),
          );
        }
      for (const x of [-0.44, 0.42])
        for (const y of [0.46, 0.63, 0.84])
          k.box("red", x, y, 0.02, 0.073, 0.064, 0.315);
      for (const z of [-0.116, 0.18]) {
        const p = [
          [-0.74, 0.36, z],
          [-0.46, 0.85, z],
          [-0.3, 0.59, z],
          [-0.16, 0.47, z],
          [0, 0.43, z],
          [0.14, 0.48, z],
          [0.29, 0.59, z],
          [0.43, 0.85, z],
          [0.75, 0.36, z],
        ];
        for (let i = 1; i < p.length; i++) {
          k.beam("red", p[i - 1], p[i], 0.022);
          if (i < 8) k.beam("brass", [p[i][0], 0.219, z], p[i], 0.013);
        }
        k.with("lamps", () =>
          k.beam("seat", [-0.67, 0.186, z], [0.68, 0.186, z], 0.016),
        );
      }
    },
  ],
  17: [
    (k) => {
      terraced(k, "tile", 1.33, 0.67, [0.25, 0.22, 0.15], [0, -0.12, -0.22]);
      k.with("roof", () =>
        k.box("leaf", -0.23, 0.675, -0.06, 0.53, 0.035, 0.43),
      );
      woods(k, 0.63, 0.2);
    },
    (k) => {
      for (let i = 0; i < 5; i++) {
        const x = -0.57 + i * 0.284,
          z = -0.18 + 0.31 * Math.sin(((i + 0.5) * Math.PI) / 5);
        volume(k, "sail", x, base, z, 0.253, 0.61, 0.37, 5, 2, "warm");
        bands(k, "brass", x, base, z, 0.253, 0.61, 0.37, 4);
      }
      k.with("ground", () =>
        k.globe("water", 0, 0.067, -0.19, 0.63, 0.02, 0.33),
      );
    },
    (k) => {
      k.add(
        "slate",
        new T.IcosahedronGeometry(0.46, 0).scale(0.76, 1.34, 0.79),
        0.39,
        0.51,
        -0.048,
        0,
        0.28,
        0.08,
      );
      k.globe("leaf", 0.45, 0.949, -0.04, 0.265, 0.07, 0.228);
      k.column("stone", 0.44, 1.013, -0.04, 0.18, 0.157, 0.12, 12);
      for (const z of [-0.07, 0.05]) {
        k.beam("metal", [-0.65, 0.13, z], [0.43, 1.12, z], 0.021);
        k.beam("metal", [-0.65, 0.2, z], [0.43, 1.19, z], 0.014);
      }
      k.box("brass", -0.2, 0.481, 0, 0.21, 0.126, 0.207, -0.18);
      k.with("lamps", () =>
        k.box("warm", -0.2, 0.481, 0.107, 0.157, 0.056, 0.021),
      );
    },
  ],
  18: [
    (k) => {
      for (let i = 0; i < 3; i++) {
        const x = (i - 1) * 0.425;
        volume(
          k,
          i % 2 ? "wood" : "red",
          x,
          0.08,
          -0.03,
          0.375,
          0.52,
          0.62,
          4,
          3,
        );
        for (let n = 0; n < 3; n++)
          k.box(
            "stone",
            x,
            0.06 + n * 0.038,
            0.354 - n * 0.042,
            0.21,
            0.036,
            0.16,
          );
        k.with("roof", () =>
          k.box("slate", x, 0.605, -0.03, 0.42, 0.07, 0.665),
        );
      }
    },
    (k) => {
      volume(k, "limestone", 0, base, 0.048, 1.31, 0.32, 0.69, 2, 8);
      volume(k, "glass", -0.36, 0.37, -0.06, 0.56, 0.57, 0.54, 5, 4);
      volume(k, "limestone", 0.28, 0.36, -0.04, 0.61, 0.68, 0.56, 5, 4);
      for (const x of [-0.51, -0.24, 0.13, 0.42, 0.55])
        k.with("roof", () =>
          k.box("brass", x, 0.557, 0.279, 0.045, 0.345, 0.045),
        );
    },
    (k) => {
      let y = 0.045;
      for (const [w, h, d] of [
        [1.35, 0.34, 0.7],
        [1.02, 0.27, 0.57],
        [0.62, 0.63, 0.43],
        [0.43, 0.238, 0.36],
        [0.282, 0.18, 0.258],
      ]) {
        volume(
          k,
          "limestone",
          0,
          y,
          -0.015,
          w,
          h,
          d,
          Math.max(2, Math.ceil(h * 8)),
          Math.max(2, Math.ceil(w * 8)),
          "warm",
        );
        y += h;
      }
      k.beam("metal", [0, y, 0], [0, y + 0.34, 0], 0.029);
      k.with("lamps", () =>
        k.globe("warm", 0, y + 0.31, 0, 0.029, 0.04, 0.029),
      );
    },
  ],
  20: [
    (k) => {
      for (const x of [-0.32, 0.315]) {
        volume(k, "red", x, base, 0, 0.59, 0.46, 0.61, 3, 3);
        k.with("roof", () => k.gable("slate", x, 0.52, 0, 0.64, 0.68, 0.173));
        k.box("tile", x + 0.165, 0.613, -0.16, 0.075, 0.28, 0.098);
      }
      awning(k, -0.32, 0.222, 0.36, 0.43, 0.16, "stone");
    },
    (k) => {
      volume(k, "red", 0.21, base, 0.054, 0.99, 0.61, 0.59, 5, 6);
      tower(k, -0.477, 0.002, 0.05, 1.0, 0.367, 0.41, "limestone", "warm");
      k.column(
        "slate",
        -0.477,
        1.131,
        0.005,
        0.28,
        0.024,
        0.286,
        4,
        Math.PI / 4,
      );
      for (const s of [-1, 1]) {
        k.with("lamps", () =>
          k.add(
            "amber",
            new T.CircleGeometry(0.127, 22),
            -0.48,
            0.843,
            s * 0.221,
            0,
            s === 1 ? 0 : Math.PI,
          ),
        );
      }
      k.box("wood", -0.478, 0.856, 0.227, 0.025, 0.134, 0.014);
    },
    (k) => {
      k.outline(
        "glass",
        [
          [-0.35, -0.249],
          [0.36, -0.28],
          [0.404, 0.23],
          [-0.37, 0.28],
        ],
        0.72,
        0.058,
      );
      const s = new T.BufferGeometry();
      s.setAttribute(
        "position",
        new T.Float32BufferAttribute(
          [
            -0.37, 0.775, 0.28, 0.405, 0.775, 0.229, 0.12, 1.82, 0.0, 0.405,
            0.775, 0.229, 0.36, 0.775, -0.28, 0.12, 1.82, 0.0, 0.36, 0.775,
            -0.28, -0.35, 0.775, -0.249, 0.12, 1.82, 0.0, -0.35, 0.775, -0.249,
            -0.37, 0.775, 0.28, 0.12, 1.82, 0,
          ],
          3,
        ),
      );
      s.computeVertexNormals();
      k.add("glass", s);
      for (const [x, z] of [
        [-0.37, 0.28],
        [0.404, 0.23],
        [0.36, -0.28],
        [-0.35, -0.25],
      ])
        k.beam("seat", [x, 0.07, z], [0.12, 1.83, 0], 0.028);
      litFloors(k, 0, 0.08, 0, 0.71, 0.66, 0.524, 7, 7, "cyan");
      for (let i = 0; i < 6; i++)
        k.beam(
          "metal",
          [-0.35 + i * 0.125, 0.72, 0.27],
          [0.12, 1.72, 0],
          0.014,
        );
    },
  ],
  21: [
    (k) => {
      volume(k, "limestone", 0, base, 0.015, 1.14, 0.43, 0.621, 3, 6, "warm");
      k.with("roof", () => {
        k.mansard("slate", 0, 0.51, 0.015, 1.26, 0.722, 0.25);
        for (const x of [-0.35, 0, 0.35]) {
          k.box("stone", x, 0.627, 0.277, 0.155, 0.135, 0.148);
          k.gable("slate", x, 0.699, 0.299, 0.195, 0.167, 0.083);
        }
      });
      k.with("lamps", () => {
        for (const x of [-0.35, 0, 0.35])
          k.box("warm", x, 0.623, 0.354, 0.071, 0.091, 0.021);
      });
      awning(k, 0, 0.26, 0.39, 0.72, 0.14, "red");
      woods(k, 0.606, 0.227, 0.097);
    },
    (k) => {
      volume(k, "limestone", 0, base, 0.01, 1.37, 0.67, 0.62, 5, 8, "warm");
      for (const sx of [-1, 1]) {
        k.column("stone", sx * 0.43, 0.453, 0.28, 0.226, 0.217, 0.747, 16);
        k.globe("slate", sx * 0.43, 0.78, 0.28, 0.25, 0.26, 0.244);
        k.with("roof", () =>
          k.column("brass", sx * 0.43, 1.04, 0.28, 0.043, 0.019, 0.1, 10),
        );
        k.with("lamps", () => {
          for (let i = 0; i < 5; i++)
            k.box(
              "warm",
              sx * 0.43,
              0.242 + i * 0.106,
              0.502,
              0.106,
              0.043,
              0.018,
            );
        });
      }
      k.arch("brass", 0, 0.075, 0.387, 0.43, 0.38, 0.13);
      bands(k, "limestone", 0, 0.065, 0.014, 1.37, 0.66, 0.62, 4);
    },
    (k) => {
      // Paris bolt-together miniature: narrow iron legs, cross-ties, observation decks.
      k.box("stone", 0, 0.063, 0, 1.37, 0.091, 0.72);
      const levels = [
        [0.52, 0.0, 0.31],
        [0.34, 0.34, 0.2],
        [0.21, 0.61, 0.13],
        [0.115, 1.02, 0.07],
        [0.059, 1.44, 0.036],
        [0.025, 1.72, 0.026],
      ];
      for (const sx of [-1, 1])
        for (const sz of [-1, 1])
          for (let i = 1; i < levels.length; i++) {
            const [x, y, z] = levels[i - 1],
              [xx, yy, zz] = levels[i];
            k.beam(
              "brass",
              [x * sx, y + 0.095, z * sz],
              [xx * sx, yy + 0.095, zz * sz],
              i < 2 ? 0.035 : 0.022,
            );
            if (i < levels.length - 1) {
              k.beam(
                "warm",
                [x * sx, y + 0.12, z * sz],
                [xx * -sx, yy + 0.095, zz * sz],
                0.013,
              );
              k.beam(
                "brass",
                [x * sx, y + 0.11, z * sz],
                [xx * sx, yy + 0.095, zz * -sz],
                0.015,
              );
            }
          }
      for (const i of [1, 2, 4]) {
        const [x, y, z] = levels[i];
        k.box("brass", 0, y + 0.096, 0, x * 2 + 0.085, 0.045, z * 2 + 0.079);
        k.with("lamps", () =>
          k.box("warm", 0, y + 0.125, 0, x * 2, 0.013, z * 2),
        );
      }
      for (const z of [-0.246, 0.246])
        k.arch("brass", 0, 0.094, z, 0.795, 0.391, 0.036);
      k.beam("brass", [0, 1.68, 0], [0, 1.97, 0], 0.018);
      k.with("lamps", () => k.globe("seat", 0, 1.948, 0, 0.043, 0.028, 0.04));
    },
  ],
  23: [
    (k) => {
      volume(k, "limestone", 0, base, -0.18, 1.21, 0.33, 0.34, 3, 7);
      for (const s of [-1, 1])
        volume(k, "tile", s * 0.45, base, 0.114, 0.3, 0.3, 0.36, 2, 3);
      k.with("ground", () => {
        for (let i = 0; i < 5; i++)
          for (let j = 0; j < 3; j++)
            k.box(
              (i + j) % 2 ? "brass" : "seat",
              -0.2 + i * 0.1,
              0.059,
              0.013 + j * 0.1,
              0.089,
              0.02,
              0.089,
            );
      });
    },
    (k) => {
      volume(k, "stone", 0, base, -0.089, 1.16, 0.7, 0.62, 6, 7);
      for (let row = 0; row < 6; row++)
        for (let i = 0; i < 8; i++) {
          const x = -0.55 + i * 0.154,
            z = 0.286 + 0.086 * Math.sin(i * 1.06 + row * 0.73);
          k.globe("sail", x, 0.142 + row * 0.109, z, 0.115, 0.028, 0.174);
        }
    },
    (k) => {
      k.box("limestone", 0, 0.152, 0, 1.34, 0.295, 0.7);
      for (let i = 0; i < 5; i++) {
        const x = (i - 2) * 0.246,
          h = [1.0, 1.48, 1.73, 1.33, 0.92][i];
        k.column(
          i % 2 ? "limestone" : "tile",
          x,
          0.28 + h / 2,
          -0.015,
          0.125,
          0.08,
          h,
          9,
        );
        k.with("roof", () =>
          k.globe(
            i % 2 ? "brass" : "seat",
            x,
            0.28 + h,
            -0.02,
            0.095,
            0.122,
            0.095,
          ),
        );
        k.with("lamps", () => k.box("warm", x, 0.54, 0.097, 0.065, 0.31, 0.03));
      }
    },
  ],
  24: [
    (k) => {
      volume(k, "tile", 0, 0.055, 0, 1.17, 0.365, 0.6, 3, 6);
      k.with("roof", () => k.mansard("tile", 0, 0.43, 0, 1.31, 0.72, 0.21));
      awning(k, 0, 0.255, 0.362, 0.55, 0.17, "stone");
      woods(k, -0.58, 0.28);
      woods(k, 0.58, 0.29);
    },
    (k) => {
      volume(k, "limestone", 0, base, -0.061, 1.36, 0.7, 0.61, 5, 8);
      for (let row = 0; row < 2; row++)
        for (let i = 0; i < 6; i++)
          k.arch(
            "stone",
            -0.55 + i * 0.22,
            0.088 + row * 0.29,
            0.295,
            0.2,
            0.278,
            0.13,
          );
      k.with("roof", () => k.box("tile", 0, 0.776, 0, 1.42, 0.059, 0.7));
    },
    (k) => {
      for (let row = 0; row < 3; row++) {
        const y = 0.06 + row * 0.171;
        for (let i = 0; i < 17; i++) {
          if (row === 2 && i >= 1 && i <= 5) continue;
          const a = (i * Math.PI * 2) / 17,
            r = 0.63 - row * 0.03;
          const x = Math.cos(a) * r,
            z = Math.sin(a) * r * 0.56;
          const g = new T.BoxGeometry(0.105, 0.178, 0.086);
          k.add("limestone", g, x, y + 0.089, z, 0, -a);
          k.with("lamps", () =>
            k.globe(
              "warm",
              x * 0.968,
              y + 0.079,
              z * 0.968,
              0.037,
              0.021,
              0.028,
            ),
          );
        }
        k.with("roof", () =>
          k.add(
            "tile",
            new T.TorusGeometry(0.61 - row * 0.028, 0.029, 6, 32)
              .rotateX(-Math.PI / 2)
              .scale(1, 1, 0.56),
            0,
            y + 0.172,
            0,
          ),
        );
      }
      k.with("ground", () => k.globe("tile", 0, 0.076, 0, 0.56, 0.047, 0.277));
    },
  ],
  26: [
    (k) => {
      volume(k, "sail", -0.32, base, 0.073, 0.62, 0.42, 0.57, 3, 4);
      volume(k, "sail", 0.28, base, -0.06, 0.62, 0.3, 0.62, 2, 4);
      k.globe("cyan", 0.242, 0.389, -0.125, 0.202, 0.155, 0.192);
      k.box("glass", -0.31, 0.209, 0.37, 0.146, 0.26, 0.028);
    },
    (k) => {
      terraced(
        k,
        "sail",
        1.4,
        0.69,
        [0.235, 0.245, 0.245],
        [0.125, -0.08, -0.21],
        "cyan",
      );
      for (let i = 0; i < 4; i++)
        k.box(
          "stone",
          0.345 + i * 0.069,
          0.052 + i * 0.04,
          0.354,
          0.079,
          0.104 + i * 0.035,
          0.165,
        );
      pergola(k, -0.25, 0.79, -0.05, 0.58, 0.36);
    },
    (k) => {
      for (let i = 0; i < 3; i++)
        k.box(
          "stone",
          0,
          0.096 + i * 0.073,
          0,
          1.39 - i * 0.091,
          0.087,
          0.78 - i * 0.071,
        );
      for (const z of [-0.252, 0.252])
        for (let i = 0; i < 6; i++) {
          const x = -0.536 + i * 0.211;
          k.column("sail", x, 0.55, z, 0.069, 0.056, 0.666, 10);
          k.column("brass", x, 0.265, z, 0.081, 0.079, 0.046, 10);
          k.column("stone", x, 0.861, z, 0.087, 0.078, 0.036, 10);
        }
      k.with("roof", () => {
        k.box("limestone", 0, 0.896, 0, 1.29, 0.09, 0.649);
        k.gable("tile", 0, 0.941, 0, 1.36, 0.713, 0.25);
      });
      k.with("lamps", () =>
        k.beam("warm", [-0.58, 0.302, 0.29], [0.57, 0.302, 0.29], 0.021),
      );
    },
  ],
  28: [
    (k) => {
      volume(k, "red", -0.022, base, -0.032, 1.2, 0.39, 0.61, 3, 7);
      k.with("roof", () =>
        k.gable("slate", -0.022, 0.492, -0.032, 1.33, 0.73, 0.177),
      );
      for (const x of [-0.45, -0.225, 0, 0.225, 0.45])
        k.box("brass", x, 0.48, 0.302, 0.021, 0.318, 0.044);
      k.with("ground", () =>
        k.box("water", 0, 0.053, 0.362, 1.35, 0.025, 0.18),
      );
    },
    (k) => {
      volume(k, "stone", 0, base, -0.009, 1.21, 0.52, 0.65, 4, 8);
      k.column("limestone", 0, 0.626, -0.032, 0.438, 0.42, 0.159, 12);
      k.globe("glass", 0, 0.692, -0.04, 0.419, 0.318, 0.38);
      for (const x of [-0.51, 0.503])
        k.globe("cyan", x, 0.547, 0.16, 0.15, 0.14, 0.151);
      for (let i = 0; i < 5; i++)
        k.arch("brass", -0.478 + i * 0.244, 0.065, 0.341, 0.213, 0.335);
    },
    (k) => {
      k.column("stone", 0, 0.087, 0, 0.44, 0.427, 0.175, 14);
      k.column("limestone", 0, 0.648, 0, 0.289, 0.254, 1.01, 16);
      k.column("brass", 0, 1.107, 0, 0.38, 0.394, 0.139, 14);
      k.column("slate", 0, 1.389, 0, 0.398, 0.047, 0.556, 16);
      k.column("brass", 0, 1.661, 0, 0.052, 0.015, 0.156, 9);
      k.with("lamps", () => {
        for (let i = 0; i < 10; i++) {
          const a = (i * Math.PI * 2) / 10;
          k.globe(
            "warm",
            Math.cos(a) * 0.259,
            1.024,
            Math.sin(a) * 0.259,
            0.057,
            0.044,
            0.056,
          );
        }
      });
    },
  ],
  29: [
    (k) => {
      volume(k, "limestone", 0, 0.06, -0.21, 1.1, 0.344, 0.29, 2, 6);
      for (const x of [-0.44, 0.44])
        volume(k, "stone", x, 0.06, 0.015, 0.29, 0.31, 0.673, 2, 4);
      k.with("ground", () => k.box("water", 0, 0.053, 0.14, 0.28, 0.022, 0.28));
      for (const x of [-0.26, 0.26])
        k.arch("tile", x, 0.058, 0.305, 0.21, 0.304);
    },
    (k) => {
      k.with("ground", () =>
        k.box("water", 0.018, 0.052, 0.278, 1.4, 0.039, 0.309),
      );
      volume(k, "limestone", -0.36, base, -0.101, 0.65, 0.47, 0.454, 4, 4);
      volume(k, "stone", 0.108, base, -0.131, 0.49, 0.64, 0.458, 5, 4);
      k.box("wood", 0.6, 0.091, 0.16, 0.155, 0.089, 0.488);
      pergola(k, -0.35, 0.57, -0.115, 0.47, 0.35);
    },
    (k) => {
      const r = [
          [-0.59, -0.32],
          [0.59, -0.32],
          [0.59, 0.32],
          [-0.59, 0.32],
        ] as const,
        h = 1.22;
      const p: number[] = [];
      for (let i = 0; i < 4; i++) {
        const a = r[i],
          b = r[(i + 1) % 4];
        p.push(a[0], 0.068, a[1], b[0], 0.068, b[1], 0, h, 0);
        k.beam("metal", [a[0], 0.07, a[1]], [0, h, 0], 0.039);
      }
      const g = new T.BufferGeometry();
      g.setAttribute("position", new T.Float32BufferAttribute(p, 3));
      g.computeVertexNormals();
      k.add("glass", g);
      for (let i = 0; i < 8; i++) {
        const t = i / 8,
          f = 1 - t;
        for (let k0 = 0; k0 < 4; k0++) {
          const a = r[k0],
            b = r[(k0 + 1) % 4];
          k.beam(
            i % 2 ? "seat" : "cyan",
            [a[0] * f, 0.068 + t * (h - 0.068), a[1] * f],
            [b[0] * f, 0.068 + t * (h - 0.068), b[1] * f],
            0.011,
          );
        }
      }
      k.with("lamps", () => k.globe("seat", 0, h, 0, 0.075, 0.034, 0.059));
    },
  ],
  31: [
    (k) => {
      for (let i = 0; i < 3; i++) {
        const x = (i - 1) * 0.43;
        volume(
          k,
          (["red", "sail", "tile"] as const)[i],
          x,
          0.07,
          i % 2 ? -0.11 : 0,
          0.36,
          0.32,
          0.56,
          2,
          3,
        );
        k.with("roof", () =>
          k.gable("slate", x, 0.405, i % 2 ? -0.11 : 0, 0.423, 0.626, 0.177),
        );
      }
      woods(k, 0.601, 0.26, 0.09);
    },
    (k) => {
      terraced(
        k,
        "sail",
        1.41,
        0.68,
        [0.25, 0.24, 0.18],
        [0.09, -0.1, -0.18],
        "warm",
      );
      k.with("ground", () => {
        k.box("water", 0, 0.056, 0.376, 1.36, 0.022, 0.165);
        k.box("wood", 0.45, 0.091, 0.344, 0.075, 0.037, 0.222);
      });
      woods(k, 0.58, 0.233);
    },
    (k) => {
      k.add(
        "slate",
        new T.IcosahedronGeometry(0.59, 0).scale(1.2, 0.81, 0.85),
        -0.17,
        0.359,
        0,
        0,
        0.15,
        0.11,
      );
      k.column("stone", 0.034, 0.954, 0.03, 0.155, 0.122, 1.23, 10);
      k.globe("glass", 0.034, 1.44, 0.026, 0.337, 0.206, 0.281);
      k.with("roof", () => k.ring("brass", 0.034, 1.482, 0.026, 0.29, 0.028));
      k.with("lamps", () => k.ring("seat", 0.034, 1.433, 0.026, 0.322, 0.02));
    },
  ],
};

export const builtCityIDs = Object.freeze(Object.keys(plans).map(Number));
export function marketMaterials(ownerColor: string) {
  const colors: Record<Material, string> = { ...palette, seat: ownerColor };
  return Object.fromEntries(
    Object.entries(colors).map(([key, color]) => {
      const illumination =
        key === "seat" || key === "amber" || key === "warm" || key === "cyan";
      return [
        key,
        new T.MeshStandardMaterial({
          color,
          roughness: key === "metal" || key === "brass" ? 0.49 : 0.77,
          metalness: key === "metal" || key === "brass" ? 0.42 : 0.05,
          side: T.DoubleSide,
          emissive: illumination ? color : "#000000",
          emissiveIntensity: key === "seat" ? 0.47 : illumination ? 0.72 : 0,
        }),
      ];
    }),
  ) as Record<Material, T.MeshStandardMaterial>;
}
export type MarketMaterials = ReturnType<typeof marketMaterials>;
function finish(k: Kit, mats: MarketMaterials) {
  const group = new T.Group();
  for (const layer of ["ground", "frame", "roof", "lamps"] as const) {
    const slot = new T.Group();
    slot.name = layer;
    group.add(slot);
    for (const b of k.buckets.values()) {
      if (b.layer !== layer) continue;
      const normalized = b.geometry.map((g) => {
        const out = g.index ? g.toNonIndexed() : g;
        if (!out.getAttribute("uv"))
          out.setAttribute(
            "uv",
            new T.BufferAttribute(
              new Float32Array(out.getAttribute("position").count * 2),
              2,
            ),
          );
        return out;
      });
      const baked = mergeGeometries(normalized, false);
      if (baked) {
        const mesh = new T.Mesh(baked, mats[b.material]);
        mesh.castShadow = layer !== "lamps";
        mesh.receiveShadow = true;
        slot.add(mesh);
      }
      normalized.forEach((g) => g.dispose());
      b.geometry.forEach((g) => g.dispose());
    }
  }
  return group;
}
export function buildMarketCity(
  id: number,
  level: number,
  mats: MarketMaterials,
) {
  const k = kit();
  if (level >= 1) {
    const plan = plans[id]?.[Math.min(2, level - 1)];
    if (!plan) throw new Error("Missing market city " + id);
    landscape(k);
    plan(k);
  }
  const group = finish(k, mats);
  if (level >= 1) {
    const bounds = new T.Box3().setFromObject(group),
      dim = bounds.getSize(new T.Vector3());
    const fitX = Math.min(1, 1.71 / dim.x),
      fitZ = Math.min(1, 1.059 / dim.z);
    const centerZ =
      Math.abs(bounds.min.z + bounds.max.z) > 0.19
        ? (bounds.min.z + bounds.max.z) / 2
        : 0;
    group.traverse((o) => {
      const geo = (o as T.Mesh).geometry;
      if (geo) geo.translate(0, 0, -centerZ).scale(fitX, 1, fitZ);
    });
  }
  return group;
}
export function buildMarketCorner(kind: string, mats: MarketMaterials) {
  const k = kit();
  if (kind === "airport") {
    k.with("ground", () => {
      k.box("slate", 0, 0.044, 0, 1.7, 0.077, 0.932);
      k.box("metal", 0, 0.095, 0.24, 1.34, 0.035, 0.18);
      for (let i = 0; i < 7; i++)
        k.with("lamps", () =>
          k.box("cyan", -0.57 + i * 0.19, 0.117, 0.24, 0.096, 0.019, 0.021),
        );
    });
    volume(k, "glass", -0.27, 0.085, -0.16, 1.14, 0.22, 0.48, 2, 7, "cyan");
    k.column("metal", 0.59, 0.367, -0.14, 0.077, 0.075, 0.5, 10);
    k.column("brass", 0.59, 0.62, -0.14, 0.174, 0.15, 0.103, 10);
    k.with("lamps", () =>
      k.globe("warm", 0.59, 0.691, -0.14, 0.064, 0.025, 0.063),
    );
  } else if (kind === "expo") {
    k.box("stone", 0, 0.073, 0.031, 1.42, 0.138, 0.72);
    k.with("ground", () => k.box("leaf", 0, 0.149, 0, 1.28, 0.034, 0.54));
    k.with("roof", () => k.ring("brass", 0, 0.693, 0.0, 0.477, 0.024, true));
    for (const x of [-0.32, 0.32])
      k.beam("brass", [x, 0.157, 0.137], [0, 0.688, 0], 0.04);
    for (let i = 0; i < 12; i++) {
      const a = (i * Math.PI * 2) / 12;
      k.with("lamps", () =>
        k.globe(
          i % 3 ? "amber" : "seat",
          Math.cos(a) * 0.48,
          0.69 + Math.sin(a) * 0.48,
          0,
          0.053,
          0.051,
          0.043,
        ),
      );
      k.beam(
        "brass",
        [0, 0.69, 0],
        [Math.cos(a) * 0.475, 0.69 + Math.sin(a) * 0.475, 0],
        0.012,
      );
    }
  } else if (kind === "cruise") {
    k.with("ground", () => k.box("water", 0, 0.045, 0, 1.72, 0.058, 0.831));
    k.outline(
      "sail",
      [
        [-0.7, -0.19],
        [0.52, -0.19],
        [0.79, 0],
        [0.47, 0.213],
        [-0.69, 0.213],
      ],
      0.16,
      0.09,
    );
    k.box("glass", -0.055, 0.283, 0, 1.06, 0.12, 0.32);
    k.box("sail", 0.047, 0.383, 0, 0.83, 0.17, 0.289);
    k.box("sail", -0.15, 0.487, 0, 0.338, 0.132, 0.231);
    k.column("brass", -0.167, 0.56, -0.028, 0.071, 0.064, 0.164, 10);
    litFloors(k, -0.049, 0.179, 0, 1.08, 0.19, 0.337, 2, 9, "amber");
  } else if (kind === "auction") {
    k.column("wood", 0.39, 0.11, 0.105, 0.337, 0.32, 0.194, 16);
    k.column("brass", 0.39, 0.207, 0.105, 0.311, 0.3, 0.041, 16);
    k.beam("brass", [-0.72, 0.141, 0.257], [0.23, 0.551, -0.131], 0.063);
    const g = new T.CylinderGeometry(0.176, 0.177, 0.408, 18);
    g.rotateZ(-Math.PI / 2 + 0.33);
    g.rotateY(0.315);
    k.add("brass", g, 0.21, 0.53, -0.128);
    k.add(
      "wood",
      new T.CylinderGeometry(0.179, 0.17, 0.124, 18)
        .rotateZ(-Math.PI / 2 + 0.33)
        .rotateY(0.315),
      0.21,
      0.53,
      -0.128,
    );
  }
  return finish(k, mats);
}
export function disposeMarketModel(obj: T.Object3D) {
  obj.traverse((o) => {
    if ((o as T.Mesh).isMesh) (o as T.Mesh).geometry.dispose();
  });
}
