import { fighters, type Fighter } from "./fighters";
import * as T from "three";

const paint = (color: number, roughness = 0.56, metalness = 0) =>
  new T.MeshStandardMaterial({ color, roughness, metalness });
type Mat = T.MeshStandardMaterial;
function piece(
  parent: T.Object3D,
  geo: T.BufferGeometry,
  mat: Mat,
  x = 0,
  y = 0,
  z = 0,
) {
  const mesh = new T.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}
function oval(
  parent: T.Object3D,
  mat: Mat,
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
) {
  const m = piece(parent, new T.SphereGeometry(1, 16, 12), mat, x, y, z);
  m.scale.set(w, h, d);
  return m;
}
// Each ring describes height, width, depth and forward offset. Round the
// rectangular sections by varying the exponent of the superellipse.
function loft(rows: number[][], power = 0.85) {
  const geometry = new T.BufferGeometry(),
    vertices: number[] = [],
    indices: number[] = [];
  const n = 24;
  const signed = (v: number) => Math.sign(v) * Math.pow(Math.abs(v), power);
  rows.forEach(([y, w, d, z = 0], i) => {
    for (let j = 0; j < n; j++) {
      const a = (j * Math.PI * 2) / n;
      vertices.push(w * signed(Math.sin(a)), y, z + d * signed(Math.cos(a)));
      if (i) {
        const l = (i - 1) * n + j,
          r = (i - 1) * n + ((j + 1) % n);
        indices.push(l, r, l + n, l + n, r, r + n);
      }
    }
  });
  geometry.setIndex(indices);
  geometry.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
  geometry.computeVertexNormals();
  return geometry;
}
function line(parent: T.Object3D, mat: Mat, r: number, points: number[][]) {
  const path = new T.CatmullRomCurve3(
    points.map(([x, y, z]) => new T.Vector3(x, y, z)),
  );
  return piece(parent, new T.TubeGeometry(path, 14, r, 6, false), mat);
}

export function glove(
  parent: T.Object3D,
  sign: number,
  own: boolean,
  id: Fighter,
  gold = false,
) {
  const f = fighters[id];
  const root = new T.Group(),
    shell = new T.Group();
  parent.add(root);
  root.add(shell);
  const size = own ? 0.292 : 0.18;
  shell.scale.set(sign * size, size, size);
  const hide = gold ? paint(0xffb119, 0.28, 0.28) : paint(f.color, 0.31, 0.09);
  const dark = paint(gold ? 0x241811 : f.color, 0.45);
  dark.color.multiplyScalar(0.16);
  const cuff = paint(0x111521, 0.4);
  const piping = paint(gold ? 0xffdb74 : f.trim, 0.34, 0.18);
  const ivory = paint(gold ? 0x191209 : 0xfff9ed, 0.4);
  piece(
    shell,
    loft(
      [
        [-0.96, 0.55, 0.47],
        [-0.69, 0.73, 0.62],
        [-0.29, 0.91, 0.74],
        [0.18, 1, 0.83],
        [0.6, 0.99, 0.81],
        [0.88, 0.9, 0.68],
        [1.06, 0.62, 0.44],
        [1.11, 0.02, 0.02],
      ],
      0.68,
    ),
    hide,
  );
  const thumb = oval(shell, hide, -0.81, -0.24, -0.07, 0.365, 0.69, 0.43);
  thumb.rotation.z = 0.32;
  oval(shell, dark, -0.59, -0.35, -0.35, 0.34, 0.58, 0.39).rotation.z = 0.32;
  piece(
    shell,
    loft(
      [
        [-1.76, 0.01, 0.01],
        [-1.76, 0.635, 0.57],
        [-1.68, 0.69, 0.62],
        [-0.91, 0.75, 0.65],
        [-0.8, 0.64, 0.53],
      ],
      0.75,
    ),
    cuff,
  );
  for (const y of [-1.69, -0.98]) {
    const w = y < -1.2 ? 0.705 : 0.76;
    piece(
      shell,
      loft(
        [
          [y, w, w * 0.91],
          [y + 0.055, w, w * 0.91],
        ],
        0.75,
      ),
      piping,
    );
  }
  for (const side of [-1, 1]) {
    line(shell, dark, 0.023, [
      [side * 0.47, -0.85, 0.45],
      [side * 0.68, -0.35, 0.54],
      [side * 0.81, 0.15, 0.589],
      [side * 0.81, 0.65, 0.53],
      [side * 0.63, 0.98, 0.36],
    ]);
  }
  if (gold) {
    for (const y of [-0.74, -0.64])
      piece(
        shell,
        loft(
          [
            [y, 0.74, 0.625],
            [y + 0.045, 0.77, 0.646],
          ],
          0.68,
        ),
        dark,
      );
    line(shell, dark, 0.025, [
      [-0.49, 0.42, 0.701],
      [0, 0.68, 0.795],
      [0.49, 0.42, 0.701],
    ]);
    line(shell, dark, 0.025, [
      [-0.46, -0.29, 0.665],
      [0, -0.49, 0.735],
      [0.46, -0.29, 0.665],
    ]);
  }
  // Embossed three-slash club insignia on the back of the hand.
  for (let i = -1; i <= 1; i++) {
    const x = i * 0.208;
    line(shell, ivory, 0.064, [
      [x - 0.096, -0.22, 0.754],
      [x, 0.019, 0.817],
      [x + 0.125, 0.35, 0.822],
    ]);
  }
  piece(shell, new T.BoxGeometry(0.78, 0.29, 0.04), dark, 0, -1.32, 0.613);
  for (let i = -1; i <= 1; i++)
    piece(
      shell,
      new T.BoxGeometry(0.094, 0.18, 0.04),
      piping,
      i * 0.17,
      -1.32,
      0.64,
    ).rotation.z = -0.25;
  return root;
}

