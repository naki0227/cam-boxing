import type { Fighter } from "./fighters";
import { effects } from "./Impact";
import { boxer, glove as makeGlove } from "./Boxer";
import { finisher } from "./motion";
import { useEffect, useRef } from "react";
import * as THREE from "three";
import type { Action } from "./motion";

import type { Strike } from "./App";
import type { Clip } from "./Showtime";
type Props = {
  gold: boolean;
  preview: boolean;
  player: Fighter;
  rival: Fighter;
  onDraw: () => void;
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

function disposeMeshes(root: THREE.Object3D) {
  root.traverse((item) => {
    if (item instanceof THREE.Mesh) {
      item.geometry.dispose();
      const materials = Array.isArray(item.material)
        ? item.material
        : [item.material];
      materials.forEach((entry) => entry.dispose());
    }
  });
}
export function Arena(props: Props) {
  const host = useRef<HTMLDivElement>(null);
  const unavailable = useRef(false);
  const state = useRef(props);
  useEffect(() => {
    if (unavailable.current) state.current.onDraw();
  }, [props.rival]);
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
      unavailable.current = true;
      element.textContent = "3D表示にはWebGL 2が必要です";
      state.current.onDraw();
      return;
    }
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    element.appendChild(renderer.domElement);
    scene.add(new THREE.HemisphereLight(0xc9e2ff, 0x332135, 1.36));
    const light = new THREE.DirectionalLight(0xffddc0, 3.65);
    light.position.set(-3, 6, 4);
    scene.add(light);
    const rimLight = new THREE.DirectionalLight(0x7edfff, 5.2);
    rimLight.position.set(3, 3, -4);
    scene.add(rimLight);
    const edge = new THREE.DirectionalLight(0xff433b, 3.3);
    edge.position.set(-4, 2, -3);
    scene.add(edge);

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
          [0x090d1b, 0x131833, 0x08091a, 0x230f22, 0x060917][i % 5],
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
    const mapCanvas = document.createElement("canvas");
    mapCanvas.width = mapCanvas.height = 128;
    const brush = mapCanvas.getContext("2d")!;
    const gradient = brush.createRadialGradient(64, 64, 0, 64, 64, 64);
    gradient.addColorStop(0, "white");
    gradient.addColorStop(0.24, "#ffffff6a");
    gradient.addColorStop(1, "#ffffff00");
    brush.fillStyle = gradient;
    brush.fillRect(0, 0, 128, 128);
    const glowMap = new THREE.CanvasTexture(mapCanvas);
    for (const sign of [-1, 1]) {
      for (const x of [1.74, 2.74, 3.74, 4.74]) {
        const haze = new THREE.Sprite(
          new THREE.SpriteMaterial({
            map: glowMap,
            color: sign < 0 ? 0xff6744 : 0x62aeff,
            blending: THREE.AdditiveBlending,
            transparent: true,
            opacity: 0.56,
            depthWrite: false,
          }),
        );
        haze.position.set(x * sign, 2.92, -2.61);
        haze.scale.set(3.1, 2.7, 1);
        scene.add(haze);
      }
      for (const y of [0.58, 0.96, 1.34]) {
        const rope = new THREE.Mesh(
          new THREE.CylinderGeometry(0.021, 0.021, 6.8, 8),
          material(y === 0.96 ? 0xff4a37 : 0xe4ecfb),
        );
        rope.rotation.x = Math.PI / 2;
        rope.position.set(sign * 3.4, y, 0);
        scene.add(rope);
      }
      const pad = new THREE.Mesh(
        new THREE.CapsuleGeometry(0.17, 0.96, 4, 12),
        material(sign < 0 ? 0xcc142c : 0x2252cc),
      );
      pad.position.set(sign * 3.35, 1.05, -3.3);
      scene.add(pad);
    }
    let { player, rival, gold } = state.current;
    let fighter = boxer(scene, rival);
    // Keep a portrait up until the first rendered frame. Bound the wait on slow networks.
    const intro = document.createElement("div");
    intro.className = "ringIntro";
    element.appendChild(intro);
    let reveal = false;
    let timeout = 0;
    let request = 0;
    async function loadFighter(id: Fighter) {
      const version = ++request;
      clearTimeout(timeout);
      reveal = false;
      intro.hidden = false;
      intro.style.backgroundImage =
        'linear-gradient(0deg,#080910 1%,transparent 65%),url("/fighters/' +
        id +
        '.webp")';
      intro.textContent = id.toUpperCase() + "  /  入場中";
      timeout = window.setTimeout(() => {
        if (version === request) reveal = true;
      }, 5000);
      try {
        const { loadBoxer, disposeBoxer } = await import("./Rig");
        if (version !== request) return;
        const next = await loadBoxer(id);
        if (version !== request) {
          disposeBoxer(next.root);
          return;
        }
        next.root.position.copy(fighter.root.position);
        removeFighter();
        fighter = next;
        scene.add(fighter.root);
        release = () => disposeBoxer(next.root);
      } catch (error) {
        if (version === request) console.warn("Using local boxer", id, error);
      } finally {
        if (version === request) {
          clearTimeout(timeout);
          reveal = true;
        }
      }
    }
    let release: (() => void) | undefined;
    function removeFighter() {
      scene.remove(fighter.root);
      if (release) release();
      else disposeMeshes(fighter.root);
      release = undefined;
    }
    void loadFighter(rival);
    const shadow = new THREE.Mesh(
      new THREE.CircleGeometry(1.2, 32),
      new THREE.MeshBasicMaterial({
        color: 0x030515,
        map: glowMap,
        transparent: true,
        opacity: 0.92,
        depthWrite: false,
      }),
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.set(0, 0.03, 0.35);
    scene.add(shadow);
    const glovesFor = (player: Fighter) => [
      makeGlove(scene, -1, true, player, gold),
      makeGlove(scene, 1, true, player, gold),
    ];
    let ownGloves = glovesFor(player);
    const bulbs = new THREE.InstancedMesh(
      new THREE.SphereGeometry(0.051, 8, 6),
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
          2.74 + 0.18 * row,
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
    const fx = effects(element);
    const screen = (point: THREE.Vector3) => {
      point.project(camera);
      return {
        x: ((point.x + 1) * fx.canvas.width) / 2,
        y: ((1 - point.y) * fx.canvas.height) / 2,
      };
    };
    const resize = () => {
      const width = element.clientWidth;
      const height = element.clientHeight;
      if (!width || !height) return;
      fx.canvas.width = width;
      fx.canvas.height = height;
      camera.aspect = width / height;
      camera.fov = camera.aspect < 0.85 ? 60 : 48;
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
      // Retain the WebGL context, crowd and lighting when browsing the roster.
      if (current.rival !== rival) {
        removeFighter();
        rival = current.rival;
        fighter = boxer(scene, rival);
        void loadFighter(rival);
      }
      if (!intro.hidden && !reveal) {
        frame = requestAnimationFrame(animate);
        return;
      }
      if (current.player !== player || current.gold !== gold) {
        gold = current.gold;
        scene.remove(...ownGloves);
        ownGloves.forEach(disposeMeshes);
        player = current.player;
        ownGloves = glovesFor(player);
      }
      const opponent = fighter.root;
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
      const ko = current.enemyHP === 0;
      const hitTime = special ? 177 : 123;
      const freeze =
        current.strike?.hit && !reduced
          ? ko
            ? 150
            : special
              ? 92
              : current.strike.counter
                ? 73
                : 36
          : 0;
      // Only delay visual recovery. Input, round time and damage remain live.
      const localTime = since - Math.max(0, Math.min(freeze, since - hitTime));
      const attack = arc(localTime / (hitTime / 160));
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
      const impact = (localTime - hitTime) / (special ? 510 : 320);
      const recoil =
        current.strike?.hit && impact >= 0 ? Math.max(0, 1 - impact) : 0;
      const hurt = current.incoming?.hit ? arc(time - enemyAt) : 0;
      const step = side(current.own);
      shift +=
        (step * (current.own.startsWith("step") ? 0.75 : 0.38) - shift) * ease;
      camera.position.z =
        4.1 - (reduced ? 0 : recoil * (ko ? 0.34 : special ? 0.24 : 0.064));
      camera.position.x = shift;
      camera.position.y +=
        ((current.own === "duck" ? 1.22 : 1.63) - camera.position.y) * ease;
      camera.lookAt(
        shift * 0.43,
        current.preview ? 1.1 : 1.605 - (current.own === "duck" ? 0.22 : 0),
        0,
      );
      if (!reduced)
        camera.rotateZ(-shift * 0.08 + Math.sin(time * 0.06) * hurt * 0.026);
      const enemySide = side(current.stance);
      fall = ko && since > hitTime + freeze ? Math.min(1, fall + dt * 1.55) : 0;
      const tilt = fall * fall;
      fighter.update(
        time,
        dt,
        enemySide,
        current.stance === "duck",
        current.stance === "guard",
        shift,
        counter,
        current.incoming?.move ?? "",
        recoil,
      );
      opponent.position.x +=
        (-enemySide * 0.6 + Math.sin(time / 800) * 0.12 - opponent.position.x) *
        ease;
      opponent.position.y += tilt * 0.18;
      opponent.position.z =
        0.35 - (special && !rising && !sweeping ? 0.38 : 0) * recoil;
      if (sweeping) opponent.position.x -= hand * recoil * 0.24 * ease;
      if (rising && current.strike?.hit && since < 800)
        opponent.position.y += 0.03 * attack * ease * 10;
      opponent.rotation.z = enemySide * 0.16 + tilt * 0.29;
      opponent.rotation.x = -tilt * 1.52 - recoil * 0.14;
      opponent.rotation.y =
        current.preview && !reduced
          ? Math.sin(time * 0.0009) * 0.24
          : recoil * (current.strike?.move.startsWith("left") ? -0.24 : 0.24);
      shadow.position.x = opponent.position.x;
      for (const [i, glove] of ownGloves.entries()) {
        const sign = i === 0 ? -1 : 1;
        const move = current.strike?.move || "";
        const reach = move.startsWith(i ? "right" : "left") ? attack : 0;
        const charge = current.strike?.jabs === 2 && since < 720;
        glove.visible = !current.preview;
        glove.rotation.y = sign * (0.17 + reach * 0.21);

        const hook = move.endsWith("hook"),
          upper = move.endsWith("upper");
        const guard = current.own === "guard";
        glove.scale.setScalar(Math.min(1, camera.aspect * 1.45));
        const swing = Math.sin(reach * Math.PI);
        const x =
          (guard
            ? Math.min(0.58, camera.aspect * 0.81)
            : Math.min(0.96, camera.aspect * 0.91)) *
            (1 - reach) +
          (sweeping ? -0.26 : 0.15) * reach +
          (hook ? 0.55 : 0) * swing;
        glove.position.set(
          shift * (1 - 0.68 * reach) + sign * x,
          camera.position.y +
            (reduced
              ? 0
              : Math.sin(time * 0.005 + sign) * 0.025 + (charge ? 0.025 : 0)) -
            (guard ? 0.315 : 0.65) * (1 - reach) +
            (rising ? 0.67 : 0.36) * reach -
            (upper ? 0.52 : 0) * swing,
          2.06 - reach * (special && !rising && !sweeping ? 1.24 : 1.12),
        );
        glove.rotation.z = sign * (0.17 + (hook ? 1 : 0.2) * reach);
        glove.rotation.x = -reach * (upper ? 0.35 : 1.25);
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
      if (reveal) {
        reveal = false;
        intro.hidden = true;
        current.onDraw();
      }
      if (!reduced)
        fx.draw(
          time,
          since,
          hitTime,
          current.strike,
          ownGloves.map((g) => screen(g.position.clone())),
          screen(
            new THREE.Vector3(
              opponent.position.x,
              1.95,
              opponent.position.z + 0.32,
            ),
          ),
          ko,
        );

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
          if (!reduced) ctx.drawImage(fx.canvas, 0, 0, width, height);
          if (burst > 0) {
            ctx.font = "bold italic 23px sans-serif";
            ctx.fillStyle = "#ffd256";
            ctx.shadowColor = "black";
            ctx.shadowBlur = 5;
            if (finishMove)
              ctx.fillText(finisher(finishMove), 18, height - 24, width - 36);
            ctx.shadowBlur = 0;
          }
          frames.push({
            canvas,
            time,
            own: since <= 110 ? current.strike : undefined,
            enemy: time - enemyAt <= 110 ? current.incoming : undefined,
          });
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
      request++;
      clearTimeout(timeout);
      intro.remove();
      removeFighter();
      disposeMeshes(scene);
      crowd.dispose();
      phones.dispose();
      sparks.dispose();
      bulbs.dispose();
      glowMap.dispose();
      scene.traverse((item) => {
        if (item instanceof THREE.Sprite) item.material.dispose();
      });
      fx.canvas.remove();
      renderer.dispose();
      element.removeChild(renderer.domElement);
    };
  }, []);
  return (
    <div className="arena" ref={host} aria-label="一人称ボクシングリング" />
  );
}
