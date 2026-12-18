import * as T from "three";

// Match the physical pip mesh's face order, not the camera-facing side.
export const worldDieNormals = [
  new T.Vector3(0, 1, 0),
  new T.Vector3(0, 0, 1),
  new T.Vector3(1, 0, 0),
  new T.Vector3(-1, 0, 0),
  new T.Vector3(0, 0, -1),
  new T.Vector3(0, -1, 0),
];
export const worldDiceStage = {
  scale: 2.8,
  spread: 1.3,
  z: 0.25,
  half: 0.305,
} as const;
export function worldDiePose(value: number, progress = 1, index = 0) {
  const top = new T.Quaternion().setFromUnitVectors(
    worldDieNormals[value - 1],
    new T.Vector3(0, 1, 0),
  );
  const yaw = new T.Quaternion().setFromAxisAngle(
    new T.Vector3(0, 1, 0),
    index ? 0.22 : -0.22,
  );
  const drift = 1 - Math.min(1, Math.max(0, progress));
  const tumble = new T.Quaternion().setFromEuler(
    new T.Euler(
      drift * Math.PI * (index ? -5 : 5),
      drift * Math.PI * (index ? 3.2 : 2.2),
      drift * Math.PI * (index ? -2.6 : 2.7),
    ),
  );
  return tumble.multiply(yaw).multiply(top);
}
export function worldDieTop(pose: T.Quaternion) {
  return (
    worldDieNormals.findIndex(
      (n) => n.clone().applyQuaternion(pose).y > 0.999,
    ) + 1
  );
}
/** Label is below both settled cubes in either camera, never over their pips. */
export function worldDiceProjection(camera: T.Camera) {
  const points: T.Vector3[] = [];
  for (const index of [0, 1])
    for (const x of [-1, 1])
      for (const y of [-1, 1])
        for (const z of [-1, 1]) {
          points.push(
            new T.Vector3(x, y, z)
              .multiplyScalar(worldDiceStage.half * worldDiceStage.scale)
              .applyQuaternion(worldDiePose(1, 1, index))
              .add(
                new T.Vector3(
                  index ? worldDiceStage.spread : -worldDiceStage.spread,
                  worldDiceStage.scale * 0.31,
                  worldDiceStage.z,
                ),
              )
              .project(camera),
          );
        }
  const xs = points.map((p) => (p.x * 0.5 + 0.5) * 100);
  const ys = points.map((p) => (0.5 - p.y * 0.5) * 100);
  return {
    left: (Math.min(...xs) + Math.max(...xs)) / 2,
    top: Math.max(...ys),
    width: Math.max(...xs) - Math.min(...xs),
  };
}
