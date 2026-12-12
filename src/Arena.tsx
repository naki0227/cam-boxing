import { useEffect, useRef } from "react";
import * as THREE from "three";
import type { Action } from "./motion";

type Props = { stance: Action; enemyHP: number; event: string };

export function Arena({ stance, enemyHP, event }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const state = useRef({ stance, enemyHP, event });
  state.current = { stance, enemyHP, event };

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
      material(0x455c70),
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
    const opponent = new THREE.Group();
    opponent.position.z = 0.35;
    const body = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.38, 0.68, 8, 16),
      material(0x254d73),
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
      const upperArm = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.12, 0.43, 6, 12),
        material(0xc99572),
      );
      upperArm.position.set(side * 0.42, 1.45, 0.12);
      upperArm.rotation.z = side * 0.3;
      opponent.add(upperArm);
    }
    const nose = new THREE.Mesh(
      new THREE.SphereGeometry(0.055, 12, 10),
      material(0xb98569),
    );
    nose.position.set(0, 2.02, 0.25);
    opponent.add(nose);
    const gloveMaterial = material(0xff624f);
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
        material(0x75d6d4),
      );
      glove.position.set(side * 0.82, 0.55, 2.25);
      scene.add(glove);
      return glove;
    });

    let frame = 0;
    const resize = () => {
      const width = element.clientWidth;
      const height = element.clientHeight;
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(element);
    resize();
    const animate = (time: number) => {
      const current = state.current;
      opponent.position.x = Math.sin(time / 800) * 0.16;
      opponent.position.y =
        (current.stance === "duck" ? -0.38 : 0) + Math.sin(time / 420) * 0.025;
      opponent.rotation.z =
        current.stance === "weave_left"
          ? 0.17
          : current.stance === "weave_right"
            ? -0.17
            : 0;
      opponent.scale.setScalar(current.enemyHP === 0 ? 0.7 : 1);
      gloves[0].position.z = current.stance === "left_punch" ? 1.05 : 0.38;
      gloves[1].position.z = current.stance === "right_punch" ? 1.05 : 0.38;
      ownGloves[0].position.z = current.event === "left_punch" ? 1.4 : 2.25;
      ownGloves[1].position.z = current.event === "right_punch" ? 1.4 : 2.25;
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
      renderer.dispose();
      element.removeChild(renderer.domElement);
    };
  }, []);
  return (
    <div className="arena" ref={host} aria-label="一人称ボクシングリング" />
  );
}
