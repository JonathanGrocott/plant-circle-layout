"use client";

import { useMemo, useState } from "react";
import { upload } from "@vercel/blob/client";

type Site = {
  id: string;
  name: string;
};

export function UploadModelCard({ sites }: { sites: Site[] }) {
  const [file, setFile] = useState<File | null>(null);
  const [siteName, setSiteName] = useState<string>(sites[0]?.name ?? "");
  const [siteAddress, setSiteAddress] = useState<string>("");
  const [units, setUnits] = useState<"meters" | "feet">("meters");
  const [status, setStatus] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);
  const disabled = useMemo(() => !file || !siteName.trim() || submitting, [file, siteName, submitting]);

  async function readApiError(response: Response, fallback: string) {
    const body = await response.json().catch(() => null);
    if (body && typeof body.error === "string" && body.error.trim()) {
      return body.error;
    }
    return `${fallback} (HTTP ${response.status})`;
  }

  const onSubmit = async () => {
    const trimmedSiteName = siteName.trim();
    if (!file || !trimmedSiteName) {
      return;
    }
    const lowerName = file.name.toLowerCase();
    if (!lowerName.endsWith(".glb") && !lowerName.endsWith(".gltf")) {
      setStatus("Please choose a .glb or .gltf file.");
      return;
    }

    const matchedSite = sites.find((site) => site.name.toLowerCase() === trimmedSiteName.toLowerCase());

    setSubmitting(true);
    setStatus("Creating upload session...");

    try {
      const uploadResponse = await fetch("/api/models/upload-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fileName: file.name,
          contentType: file.type || (lowerName.endsWith(".gltf") ? "model/gltf+json" : "model/gltf-binary"),
        }),
      });

      if (!uploadResponse.ok) {
        throw new Error(await readApiError(uploadResponse, "Failed to create upload session"));
      }

      const uploadData = (await uploadResponse.json()) as {
        uploadId: string;
        uploadUrl: string;
        uploadProvider?: "local" | "blob-client";
        uploadPathname?: string;
      };

      setStatus("Uploading model bytes...");
      if (uploadData.uploadProvider === "blob-client") {
        if (!uploadData.uploadPathname) {
          throw new Error("Upload session is missing blob pathname");
        }

        await upload(uploadData.uploadPathname, file, {
          access: "public",
          handleUploadUrl: uploadData.uploadUrl,
          clientPayload: JSON.stringify({ uploadId: uploadData.uploadId }),
          multipart: true,
        });
      } else {
        const putResponse = await fetch(uploadData.uploadUrl, {
          method: "PUT",
          headers: {
            "Content-Type": file.type || (lowerName.endsWith(".gltf") ? "model/gltf+json" : "model/gltf-binary"),
          },
          body: file,
        });

        if (!putResponse.ok) {
          throw new Error(await readApiError(putResponse, "Upload failed"));
        }
      }

      setStatus("Validating and finalizing model...");
      const finalizeResponse = await fetch("/api/models/finalize", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          uploadId: uploadData.uploadId,
          units,
          name: file.name,
          ...(matchedSite ? { siteId: matchedSite.id } : { siteName: trimmedSiteName, siteAddress: siteAddress.trim() || undefined }),
        }),
      });

      if (!finalizeResponse.ok) {
        throw new Error(await readApiError(finalizeResponse, "Finalize failed"));
      }

      const finalized = (await finalizeResponse.json()) as { planId: string };
      setStatus("Plan created successfully.");
      window.location.assign(`/plans/${finalized.planId}`);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Upload failed");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="overflow-hidden rounded-2xl border border-[#e7e5dc] bg-white shadow-sm">
      <div className="bg-[linear-gradient(110deg,rgba(255,255,255,0.74),rgba(255,255,255,0.9)),url('/brand/plantcircle-calatheas.jpg')] bg-cover bg-center px-5 py-5">
        <h2 className="text-2xl text-[#191415]">Import New Floor Plan (.glb / .gltf)</h2>
        <p className="mt-2 max-w-3xl text-sm text-[#191415]/80">
          Upload a GLB or embedded glTF exported from your scanner pipeline, then annotate planting positions and care tasks.
        </p>
      </div>
      <div className="plant-form-body p-5">
        <div className="grid gap-3 md:grid-cols-3">
          <label className="flex flex-col gap-1 text-sm text-[#191415]">
            Site Name
            <input
              id="site-name"
              className="rounded-md border border-[#d1d1d1] bg-white px-3 py-2"
              list="site-catalog"
              name="siteName"
              value={siteName}
              onChange={(event) => setSiteName(event.target.value)}
              placeholder="e.g. Soho Office - Floor 12"
            />
            <datalist id="site-catalog">
              {sites.map((site) => (
                <option key={site.id} value={site.name} />
              ))}
            </datalist>
            <p className="text-xs text-[#191415]/70">
              Enter a new site name to create it automatically, or pick an existing one from suggestions.
            </p>
          </label>

          <label className="flex flex-col gap-1 text-sm text-[#191415]">
            Site Address (Optional)
            <input
              id="site-address"
              className="rounded-md border border-[#d1d1d1] bg-white px-3 py-2"
              name="siteAddress"
              value={siteAddress}
              onChange={(event) => setSiteAddress(event.target.value)}
              placeholder="Client location address"
            />
          </label>

          <label className="flex flex-col gap-1 text-sm text-[#191415]">
            Units
            <select
              id="site-units"
              className="rounded-md border border-[#d1d1d1] bg-white px-3 py-2"
              name="units"
              value={units}
              onChange={(event) => setUnits(event.target.value as "meters" | "feet")}
            >
              <option value="meters">Meters</option>
              <option value="feet">Feet</option>
            </select>
          </label>

          <label className="flex flex-col gap-1 text-sm text-[#191415]">
            3D Model
            <input
              id="glb-model"
              className="rounded-md border border-[#d1d1d1] bg-white px-3 py-2"
              type="file"
              accept=".glb,.gltf,model/gltf-binary,model/gltf+json"
              name="glbFile"
              onChange={(event) => setFile(event.target.files?.[0] ?? null)}
            />
          </label>
        </div>

        <div className="mt-4 flex items-center gap-3">
          <button
            className="rounded-md bg-[#649084] px-4 py-2 text-sm font-medium text-white transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
            disabled={disabled}
            type="button"
            onClick={onSubmit}
          >
            {submitting ? "Working..." : "Create Plan"}
          </button>
          {status ? <p className="text-sm text-[#191415]/70">{status}</p> : null}
        </div>
      </div>
    </section>
  );
}
