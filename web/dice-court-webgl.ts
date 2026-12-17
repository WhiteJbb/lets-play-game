import {
  ACESFilmicToneMapping,
  CanvasTexture,
  DirectionalLight,
  HemisphereLight,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  OrthographicCamera,
  PlaneGeometry,
  Quaternion,
  Scene,
  SRGBColorSpace,
  Vector3,
  WebGLRenderer,
} from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";

export type Frame = {
  values: readonly number[];
  kept: readonly number[];
  roll?: number;
  shift?: number;
  observedAt: number;
};
export type DiceRenderer = {
  paint: (state: Frame) => void;
  dispose: () => void;
};

const ivoryUrl = new URL("./media/stages/prop-dice-ivory.webp", import.meta.url)
  .href;

const smooth = (n: number) => n * n * (3 - 2 * n);
const up = new Vector3(0, 1, 0);
const xAxis = new Vector3(1, 0, 0);
const zAxis = new Vector3(0, 0, 1);
const radius = 0.145;
// The geometry's material group order is +X, -X, +Y, -Y, +Z, -Z.
const sides = [
  { number: 3, normal: xAxis },
  { number: 4, normal: new Vector3(-1, 0, 0) },
  { number: 2, normal: up },
  { number: 5, normal: new Vector3(0, -1, 0) },
  { number: 1, normal: zAxis },
  { number: 6, normal: new Vector3(0, 0, -1) },
];
const marks = [
  [],
  [4],
  [0, 8],
  [0, 4, 8],
  [0, 2, 6, 8],
  [0, 2, 4, 6, 8],
  [0, 2, 3, 5, 6, 8],
];

export function restingPose(number: number, yaw: number) {
  const face = sides.find((f) => f.number === number);
  return new Quaternion()
    .setFromAxisAngle(up, yaw)
    .multiply(new Quaternion().setFromUnitVectors(face?.normal ?? up, up));
}

export function topFace(pose: Quaternion) {
  let strongest = -Infinity,
    number = 0;
  for (const face of sides) {
    const y = face.normal.clone().applyQuaternion(pose).y;
    if (y > strongest) {
      strongest = y;
      number = face.number;
    }
  }
  return number;
}

function textureCanvas(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Texture rendering unavailable");
  return { canvas, context };
}

