import { YUT_MARKED_STICK } from "../shared/classics.ts";
import {
  ACESFilmicToneMapping,
  AmbientLight,
  CanvasTexture,
  Color,
  CircleGeometry,
  DirectionalLight,
  DoubleSide,
  Euler,
  ExtrudeGeometry,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  OrthographicCamera,
  PlaneGeometry,
  Scene,
  Shape,
  SRGBColorSpace,
  TextureLoader,
  Vector3,
  WebGLRenderer,
} from "three";
import woodUrl from "./media/stages/stage-pearwood.webp";

const radius = 0.153;
const length = 1.65;
const bend = 0.018;
const floor = 0.035;
const quart = Math.PI / 2;
export type ThrowFrame = {
  sticks: readonly number[];
  roll?: number;
  observedAt: number;
};
export type ThrowRenderer = {
  update(frame: ThrowFrame): void;
  dispose(): void;
};

function shape() {
  // The real casting face is one flat rectangular plane, not a second dome.
  // Extrude an actual half disk with a few bevel segments at both sawn ends.
  const cross = new Shape();
  cross.moveTo(-radius, 0);
  cross.lineTo(radius, 0);
  for (let i = 1; i <= 18; i++)
    cross.lineTo(
      radius * Math.cos((Math.PI * i) / 18),
      radius * Math.sin((Math.PI * i) / 18),
    );
  cross.closePath();
  const g = new ExtrudeGeometry(cross, {
    steps: 1,
    depth: length,
    bevelThickness: 0.031,
    bevelSize: bend,
    bevelSegments: 2,
  });
  g.translate(0, 0, -length / 2);
  g.clearGroups();
  const n = g.attributes.normal,
    positions = g.attributes.position,
    uv = g.attributes.uv;
  let prev = -1,
    start = 0;
  for (let i = 0; i < n.count; i += 3) {
    const end = Math.abs(n.getZ(i)) > 0.72;
    const material = end ? 2 : n.getY(i) < -0.83 ? 0 : 1;
    if (material !== prev) {
      if (prev >= 0) g.addGroup(start, i - start, prev);
      prev = material;
      start = i;
    }
    for (let j = i; j < i + 3; j++) {
      uv.setXY(
        j,
        end
          ? 0.5 + positions.getX(j) * 2.25
          : 0.5 + positions.getZ(j) / (length + 0.1),
        end
          ? 0.22 + positions.getY(j) * 2.9
          : 0.44 + (positions.getX(j) / (radius * 2 + 0.08)) * 0.3,
      );
    }
  }
  g.addGroup(start, n.count - start, prev);
  return g;
}
function shadowTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  if (!ctx) return undefined;
  const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 31);
  grad.addColorStop(0, "#13140edc");
  grad.addColorStop(0.43, "#14170d87");
  grad.addColorStop(1, "#11110b00");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new CanvasTexture(canvas);
  tex.colorSpace = SRGBColorSpace;
  return tex;
}
const eased = (x: number) => x * x * (3 - 2 * x);
const loft = (p: number, a: number, b: number, height: number) => {
  const t = (p - a) / (b - a);
  return t > 0 && t < 1 ? 4 * t * (1 - t) * height : 0;
};
function landing(flatUp: boolean) {
  return flatUp ? radius + bend + floor : bend + floor;
}

