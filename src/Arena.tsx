import { finisher } from "./motion";
import { useEffect, useRef } from "react";
import * as THREE from "three";
import type { Action } from "./motion";

import type { Strike } from "./App";
import type { Clip } from "./Showtime";
type Props = {
  live: boolean;
  ended: boolean;
  onClip: (frames: Clip) => void;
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
    const skin = material(0xb87655),
      navy = material(0x122343),
      trim = material(0xf6bc57);
    function form(
      parent: THREE.Group,
      mat: THREE.Material,
      x: number,
      y: number,
      z: number,
      rx: number,
      ry: number,
      rz: number,
    ) {
      const mesh = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 14), mat);
      mesh.scale.set(rx, ry, rz);
      mesh.position.set(x, y, z);
      parent.add(mesh);
      return mesh;
    }
    const silhouette = [
      [0.26, 0.91],
      [0.28, 1.13],
      [0.32, 1.28],
      [0.39, 1.45],
      [0.425, 1.56],
      [0.38, 1.66],
      [0.15, 1.78],
    ];
    const body = new THREE.Mesh(
      new THREE.LatheGeometry(
        silhouette.map(([x, y]) => new THREE.Vector2(x, y)),
        32,
      ),
      navy,
    );
    body.scale.z = 0.64;
    opponent.add(body);
    form(opponent, skin, 0, 1.79, 0, 0.137, 0.21, 0.14);
    for (const sign of [-1, 1]) {
      form(opponent, skin, sign * 0.394, 1.58, 0.03, 0.16, 0.16, 0.166);
      form(opponent, navy, sign * 0.177, 1.54, 0.14, 0.219, 0.137, 0.133);
      form(
        opponent,
        trim,
        sign * 0.26,
        1.36,
        0.143,
        0.02,
        0.27,
        0.019,
      ).rotation.z = -sign * 0.23;
    }
    const feet: THREE.Mesh[] = [];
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
      feet.push(leg, boot);
    }
    const face = new THREE.Group();
    opponent.add(face);
    form(face, skin, 0, 1.944, 0.048, 0.184, 0.15, 0.175);
    form(face, navy, 0, 1.918, 0.203, 0.074, 0.011, 0.02);
    for (const sign of [-1, 1]) {
      form(face, skin, sign * 0.242, 2.05, 0.005, 0.047, 0.078, 0.045);
      form(face, navy, sign * 0.216, 2.09, 0.092, 0.06, 0.175, 0.114);
      form(face, trim, sign * 0.22, 2.054, 0.104, 0.061, 0.018, 0.118);
      form(
        face,
        material(0xfff6e8),
        sign * 0.088,
        2.096,
        0.216,
        0.053,
        0.024,
        0.027,
      );
    }
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.255, 24, 18), skin);
    head.position.y = 2.08;
    face.add(head);
    const hair = new THREE.Mesh(
      new THREE.SphereGeometry(
        0.263,
        24,
        16,
        0,
        Math.PI * 2,
        0,
        Math.PI * 0.42,
      ),
      material(0x182238),
    );
    hair.position.y = 2.12;
    face.add(hair);
    for (const side of [-1, 1]) {
      const eye = new THREE.Mesh(
        new THREE.SphereGeometry(0.017, 10, 8),
        material(0x192437),
      );
      eye.position.set(side * 0.09, 2.097, 0.24);
      face.add(eye);
      const brow = new THREE.Mesh(
        new THREE.BoxGeometry(0.105, 0.025, 0.028),
        material(0x192437),
      );
      brow.position.set(side * 0.09, 2.14, 0.23);
      brow.rotation.z = side * 0.16;
      face.add(brow);
    }
    const limbs = Array.from({ length: 4 }, (_, i) => {
      const mesh = new THREE.Mesh(
        new THREE.CylinderGeometry(0.108, 0.116, 1, 14),
        skin,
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
      new THREE.SphereGeometry(0.036, 12, 10),
      material(0xb98569),
    );
    nose.position.set(0, 2.02, 0.25);
    face.add(nose);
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
    const rings = Array.from({ length: 4 }, (_, i) => {
      const ring = new THREE.Mesh(
        new THREE.TorusGeometry(0.55, 0.016, 6, 48, 4.9),
        new THREE.MeshBasicMaterial({
          color: i % 2 ? 0xff4b17 : 0xffdf69,
          transparent: true,
          blending: THREE.AdditiveBlending,
        }),
      );
      scene.add(ring);
      return ring;
    });
    const frames: Clip = [];
    let finishAt = 0,
      delivered = false,
      lastCapture = 0;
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
      const special = Boolean(current.strike?.special);
      const finishMove = current.strike?.move;
      const rising = special && finishMove?.endsWith("upper");
      const sweeping = special && finishMove?.endsWith("hook");
      const hand = finishMove?.startsWith("left") ? -1 : 1;
      const since = time - ownAt;
      const attack = arc(since / (special ? 1.55 : 1));
      const burst = special ? Math.max(0, 1 - since / 800) : 0;
      for (const [i, ring] of rings.entries()) {
        ring.visible = !reduced && burst > 0;
        if (!ring.visible) continue;
        const progress = 1 - burst;
        if (rising) {
          ring.position.set(
            hand * 0.15,
            0.75 + progress * 2.45 + i * 0.14,
            1.13,
          );
          ring.rotation.set(1.15 + i * 0.12, 0.35, burst * 8 + i);
        } else if (sweeping) {
          ring.position.set(
            hand * (0.87 - 1.6 * progress),
            1.76 + i * 0.08,
            1.47 - Math.sin(progress * Math.PI) * 0.6,
          );
          ring.rotation.set(1.52, hand * 0.19, hand * (burst * 6 + i));
        } else {
          ring.position.set(0.16, 1.86, 2.36 - progress * 2.65 - i * 0.17);
          ring.rotation.set(0.05, 0.1, burst * 5 + i);
        }
        ring.material.color.setHex(
          rising
            ? i % 2
              ? 0xff4712
              : 0xffd257
            : sweeping
              ? i % 2
                ? 0xac62ff
                : 0xf9bcff
              : i % 2
                ? 0x31caff
                : 0xddffff,
        );
        ring.scale.setScalar(0.65 + (1 - burst) * 1.4);
        ring.material.opacity = Math.min(1, burst * 2);
      }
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
      face.rotation.y += (shift * 0.43 - face.rotation.y) * ease;
      face.rotation.x = 0.06 + Math.sin(time / 350) * 0.022 - recoil * 0.15;
      body.rotation.y =
        (current.incoming?.move.startsWith("right") ? 1 : -1) * counter * 0.34;
      feet.forEach((part, i) => {
        const sign = i < 2 ? -1 : 1;
        part.position.z =
          sign * 0.13 + (i % 2 ? 0.1 : 0) + Math.sin(time / 460) * 0.05 * sign;
        part.rotation.y = sign * 0.19;
      });
      opponent.position.x +=
        (-enemySide * 0.6 + Math.sin(time / 800) * 0.12 - opponent.position.x) *
        ease;
      opponent.position.y +=
        ((current.stance === "duck" ? -0.38 : 0) +
          Math.sin(time / 420) * 0.025 +
          0.17 * tilt -
          opponent.position.y) *
        ease;
      opponent.position.z =
        0.35 - (special && !rising && !sweeping ? 0.38 : 0) * recoil;
      if (sweeping) opponent.position.x -= hand * recoil * 0.24 * ease;
      if (rising && current.strike?.hit && since < 800)
        opponent.position.y += 0.03 * attack * ease * 10;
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
          (sweeping ? -0.26 : 0.15) * reach +
          (hook ? 0.55 : 0) * swing;
        glove.position.set(
          shift * (1 - 0.68 * reach) + sign * x,
          camera.position.y -
            (guard ? 0.29 : 0.75) * (1 - reach) +
            (rising ? 0.82 : 0.36) * reach -
            (upper ? 0.52 : 0) * swing,
          2.4 - reach * (special && !rising && !sweeping ? 1.58 : 1.27),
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
      flash.intensity = reduced ? 0 : recoil * (special ? 11 : 4);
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
      if (!current.live && !current.ended) frames.length = 0;
      if (current.ended && !finishAt) finishAt = time;
      if (
        !delivered &&
        (current.live || current.ended) &&
        time - lastCapture >= 65
      ) {
        lastCapture = time;
        const canvas =
          frames.length >= 44
            ? frames.shift()!.canvas
            : document.createElement("canvas");
        const aspect = Math.max(0.55, Math.min(2, camera.aspect));
        const width = Math.round(Math.min(576, 480 * aspect) / 2) * 2;
        const height = Math.round(width / aspect / 2) * 2;
        if (canvas.width !== width || canvas.height !== height) {
          canvas.width = width;
          canvas.height = height;
        }
        const ctx = canvas.getContext("2d");
        if (ctx) {
          ctx.drawImage(renderer.domElement, 0, 0, width, height);
          if (burst > 0) {
            ctx.font = "bold italic 23px sans-serif";
            ctx.fillStyle = "#ffd256";
            ctx.shadowColor = "black";
            ctx.shadowBlur = 5;
            if (finishMove)
              ctx.fillText(finisher(finishMove), 18, height - 24, width - 36);
            ctx.shadowBlur = 0;
          }
          frames.push({ canvas, time });
        }
        if (finishAt && time - finishAt >= 930 && frames.length) {
          delivered = true;
          current.onClip(frames.filter((f) => time - f.time <= 4100));
        }
      }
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