function diceAsset(refresh: () => void) {
  const tile = 176,
    bleed = 4;
  const width = tile * 3,
    height = tile * 2;
  const tint = textureCanvas(width, height),
    relief = textureCanvas(width, height);
  function buildMap(surface?: HTMLImageElement) {
    // One continuous finish across all six faces. Only the drilled wells have color variation.
    tint.context.fillStyle = "#ede0c4";
    tint.context.fillRect(0, 0, width, height);
    if (surface) {
      // One subtle finish over the whole map, not six separately textured squares.
      tint.context.globalAlpha = 0.31;
      tint.context.drawImage(surface, 0, 0, width, height);
      tint.context.globalAlpha = 1;
    }
    relief.context.fillStyle = "#a8a8a8";
    relief.context.fillRect(0, 0, width, height);

    for (const [face, { number }] of sides.entries()) {
      for (const mark of marks[number]) {
        const cx = (face % 3) * tile + tile * (0.5 + ((mark % 3) - 1) * 0.245);
        const cy =
          Math.floor(face / 3) * tile +
          tile * (0.5 + (Math.floor(mark / 3) - 1) * 0.245);
        const r = tile * (number === 1 ? 0.094 : 0.083);
        const well = tint.context.createRadialGradient(
          cx + 1,
          cy + 1,
          0,
          cx,
          cy,
          r,
        );
        well.addColorStop(0, "#24211c");
        well.addColorStop(0.66, "#2d2820");
        well.addColorStop(0.85, "#6e5c43");
        well.addColorStop(0.96, "#baaa8c");
        well.addColorStop(1, surface ? "rgba(237,224,196,0)" : "#ede0c4");
        tint.context.fillStyle = well;
        tint.context.fillRect(cx - r, cy - r, r * 2, r * 2);
        const pit = relief.context.createRadialGradient(cx, cy, 0, cx, cy, r);
        pit.addColorStop(0, "#2a2a2a");
        pit.addColorStop(0.63, "#3c3c3c");
        pit.addColorStop(0.9, "#919191");
        pit.addColorStop(1, "#a8a8a8");
        relief.context.fillStyle = pit;
        relief.context.fillRect(cx - r, cy - r, r * 2, r * 2);
      }
    }
  }
  buildMap();

  const geometry = new RoundedBoxGeometry(1, 1, 1, 5, radius);
  const uv = geometry.getAttribute("uv");
  for (const group of geometry.groups) {
    const face = group.materialIndex ?? 0;
    const col = (face % 3) * tile,
      row = Math.floor(face / 3) * tile;
    for (let i = group.start; i < group.start + group.count; i++) {
      uv.setXY(
        i,
        (col + bleed + uv.getX(i) * (tile - 2 * bleed)) / width,
        1 - (row + bleed + (1 - uv.getY(i)) * (tile - 2 * bleed)) / height,
      );
    }
  }
  geometry.clearGroups();
  const map = new CanvasTexture(tint.canvas);
  map.colorSpace = SRGBColorSpace;
  const bumpMap = new CanvasTexture(relief.canvas);
  const material = new MeshStandardMaterial({
    map,
    bumpMap,
    bumpScale: 0.035,
    roughness: 0.54,
    metalness: 0,
  });
  const photo = new Image();
  photo.decoding = "async";
  photo.onload = () => {
    buildMap(photo);
    map.needsUpdate = true;
    refresh();
  };
  photo.src = ivoryUrl;
  return {
    geometry,
    material,
    map,
    bumpMap,
    releasePhoto: () => {
      photo.onload = null;
    },
  };
}

function contactTexture() {
  const { context, canvas } = textureCanvas(64, 64);
  const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, "rgba(3,9,6,.94)");
  gradient.addColorStop(0.25, "rgba(3,9,6,.85)");
  gradient.addColorStop(0.52, "rgba(3,9,6,.50)");
  gradient.addColorStop(0.79, "rgba(3,9,6,.16)");
  gradient.addColorStop(1, "rgba(3,9,6,0)");
  context.fillStyle = gradient;
  context.fillRect(0, 0, 64, 64);
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  return map;
}

