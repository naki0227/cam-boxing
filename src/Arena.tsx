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
    scene.background = new THREE.Color("#10162a");
    scene.fog = new THREE.Fog("#10162a", 9, 18);
    const camera = new THREE.PerspectiveCamera(65, 1, 0.1, 100);
    camera.position.set(0, 1.65, 4);
    camera.lookAt(0, 1.4, 0);
    const renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    element.appendChild(renderer.domElement);
    scene.add(new THREE.HemisphereLight(0xb9d4ff, 0x24283a, 2));
    const light = new THREE.DirectionalLight(0xffcfa1, 2.5);
    light.position.set(-2, 6, 4);
    scene.add(light);

    const material = (color: number) =>
      new THREE.MeshStandardMaterial({ color, roughness: 0.65 });
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(30, 30),
      material(0x273347),
    );
    floor.rotation.x = -Math.PI / 2;
    scene.add(floor);
    const ring = new THREE.Mesh(
      new THREE.PlaneGeometry(7, 7),
      material(0x3b526a),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.01;
    scene.add(ring);
    for (const z of [-3.4, 3.4]) {
      for (const y of [0.5, 0.9, 1.3]) {
        const rope = new THREE.Mesh(
          new THREE.BoxGeometry(7, 0.035, 0.035),
          material(0xe0e8ef),
        );
        rope.position.set(0, y, z);
        scene.add(rope);
      }
    }
    const opponent = new THREE.Group();
    opponent.position.z = -0.5;
    const body = new THREE.Mesh(
      new THREE.CapsuleGeometry(0.36, 0.75, 6, 12),
      material(0x426b9b),
    );
    body.position.y = 1.25;
    opponent.add(body);
    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.24, 20, 16),
      material(0xd3a47f),
    );
    head.position.y = 2.05;
    opponent.add(head);
    const gloveMaterial = material(0xd84950);
    const gloves = [-1, 1].map((side) => {
      const glove = new THREE.Mesh(
        new THREE.SphereGeometry(0.18, 16, 12),
        gloveMaterial,
      );
      glove.position.set(side * 0.42, 1.65, 0.35);
      opponent.add(glove);
      return glove;
    });
    scene.add(opponent);
    const ownGloves = [-1, 1].map((side) => {
      const glove = new THREE.Mesh(
        new THREE.SphereGeometry(0.26, 16, 12),
        material(0x66c9e1),
      );
      glove.position.set(side * 0.85, 0.45, 2.5);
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
      opponent.position.y = current.stance === "duck" ? -0.4 : 0;
      opponent.rotation.z =
        current.stance === "weave_left"
          ? 0.17
          : current.stance === "weave_right"
            ? -0.17
            : 0;
      opponent.scale.setScalar(current.enemyHP === 0 ? 0.7 : 1);
      gloves[0].position.z = current.stance === "left_punch" ? 1.1 : 0.35;
      gloves[1].position.z = current.stance === "right_punch" ? 1.1 : 0.35;
      ownGloves[0].position.z = current.event === "left_punch" ? 1.5 : 2.5;
      ownGloves[1].position.z = current.event === "right_punch" ? 1.5 : 2.5;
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
