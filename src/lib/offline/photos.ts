"use client";

export type PendingPhotoUpload = {
  dataUrl: string;
  fileName: string;
  type: string;
};

export async function fileToPendingPhoto(file: File): Promise<PendingPhotoUpload> {
  const dataUrl = await readFileAsDataUrl(file);
  return {
    dataUrl,
    fileName: file.name || `photo-${Date.now()}.jpg`,
    type: file.type || "image/jpeg",
  };
}

export function pendingPhotoToFile(photo: PendingPhotoUpload): File {
  const blob = dataUrlToBlob(photo.dataUrl, photo.type);
  return new File([blob], photo.fileName, {
    type: photo.type || blob.type || "image/jpeg",
  });
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === "string") {
        resolve(reader.result);
        return;
      }
      reject(new Error("Could not read file"));
    };
    reader.onerror = () => reject(reader.error ?? new Error("Could not read file"));
    reader.readAsDataURL(file);
  });
}

function dataUrlToBlob(dataUrl: string, fallbackType: string): Blob {
  const [header, base64] = dataUrl.split(",", 2);
  const mimeMatch = header.match(/^data:(.*?);base64$/);
  const mimeType = mimeMatch?.[1] || fallbackType || "image/jpeg";

  const binary = atob(base64 ?? "");
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }
  return new Blob([bytes], { type: mimeType });
}
