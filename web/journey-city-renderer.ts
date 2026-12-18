import {
  AmbientLight,
  BoxGeometry,
  CylinderGeometry,
  CircleGeometry,
  Color,
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  OrthographicCamera,
  Raycaster,
  RingGeometry,
  DoubleSide,
  Scene,
  Vector2,
  Vector3,
  WebGLRenderer,
  PCFShadowMap,
  SRGBColorSpace,
  ACESFilmicToneMapping,
} from "three";
import {
  JOURNEY_CELLS,
  JOURNEY_FORKS,
  JOURNEY_START,
  type JourneyCityView,
  type JourneyLane,
  type JourneyCityPlayer,
  type JourneyPassenger,
  type JourneyMovement,
} from "../shared/journey-city.ts";
import {
  CITY_DISTRICTS,
  JOURNEY_SEAT_COLORS,
  journeyCityGround,
  type CityPoint,
} from "../shared/journey-city-spatial.ts";
import {
  buildJourneyCar,
  disposeJourneyCar,
  type CarModel,
} from "./journey-city-cars.ts";
import { createCityWorld } from "./journey-city-world.ts";
import { JOURNEY_SIGN_CELLS } from "./journey-tile-signs.ts";
import {
  JOURNEY_BOARD_MS,
  journeyRenderTime,
  journeyTravelBeats,
  type JourneyPresentation,
} from "./journey-presentation.ts";

type Cue = JourneyMovement["cues"][number];
type Jump = {
  from: CityPoint;
  to: CityPoint;
  start: number;
  end: number;
  kind: "drive";
  step: number;
  node: string;
};
type Tile = {
  kind: "tile";
  node: string;
  at: CityPoint;
  start: number;
  end: number;
  step: number;
};
type Arrive = {
  cue: Cue;
  start: number;
  end: number;
  kind: "arrive";
  started?: boolean;
};
type Span = Jump | Tile | Arrive;
type Track = {
  clips: Span[];
  origin: string;
  motionId?: number;
  seenAt?: number;
  elapsed: number;
  arrivals: number[];
  segment: number;
  roster: JourneyPassenger[];
};
type Entry = {
  car: CarModel;
  data: JourneyCityPlayer;
  roster: string;
  capacity: number;
  shadow: Mesh;
  pose?: CityPoint;
};
type Badge = { amount: number; point: CityPoint; until: number };
type CameraPlan = { x: number; z: number; height: number };
export type ProjectedPoint = {
  key: string;
  x: number;
  y: number;
  visible: boolean;
  opacity?: number;
};
export type JourneyRendererState = {
  view: JourneyCityView;
  viewerSeat: number;
  activeSeat: number;
  camera: "turn" | "overview";
  focusSeat?: number;
  focusNode?: string;
  highlight?: JourneyLane;
  routeChoice: boolean;
  silent: boolean;
  reduced: boolean;
  presentation?: JourneyPresentation;
  quick: boolean;
};
export type JourneyRenderer = {
  show(state: JourneyRendererState): void;
  at(clientX: number, clientY: number): { branch?: JourneyLane; seat?: number };
  portrait(seat: number): Promise<string | undefined>;
  dispose(): void;
};


const badgeTime = 900,
  cameraLift = 26,
  cameraDistance = 31,
  ease = (t: number) => t * t * (3 - 2 * t);
const cap = (n: number, small = 0, big = 1) =>
  Math.max(small, Math.min(big, n));
const point = (id: string) =>
  JOURNEY_CELLS[id]?.position ?? JOURNEY_CELLS[JOURNEY_START].position;
const key = (passengers: readonly JourneyPassenger[]) =>
  passengers.map((p) => p.id).join("\u001f");
const forward = (a: CityPoint, b: CityPoint) =>
  -Math.atan2(b.z - a.z, b.x - a.x);

