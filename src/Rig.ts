import * as T from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { MeshoptDecoder } from "three/addons/libs/meshopt_decoder.module.js";
import type { Fighter } from "./fighters";
import type { boxer } from "./Boxer";

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
export function disposeBoxer(root: T.Object3D) {
  root.traverse((item) => {
    if (item instanceof T.SkinnedMesh) item.skeleton.dispose();
    if (item instanceof T.Mesh) {
      item.geometry.dispose();
      for (const m of Array.isArray(item.material)
        ? item.material
        : [item.material]) {
        m.map?.image?.close?.();
        m.map?.dispose();
        m.dispose();
      }
    }
  });
}

// Aim a bone from its bind direction towards a target in fighter space.
// Work in parent coordinates so a torso turn doesn't double the punch angle.
const V = T.Vector3;
function aim(root: T.Group, bone: T.Object3D, child: T.Object3D) {
  const bind = bone.quaternion.clone();
  const axis = child.position.clone().normalize().applyQuaternion(bind);
  const direction = new V(),
    inverse = new T.Quaternion();
  return (vector: T.Vector3) => {
    bone.parent!.getWorldQuaternion(inverse).invert();
    direction
      .copy(vector)
      .normalize()
      .applyQuaternion(root.quaternion)
      .applyQuaternion(inverse);
    bone.quaternion.setFromUnitVectors(axis, direction).multiply(bind);
  };
}

export async function loadBoxer(
  id: Fighter,
): Promise<ReturnType<typeof boxer>> {
  const { scene } = await loader.loadAsync("/fighters/" + id + ".glb");
  try {
    return animateRig(scene);
  } catch (error) {
    disposeBoxer(scene);
    throw error;
  }
}
function animateRig(model: T.Group): ReturnType<typeof boxer> {
  const root = new T.Group();
  const bounds = new T.Box3().setFromObject(model, true);
  const scale = 2.38 / (bounds.max.y - bounds.min.y);
  model.scale.multiplyScalar(scale);
  model.position.y -= bounds.min.y * scale;
  root.add(model);
  model.rotation.y = -Math.PI / 2;
  model.updateMatrixWorld(true);
  const bone = (name: string) => {
    const node = model.getObjectByName("mixamorig" + name);
    if (!node) throw Error("Missing boxer bone " + name);
    return node;
  };
  const spine = bone("Spine"),
    head = bone("Head");
  const torsoRest = spine.quaternion.clone(),
    headRest = head.quaternion.clone();
  const rotate = new T.Quaternion(),
    angles = new T.Euler();
  const sides = ["Left", "Right"].map((name, index) => {
    const s = index === 0 ? 1 : -1;
    const arm = bone(name + "Arm"),
      fore = bone(name + "ForeArm"),
      hand = bone(name + "Hand");
    const thigh = bone(name + "UpLeg"),
      shin = bone(name + "Leg"),
      foot = bone(name + "Foot");
    const upperArm = aim(root, arm, fore),
      lowerArm = aim(root, fore, hand);
    const upperLeg = aim(root, thigh, shin),
      lowerLeg = aim(root, shin, foot);
    const ankleRest = foot.getWorldQuaternion(new T.Quaternion());
    const v = new V();
    return (
      attack: number,
      move: string,
      duck: number,
      guard: number,
      step: number,
      beat: number,
      stride: number,
    ) => {
      const hit = (move.startsWith("left") ? 1 : -1) === s ? attack : 0;
      const swing = Math.sin(hit * Math.PI);
      const hook = move.endsWith("hook") ? swing : 0;
      const upper = move.endsWith("upper") ? swing : 0;
      upperArm(
        v.set(
          s * (0.33 - 0.14 * guard - 0.43 * hit + 0.84 * hook),
          -0.95 + 1.01 * hit + 0.57 * hook - 0.37 * upper,
          0.36 + 0.7 * hit,
        ),
      );
      lowerArm(
        v.set(
          s * (-0.33 + 0.18 * hit - 0.87 * hook),
          0.54 + 0.45 * guard - 0.5 * hit - 0.85 * upper,
          0.79 - 0.45 * guard + 0.25 * hit,
        ),
      );

      const lift = Math.max(0, s * stride);
      const bend = 0.29 + 0.67 * duck + 0.04 * beat + 0.22 * lift;
      upperLeg(
        v.set(s * 0.19 - step * 0.11 + s * lift * 0.16, -1, bend + s * 0.17),
      );
      lowerLeg(v.set(s * 0.14 - step * 0.12, -1, -bend + s * 0.17));
      shin
        .getWorldQuaternion(foot.quaternion)
        .invert()
        .multiply(root.quaternion)
        .multiply(ankleRest);
    };
  });
  let guard = 0,
    duck = 0,
    lateral = 0;
  function update(
    t: number,
    dt: number,
    step: number,
    low: boolean,
    block: boolean,
    travel: number,
    attack: number,
    move: string,
    recoil: number,
  ) {
    const blend = 1 - Math.exp(-dt * 16);
    guard += ((block ? 1 : 0) - guard) * blend;
    duck += ((low ? 1 : 0) - duck) * blend;
    // Lift the leading foot on the way out, then the trailing foot on recovery.
    lateral += (step - lateral) * blend;
    const stride = Math.sin(Math.PI * lateral) * (step === 0 ? -1 : 1);
    const beat = Math.sin(t * 0.005);
    const sign = move.startsWith("left") ? 1 : -1;
    root.position.y = -0.055 - 0.28 * duck + 0.014 * beat;
    const turn = -0.17 - sign * 0.57 * attack;
    spine.quaternion
      .copy(torsoRest)
      .multiply(
        rotate.setFromEuler(
          angles.set(
            0.11 + 0.27 * duck + 0.09 * attack - 0.24 * recoil,
            turn,
            -step * 0.14 + 0.02 * beat,
          ),
        ),
      );
    head.quaternion
      .copy(headRest)
      .multiply(
        rotate.setFromEuler(
          angles.set(-0.06 - 0.17 * recoil, travel * 0.32 - turn * 0.78, 0),
        ),
      );
    for (const updateSide of sides)
      updateSide(attack, move, duck, guard, lateral, beat, stride);
  }
  return { root, update };
}
