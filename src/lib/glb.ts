const GLB_MAGIC = 0x46546c67;
const JSON_CHUNK_TYPE = 0x4e4f534a;

export type BoundingBox = {
  min: [number, number, number];
  max: [number, number, number];
};

export function isSupportedModelFileName(fileName: string) {
  const lower = fileName.toLowerCase();
  return lower.endsWith(".glb") || lower.endsWith(".gltf");
}

export function getModelMimeType(fileNameOrObjectKey: string) {
  const lower = fileNameOrObjectKey.toLowerCase();
  if (lower.endsWith(".gltf")) {
    return "model/gltf+json";
  }
  return "model/gltf-binary";
}

export function parseModelAndExtractBounds(fileName: string, buffer: Buffer): {
  bbox: BoundingBox;
  vertexAccessorCount: number;
  totalBytes: number;
} {
  const lower = fileName.toLowerCase();
  if (lower.endsWith(".gltf")) {
    return parseGltfAndExtractBounds(buffer);
  }
  if (lower.endsWith(".glb")) {
    return parseGlbAndExtractBounds(buffer);
  }

  throw new Error("Unsupported file format. Please upload a .glb or .gltf file");
}

export function parseGlbAndExtractBounds(buffer: Buffer): {
  bbox: BoundingBox;
  vertexAccessorCount: number;
  totalBytes: number;
} {
  if (buffer.length < 20) {
    throw new Error("GLB file too small to be valid");
  }

  const magic = buffer.readUInt32LE(0);
  const version = buffer.readUInt32LE(4);
  const declaredLength = buffer.readUInt32LE(8);

  if (magic !== GLB_MAGIC) {
    throw new Error("Unsupported file format. Please upload a .glb file");
  }

  if (version !== 2) {
    throw new Error("Only GLB 2.0 files are supported");
  }

  if (declaredLength !== buffer.length) {
    throw new Error("GLB length mismatch. File may be corrupted");
  }

  const chunkLength = buffer.readUInt32LE(12);
  const chunkType = buffer.readUInt32LE(16);
  if (chunkType !== JSON_CHUNK_TYPE) {
    throw new Error("GLB JSON chunk missing");
  }

  const jsonStart = 20;
  const jsonEnd = jsonStart + chunkLength;
  if (jsonEnd > buffer.length) {
    throw new Error("GLB JSON chunk out of range");
  }

  const jsonText = buffer.subarray(jsonStart, jsonEnd).toString("utf8").trim();
  const gltf = JSON.parse(jsonText) as {
    accessors?: Array<{ min?: number[]; max?: number[]; type?: string }>;
  };

  const bounds = gltf.accessors
    ?.filter((a) => a.type === "VEC3" && a.min?.length === 3 && a.max?.length === 3)
    .map((a) => ({ min: a.min as [number, number, number], max: a.max as [number, number, number] }));

  const bbox = aggregateBounds(bounds ?? []);
  ensureBoundsSafe(bbox);

  return {
    bbox,
    vertexAccessorCount: bounds?.length ?? 0,
    totalBytes: buffer.length,
  };
}

export function parseGltfAndExtractBounds(buffer: Buffer): {
  bbox: BoundingBox;
  vertexAccessorCount: number;
  totalBytes: number;
} {
  if (buffer.length < 2) {
    throw new Error("glTF file too small to be valid");
  }

  const jsonText = buffer.toString("utf8");
  const gltf = JSON.parse(jsonText) as {
    accessors?: Array<{ min?: number[]; max?: number[]; type?: string }>;
    buffers?: Array<{ uri?: string }>;
    images?: Array<{ uri?: string }>;
  };

  ensureNoExternalUris(gltf.buffers?.map((bufferEntry) => bufferEntry.uri));
  ensureNoExternalUris(gltf.images?.map((imageEntry) => imageEntry.uri));

  const bounds = gltf.accessors
    ?.filter((a) => a.type === "VEC3" && a.min?.length === 3 && a.max?.length === 3)
    .map((a) => ({ min: a.min as [number, number, number], max: a.max as [number, number, number] }));

  const bbox = aggregateBounds(bounds ?? []);
  ensureBoundsSafe(bbox);

  return {
    bbox,
    vertexAccessorCount: bounds?.length ?? 0,
    totalBytes: buffer.length,
  };
}

function aggregateBounds(parts: BoundingBox[]): BoundingBox {
  if (parts.length === 0) {
    return {
      min: [0, 0, 0],
      max: [0, 0, 0],
    };
  }

  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];

  for (const part of parts) {
    for (let i = 0; i < 3; i += 1) {
      min[i] = Math.min(min[i], part.min[i]);
      max[i] = Math.max(max[i], part.max[i]);
    }
  }

  return { min, max };
}

function ensureBoundsSafe(bbox: BoundingBox) {
  const values = [...bbox.min, ...bbox.max];
  for (const value of values) {
    if (!Number.isFinite(value)) {
      throw new Error("Model bounds contain non-finite values");
    }

    if (Math.abs(value) > 100000) {
      throw new Error("Model appears too large or malformed");
    }
  }
}

function ensureNoExternalUris(uris: Array<string | undefined> | undefined) {
  if (!uris) {
    return;
  }

  for (const uri of uris) {
    if (!uri) {
      continue;
    }

    if (!uri.startsWith("data:")) {
      throw new Error(
        "This .gltf references external files. Please export as .glb from Polycam, or use embedded .gltf resources.",
      );
    }
  }
}