export function makeJourneyRenderer(
  canvas: HTMLCanvasElement,
  publish: (rows: ProjectedPoint[], badge?: number) => void,
  failure: () => void,
  onMotionComplete: (id: number) => void,
  onEffectsBusy: (busy: boolean) => void = () => {},
): JourneyRenderer {
  const context = canvas.getContext("webgl2", {
    alpha: false,
    antialias: true,
    powerPreference: "low-power",
    failIfMajorPerformanceCaveat: true,
  });
  if (!context) throw Error("WebGL2 unavailable for Journey");
  const renderer = new WebGLRenderer({ canvas, context, antialias: true });
  const small = window.innerWidth < 760;
  const gl = renderer.getContext();
  // Software accelerators cannot amortize full shadow targets across two windows.
  // Detect locally to lower only render quality; never expose the GPU string.
  const rendererInfo = gl.getExtension("WEBGL_debug_renderer_info");
  const software =
    !!rendererInfo &&
    /swiftshader|llvmpipe|software rasterizer/i.test(
      String(gl.getParameter(rendererInfo.UNMASKED_RENDERER_WEBGL)),
    );
  const low =
    software ||
    small ||
    ((navigator as Navigator & { deviceMemory?: number }).deviceMemory ?? 8) <=
      4 ||
    navigator.hardwareConcurrency < 4;
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.18;
  // Software WebGL already has independent contact geometry. Avoid a costly
  // shadow render pass there so the actual per-tile stops are still visible.
  renderer.shadowMap.enabled = !software;
  renderer.shadowMap.type = PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  const scene = new Scene();
  scene.background = new Color("#21382e");
  const camera = new OrthographicCamera(-18, 18, 9, -9, 0.1, 155);
  const sun = new DirectionalLight("#fff0ce", 2.18);
  sun.position.set(-31, 35, 16);
  sun.target.position.set(-5, 0, 1);
  sun.castShadow = !software;
  const shadowSize = software ? 768 : low ? 1024 : 2048;
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  sun.shadow.camera.left = -44;
  sun.shadow.camera.right = 44;
  sun.shadow.camera.top = 36;
  sun.shadow.camera.bottom = -36;
  sun.shadow.camera.near = 1;
  sun.shadow.camera.far = 113;
  sun.shadow.normalBias = 0.069;
  sun.shadow.bias = -0.00039;
  scene.add(
    sun,
    sun.target,
    new HemisphereLight("#f2dec0", "#778a7f", 1.68),
    new AmbientLight("#a68474", 0.15),
  );
  const world = createCityWorld();
  scene.add(world.object);
  // The board only changes paint/alpha, not transforms. Do not traverse its
  // entire miniature city recalculating stationary matrices for each car frame.
  world.object.updateMatrixWorld(true);
  world.object.matrixWorldAutoUpdate = false;
  const cars = new Group();
  scene.add(cars);
  const tablePlane = new Mesh(
    new CircleGeometry(115, 32),
    new MeshStandardMaterial({ color: "#29462f", roughness: 1 }),
  );
  tablePlane.position.y = -1.02;
  tablePlane.rotation.x = -Math.PI / 2;
  tablePlane.receiveShadow = true;
  scene.add(tablePlane);
  // The public workshop becomes a physical owner-colored place on the same graph.
  const shop = new Group();
  shop.visible = false;
  const stand = new Mesh(
    new CylinderGeometry(0.14, 0.19, 0.055, 12),
    new MeshStandardMaterial({ color: "#886b43", roughness: 0.9 }),
  );
  stand.position.y = 0.06;
  shop.add(stand);
  const post = new Mesh(
    new CylinderGeometry(0.024, 0.036, 0.77, 8),
    new MeshStandardMaterial({ color: "#744b2e", roughness: 0.8 }),
  );
  post.position.y = 0.43;
  shop.add(post);
  const enamel = new MeshStandardMaterial({
    color: "#8e6851",
    roughness: 0.64,
  });
  const plaque = new Mesh(new BoxGeometry(0.46, 0.27, 0.105), enamel);
  plaque.position.set(0.14, 0.68, 0.01);
  plaque.rotation.y = -0.16;
  shop.add(plaque);
  scene.add(shop);
  const shadeGeo = new CircleGeometry(1, 18);
  const shadeMat = new MeshBasicMaterial({
    color: "#1b1c15",
    transparent: true,
    opacity: 0.23,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const shadeRimMat = new MeshBasicMaterial({
    color: "#262b1c",
    transparent: true,
    opacity: 0.14,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -1,
  });
  const padGeo = new CircleGeometry(1, 26);
  const padMat = new MeshStandardMaterial({
    color: "#c1aa82",
    roughness: 0.95,
  });
  const pads = new Map<string, Mesh>();
  const stepRing = new Mesh(
    new RingGeometry(0.43, 0.56, 32),
    new MeshBasicMaterial({
      color: "#fff0aa",
      side: DoubleSide,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
    }),
  );
  stepRing.rotation.x = -Math.PI / 2;
  stepRing.visible = false;
  scene.add(stepRing);
  const targets = [...world.routeTargets.values()];
  const ray = new Raycaster(),
    pointer = new Vector2(),
    tmp = new Vector3();
  const entries = new Map<number, Entry>(),
    tracks = new Map<number, Track>(),
    processed = new Set<string>(),
    lifted = new Map<string, number>();
  let width = 0,
    height = 0,
    phase: JourneyRendererState | undefined,
    until = 0,
    raf = 0,
    finished = false;
  let oldMovement: number | undefined;
  let fromPan: CameraPlan = { x: 0, z: 0, height: 31 },
    pan = fromPan,
    desired = fromPan,
    atPan = 0,
    signature = "",
    launched = false;
  let seenSize = "";
  let viewBadge: Badge | undefined;
  const slow = () =>
    document.hidden || phase?.silent || phase?.reduced || phase?.quick;
  const segment = () => {
    const cur =
      phase?.view.pending?.actor === phase?.activeSeat
        ? phase?.view.pending?.cell
        : (phase?.view.players.find((p) => p.seat === phase?.activeSeat)
            ?.position ?? JOURNEY_START);
    return (
      JOURNEY_FORKS.find((f) => f.at === cur)?.segment ??
      Math.max(1, JOURNEY_CELLS[cur ?? JOURNEY_START]?.segment ?? 1)
    );
  };
  function frame() {
    if (!finished && !raf && width > 0 && height > 0)
      raf = requestAnimationFrame(draw);
  }
  const copy = (p: CityPoint): CityPoint => ({ x: p.x, y: p.y, z: p.z });
  function pad(on: string, n: number) {
    let node = pads.get(on);
    if (!node) {
      node = new Mesh(padGeo, padMat);
      node.rotation.x = -Math.PI / 2;
      node.receiveShadow = true;
      pads.set(on, node);
      scene.add(node);
    }
    const p = point(on);
    node.position.set(p.x, p.y + 0.02, p.z + 0.48);
    node.scale.set(n > 4 ? 2.05 : 1.49, n > 4 ? 1.36 : 1.07, 1);
    node.visible = true;
  }
  function place(entry: Entry, p: CityPoint, yaw?: number) {
    entry.pose = p;
    entry.car.object.position.set(p.x, p.y + 0.205, p.z);
    if (yaw !== undefined) entry.car.object.rotation.y = yaw;
    entry.shadow.position.set(p.x, p.y + 0.192, p.z);
  }
  function ensure(
    person: JourneyCityPlayer,
    passengers: JourneyPassenger[],
    capOverride?: 4 | 6,
  ) {
    const capSeats = capOverride ?? person.carSeats ?? 4;
    const roster = key(passengers);
    let current = entries.get(person.seat);
    if (current && current.capacity === capSeats && current.roster === roster) {
      current.data = person;
      return current;
    }
    const car = buildJourneyCar(person.seat, capSeats, passengers);
    const shadow = current?.shadow ?? new Mesh(shadeGeo, shadeMat);
    if (!current) {
      shadow.rotation.x = -Math.PI / 2;
      shadow.scale.set(0.66, 0.36, 1);
      const penumbra = new Mesh(shadeGeo, shadeRimMat);
      penumbra.scale.set(1.3, 1.32, 1);
      penumbra.position.z = -0.005;
      shadow.add(penumbra);
      scene.add(shadow);
    }
    if (current) {
      car.object.position.copy(current.car.object.position);
      car.object.rotation.copy(current.car.object.rotation);
      disposeJourneyCar(current.car);
    }
    cars.add(car.object);
    current = {
      car,
      data: person,
      roster,
      capacity: capSeats,
      shadow,
      pose: current?.pose,
    };
    entries.set(person.seat, current);
    return current;
  }
  const motionSeat = () => {
    if (phase && tracks.has(phase.viewerSeat)) return phase.viewerSeat;
    const recent = phase?.view.movement?.actor;
    return recent !== undefined && tracks.has(recent) ? recent : undefined;
  };
  const framingSegment = () => {
    const seat = motionSeat();
    return (
      (seat === undefined ? undefined : tracks.get(seat)?.segment) ?? segment()
    );
  };
  function cameraPlan(s: JourneyRendererState) {
    const aspect = width / Math.max(1, height);
    if (s.camera === "overview")
      return { x: 0.4, z: 0.3, height: Math.max(38.6, 87 / aspect) };
    if (s.focusNode && JOURNEY_CELLS[s.focusNode]) {
      const p = point(s.focusNode);
      return { x: p.x, z: p.z - 0.1, height: Math.max(7.6, 12.2 / aspect) };
    }
    if (s.focusSeat !== undefined) {
      const player = s.view.players.find((p) => p.seat === s.focusSeat);
      if (player) {
        const p = point(tracks.get(s.focusSeat)?.origin ?? player.position);
        return { x: p.x, z: p.z - 0.33, height: Math.max(7.8, 13.6 / aspect) };
      }
    }
    const active = s.view.players.find((p) => p.seat === s.activeSeat);
    const fork = JOURNEY_FORKS[framingSegment() - 1] ?? JOURNEY_FORKS[0];
    const route = [
      fork.at,
      ...fork.A.cells,
      ...fork.B.cells,
      ...fork.common,
    ].map(point);
    const xs = route.map((p) => p.x),
      zs = route.map((p) => p.z);
    const x0 = Math.min(...xs),
      x1 = Math.max(...xs),
      z0 = Math.min(...zs),
      z1 = Math.max(...zs);
    if (fork.segment === 1)
      return { x: -24.5, z: 10.65, height: Math.max(17.2, 33.9 / aspect) };
    const routeX = active ? point(active.position).x : (x0 + x1) * 0.5;
    return {
      x: (x0 + x1) * 0.5 * 0.91 + routeX * 0.09,
      z: (z0 + z1) * 0.5 - 0.35,
      height: Math.max(14.0, (z1 - z0) * 0.76 + 5.9, (x1 - x0 + 8) / aspect),
    };
  }
  function syncPan(now: number, force = false) {
    if (!phase) return;
    const active = phase.view.players.find((p) => p.seat === phase?.activeSeat);
    // An explicitly followed car can move within the same district without
    // changing active seat or camera mode. A pinned place must remain fixed.
    const followedNode =
      phase.camera === "turn" &&
      phase.focusNode === undefined &&
      phase.focusSeat !== undefined
        ? (tracks.get(phase.focusSeat)?.origin ??
          phase.view.players.find((p) => p.seat === phase?.focusSeat)?.position)
        : undefined;
    const mark = [
      phase.camera,
      phase.focusNode,
      phase.focusSeat,
      followedNode,
      active?.seat,
      framingSegment(),
      seenSize,
      phase.reduced,
      phase.quick,
    ].join(":");
    if (!force && mark === signature) return;
    signature = mark;
    desired = cameraPlan(phase);
    if (!launched) {
      pan = slow()
        ? desired
        : { x: 0, z: 0, height: Math.max(40, 87 / (width / height)) };
      launched = true;
    }
    fromPan = pan;
    atPan = slow() ? now - 650 : now;
  }
  function look(now: number) {
    const ratio = ease(cap((now - atPan) / 590));
    pan = {
      x: fromPan.x + (desired.x - fromPan.x) * ratio,
      z: fromPan.z + (desired.z - fromPan.z) * ratio,
      height: fromPan.height + (desired.height - fromPan.height) * ratio,
    };
    let x = pan.x,
      z = pan.z,
      zoom = 1;
    if (
      phase?.camera === "turn" &&
      phase?.focusNode === undefined &&
      phase?.focusSeat === undefined &&
      !slow()
    ) {
      const playing = motionSeat() ?? -1;
      const track = tracks.get(playing),
        current = entries.get(playing)?.car.object.position;
      if (track && current) {
        x += cap((current.x - x) * 0.14, -2.3, 2.3);
        z += cap((current.z - z) * 0.13, -1.7, 1.7);
        const hop = track.clips.find(
          (c) =>
            c.kind === "arrive" &&
            c.cue.kind === "board" &&
            track.elapsed >= c.start &&
            track.elapsed < c.end,
        );
        if (hop) {
          const emphasis = Math.sin(
            Math.PI * cap((track.elapsed - hop.start) / (hop.end - hop.start)),
          );
          x += (current.x - x) * 0.16 * emphasis;
          z += (current.z - z) * 0.16 * emphasis;
          zoom = 1 - 0.105 * emphasis;
        }
      }
    }
    camera.left = (-pan.height * zoom * (width / height)) / 2;
    camera.right = -camera.left;
    camera.top = (pan.height * zoom) / 2;
    camera.bottom = -camera.top;
    camera.position.set(x + 4.85, cameraLift, z + cameraDistance);
    camera.lookAt(x, 0, z);
    camera.updateMatrixWorld();
    camera.updateProjectionMatrix();
    return ratio < 1;
  }
  function parkingFrames() {
    const parked = new Map<string, Entry[]>();
    for (const current of entries.values()) {
      if (tracks.has(current.data.seat)) continue;
      const spot = current.data.position;
      const row = parked.get(spot) ?? [];
      row.push(current);
      parked.set(spot, row);
    }
    for (const node of pads.values()) node.visible = false;
    for (const [spot, row] of parked) {
      const p = point(spot),
        cell = JOURNEY_CELLS[spot],
        dest = cell?.next[0];
      if (row.length > 1) pad(spot, row.length);
      const count = row.length;
      const yaw = dest ? forward(p, point(dest)) : Math.PI * 0.96;
      for (let i = 0; i < count; i++) {
        const off =
          count > 1
            ? {
                x: ((i % 3) - (Math.min(count, 3) - 1) * 0.5) * 1.21,
                z: Math.floor(i / 3) * 1.07 + (count > 3 ? -0.11 : 0.48),
              }
            : { x: 0, z: 0 };
        place(row[i], { x: p.x + off.x, z: p.z + off.z, y: p.y }, yaw);
      }
    }
  }
  function append(track: Track, cues: Cue[], start: number) {
    for (const c of cues) {
      if (c.kind === "board" && c.passenger) {
        track.clips.push({
          cue: c,
          start,
          end: start + JOURNEY_BOARD_MS,
          kind: "arrive",
        });
        start += JOURNEY_BOARD_MS;
      } else {
        track.clips.push({ cue: c, start, end: start + 1, kind: "arrive" });
        start++;
      }
      processed.add(c.id);
    }
    return start;
  }
  function acceptMovement(
    m: JourneyMovement,
    person: JourneyCityPlayer,
    initial: boolean,
  ) {
    const plan =
      phase?.presentation?.id === m.id ? phase.presentation : undefined;
    const prior = tracks.get(person.seat);
    const cues = m.cues.filter((c) => !processed.has(c.id));
    const fresh = m.id !== oldMovement;
    if (oldMovement !== undefined && m.id < oldMovement) return;
    if (slow() || (initial && !plan)) {
      tracks.clear();
      lifted.clear();
      if (fresh) processed.clear();
      m.cues.forEach((cue) => processed.add(cue.id));
      oldMovement = m.id;
      viewBadge = undefined;
      return;
    }
    if (!fresh) {
      // A local skip can end the UI gate without a new authoritative snapshot.
      // Release its old road too, otherwise this car remains held forever.
      if (prior?.motionId === m.id && !plan) {
        tracks.delete(person.seat);
        m.cues.forEach(c => processed.add(c.id));
        return;
      }
      if (!cues.length) return;
      // A confirmed choice can board passengers after this same move parked.
      const t = prior ?? {
        clips: [],
        origin: person.position,
        elapsed: 0,
        arrivals: [],
        segment: JOURNEY_CELLS[person.position]?.segment || 1,
        roster: person.passengers.filter(
          (p) => !cues.some((c) => c.passenger?.id === p.id),
        ),
      };
      tracks.set(person.seat, t);
      onEffectsBusy(true);
      append(t, cues, Math.max(t.elapsed, t.clips.at(-1)?.end ?? 0));
      return;
    }

    // Position in the payload is already the final tile. Install the origin
    // synchronously on the first fresh snapshot, even if the UI's matching
    // wheel phase has not reached this effect yet. A later same-ID gate opens
    // this track; it never has to rewind a car already parked at the target.
    oldMovement = m.id;
    tracks.clear();
    lifted.clear();
    processed.clear();
    viewBadge = undefined;
    const boarding = new Set(
      m.cues.flatMap((c) => (c.passenger ? [c.passenger.id] : [])),
    );
    const track: Track = {
      clips: [],
      origin: m.from,
      motionId: m.id,
      elapsed: 0,
      arrivals: [],
      segment:
        JOURNEY_CELLS[m.path[0]]?.segment ||
        JOURNEY_CELLS[m.from]?.segment ||
        1,
      roster: person.passengers.filter((p) => !boarding.has(p.id)),
    };
    const parked = entries.get(person.seat);
    const parkedPose =
      !prior && parked?.data.position === m.from ? parked.pose : undefined;
    const parkedYaw = parkedPose ? parked?.car.object.rotation.y : undefined;
    const entry = ensure(
      person,
      track.roster,
      track.roster.length >= 5 || track.roster.some((p) => p.seat >= 4) ? 6 : 4,
    );
    const from = parkedPose ?? point(m.from);
    place(entry, from, parkedYaw ?? forward(from, point(m.path[0] ?? m.from)));

    const { beats, end } = journeyTravelBeats(m, 0);
    for (const beat of beats) {
      const to = point(beat.tile);
      track.arrivals.push(beat.arrival);
      track.clips.push({
        from: copy(beat.step === 1 ? from : point(beat.from)),
        to: copy(to),
        start: beat.start,
        end: beat.arrival,
        kind: "drive",
        step: beat.step,
        node: beat.tile,
      });
      const cueEnd = append(track, beat.cues, beat.arrival);
      track.clips.push({
        kind: "tile",
        node: beat.tile,
        at: copy(to),
        start: beat.arrival,
        end: Math.max(beat.end, cueEnd),
        step: beat.step,
      });
    }
    append(
      track,
      m.cues.filter((c) => !processed.has(c.id)),
      end,
    );
    tracks.set(person.seat, track);
  }
  const positionProjection = (
    key: string,
    p: CityPoint,
    lift: number,
    opacity?: number,
  ): ProjectedPoint => {
    tmp.set(p.x, p.y + lift, p.z).project(camera);
    return {
      key,
      x: (tmp.x + 1) * 0.5 * width,
      y: (1 - tmp.y) * 0.5 * height,
      visible:
        Math.abs(tmp.x) < 0.96 &&
        Math.abs(tmp.y) < 0.89 &&
        tmp.z >= -1 &&
        tmp.z <= 1,
      opacity,
    };
  };
  function overlay(now: number) {
    if (!phase) return;
    const won = cars.children;
    const overlays: ProjectedPoint[] = [];
    if (phase.camera === "overview") {
      for (const district of CITY_DISTRICTS)
        overlays.push(
          positionProjection(
            district.id,
            {
              x: district.x,
              y: journeyCityGround(district.x, district.z),
              z: district.z,
            },
            district.id === "campus" ? 2.9 : 1.1,
          ),
        );
    } else {
      const fork = JOURNEY_FORKS[framingSegment() - 1];
      if (fork) {
        for (const lane of ["A", "B"] as const) {
          const i = Math.min(
            fork[lane].cells.length - 1,
            Math.floor(fork[lane].cells.length * 0.41),
          );
          const p = copy(point(fork[lane].cells[i]));
          // Labels sit against the adjacent verge instead of covering the car.
          p.z += lane === "A" ? 1.4 : -1.4;
          overlays.push(positionProjection("route" + lane, p, 1.13));
        }
        overlays.push(positionProjection("stop", point(fork.stop), 1.96));
      }
      for (const current of won) {
        if (current.visible && current.userData.seat !== undefined)
          overlays.push(
            positionProjection(
              "car" + current.userData.seat,
              current.position,
              1.09,
            ),
          );
      }
    }
    if (phase.camera === "turn" && !phase.routeChoice && tracks.size === 0 && !phase.presentation) {
      const segment = framingSegment();
      const focus = phase.focusSeat ?? phase.activeSeat;
      const current = phase.focusNode ?? phase.view.players.find((p) => p.seat === focus)?.position;
      const candidates = JOURNEY_SIGN_CELLS.filter(({cell}) => cell.segment === segment || cell.id === current);
      const seen: ProjectedPoint[] = [];
      const crowd = (p: ProjectedPoint) => [...overlays, ...seen].some((q) =>
        q.visible && Math.abs(q.x - p.x) < 117 && Math.abs(q.y - p.y) < 31);
      for (const {cell} of candidates.sort((a,b) => Number(b.cell.id === current) - Number(a.cell.id === current))) {
        if (seen.length >= (width < 560 ? 2 : 4)) break;
        const p = point(cell.id);
        // Put the readable legend tag on the verge, never on the car or route controls.
        const pin = positionProjection("tile:" + cell.id,
          {x:p.x + (cell.lane === "A" ? -0.48 : 0.48), y:p.y, z:p.z}, 0.55);
        if (pin.visible && pin.x > 80 && pin.x < width - 80 && pin.y < height - 50 && !crowd(pin))
          seen.push(pin);
      }
      overlays.push(...seen);
    }
    if (phase.view.shop)
      overlays.push(positionProjection("shop", shop.position, 1.05));
    if (viewBadge)
      overlays.push(
        positionProjection(
          "pay",
          viewBadge.point,
          1.3 + cap(1 - (viewBadge.until - now) / badgeTime) * 0.5,
          cap((viewBadge.until - now) / 260),
        ),
      );
    publish(overlays, viewBadge?.amount);
  }
  function draw(now: number) {
    raf = 0;
    if (finished || !width || !height) return;
    let finishedTrack = false;
    let progressing = false;
    const completed: number[] = [];
    let motionPhase = "parked",
      motionCell = "",
      motionStep = 0;
    stepRing.visible = false;
    for (const [seat, t] of tracks) {
      const old = entries.get(seat);
      if (!old) continue;
      if (
        t.motionId !== undefined &&
        (phase?.presentation?.id !== t.motionId ||
          phase.presentation.stage !== "moving")
      ) {
        motionPhase = "held";
        motionCell = t.origin;
        continue;
      }
      progressing = true;
      const at = journeyRenderTime(
        t.elapsed,
        now - (t.seenAt ?? now),
        t.arrivals,
      );
      t.elapsed = at;
      t.seenAt = now;
      const active = t.clips.find((clip) => clip.end > at);
      const tile = t.clips.find(
        (clip): clip is Tile =>
          clip.kind === "tile" && at >= clip.start && at < clip.end,
      );
      if (tile) {
        motionPhase =
          active?.kind === "arrive" && active.cue.kind === "board"
            ? "boarding"
            : "tile";
        motionCell = tile.node;
        motionStep = tile.step;
        stepRing.position.set(tile.at.x, tile.at.y + 0.22, tile.at.z);
        stepRing.visible = true;
      } else if (active?.kind === "drive") {
        motionPhase = "drive";
        motionCell = active.node;
        motionStep = active.step;
      } else if (active?.kind === "arrive") {
        motionPhase = active.cue.kind === "board" ? "boarding" : "tile";
        motionCell = active.cue.cell;
        motionStep = active.cue.step;
      }
      for (const a of t.clips)
        if (a.kind === "arrive" && !a.started && at >= a.start) {
          a.started = true;
          const cue = a.cue;
          if (cue.kind === "salary" && cue.amount)
            viewBadge = {
              point: point(cue.cell),
              amount: cue.amount,
              until: now + badgeTime,
            };
          if (cue.kind === "board" && cue.passenger) {
            if (!t.roster.some((p) => p.id === cue.passenger?.id))
              t.roster = [...t.roster, cue.passenger];
            lifted.set(cue.passenger.id, at);
            const next = ensure(
              old.data,
              t.roster,
              t.roster.length >= 5 || t.roster.some((p) => p.seat >= 4) ? 6 : 4,
            );
            place(next, point(cue.cell));
          }
        }
      const current = entries.get(seat)!;
      if (!active) {
        ensure(current.data, current.data.passengers);
        tracks.delete(seat);
        finishedTrack = true;
        if (t.motionId !== undefined) completed.push(t.motionId);
        current.car.object.rotation.z = 0;
      } else if (active.kind === "drive" && at >= active.start) {
        const t = cap((at - active.start) / (active.end - active.start));
        const slide = t * t * (3 - 2 * t);
        const { from: a, to: b } = active;
        place(
          current,
          {
            x: a.x + (b.x - a.x) * slide,
            y: a.y + (b.y - a.y) * slide,
            z: a.z + (b.z - a.z) * slide,
          },
          forward(a, b),
        );
      } else if (tile) {
        place(current, tile.at);
      }
      current.car.object.rotation.z =
        active?.kind === "arrive" &&
        active.cue.kind === "board" &&
        at >= active.start
          ? Math.sin(
              cap((at - active.start) / (active.end - active.start)) *
                Math.PI *
                2,
            ) * 0.04
          : 0;
      for (const p of t.roster) {
        const when = lifted.get(p.id);
        if (when === undefined) continue;
        const token = current.car.passengerNodes.get(p.id),
          coord = current.car.seatFor(p.seat),
          t = cap((at - when) / 315);
        if (token) {
          token.position.y = coord.y + (1 - ease(t)) * 0.82;
          token.position.x = coord.x + (1 - ease(t)) * 0.17;
          token.scale.setScalar(0.72 + 0.28 * ease(t));
        }
        if (t === 1) lifted.delete(p.id);
      }
    }
    if (!tracks.size) onEffectsBusy(false);
    if (finishedTrack) syncPan(now);
    parkingFrames();
    const cameraMoving = look(now);
    const visibleSeat =
      phase?.camera === "turn"
        ? (phase.focusSeat ?? motionSeat() ?? phase.activeSeat)
        : undefined;
    const occluder =
      visibleSeat === undefined
        ? undefined
        : entries.get(visibleSeat)?.car.object.position;
    if (world.clearView(camera.position, occluder))
      renderer.shadowMap.needsUpdate = true;
    if (viewBadge && viewBadge.until < now) viewBadge = undefined;
    if (!low && (tracks.size || lifted.size))
      renderer.shadowMap.needsUpdate = true;
    renderer.render(scene, camera);
    overlay(now);
    canvas.dataset.motion = tracks.size ? "driving" : "parked";
    canvas.dataset.travel = motionPhase;
    canvas.dataset.travelCell = motionCell;
    canvas.dataset.travelStep = String(motionStep);
    const movement = phase?.view.movement;
    const realCar =
      movement && entries.get(movement.actor)?.car.object.position;
    canvas.dataset.travelId = String(movement?.id ?? "");
    canvas.dataset.travelXz = realCar
      ? [realCar.x, realCar.z].map((n) => n.toFixed(3)).join(",")
      : "";
    canvas.dataset.carCount = String(entries.size);
    canvas.dataset.carXz = [...entries]
      .map(([seat, entry]) =>
        [
          seat,
          entry.car.object.position.x.toFixed(3),
          entry.car.object.position.z.toFixed(3),
        ].join(":"),
      )
      .join(",");
    canvas.dataset.rosters = [...entries.entries()]
      .map(
        ([seat, e]) =>
          seat + ":" + e.car.passengerNodes.size + "/" + e.capacity,
      )
      .join(",");
    for (const id of completed) onMotionComplete(id);
    if (cameraMoving || viewBadge || now < until || progressing) frame();
  }
  function measure() {
    if (finished) return;
    const box = canvas.getBoundingClientRect();
    if (!box.width || !box.height) return;
    const size = box.width + "x" + box.height;
    if (size === seenSize) return;
    seenSize = size;
    width = box.width;
    height = box.height;
    renderer.setPixelRatio(
      Math.min(window.devicePixelRatio || 1, software ? 0.58 : low ? 1 : 1.45),
    );
    renderer.setSize(width, height, false);
    syncPan(performance.now(), true);
    frame();
  }
  const resize = new ResizeObserver(measure);
  const lost = (event: Event) => {
    event.preventDefault();
    failure();
  };
  resize.observe(canvas);
  canvas.addEventListener("webglcontextlost", lost);
  measure();
  return {
    show(s) {
      if (finished) return;
      const now = performance.now(),
        before = phase;
      phase = s;
      shop.visible = !!s.view.shop;
      if (s.view.shop) {
        const p = point(s.view.shop.cell);
        shop.position.set(p.x + 0.37, p.y + 0.2, p.z + 0.31);
        enamel.color.set(JOURNEY_SEAT_COLORS[s.view.shop.owner % 6]);
      }
      if (s.view.movement) {
        const p = s.view.players.find((p) => p.seat === s.view.movement?.actor);
        if (p) acceptMovement(s.view.movement, p, before === undefined);
      } else if (oldMovement !== undefined) {
        oldMovement = undefined;
        tracks.clear();
        processed.clear();
        lifted.clear();
      }
      for (const person of s.view.players) {
        const track = tracks.get(person.seat);
        if (track) {
          const existing = entries.get(person.seat);
          if (existing) existing.data = person;
          else ensure(person, track.roster, track.roster.length >= 5 ? 6 : 4);
        } else ensure(person, person.passengers);
      }
      for (const [seat, row] of entries) {
        if (!s.view.players.some((p) => p.seat === seat)) {
          row.shadow.removeFromParent();
          disposeJourneyCar(row.car);
          entries.delete(seat);
          tracks.delete(seat);
        }
      }
      if (
        before?.highlight !== s.highlight ||
        before?.view.pending?.cell !== s.view.pending?.cell
      )
        world.highlight(segment(), s.highlight);
      if (!before || before.view.players !== s.view.players)
        renderer.shadowMap.needsUpdate = true;
      syncPan(now);
      until = now + 15;
      frame();
    },
    at(clientX, clientY) {
      if (finished || !phase) return {};
      const box = canvas.getBoundingClientRect();
      pointer.set(
        ((clientX - box.left) / width) * 2 - 1,
        1 - ((clientY - box.top) / height) * 2,
      );
      ray.setFromCamera(pointer, camera);
      const car = ray.intersectObjects(cars.children, true)[0];
      if (car) {
        let node = car.object;
        while (node.parent && node.userData.seat === undefined)
          node = node.parent;
        if (node.userData.seat !== undefined)
          return { seat: node.userData.seat as number };
      }
      if (!phase.routeChoice || phase.camera === "overview") return {};
      const hit = ray
        .intersectObjects(targets, false)
        .find((i) => i.object.userData.segment === segment());
      return hit ? { branch: hit.object.userData.branch as JourneyLane } : {};
    },
    async portrait(seat) {
      const person = phase?.view.players.find((row) => row.seat === seat);
      if (finished || !person) return;
      try {
        const { renderJourneyPortrait } =
          await import("./journey-city-portrait.ts");
        if (!finished) return await renderJourneyPortrait(person);
      } catch {
        // The verified seat manifest remains useful even without a photo.
        return;
      }
    },
    dispose() {
      if (finished) return;
      finished = true;
      cancelAnimationFrame(raf);
      resize.disconnect();
      canvas.removeEventListener("webglcontextlost", lost);
      for (const row of entries.values()) disposeJourneyCar(row.car);
      scene.traverse((o) => {
        if (o instanceof Mesh) {
          o.geometry.dispose();
          const material = o.material;
          for (const m of Array.isArray(material) ? material : [material])
            m.dispose();
        }
      });
      sun.shadow.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