export function createDiceRenderer(
  root: HTMLElement,
  canvas: HTMLCanvasElement,
  onFailure: () => void,
): DiceRenderer {
  const context = canvas.getContext("webgl2", {
    alpha: true,
    antialias: true,
    powerPreference: "low-power",
    failIfMajorPerformanceCaveat: true,
  });
  if (!context) throw new Error("WebGL 2 unavailable");

  const renderer = new WebGLRenderer({
    canvas,
    context,
    alpha: true,
    antialias: true,
  });
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.0;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.65));

  const scene = new Scene();
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.05, 50);
  camera.position.set(0, 8.2, 5.0);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
  const ray = camera.getWorldDirection(new Vector3());
  const ambient = new HemisphereLight(0xfff2df, 0x89969a, 1.7);
  const key = new DirectionalLight(0xffeeda, 2.3);
  const fill = new DirectionalLight(0xc7dbe7, 0.52);
  key.position.set(-3.7, 7.1, 4.8);
  fill.position.set(4, 2.5, -2.8);
  scene.add(ambient, key, fill);
  const asset = diceAsset(layout),
    contact = contactTexture();
  const shadowPlane = new PlaneGeometry(1, 1);
  let frame: Frame = { values: [], kept: [], observedAt: 0 },
    lastRoll: number | undefined,
    lastShift: number | undefined,
    raf = 0,
    closed = false,
    width = 0,
    height = 0;
  const saved = new Set<number>();
  const orientation = new Matrix4(),
    spinX = new Quaternion(),
    spinZ = new Quaternion();
  const axes = [-0.19, 0.36, -0.4, 0.59, -0.15];
  const dice = Array.from({ length: 5 }, (_, i) => {
    const mesh = new Mesh(asset.geometry, asset.material);
    const shadow = new Mesh(
      shadowPlane,
      new MeshBasicMaterial({
        map: contact,
        transparent: true,
        depthWrite: false,
        opacity: 0.68,
      }),
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.renderOrder = -1;
    mesh.visible = shadow.visible = false;
    scene.add(shadow, mesh);
    return {
      index: i,
      mesh,
      shadow,
      point: new Vector3(),
      parking: new Vector3(),
      bay: undefined as HTMLElement | undefined,
      control: undefined as HTMLElement | undefined,
      slideOrigin: 0,
      sliding: 0,
      unit: 1,
      pose: new Quaternion(),
      started: 0,
      spins: 0,
      duration: 440 + i * 22,
    };
  });

  // Prepare both materials when the tray enters view, not in the first roll's frame.
  // Visibility is restored synchronously, so this never displays a placeholder die.
  dice[0].mesh.visible = dice[0].shadow.visible = true;
  if (context.getExtension("KHR_parallel_shader_compile"))
    void renderer.compileAsync(scene, camera).catch(() => {});
  else renderer.compile(scene, camera);
  dice[0].mesh.visible = dice[0].shadow.visible = false;

  function observe() {
    const a = canvas.getBoundingClientRect();
    const slots = [...root.querySelectorAll<HTMLElement>("[data-die-slot]")];
    const cell = slots[0]?.getBoundingClientRect().width;
    if (!cell || !a.width || !a.height) return false;
    const pxPerUnit = Math.max(12, cell * 0.77);
    if (width !== a.width || height !== a.height) {
      width = a.width;
      height = a.height;
      renderer.setSize(width, height, false);
    }
    camera.left = -a.width / (2 * pxPerUnit);
    camera.right = -camera.left;
    camera.top = a.height / (2 * pxPerUnit);
    camera.bottom = -camera.top;
    camera.updateProjectionMatrix();
    const project = (d: DOMRect, point: Vector3) => {
      const x = (d.left + d.width / 2 - a.left) / a.width;
      const y = (d.top + d.height * 0.45 - a.top) / a.height;
      point.set(x * 2 - 1, 1 - y * 2, 0).unproject(camera);
      point.addScaledVector(ray, (0.5 - point.y) / ray.y);
    };
    for (const item of dice) {
      const d = slots[item.index]?.getBoundingClientRect();
      if (!d) continue;
      const rollHome = root
        .querySelector(
          '[data-die-home="roll"][data-die-index="' + item.index + '"]',
        )
        ?.getBoundingClientRect();
      const keepHome = root
        .querySelector(
          '[data-die-home="keep"][data-die-index="' + item.index + '"]',
        )
        ?.getBoundingClientRect();
      item.bay =
        root.querySelector<HTMLElement>('[data-bay="' + item.index + '"]') ??
        undefined;
      item.control =
        slots[item.index]?.closest<HTMLElement>(".yachtDieControl") ??
        undefined;
      item.unit = Math.min(1.28, d.width / cell);
      project(rollHome ?? d, item.point);
      if (keepHome) project(keepHome, item.parking);
    }
    return true;
  }

  function draw(now: number) {
    if (closed || document.visibilityState === "hidden" || !width || !height)
      return;
    raf = 0;
    let moving = false;
    const top: number[] = [];
    const spinning: number[] = [];
    const sliding: number[] = [];
    const soloThrow =
      frame.values.filter((n, i) => n > 0 && !saved.has(i)).length === 1;
    for (const d of dice) {
      const value = frame.values[d.index] ?? 0;
      d.mesh.visible = d.shadow.visible = value > 0;
      if (!value) {
        d.bay?.removeAttribute("data-arrived");
        if (d.control?.hasAttribute("data-visual-location"))
          d.control.removeAttribute("data-visual-location");
        top.push(0);
        continue;
      }
      const t = d.started
        ? Math.min(1, Math.max(0, (now - d.started) / d.duration))
        : 1;
      const rolling = t < 1;
      if (rolling) spinning.push(d.index);
      const transfer = d.sliding
        ? Math.min(1, Math.max(0, (now - d.sliding) / 240))
        : 1;
      const movingBay = transfer < 1;
      const parked = !!d.bay && saved.has(d.index);
      const parkSide = Number(parked);
      const blend = movingBay
        ? d.slideOrigin + (parkSide - d.slideOrigin) * smooth(transfer)
        : parkSide;
      const location = movingBay ? "travel" : parked ? "keep" : "roll";
      if (d.bay?.hasAttribute("data-arrived") !== (parked && !movingBay)) {
        d.bay?.toggleAttribute("data-arrived", parked && !movingBay);
      }
      if (d.control && d.control.dataset.visualLocation !== location)
        d.control.dataset.visualLocation = location;
      if (movingBay) sliding.push(d.index);
      moving ||= rolling || movingBay;
      const wind = (1 - smooth(t)) * Math.PI * 2;
      // Overdamped hops have short, progressively smaller contact bursts.
      // The same resting pose remains authoritative, regardless of animation timing.
      const flight =
        t < 0.47 ? t / 0.47 : t < 0.73 ? (t - 0.47) / 0.26 : (t - 0.73) / 0.27;
      const hop = rolling
        ? 4 *
          flight *
          (1 - flight) *
          (t < 0.47 ? 0.79 : t < 0.73 ? 0.24 : 0.061)
        : movingBay
          ? Math.sin(Math.PI * transfer) * 0.37
          : 0;
      d.mesh.quaternion.copy(d.pose);
      if (rolling) {
        d.mesh.quaternion.premultiply(
          spinZ.setFromAxisAngle(zAxis, wind * d.spins * 0.68),
        );
        d.mesh.quaternion.premultiply(
          spinX.setFromAxisAngle(
            xAxis,
            wind * (1.08 + d.index * 0.015 + (soloThrow && d.bay ? 0.31 : 0)),
          ),
        );
      } else if (movingBay) {
        d.mesh.quaternion.premultiply(
          spinX.setFromAxisAngle(
            xAxis,
            Math.sin(Math.PI * transfer) * (parked ? 0.23 : -0.23),
          ),
        );
      }
      const m = orientation.makeRotationFromQuaternion(
        d.mesh.quaternion,
      ).elements;
      // A rounded cube is a small box plus a radius sphere: this is its floor-contact height.
      const support =
        radius +
        (0.5 - radius) * (Math.abs(m[1]) + Math.abs(m[5]) + Math.abs(m[9]));
      const drift = rolling
        ? Math.sin(Math.PI * t) * d.spins * 0.16 + (1 - t) * 0.12
        : 0;
      // A lone die can travel across the felt; a group keeps its individual tracks.
      const throwOrigin =
        Math.abs(d.point.x) > 0.2
          ? -d.point.x * 0.21
          : d.spins * camera.right * 0.38;
      // The loose dice move in distinct lanes. A single die takes the space
      // opened by its parked neighbours and crosses the felt on a wider arc.
      const sweep =
        rolling && soloThrow && d.bay
          ? (throwOrigin - d.point.x) * (1 - smooth(t))
          : rolling && d.bay
            ? Math.sin(t * Math.PI) * d.spins * 0.13
            : 0;
      const skid =
        rolling && d.bay
          ? -0.69 * (1 - smooth(t)) +
            Math.sin(t * Math.PI) * (soloThrow ? 0.57 : 0.32)
          : -0.2 * (1 - t);
      d.mesh.scale.setScalar(d.unit);
      d.mesh.position.set(
        d.point.x + (d.parking.x - d.point.x) * blend + drift + sweep,
        (support + hop) * d.unit,
        d.point.z + (d.parking.z - d.point.z) * blend + skid,
      );
      d.shadow.position.set(
        d.mesh.position.x + 0.06,
        0.012,
        d.mesh.position.z + 0.08,
      );
      d.shadow.scale.set(
        d.unit * (1.63 + hop * 0.67),
        d.unit * (1.42 + hop * 0.5),
        1,
      );
      d.shadow.material.opacity = (saved.has(d.index) ? 0.75 : 0.7) - 0.3 * hop;
      top.push(topFace(d.mesh.quaternion));
    }
    renderer.render(scene, camera);
    canvas.dataset.topFaces = top.join(",");
    canvas.dataset.spinning = spinning.join(",");
    canvas.dataset.sliding = sliding.join(",");
    canvas.dataset.parked = [...saved].join(",");
    if (moving) raf = requestAnimationFrame(draw);
  }
  function layout() {
    if (closed || !observe()) return;
    cancelAnimationFrame(raf);
    draw(performance.now());
  }
  const observer =
    typeof ResizeObserver === "function"
      ? new ResizeObserver(layout)
      : undefined;
  observer?.observe(root);
  window.addEventListener("resize", layout);
  document.addEventListener("visibilitychange", layout);
  const lost = (event: Event) => {
    event.preventDefault();
    onFailure();
  };
  canvas.addEventListener("webglcontextlost", lost);

  return {
    paint(next) {
      if (closed) return;
      const now = performance.now();
      const changed = next.roll !== undefined && next.roll !== lastRoll;
      const liveRoll = changed && now - next.observedAt < 360;
      const liveShift =
        next.shift !== undefined &&
        next.shift !== lastShift &&
        now - next.observedAt < 220;
      saved.clear();
      for (const i of next.kept) saved.add(i);
      for (const item of dice) {
        const value = next.values[item.index];
        const dieChanged = value !== frame.values[item.index];
        const wasKept = frame.kept.includes(item.index);
        const nowKept = saved.has(item.index);
        if (!value) {
          item.started = 0;
          item.sliding = 0;
          continue;
        }
        if (wasKept !== nowKept) {
          if (liveShift && frame.values[item.index] && item.bay) {
            const progress = item.sliding
              ? Math.min(1, Math.max(0, (now - item.sliding) / 240))
              : 1;
            // Rapid unkeep resumes from the visible position, not the far bay.
            item.slideOrigin =
              item.slideOrigin +
              (Number(wasKept) - item.slideOrigin) * smooth(progress);
            item.sliding = now;
          } else {
            item.sliding = 0;
          }
        }
        if (liveRoll && !nowKept) item.sliding = 0;
        if (
          dieChanged ||
          !frame.values.length ||
          (liveRoll && !saved.has(item.index))
        ) {
          const seed = ((((next.roll ?? 0) + item.index * 11) % 7) - 3) * 0.039;
          item.pose.copy(restingPose(value, axes[item.index] + seed));
        }
        if (next.kept.includes(item.index) || (!liveRoll && dieChanged))
          item.started = 0;
        else if (liveRoll) {
          item.spins = item.index % 2 ? -1 : 1;
          item.started = now + item.index * 14;
        }
      }
      frame = next;
      lastRoll = next.roll;
      lastShift = next.shift;
      layout();
    },
    dispose() {
      if (closed) return;
      closed = true;
      cancelAnimationFrame(raf);
      observer?.disconnect();
      window.removeEventListener("resize", layout);
      document.removeEventListener("visibilitychange", layout);
      canvas.removeEventListener("webglcontextlost", lost);
      for (const { shadow } of dice) shadow.material.dispose();
      contact.dispose();
      shadowPlane.dispose();
      asset.releasePhoto();
      asset.geometry.dispose();
      asset.material.dispose();
      asset.map.dispose();
      asset.bumpMap.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