export function boxer(parent: T.Scene, id: Fighter) {
  const f = fighters[id],
    hair = paint(f.hair);
  const root = new T.Group(),
    torso = new T.Group(),
    head = new T.Group();
  parent.add(root);
  root.add(torso);
  torso.add(head);
  torso.position.y = 1;
  head.position.set(0, 1.03, 0.105);
  const skin = paint(f.skin),
    shade = paint(f.skin),
    navy = paint(0x0c172e, 0.51),
    gold = paint(f.trim, 0.33, 0.36),
    black = paint(0x0b0b15),
    white = paint(0xf8eee3),
    blue = paint(f.color);
  shade.color.multiplyScalar(0.4);
  piece(
    torso,
    loft([
      [-0.1, 0.27, 0.19],
      [0.12, 0.275, 0.18],
      [0.31, 0.335, 0.205],
      [0.48, 0.406, 0.244],
      [0.58, 0.43, 0.24],
      [0.65, 0.405, 0.195],
      [0.71, 0.255, 0.154],
      [0.75, 0.145, 0.132],
    ]),
    navy,
  );
  oval(torso, skin, 0, 0.75, 0, 0.137, 0.23, 0.145);
  line(torso, gold, 0.012, [
    [-0.17, 0.723, 0.09],
    [0, 0.597, 0.244],
    [0.17, 0.723, 0.09],
  ]);
  for (const s of [-1, 1]) {
    oval(torso, skin, s * 0.399, 0.552, 0.009, 0.163, 0.174, 0.167);
    line(torso, gold, 0.012, [
      [s * 0.298, 0.67, 0.127],
      [s * 0.318, 0.515, 0.174],
      [s * 0.24, 0.3, 0.156],
      [s * 0.195, 0.025, 0.141],
    ]);
    oval(torso, navy, s * 0.162, 0.523, 0.134, 0.189, 0.109, 0.114);
  }
  for (let i = -1; i <= 1; i++)
    piece(
      torso,
      new T.BoxGeometry(0.029, 0.103, 0.017),
      white,
      0.037 * i,
      0.441,
      0.247,
    ).rotation.z = -0.26;
  piece(
    root,
    loft(
      [
        [0.83, 0.315, 0.215],
        [0.96, 0.31, 0.213],
        [1.045, 0.286, 0.198],
      ],
      0.76,
    ),
    blue,
  );
  piece(
    root,
    loft(
      [
        [0.946, 0.317, 0.219],
        [1.033, 0.299, 0.211],
      ],
      0.76,
    ),
    gold,
  );
  piece(root, new T.BoxGeometry(0.183, 0.102, 0.026), navy, 0, 0.986, 0.22);
  for (let i = -1; i <= 1; i++)
    piece(
      root,
      new T.BoxGeometry(0.023, 0.062, 0.012),
      gold,
      0.04 * i,
      0.987,
      0.237,
    ).rotation.z = -0.26;

  // Chin, cheeks and brow share a continuous tapered profile.
  piece(
    head,
    loft(
      [
        [-0.234, 0.036, 0.05, 0.094],
        [-0.21, 0.091, 0.113, 0.064],
        [-0.143, 0.161, 0.156, 0.018],
        [-0.049, 0.185, 0.186, 0.015],
        [0.039, 0.202, 0.195],
        [0.147, 0.201, 0.19],
        [0.213, 0.145, 0.152],
        [0.24, 0.01, 0.01],
      ],
      0.82,
    ),
    skin,
  );
  oval(head, skin, 0, -0.039, 0.195, 0.032, 0.059, 0.035);
  oval(head, shade, 0, -0.076, 0.208, 0.033, 0.009, 0.014);
  line(head, black, 0.007, [
    [-0.076, -0.128, 0.167],
    [0, -0.122, 0.183],
    [0.075, -0.131, 0.167],
  ]);
  for (const s of [-1, 1]) {
    oval(head, skin, s * 0.196, -0.015, 0, 0.034, 0.066, 0.039);
    oval(head, shade, s * 0.204, -0.017, 0.024, 0.018, 0.043, 0.019);
    const eye = oval(head, white, s * 0.086, 0.024, 0.18, 0.061, 0.021, 0.015);
    eye.rotation.y = s * 0.31;
    eye.rotation.z = s * 0.15;
    oval(head, black, s * 0.075, 0.025, 0.195, 0.016, 0.019, 0.009);
    line(head, black, 0.015, [
      [s * 0.023, 0.043, 0.202],
      [s * 0.081, 0.066, 0.193],
      [s * 0.136, 0.083, 0.162],
      [s * 0.156, 0.072, 0.141],
    ]);
    line(head, shade, 0.005, [
      [s * 0.07, -0.012, 0.19],
      [s * 0.126, -0.006, 0.16],
    ]);
  }
  piece(
    head,
    loft([
      [0.105, 0.213, 0.207],
      [0.188, 0.219, 0.216],
      [0.259, 0.173, 0.168],
      [0.281, 0.008, 0.008],
    ]),
    hair,
  );
  piece(
    head,
    loft([
      [0.11, 0.219, 0.212],
      [0.16, 0.222, 0.221],
    ]),
    blue,
  );
  piece(
    head,
    loft([
      [0.112, 0.221, 0.214],
      [0.12, 0.222, 0.217],
    ]),
    gold,
  );
  if (id === "kai" || id === "oni")
    for (let i = 0; i < 15; i++) {
      const a = i * 2.4;
      const lock = oval(
        head,
        hair,
        0.148 * Math.sin(a),
        0.225 + 0.03 * Math.sin(3 * a),
        0.145 * Math.cos(a),
        0.069,
        0.13,
        0.074,
      );
      lock.rotation.z = 0.38 - 0.44 * Math.sin(a);
      lock.rotation.x = 0.44 * Math.cos(a);
    }

  if (id === "ren") {
    oval(head, blue, 0, 0.275, -0.083, 0.092, 0.055, 0.09);
    oval(head, hair, 0, 0.34, -0.122, 0.119, 0.093, 0.11);
    for (const side of [-1, 1])
      oval(
        head,
        hair,
        0.188 * side,
        0.092,
        0.094,
        0.039,
        0.152,
        0.044,
      ).rotation.z = 0.19 * side;
  }
  if (id === "oni" || id === "vex") {
    piece(
      head,
      loft([
        [-0.212, 0.083, 0.107, 0.059],
        [-0.13, 0.177, 0.17, 0.04],
        [-0.036, 0.21, 0.21, 0.026],
        [-0.012, 0.188, 0.201, 0.024],
      ]),
      navy,
    );
    for (const side of [-1, 1]) {
      line(head, blue, 0.014, [
        [0, -0.135, 0.213],
        [side * 0.089, -0.08, 0.223],
        [side * 0.176, -0.041, 0.165],
      ]);
      if (id === "oni") {
        piece(
          head,
          new T.ConeGeometry(0.059, 0.227, 10),
          gold,
          side * 0.145,
          0.245,
          0.167,
        ).rotation.z = -side * 0.36;
        piece(
          head,
          new T.ConeGeometry(0.022, 0.081, 8),
          white,
          side * 0.067,
          -0.079,
          0.226,
        );
      }
    }
    if (id === "vex") {
      piece(
        head,
        loft([
          [-0.01, 0.218, 0.219, 0.022],
          [0.083, 0.223, 0.222, 0.02],
        ]),
        black,
      );
      const neon = paint(f.trim);
      neon.emissive.setHex(f.trim);
      line(head, neon, 0.009, [
        [-0.18, 0.052, 0.176],
        [-0.117, 0.041, 0.222],
        [0, 0.015, 0.251],
        [0.117, 0.041, 0.222],
        [0.18, 0.052, 0.176],
      ]);
    }
  }
  if (id === "sol") {
    piece(
      head,
      loft([
        [0.153, 0.226, 0.225],
        [0.216, 0.224, 0.225],
      ]),
      gold,
    );
    for (let i = 0; i < 10; i++) {
      const angle = (i * Math.PI) / 5;
      piece(
        head,
        new T.ConeGeometry(0.065, i === 0 ? 0.203 : 0.145, 5),
        gold,
        0.19 * Math.sin(angle),
        0.259,
        0.19 * Math.cos(angle),
      );
    }
    piece(head, new T.OctahedronGeometry(0.043), blue, 0, 0.19, 0.23);
  }
  const gloves = [glove(torso, -1, false, id), glove(torso, 1, false, id)];
  const up = new T.Vector3(0, 1, 0),
    dir = new T.Vector3();
  function align(mesh: T.Mesh, a: T.Vector3, b: T.Vector3) {
    mesh.position.copy(a);
    dir.subVectors(b, a);
    mesh.scale.y = dir.length();
    mesh.quaternion.setFromUnitVectors(up, dir.normalize());
  }
  const sides = [-1, 1].map((s, i) => {
    const bicep = piece(
      torso,
      loft([
        [0, 0.116, 0.12],
        [0.41, 0.135, 0.139],
        [0.75, 0.104, 0.11],
        [1, 0.089, 0.09],
      ]),
      skin,
    );
    const forearm = piece(
      torso,
      loft([
        [0, 0.085, 0.085],
        [0.24, 0.109, 0.11],
        [0.65, 0.08, 0.08],
        [1, 0.064, 0.064],
      ]),
      skin,
    );
    const joint = oval(torso, skin, 0, 0, 0, 0.092, 0.093, 0.093);
    const shorts = piece(
      root,
      loft([
        [0, 0.156, 0.194],
        [0.54, 0.175, 0.18],
        [1, 0.177, 0.169],
      ]),
      navy,
    );
    piece(
      shorts,
      loft([
        [0.9, 0.18, 0.173],
        [0.985, 0.181, 0.173],
      ]),
      gold,
    );
    piece(
      shorts,
      new T.BoxGeometry(0.04, 0.9, 0.06),
      blue,
      s * 0.162,
      0.46,
      0.049,
    );
    const calf = piece(
      root,
      loft([
        [0, 0.091, 0.096],
        [0.33, 0.104, 0.106],
        [0.85, 0.06, 0.065],
        [1, 0.068, 0.069],
      ]),
      skin,
    );
    const thighSkin = piece(
      root,
      loft([
        [0, 0.14, 0.14],
        [1, 0.108, 0.104],
      ]),
      skin,
    );
    const kneecap = oval(root, skin, 0, 0, 0, 0.113, 0.117, 0.117);
    const boot = new T.Group();
    root.add(boot);
    piece(
      boot,
      loft(
        [
          [-0.115, 0.103, 0.18, 0.06],
          [-0.078, 0.11, 0.19, 0.058],
          [-0.011, 0.104, 0.164, 0.04],
          [0.05, 0.089, 0.112],
          [0.145, 0.084, 0.093],
        ],
        0.68,
      ),
      navy,
    );
    piece(
      boot,
      loft(
        [
          [-0.118, 0.106, 0.188, 0.06],
          [-0.092, 0.112, 0.196, 0.058],
        ],
        0.7,
      ),
      white,
    );
    for (let j = 0; j < 3; j++)
      piece(
        boot,
        new T.BoxGeometry(0.111, 0.012, 0.025),
        gold,
        0,
        0.045 + j * 0.031,
        0.109 - j * 0.008,
      );
    const hip = new T.Vector3(),
      knee = new T.Vector3(),
      ankle = new T.Vector3(),
      thigh = new T.Vector3(),
      elbow = new T.Vector3(),
      shoulder = new T.Vector3(s * 0.392, 0.55, 0.02);
    let step = 0;
    return (
      t: number,
      duck: number,
      move: number,
      travel: number,
      reach: number,
      hook: boolean,
      upper: boolean,
      guard: number,
      dt: number,
    ) => {
      const beat = Math.sin(t * 0.004 + s * 0.65);
      step += (move - step) * (1 - Math.exp(-dt * (s * move > 0 ? 19 : 8)));
      const lift = Math.min(0.1, Math.abs(move - step) * 0.21);
      ankle.set(
        s * 0.293 + (step - move) * 0.18,
        0.122 + lift - duck,
        s * 0.172,
      );
      hip.set(s * 0.144, 0.915, 0.013);
      knee.set(
        s * (0.244 + duck * -0.1),
        0.534 - duck * 0.44,
        0.144 + s * 0.139 - duck * 0.47 + lift,
      );
      thigh.lerpVectors(hip, knee, 0.73);
      align(thighSkin, hip, knee);
      align(shorts, hip, thigh);
      align(calf, knee, ankle);
      kneecap.position.copy(knee);
      boot.position.copy(ankle);
      boot.rotation.y = s * 0.32;
      boot.rotation.x = -lift * 2;
      const swing = Math.sin(reach * Math.PI);
      const hand = gloves[i];
      hand.position.set(
        s * (0.312 - 0.171 * guard - 0.23 * reach + (hook ? 0.43 : 0) * swing),
        0.851 +
          0.04 * beat +
          guard * 0.151 +
          reach * 0.078 -
          (upper ? 0.48 : 0) * swing,
        0.411 + s * 0.046 + 0.024 * beat + reach * 0.66,
      );
      hand.rotation.set(
        -reach * 1.33,
        -s * (0.18 + travel * 0.16),
        s * (0.19 + reach * (hook ? 1 : 0.11)),
      );
      elbow.set(
        s * (0.365 + swing * (hook ? 0.336 : 0.085)),
        0.175 + 0.361 * reach + 0.045 * beat,
        0.193 + reach * 0.377,
      );
      joint.position.copy(elbow);
      align(bicep, shoulder, elbow);
      align(forearm, elbow, hand.position);
    };
  });
  let guard = 0,
    duck = 0;
  function update(
    t: number,
    dt: number,
    move: number,
    low: boolean,
    block: boolean,
    travel: number,
    attack: number,
    reply: string,
    recoil: number,
  ) {
    const ease = 1 - Math.exp(-dt * 15);
    guard += ((block ? 1 : 0) - guard) * ease;
    duck += ((low ? -0.32 : 0) - duck) * ease;
    const sign = reply.startsWith("left") ? 1 : -1;
    const wave = Math.sin(t * 0.004);
    const height = duck + 0.026 * wave;
    root.position.y = height;
    torso.rotation.set(
      0.086 + 0.14 * -duck - 0.17 * recoil,
      -0.17 + sign * 0.59 * attack,
      -move * 0.088 + wave * 0.026,
    );
    torso.position.z = 0.02 + attack * 0.23;
    head.rotation.set(
      0.064 - 0.21 * recoil,
      travel * 0.35 - torso.rotation.y * 0.82,
      -torso.rotation.z * 0.55,
    );
    sides.forEach((side, i) =>
      side(
        t,
        height,
        move,
        travel,
        (i ? 1 : -1) === sign ? attack : 0,
        reply.endsWith("hook"),
        reply.endsWith("upper"),
        guard,
        dt,
      ),
    );
  }
  return { root, update };
}
