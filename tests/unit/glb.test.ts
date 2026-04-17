import { describe, expect, it } from "vitest";
import { parseGlbAndExtractBounds, parseGltfAndExtractBounds } from "@/lib/glb";

function createMinimalGlb(): Buffer {
  const json = {
    asset: { version: "2.0" },
    accessors: [
      {
        type: "VEC3",
        min: [-1, -2, -3],
        max: [4, 5, 6],
      },
    ],
  };

  const jsonString = JSON.stringify(json);
  const jsonBytes = Buffer.from(jsonString, "utf8");
  const paddedJsonLength = Math.ceil(jsonBytes.length / 4) * 4;
  const paddedJson = Buffer.alloc(paddedJsonLength, 0x20);
  jsonBytes.copy(paddedJson);

  const totalLength = 12 + 8 + paddedJsonLength;
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(totalLength, 8);

  const chunkHeader = Buffer.alloc(8);
  chunkHeader.writeUInt32LE(paddedJsonLength, 0);
  chunkHeader.writeUInt32LE(0x4e4f534a, 4);

  return Buffer.concat([header, chunkHeader, paddedJson]);
}

describe("glb inspection", () => {
  it("extracts bounding box from accessor min/max", () => {
    const glb = createMinimalGlb();
    const result = parseGlbAndExtractBounds(glb);
    expect(result.bbox.min).toEqual([-1, -2, -3]);
    expect(result.bbox.max).toEqual([4, 5, 6]);
  });

  it("rejects invalid magic", () => {
    const bad = Buffer.from("not-a-glb");
    expect(() => parseGlbAndExtractBounds(bad)).toThrow();
  });
});

describe("gltf inspection", () => {
  it("extracts bounding box from accessor min/max", () => {
    const gltf = Buffer.from(
      JSON.stringify({
        asset: { version: "2.0" },
        accessors: [
          {
            type: "VEC3",
            min: [-3, -2, -1],
            max: [7, 8, 9],
          },
        ],
      }),
      "utf8",
    );

    const result = parseGltfAndExtractBounds(gltf);
    expect(result.bbox.min).toEqual([-3, -2, -1]);
    expect(result.bbox.max).toEqual([7, 8, 9]);
  });

  it("rejects external resource references", () => {
    const gltf = Buffer.from(
      JSON.stringify({
        asset: { version: "2.0" },
        buffers: [{ uri: "scene.bin" }],
      }),
      "utf8",
    );

    expect(() => parseGltfAndExtractBounds(gltf)).toThrow(/external files/i);
  });
});
