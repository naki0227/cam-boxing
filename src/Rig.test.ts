import { readFileSync } from "node:fs";
import { it, expect, vi } from "vitest";
import { Vector3 } from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { ids } from "./fighters";
import { loadBoxer, disposeBoxer } from "./Rig";

it.each(ids)("%s can box with the shipped skeleton", async (id) => {
  const bytes = readFileSync("public/fighters/" + id + ".glb");
  // Keep geometry and skinning intact, omit browser-only texture decoding.
  const length = bytes.readUInt32LE(12);
  const json = JSON.parse(bytes.toString("utf8", 20, 20 + length));
  for (const mat of json.materials)
    delete mat.pbrMetallicRoughness.baseColorTexture;
  const chunk = Buffer.from(JSON.stringify(json));
  expect(chunk.length).toBeLessThanOrEqual(length);
  bytes.fill(32, 20, 20 + length);
  chunk.copy(bytes, 20);
  const mock = vi
    .spyOn(GLTFLoader.prototype, "loadAsync")
    .mockImplementation(function (this: GLTFLoader) {
      return this.parseAsync(Uint8Array.from(bytes).buffer, "");
    });
  try {
    const { root, update } = await loadBoxer(id);
    const position = (suffix: string) =>
      root
        .getObjectByName("mixamorig" + suffix)!
        .getWorldPosition(new Vector3());
    for (const side of ["Left", "Right"]) {
      update(0, 0.2, 0, false, false, 0, 0, "", 0);
      const rest = position(side + "Hand");
      update(0, 0.2, 0, false, false, 0, 1, side.toLowerCase() + "_punch", 0);
      expect(position(side + "Hand").z).toBeGreaterThan(rest.z + 0.12);
    }
    const head = position("Head");
    update(0, 0.3, 0, true, false, 0, 0, "", 0);
    expect(position("Head").y).toBeLessThan(head.y - 0.1);
    disposeBoxer(root);
  } finally {
    mock.mockRestore();
  }
});