export function createYutThrow(
  root: HTMLDivElement,
  canvas: HTMLCanvasElement,
  fallback: () => void,
): ThrowRenderer {
  const renderer = new WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    powerPreference: "low-power",
  });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.45));
  renderer.setClearColor(new Color(0, 0, 0), 0);
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.19;
  const scene = new Scene();
  const camera = new OrthographicCamera(-1.8, 1.8, 1.3, -1.3, 0.1, 20);
  camera.position.set(0, 4.55, 3.45);
  camera.lookAt(0, 0.15, 0);
  const lit = new DirectionalLight(0xffe3b0, 2.75);
  lit.position.set(-2.7, 4.7, -1.4);
  const bounce = new DirectionalLight(0xcde7d7, 0.5);
  bounce.position.set(2.5, 2.5, 2.2);
  scene.add(
    lit,
    bounce,
    new HemisphereLight(0xfff0d4, 0x356943, 1.25),
    new AmbientLight(0xb6b083, 0.26),
  );
  const geometry = shape();
  const shadowGeo = new PlaneGeometry(0.68, 2.18);
  const grooveGeo = new PlaneGeometry(0.18, 0.018);
  const shadowMap = shadowTexture();
  const groove = new MeshBasicMaterial({
    color: 0x6c4628,
    side: DoubleSide,
    transparent: true,
    opacity: 0.58,
  });
  let dead = false;
  let initialized = false;
  let frame = 0,
    roll: number | undefined,
    start = 0;
  const size = { width: 0, height: 0 };
  const map = new TextureLoader().load(woodUrl, () => {
    if (!dead) draw(performance.now());
  });
  map.colorSpace = SRGBColorSpace;
  map.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 4);
  const backMark = new CircleGeometry(0.065, 24);
  const backInk = new MeshStandardMaterial({
    color: 0x3b2418,
    roughness: 0.95,
    side: DoubleSide,
  });
  const piece = Array.from({ length: 4 }, (_, i) => {
    const object = new Group();
    const warmth = [0xdab989, 0xf0d49e, 0xe4bd84, 0xf3d6b1][i];
    const materials = [
      new MeshStandardMaterial({ map, color: warmth, roughness: 0.81 }),
      new MeshStandardMaterial({
        map,
        color: [0x96724b, 0xa17b53, 0x93702c, 0xad8152][i],
        roughness: 0.72,
      }),
      new MeshStandardMaterial({ map, color: 0xc39e6a, roughness: 0.89 }),
    ];
    object.add(new Mesh(geometry, materials));
    for (const z of [-0.23, 0, 0.23]) {
      const marker = new Mesh(grooveGeo, groove);
      marker.position.set(0, -bend - 0.002, z);
      marker.rotation.x = quart;
      object.add(marker);
    }
    if (i === YUT_MARKED_STICK) {
      const dot = new Mesh(backMark, backInk);
      dot.rotation.x = quart;
      dot.position.set(0, -bend - 0.004, 0.53);
      object.add(dot);
    }
    const material = new MeshBasicMaterial({
      map: shadowMap,
      transparent: true,
      color: shadowMap ? 0xffffff : 0x132015,
      opacity: 0.33,
      depthWrite: false,
    });
    const shadow = new Mesh(shadowGeo, material);
    shadow.rotation.x = -quart;
    scene.add(shadow, object);
    return {
      object,
      shadow,
      material,
      materials,
      from: new Euler(),
      flat: true,
      finalYaw: [-0.21, 0.14, -0.04, 0.14][i],
      x: [-0.98, -0.32, 0.35, 1][i],
      z: [0.02, -0.1, 0.14, -0.04][i],
      delay: [1, 27, 54, 13][i],
      duration: [495, 550, 556, 508][i],
    };
  });
  const normal = new Vector3();
  function orient(t: number, i: number) {
    const p = piece[i],
      direction = i % 2 ? -1 : 1;
    const flatten = p.flat ? Math.PI : 0;
    if (t >= 1) {
      p.object.rotation.set(0, p.finalYaw, flatten, "YXZ");
      p.object.position.set(p.x, landing(p.flat), p.z);
    } else {
      const carry = eased(Math.min(1, t * 1.42));
      // Flights lose energy with each contact instead of bouncing at a fixed interval.
      // Spin about the actual longitudinal axis; the terminal face is imposed by
      // the server, not inferred from a local random physics outcome.
      const bounce =
        loft(t, 0, 0.53, 0.67) +
        loft(t, 0.53, 0.76, 0.24) +
        loft(t, 0.76, 0.9, 0.055);
      const switchPose = eased(Math.min(1, t * 1.12));
      const wraps =
        flatten + direction * Math.PI * 2 * (i === 1 || i === 2 ? 2 : 1);
      const twist = p.from.z + (wraps - p.from.z) * switchPose;
      const support =
        radius * (Math.cos(twist) < 0 ? 1 : Math.abs(Math.sin(twist))) +
        bend +
        floor;
      p.object.rotation.set(
        (1 - switchPose) * 0.25 * direction,
        p.finalYaw + (1 - carry) * direction * 0.92,
        twist,
        "YXZ",
      );
      p.object.position.set(
        p.x - (1 - carry) * 0.41 + Math.sin(Math.PI * t) * direction * 0.15,
        Math.max(support, landing(p.flat)) + bounce,
        p.z + (1 - carry) * 0.48 + Math.sin(Math.PI * t) * 0.12 * direction,
      );
    }
    p.shadow.position.set(
      p.object.position.x + 0.045,
      0.01,
      p.object.position.z + 0.062,
    );
    p.shadow.rotation.z = -p.object.rotation.y;
    const h = p.object.position.y;
    p.material.opacity = Math.max(0.14, 0.64 - h * 0.55);
    p.shadow.scale.set(1 + h * 0.55, 1 + h * 0.23, 1);
  }
  function draw(now: number) {
    if (dead) return;
    const width = root.clientWidth,
      height = root.clientHeight;
    if (!width || !height) return;
    if (size.width !== width || size.height !== height) {
      size.width = width;
      size.height = height;
      const ratio = width / height;
      const extent = Math.max(1.05, 1.61 / ratio);
      camera.top = extent;
      camera.bottom = -extent;
      camera.left = -extent * ratio;
      camera.right = extent * ratio;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height, false);
    }
    let moving = false;
    piece.forEach((p, i) => {
      const t = start
        ? Math.min(1, Math.max(0, (now - start - p.delay) / p.duration))
        : 1;
      moving ||= t < 1;
      orient(t, i);
    });
    renderer.render(scene, camera);
    canvas.dataset.yutPhase = moving ? "throw" : "settled";
    if (!moving) {
      start = 0;
      canvas.dataset.yutFacing = piece
        .map(({ object }) =>
          Number(
            normal.set(0, -1, 0).applyQuaternion(object.quaternion).y > 0.84,
          ),
        )
        .join("");
    } else {
      delete canvas.dataset.yutFacing;
      if (!frame) frame = requestAnimationFrame(tick);
    }
  }
  function tick(now: number) {
    frame = 0;
    draw(now);
  }
  const resize = new ResizeObserver(() => draw(performance.now()));
  resize.observe(root);
  const lost = (event: Event) => {
    event.preventDefault();
    fallback();
  };
  canvas.addEventListener("webglcontextlost", lost);
  return {
    update(input) {
      const now = performance.now();
      if (
        input.roll !== undefined &&
        input.roll !== roll &&
        (initialized || now - input.observedAt < 300)
      ) {
        piece.forEach((p) => p.from.copy(p.object.rotation));
        start = now;
      }
      if (input.roll !== undefined) roll = input.roll;
      initialized = true;
      piece.forEach((p, i) => {
        p.flat = input.sticks[i] !== 0;
      });
      draw(now);
    },
    dispose() {
      dead = true;
      if (frame) cancelAnimationFrame(frame);
      resize.disconnect();
      canvas.removeEventListener("webglcontextlost", lost);
      for (const p of piece) {
        p.material.dispose();
        p.materials.forEach((m) => m.dispose());
      }
      map.dispose();
      shadowMap?.dispose();
      geometry.dispose();
      shadowGeo.dispose();
      grooveGeo.dispose();
      groove.dispose();
      backMark.dispose();
      backInk.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
