import {
  Color,
  MeshBasicMaterial,
  MeshStandardMaterial,
  OrthographicCamera,
  Scene,
  Vector3,
} from "three";
import { Projector, RenderableFace } from "three/addons/renderers/Projector.js";
import type { JourneyCityPlayer } from "../shared/journey-city.ts";
import { buildJourneyCar, disposeJourneyCar } from "./journey-city-cars.ts";

const width = 280,
  height = 177;
const sun = new Vector3(-2, 5, 4).normalize();
const fill = new Vector3(4, 1, -2).normalize();

/** CPU raster of the exact same 3D model, color and confirmed rider IDs. */
export async function renderJourneyPortrait(person: JourneyCityPlayer) {
  const scene = new Scene();
  const family = buildJourneyCar(
    person.seat,
    person.carSeats,
    person.passengers,
  );
  family.object.rotation.set(0, -0.38, 0);
  scene.add(family.object);
  const camera = new OrthographicCamera(-1.33, 1.33, 0.84, -0.84, 0.1, 30);
  camera.position.set(2.25, 2.2, 3.3);
  camera.lookAt(0, 0.4, 0);
  camera.updateProjectionMatrix();

  try {
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const painter = canvas.getContext("2d", { willReadFrequently: true });
    if (!painter) return;
    const background = painter.createLinearGradient(0, 0, 0, height);
    background.addColorStop(0, "#e5d3ae");
    background.addColorStop(1, "#bda37b");
    painter.fillStyle = background;
    painter.fillRect(0, 0, width, height);
    painter.fillStyle = "#634e312b";
    painter.beginPath();
    painter.ellipse(
      width / 2 + 8,
      height * 0.79,
      79,
      12.5,
      -0.07,
      0,
      2 * Math.PI,
    );
    painter.fill();

    // One sorted orthographic projection uses the actual Three.js world
    // vertices; the local 2D canvas never starts its own WebGL context.
    const elements: unknown[] = new Projector().projectScene(
      scene,
      camera,
      true,
      true,
    ).elements;
    const colors = new Map<string, string>(),
      tint = new Color();
    let painted = 0;
    for (const e of elements) {
      if (!(e instanceof RenderableFace)) continue;
      const material = e.material;
      if (!(
        material instanceof MeshStandardMaterial ||
        material instanceof MeshBasicMaterial
      ))
        continue;
      const light =
        material instanceof MeshBasicMaterial
          ? 1
          : 0.58 +
            0.45 * Math.max(0, e.normalModel.dot(sun)) +
            0.16 * Math.max(0, e.normalModel.dot(fill));
      const brightness = Math.round(light * 40);
      const sample = material.id + ":" + brightness;
      let color = colors.get(sample);
      if (!color) {
        color = tint
          .copy(material.color)
          .multiplyScalar(brightness / 40)
          .getStyle();
        colors.set(sample, color);
      }
      painter.fillStyle = color;
      painter.globalAlpha = material.opacity;
      painter.beginPath();
      // A slight overlap hides seams between subpixel facets.
      const a = e.v1.positionScreen,
        b = e.v2.positionScreen,
        c = e.v3.positionScreen;
      const ex = (a.x + b.x + c.x) / 3,
        ey = (a.y + b.y + c.y) / 3;
      painter.moveTo(
        ((a.x + 1 + Math.sign(a.x - ex) * 0.0016) * width) / 2,
        ((1 - a.y - Math.sign(a.y - ey) * 0.0022) * height) / 2,
      );
      painter.lineTo(
        ((b.x + 1 + Math.sign(b.x - ex) * 0.0016) * width) / 2,
        ((1 - b.y - Math.sign(b.y - ey) * 0.0022) * height) / 2,
      );
      painter.lineTo(
        ((c.x + 1 + Math.sign(c.x - ex) * 0.0016) * width) / 2,
        ((1 - c.y - Math.sign(c.y - ey) * 0.0022) * height) / 2,
      );
      painter.closePath();
      painter.fill();
      // Leave room to close or switch the dialog even on a slow machine.
      if (++painted % 1500 === 0)
        await new Promise<void>((resolve) => window.setTimeout(resolve, 0));
    }
    return painted ? canvas.toDataURL("image/png") : undefined;
  } finally {
    disposeJourneyCar(family);
  }
}
