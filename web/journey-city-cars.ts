import {
  BoxGeometry,
  CapsuleGeometry,
  Color,
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  SphereGeometry,
  TorusGeometry,
  type BufferGeometry,
  type ColorRepresentation,
} from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import type { JourneyPassenger } from "../shared/journey-city.ts";
import { JOURNEY_SEAT_COLORS } from "../shared/journey-city-spatial.ts";

const round = new RoundedBoxGeometry(1, 1, 1, 3, 0.22);
const box = new BoxGeometry();
const sphere = new SphereGeometry(0.5, 12, 8);
const peg = new CylinderGeometry(0.5, 0.5, 1, 14);
const ring = new TorusGeometry(0.35, 0.1, 6, 16);
const swaddle = new CapsuleGeometry(0.102, 0.11, 5, 10);
const palette = ["#dfac85", "#b88261", "#e0b89d", "#b78b67", "#9e7254"];
const hair = ["#3f3127", "#584030", "#2d2b29", "#6b4737", "#504332"];
const clothes = ["#d6ac63", "#638170", "#bc8665", "#748b9e", "#8b6b7e"];
function item(
  g: Group,
  geom: BufferGeometry,
  color: ColorRepresentation,
  x: number,
  y: number,
  z: number,
  sx: number,
  sy: number,
  sz: number,
  rough = 0.81,
) {
  const m = new Mesh(
    geom,
    new MeshStandardMaterial({ color, roughness: rough }),
  );
  m.position.set(x, y, z);
  m.scale.set(sx, sy, sz);
  m.castShadow = true;
  m.receiveShadow = true;
  g.add(m);
  return m;
}
const stamp = (s: string) =>
  [...s].reduce((a, b) => ((a << 5) - a + b.charCodeAt(0)) | 0, 95) >>> 0;

function seating(seat: number, capacity: 4 | 6) {
  const row = Math.floor(seat / 2),
    z = seat % 2 ? -0.205 : 0.205;
  return {
    x: capacity === 6 ? 0.26 - row * 0.38 : 0.18 - row * 0.38,
    y: 0.37,
    z,
  };
}
export function passengerModel(passenger: JourneyPassenger) {
  const g = new Group(),
    child = passenger.role === "child",
    spouse = passenger.role === "spouse",
    n = stamp(passenger.id),
    skin = palette[n % palette.length],
    ink = hair[((n >> 2) & 31) % hair.length],
    coat = clothes[((n >> 4) & 31) % clothes.length];
  if (child) {
    const blanket = item(g, swaddle, coat, -0.035, 0.105, 0, 0.92, 0.82, 0.9);
    blanket.rotation.z = -0.3;
    item(g, sphere, coat, 0.026, 0.239, 0, 0.226, 0.183, 0.219);
    item(g, sphere, skin, 0.101, 0.216, 0, 0.137, 0.139, 0.156);
    item(g, sphere, "#493f31", 0.157, 0.224, 0.044, 0.022, 0.023, 0.021);
    item(g, sphere, "#493f31", 0.157, 0.224, -0.044, 0.022, 0.023, 0.021);
  } else {
    item(g, round, "#4e4a3d", 0.09, 0.035, 0, 0.255, 0.126, 0.29);
    item(g, round, coat, -0.055, 0.195, 0, 0.246, 0.3, 0.319);
    item(g, sphere, skin, -0.041, 0.428, 0, 0.266, 0.26, 0.25);
    if (spouse) {
      // A separate bob silhouette reads from the map and from the exact
      // same 3D family-portrait renderer; no passenger IDs or seats change.
      item(g, sphere, ink, -0.137, 0.421, 0, 0.247, 0.291, 0.282);
      item(g, sphere, ink, -0.055, 0.516, 0, 0.263, 0.132, 0.269);
      for (const side of [-1, 1]) {
        const lock = item(
          g,
          sphere,
          ink,
          -0.06,
          0.369,
          side * 0.112,
          0.157,
          0.264,
          0.107,
        );
        lock.rotation.z = side * 0.075 - 0.19;
      }
      const clip = item(
        g,
        round,
        "#dec482",
        -0.047,
        0.477,
        0.138,
        0.078,
        0.027,
        0.018,
      );
      clip.rotation.z = 0.17;
    } else {
      item(g, sphere, ink, -0.092, 0.464, 0, 0.202, 0.206, 0.267);
      item(g, sphere, ink, -0.06, 0.516, 0, 0.249, 0.118, 0.253);
    }
    item(g, sphere, skin, 0.071, 0.41, 0, 0.08, 0.07, 0.084);
    for (const sign of [-1, 1]) {
      item(
        g,
        sphere,
        "#4a3d32",
        0.072,
        0.45,
        0.065 * sign,
        0.021,
        0.023,
        0.026,
      );
      const arm = item(
        g,
        round,
        coat,
        0.07,
        0.205,
        0.163 * sign,
        0.224,
        0.095,
        0.1,
      );
      arm.rotation.z = -0.14;
      item(g, sphere, skin, 0.177, 0.202, 0.169 * sign, 0.091, 0.074, 0.08);
    }
  }
  g.name = passenger.id;
  g.userData.appearance = spouse ? "spouse-bob" : child ? "child" : "driver";
  return g;
}

