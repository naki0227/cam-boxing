import { useEffect, useRef } from "react";
import * as THREE from "three";
import type { Action } from "./motion";

import type { Strike } from "./App";
type Props = {
  stance: Action;
  own: Action;
  enemyHP: number;
  strike?: Strike;
  incoming?: Strike;
};
const side = (stance: Action) =>
  stance.endsWith("_left") ? -1 : stance.endsWith("_right") ? 1 : 0;

export function Arena(props: Props) {
  const host = useRef<HTMLDivElement>(null);
  const state = useRef(props);
  state.current = props;

  useEffect(() => {
    const element = host.current;
    if (!element) return;
    const scene = new THREE.Scene();
    scene.background = new THREE.Color("#141b2a");
    scene.fog = new THREE.Fog("#141b2a", 10, 20);
    const camera = new THREE.PerspectiveCamera(62, 1, 0.1, 100);
    camera.position.set(0, 1.63, 4.1);
    camera.lookAt(0, 1.35, 0);
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true });
    } catch {
      element.textContent = "3D表示にはWebGL 2が必要です";
      return;
    }
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    element.appendChild(renderer.domElement);
    scene.add(new THREE.HemisphereLight(0xe3eaff, 0x182334, 2.4));
    const light = new THREE.DirectionalLight(0xffd6a5, 3.3);
    light.position.set(-3, 6, 4);
    scene.add(light);
    const rimLight = new THREE.DirectionalLight(0x7dbddd, 2.2);
    rimLight.position.set(3, 3, -4);
    scene.add(rimLight);

    const material = (color: number) =>
      new THREE.MeshStandardMaterial({ color, roughness: 0.65 });
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(30, 30),
      material(0x172232),
    );
    floor.rotation.x = -Math.PI / 2;
    scene.add(floor);
    const ring = new THREE.Mesh(
      new THREE.PlaneGeometry(7, 7),
      material(0x273448),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.01;
    scene.add(ring);
    const centerCircle = new THREE.Mesh(
      new THREE.RingGeometry(1.1, 1.14, 64),
      new THREE.MeshBasicMaterial({
        color: 0xcfd6d0,
        transparent: true,
        opacity: 0.4,
        side: THREE.DoubleSide,
      }),
    );
    centerCircle.rotation.x = -Math.PI / 2;
    centerCircle.position.y = 0.025;
    scene.add(centerCircle);
    for (const z of [-3.4]) {
      for (const y of [0.58, 0.96, 1.34]) {
        const rope = new THREE.Mesh(
          new THREE.CylinderGeometry(0.022, 0.022, 7, 8),
          material(y === 0.96 ? 0xff785e : 0xe9e5da),
        );
        rope.rotation.z = Math.PI / 2;
        rope.position.set(0, y, z);
        scene.add(rope);
      }
    }
    for (const x of [-3.4, 3.4]) {
      for (const z of [-3.4, 3.4]) {
        const post = new THREE.Mesh(
          new THREE.BoxGeometry(0.16, 1.7, 0.16),
          material(0xefe5d6),
        );
        post.position.set(x, 0.85, z);
        scene.add(post);
      }
    }
    // Ringside spectators and scattered phone lights in stepped seating.
    const crowd = new THREE.InstancedMesh(
      new THREE.SphereGeometry(1, 6, 4),
      new THREE.MeshBasicMaterial(),
      1800,
    );
    const seat = new THREE.Object3D();
    for (let i = 0; i < 1800; i++) {
      const row = Math.floor(i / 120),
        angle = ((i % 120) + (row % 2) * 0.5) * 0.028 - 1.68;
      const radius = 6 + row * 0.4;
      seat.position.set(
        Math.sin(angle) * radius,
        0.18 + row * 0.178 + Math.sin(i * 47) * 0.06,
        -Math.cos(angle) * radius,
      );
      seat.scale.set(0.153, 0.24, 0.16);
      seat.updateMatrix();
      crowd.setMatrixAt(i, seat.matrix);
      crowd.setColorAt(
        i,
        new THREE.Color(
          [0x171a26, 0x283246, 0x111523, 0x302034, 0x101426][i % 5],
        ),
      );
    }
    scene.add(crowd);
    const phones = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.024, 6, 4),
      new THREE.MeshBasicMaterial({ color: 0xcceaff }),
      240,
    );
    for (let i = 0; i < 240; i++) {
      crowd.getMatrixAt(i * 7, seat.matrix);
      const pos = new THREE.Vector3().setFromMatrixPosition(seat.matrix);
      phones.setMatrixAt(
        i,
        new THREE.Matrix4().makeTranslation(pos.x, pos.y + 0.29, pos.z + 0.16),
      );
    }
    scene.add(phones);
    const opponent = new THREE.Group();
    opponent.position.z = 0.35;
    const body = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.38, 0.68, 8, 16),
      material(0x142747),
    );
    body.position.y = 1.3;
    opponent.add(body);
    const trunks = new THREE.Mesh(
      new THREE.CylinderGeometry(0.37, 0.41, 0.3, 16),
      material(0xe8e3d6),
    );
    trunks.position.y = 0.82;
    opponent.add(trunks);
    const belt = new THREE.Mesh(
      new THREE.CylinderGeometry(0.38, 0.38, 0.09, 16),
      material(0xff765d),
    );
    belt.position.y = 0.97;
    opponent.add(belt);
    for (const side of [-1, 1]) {
      const leg = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.135, 0.47, 6, 12),
        material(0xb98569),
      );
      leg.position.set(side * 0.2, 0.39, 0);
      opponent.add(leg);
      const boot = new THREE.Mesh(
        new THREE.BoxGeometry(0.3, 0.2, 0.47),
        material(0x172438),
      );
      boot.position.set(side * 0.2, 0.11, 0.1);
      opponent.add(boot);
    }
    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.255, 24, 18),
      material(0xc99572),
    );
    head.position.y = 2.08;
    opponent.add(head);
    const hair = new THREE.Mesh(
      new THREE.SphereGeometry(
        0.257,
        24,
        16,
        0,
        Math.PI * 2,
        0,
        Math.PI * 0.47,
      ),
      material(0x182238),
    );
    hair.position.y = 2.12;
    opponent.add(hair);
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(
        new THREE.SphereGeometry(0.023, 10, 8),
        material(0x192437),
      );
      eye.position.set(side * 0.09, 2.1, 0.235);
      opponent.add(eye);
      const brow = new THREE.Mesh(
        new THREE.BoxGeometry(0.105, 0.025, 0.028),
        material(0x192437),
      );
      brow.position.set(side * 0.09, 2.19, 0.225);
      brow.rotation.z = side * 0.16;
      opponent.add(brow);
    }
    const limbs = Array.from({ length: 4 }, (_, i) => {
      const mesh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.108, 0.116, 1, 14),
        material(0xc99572),
      );
      opponent.add(mesh);
      if (i % 2 === 0) {
        const joint = new THREE.Mesh(
          new THREE.SphereGeometry(0.114, 14, 10),
          mesh.material,
        );
        mesh.add(joint);
        joint.position.y = 0.5;
      }
      return mesh;
    });
    const axis = new THREE.Vector3(0, 1, 0),
      vector = new THREE.Vector3(),
      shoulder = new THREE.Vector3(),
      elbow = new THREE.Vector3();
    function bone(index: number, start: THREE.Vector3, end: THREE.Vector3) {
      const mesh = limbs[index];
      mesh.position.lerpVectors(start, end, 0.5);
      vector.subVectors(end, start);
      mesh.scale.y = vector.length();
      mesh.quaternion.setFromUnitVectors(axis, vector.normalize());
    }
    const nose = new THREE.Mesh(
      new THREE.SphereGeometry(0.055, 12, 10),
      material(0xb98569),
    );
    nose.position.set(0, 2.02, 0.25);
    opponent.add(nose);
    const gloveMaterial = material(0x1684b6);
    const gloves = [-1, 1].map((side) => {
      const glove = new THREE.Mesh(
        new THREE.SphereGeometry(0.205, 18, 14),
        gloveMaterial,
      );
      glove.position.set(side * 0.33, 1.73, 0.38);
      opponent.add(glove);
      return glove;
    });
    const shadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.8, 32),
      new THREE.MeshBasicMaterial({
        color: 0x111a29,
        transparent: true,
        opacity: 0.45,
        depthWrite: false,
      }),
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.set(0, 0.03, 0.35);
    scene.add(shadow);
    scene.add(opponent);
    const ownGloves = [-1, 1].map((side) => {
      const glove = new THREE.Mesh(
        new THREE.SphereGeometry(0.32, 18, 14),
        material(0xc01b16),
      );
      glove.position.set(side * 0.82, 0.55, 2.25);
      scene.add(glove);
      return glove;
    });

    // Seams, wrist cuffs and thumbs follow the gloves throughout the arc.
    for (const [index, glove] of [...ownGloves, ...gloves].entries()) {
      const radius = index < 2 ? 0.32 : 0.205;
      const thumb = new THREE.Mesh(
        new THREE.SphereGeometry(radius * 0.5, 16, 12),
        glove.material,
      );
      thumb.position.set(
        (index % 2 ? -0.69 : 0.69) * radius,
        -radius * 0.35,
        0,
      );
      const cuff = new THREE.Mesh(
        new THREE.CylinderGeometry(
          radius * 0.74,
          radius * 0.67,
          radius * 0.72,
          18,
        ),
        material(0x18171c),
      );
      cuff.position.y = -radius;
      const band = new THREE.Mesh(
        new THREE.CylinderGeometry(
          radius * 0.75,
          radius * 0.75,
          radius * 0.13,
          18,
        ),
        material(0xf7edda),
      );
      band.position.y = -radius * 0.9;
      glove.add(thumb, cuff, band);
    }
    const bulbs = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.062, 8, 6),
      new THREE.MeshBasicMaterial({ color: 0xfff6de }),
      96,
    );
    for (let i = 0; i < 96; i++) {
      const col = i % 16,
        row = Math.floor(i / 16) % 3;
      bulbs.setMatrixAt(
        i,
        new THREE.Matrix4().makeTranslation(
          (i < 48 ? -1 : 1) * (1.45 + col * 0.21),
          3.4 + 0.22 * row,
          -2.8,
        ),
      );
    }
    scene.add(bulbs);
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let lastFrame = 0,
      ownSeq = 0,
      enemySeq = 0,
      ownAt = -Infinity,
      enemyAt = -Infinity,
      fall = 0,
      shift = 0;
    const flash = new THREE.PointLight(0xffbb72, 0, 4);
    flash.position.set(0, 2, 1.6);
    scene.add(flash);
    const sparks = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.013, 0.013, 0.12),
      new THREE.MeshBasicMaterial({ color: 0xffdb8c }),
      36,
    );
    sparks.frustumCulled = false;
    scene.add(sparks);
    const particle = new THREE.Object3D();
    let frame = 0;
    const resize = () => {
      const width = element.clientWidth;
      const height = element.clientHeight;
      camera.aspect = width / height;
      camera.fov = camera.aspect < 0.85 ? 72 : 62;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(element);
    resize();
    const animate = (time: number) => {
      const current = state.current;
      const dt = Math.min(0.08, (time - lastFrame) / 1000);
      lastFrame = time;
      const ease = 1 - Math.exp(-dt * 13);
      if (current.strike && current.strike.seq !== ownSeq) {
        ownSeq = current.strike.seq;
        ownAt = time;
      }
      if (current.incoming && current.incoming.seq !== enemySeq) {
        enemySeq = current.incoming.seq;
        enemyAt = time;
      }
      const arc = (elapsed: number) =>
        Math.sin(Math.PI * Math.min(1, elapsed / 320));
      const attack = arc(time - ownAt);
      const counter = arc(time - enemyAt);
      const impact = (time - ownAt - 130) / 340;
      const recoil =
        current.strike?.hit && impact > 0 ? Math.max(0, 1 - impact) : 0;
      const hurt = current.incoming?.hit ? arc(time - enemyAt) : 0;
      const step = side(current.own);
      shift +=
        (step * (current.own.startsWith("step") ? 0.75 : 0.38) - shift) * ease;
      camera.position.x = shift;
      camera.position.y +=
        ((current.own === "duck" ? 1.22 : 1.63) - camera.position.y) * ease;
      camera.lookAt(
        shift * 0.43,
        1.42 - (current.own === "duck" ? 0.22 : 0),
        0,
      );
      if (!reduced)
        camera.rotateZ(-shift * 0.08 + Math.sin(time * 0.06) * hurt * 0.026);
      const enemySide = side(current.stance);
      fall = current.enemyHP === 0 ? Math.min(1, fall + dt * 1.55) : 0;
      const tilt = fall * fall;
      opponent.position.x +=
        (-enemySide * 0.6 + Math.sin(time / 800) * 0.12 - opponent.position.x) *
        ease;
      opponent.position.y +=
        ((current.stance === "duck" ? -0.38 : 0) +
          Math.sin(time / 420) * 0.025 +
          0.17 * tilt -
          opponent.position.y) *
        ease;
      opponent.rotation.z = enemySide * 0.16 + tilt * 0.29;
      opponent.rotation.x = -tilt * 1.52 - recoil * 0.14;
      opponent.rotation.y =
        recoil * (current.strike?.move.startsWith("left") ? -0.24 : 0.24);
      shadow.position.x = opponent.position.x;
      for (const [i, glove] of ownGloves.entries()) {
        const sign = i === 0 ? -1 : 1;
        const move = current.strike?.move || "";
        const reach = move.startsWith(i ? "right" : "left") ? attack : 0;
        const hook = move.endsWith("hook"),
          upper = move.endsWith("upper");
        const guard = current.own === "guard";
        glove.scale.setScalar(Math.min(1, camera.aspect * 1.45));
        const swing = Math.sin(reach * Math.PI);
        const x =
          (guard ? 0.46 : Math.min(0.82, camera.aspect * 0.78)) * (1 - reach) +
          0.15 * reach +
          (hook ? 0.55 : 0) * swing;
        glove.position.set(
          shift * (1 - 0.68 * reach) + sign * x,
          camera.position.y -
            (guard ? 0.29 : 0.75) * (1 - reach) +
            0.36 * reach -
            (upper ? 0.52 : 0) * swing,
          2.4 - reach * 1.27,
        );
        glove.rotation.z = sign * (0.17 + (hook ? 1 : 0.2) * reach);
        glove.rotation.x = -reach * (upper ? 0.35 : 1.25);
        const reply = current.incoming?.move || "";
        const a = reply.startsWith(i ? "left" : "right") ? counter : 0;
        const bent = Math.sin(a * Math.PI);
        gloves[i].position.set(
          sign * (0.33 - 0.2 * a + (reply.endsWith("hook") ? 0.5 : 0) * bent),
          (current.stance === "guard" ? 2 : 1.73) -
            0.12 * a -
            (reply.endsWith("upper") ? 0.4 : 0) * bent,
          0.38 + a * 1.85,
        );
        shoulder.set(sign * 0.34, 1.62, 0.06);
        elbow.set(
          sign * (0.48 + bent * 0.19),
          1.15 + a * 0.43,
          0.19 + a * 0.82,
        );
        bone(i * 2, shoulder, elbow);
        bone(i * 2 + 1, elbow, gloves[i].position);
        limbs[i * 2].children[0].scale.y = 1 / limbs[i * 2].scale.y;
      }
      flash.intensity = reduced ? 0 : recoil * 4;
      sparks.visible = !reduced && recoil > 0;
      if (sparks.visible) {
        for (let i = 0; i < 36; i++) {
          const angle = i * 2.4,
            r = impact * (0.65 + (i % 5) * 0.19);
          particle.position.set(
            opponent.position.x + Math.cos(angle) * r,
            2 + Math.sin(angle) * r - impact * impact * 0.7,
            0.84 + impact * (i % 4) * 0.43,
          );
          particle.lookAt(opponent.position.x, 2, 0.84);
          particle.scale.setScalar(recoil * 1.7);
          particle.updateMatrix();
          sparks.setMatrixAt(i, particle.matrix);
        }
        sparks.instanceMatrix.needsUpdate = true;
      }
      renderer.render(scene, camera);
      frame = requestAnimationFrame(animate);
    };
    frame = requestAnimationFrame(animate);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      scene.traverse((item) => {
        if (item instanceof THREE.Mesh) {
          item.geometry.dispose();
          const materials = Array.isArray(item.material)
            ? item.material
            : [item.material];
          materials.forEach((entry) => entry.dispose());
        }
      });
      crowd.dispose();
      phones.dispose();
      sparks.dispose();
      bulbs.dispose();
      renderer.dispose();
      element.removeChild(renderer.domElement);
    };
  }, []);
  return (
    <div className="arena" ref={host} aria-label="一人称ボクシングリング" />
  );
}
