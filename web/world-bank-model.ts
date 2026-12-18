import * as T from "three";

/** World units; the stepped façade faces +Z. No assets or renderer needed. */
export const worldBankBounds = {
  width: 2.64,
  depth: 1.48,
  height: 1.58,
} as const;

export function buildWorldBank() {
  const group = new T.Group();
  group.name = "world-bank";
  const stone = new T.MeshStandardMaterial({
    color: "#dfc99b",
    roughness: 0.74,
  });
  const trim = new T.MeshStandardMaterial({
    color: "#b99153",
    roughness: 0.48,
    metalness: 0.2,
  });
  const dark = new T.MeshStandardMaterial({
    color: "#213c38",
    roughness: 0.69,
  });
  const roof = new T.MeshStandardMaterial({
    color: "#425e55",
    roughness: 0.72,
  });
  const pane = new T.MeshStandardMaterial({
    color: "#1b3435",
    emissive: "#e0ad62",
    emissiveIntensity: 0.22,
    roughness: 0.32,
  });
  const brass = new T.MeshBasicMaterial({ color: "#e4c58a" });
  const box = (
    name: string,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    m: T.Material,
  ) => {
    const mesh = new T.Mesh(new T.BoxGeometry(w, h, d), m);
    mesh.name = name;
    mesh.position.set(x, y, z);
    group.add(mesh);
    return mesh;
  };
  box("stone-plinth", 2.64, 0.09, 1.44, 0, 0.045, -0.015, trim);
  box("upper-plinth", 2.46, 0.12, 1.25, 0, 0.15, -0.05, stone);
  box("marble-steps", 1.28, 0.055, 0.22, 0, 0.11, 0.61, stone);
  box("marble-steps-upper", 1.18, 0.11, 0.13, 0, 0.165, 0.52, stone);
  box("bank-main-wall", 2.05, 0.93, 0.98, 0, 0.685, -0.12, stone);
  box("bank-recessed-door", 0.41, 0.64, 0.035, 0, 0.51, 0.385, dark);
  box("bank-door-divider", 0.028, 0.62, 0.04, 0, 0.52, 0.406, trim);
  for (const x of [-0.12, 0.12])
    box("door-knob", 0.045, 0.038, 0.06, x, 0.48, 0.43, brass);
  for (const x of [-0.67, 0.67]) {
    box("window-surround", 0.31, 0.43, 0.045, x, 0.64, 0.38, trim);
    box("window-glass", 0.25, 0.36, 0.049, x, 0.64, 0.405, pane);
    box("window-mullion", 0.018, 0.37, 0.055, x, 0.64, 0.43, trim);
    box("window-transom", 0.25, 0.022, 0.055, x, 0.64, 0.43, trim);
  }
  // Fluted, tapered stone columns carry the gold trimmed entablature.
  const columnGeometry = new T.CylinderGeometry(0.087, 0.11, 0.68, 10);
  for (const x of [-0.97, -0.44, 0.44, 0.97]) {
    box("column-foot", 0.25, 0.08, 0.22, x, 0.245, 0.42, trim);
    const column = new T.Mesh(columnGeometry, stone);
    column.name = "bank-column";
    column.position.set(x, 0.625, 0.42);
    group.add(column);
    box("column-capital", 0.25, 0.075, 0.22, x, 0.995, 0.42, trim);
  }
  box("cornice", 2.39, 0.09, 1.24, 0, 1.07, -0.04, trim);
  box("sign-frieze", 2.2, 0.18, 1.09, 0, 1.205, -0.04, dark);
  box("frieze-gold-edge", 2.3, 0.035, 1.18, 0, 1.31, -0.04, trim);
  const shape = new T.Shape()
    .moveTo(-1.23, 0)
    .lineTo(1.23, 0)
    .lineTo(0, 0.25)
    .closePath();
  const gable = new T.Mesh(
    new T.ExtrudeGeometry(shape, { depth: 1.2, bevelEnabled: false }),
    roof,
  );
  gable.name = "gabled-bank-roof";
  gable.position.set(0, 1.325, -0.64);
  group.add(gable);
  const pediment = new T.Mesh(new T.ShapeGeometry(shape), stone);
  pediment.name = "stone-pediment";
  pediment.position.set(0, 1.325, 0.563);
  group.add(pediment);
  // Gold circular medallion and a deliberately high contrast BANK / 은행 sign.
  const medallion = new T.Mesh(new T.CircleGeometry(0.082, 20), brass);
  medallion.position.set(0, 1.42, 0.57);
  group.add(medallion);
  const signMaterial = new T.MeshBasicMaterial({ color: "#27453c" });
  if (typeof document !== "undefined") {
    const canvas = document.createElement("canvas");
    canvas.width = 768;
    canvas.height = 128;
    const c = canvas.getContext("2d");
    if (c) {
      c.fillStyle = "#203c35";
      c.fillRect(0, 0, 768, 128);
      c.strokeStyle = "#d4b87b";
      c.lineWidth = 6;
      c.strokeRect(8, 8, 752, 112);
      c.fillStyle = "#fff3d0";
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.font = "800 80px sans-serif";
      c.fillText("BANK  은행", 384, 67, 700);
      const tex = new T.CanvasTexture(canvas);
      tex.colorSpace = T.SRGBColorSpace;
      signMaterial.color.set("#ffffff");
      signMaterial.map = tex;
    }
  }
  const sign = new T.Mesh(new T.PlaneGeometry(1.84, 0.161), signMaterial);
  sign.name = "bank-readable-sign";
  sign.position.set(0, 1.205, 0.514);
  group.add(sign);
  return group;
}