export type CarModel = {
  object: Group;
  riders: Group;
  seatFor: (index: number) => { x: number; y: number; z: number };
  passengerNodes: Map<string, Group>;
};
export function buildJourneyCar(
  seat: number,
  capacity: 4 | 6,
  passengers: readonly JourneyPassenger[],
): CarModel {
  const g = new Group(),
    shell = new Group(),
    riders = new Group();
  g.add(shell, riders);
  g.userData.seat = seat;
  const color = JOURNEY_SEAT_COLORS[seat % JOURNEY_SEAT_COLORS.length],
    paint = new Color(color);
  const dark = paint.clone().multiplyScalar(0.61),
    length = capacity === 6 ? 1.62 : 1.37;
  const w = 0.79,
    hood = length * 0.349,
    rear = length * 0.335,
    y = 0.25;
  item(shell, round, dark, 0, y, 0, length, 0.275, w, 0.69);
  item(
    shell,
    round,
    paint,
    hood * 0.98,
    0.337,
    0,
    hood * 1.17,
    0.16,
    w * 0.973,
    0.54,
  );
  item(shell, round, paint, -rear * 1.01, 0.36, 0, 0.28, 0.18, w * 0.973, 0.57);
  for (const side of [-1, 1]) {
    item(
      shell,
      round,
      paint,
      0,
      0.313,
      side * 0.355,
      length * 0.92,
      0.23,
      0.122,
      0.54,
    );
    item(
      shell,
      round,
      "#ddc088",
      0.002,
      0.373,
      side * 0.414,
      length * 0.76,
      0.03,
      0.026,
      0.71,
    );
    const mirror = item(
      shell,
      round,
      dark,
      hood * 0.63,
      0.454,
      side * 0.44,
      0.147,
      0.083,
      0.107,
      0.7,
    );
    mirror.rotation.y = side * 0.16;
    item(
      shell,
      round,
      "#eed391",
      length * 0.481,
      0.308,
      side * 0.22,
      0.059,
      0.097,
      0.101,
      0.67,
    );
    item(
      shell,
      round,
      "#a84236",
      -length * 0.478,
      0.32,
      side * 0.238,
      0.047,
      0.094,
      0.083,
      0.61,
    );
    for (const f of [-1, 1]) {
      const wx = f * length * 0.318,
        wz = side * 0.391;
      const tire = item(
        shell,
        peg,
        "#313333",
        wx,
        0.16,
        wz,
        0.326,
        0.128,
        0.326,
      );
      tire.rotation.x = Math.PI / 2;
      const hub = item(
        shell,
        peg,
        "#c9ab76",
        wx,
        0.16,
        wz + side * 0.067,
        0.167,
        0.039,
        0.167,
        0.65,
      );
      hub.rotation.x = Math.PI / 2;
      const axle = item(
        shell,
        peg,
        "#dec79b",
        wx,
        0.16,
        wz + side * 0.093,
        0.061,
        0.025,
        0.061,
        0.5,
      );
      axle.rotation.x = Math.PI / 2;
    }
  }
  item(
    shell,
    round,
    "#ae956b",
    length * 0.499,
    0.22,
    0,
    0.09,
    0.065,
    w * 0.94,
    0.62,
  );
  item(
    shell,
    round,
    "#a79878",
    -length * 0.499,
    0.22,
    0,
    0.081,
    0.064,
    w * 0.94,
    0.62,
  );
  item(
    shell,
    round,
    "#523e31",
    -0.035,
    0.344,
    0,
    length * 0.664,
    0.056,
    w * 0.77,
    0.8,
  );
  const screen = item(
    shell,
    box,
    "#9fb3ac",
    hood * 0.569,
    0.49,
    0,
    0.028,
    0.205,
    0.603,
    0.73,
  );
  screen.rotation.z = -0.39;
  const sill = item(
    shell,
    box,
    "#dac298",
    hood * 0.572,
    0.588,
    0,
    0.045,
    0.026,
    0.624,
    0.63,
  );
  sill.rotation.z = -0.39;
  for (const sign of [-1, 1]) {
    const pillar = item(
      shell,
      box,
      "#b29a73",
      hood * 0.566,
      0.485,
      sign * 0.303,
      0.045,
      0.207,
      0.032,
      0.61,
    );
    pillar.rotation.z = -0.39;
  }
  const driver = seating(0, capacity);
  const wheel = item(
    shell,
    ring,
    "#503b2b",
    driver.x + 0.204,
    0.515,
    driver.z,
    0.26,
    0.26,
    0.26,
  );
  wheel.rotation.y = Math.PI / 2;
  for (let i = 0; i < capacity; i++) {
    const { x, z } = seating(i, capacity);
    item(shell, round, "#a1825f", x, 0.361, z, 0.215, 0.066, 0.31);
    item(shell, round, "#a78662", x - 0.103, 0.417, z, 0.077, 0.185, 0.31);
  }
  const passengerNodes = new Map<string, Group>();
  const seatFor = (index: number) => seating(index, capacity);
  for (const p of passengers) {
    const node = passengerModel(p),
      place = seatFor(p.seat);
    node.position.set(place.x, place.y, place.z);
    riders.add(node);
    passengerNodes.set(p.id, node);
  }
  return { object: g, riders, seatFor, passengerNodes };
}
export function disposeJourneyCar(model: CarModel) {
  model.object.traverse((node) => {
    if (
      node instanceof Mesh &&
      (node.material instanceof MeshStandardMaterial ||
        node.material instanceof MeshBasicMaterial)
    )
      node.material.dispose();
  });
  model.object.removeFromParent();
}
