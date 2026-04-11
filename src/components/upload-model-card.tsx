"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";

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
  const router = useRouter();

  const disabled = useMemo(() => !file || !siteName.trim() || submitting, [file, siteName, submitting]);

  const onSubmit = async () => {
    const trimmedSiteName = siteName.trim();
    if (!file || !trimmedSiteName) {
      return;
    }

    const matchedSite = sites.find((site) => site.name.toLowerCase() === trimmedSiteName.toLowerCase());

    setSubmitting(true);
    setStatus("Creating upload session...");

    try {
      const uploadResponse = await fetch("/api/models/upload-url", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ fileName: file.name, contentType: file.type || "model/gltf-binary" }),
      });

      if (!uploadResponse.ok) {
        throw new Error("Failed to create upload session");
      }

      const uploadData = (await uploadResponse.json()) as {
        uploadId: string;
        uploadUrl: string;
      };

      setStatus("Uploading model bytes...");
      const putResponse = await fetch(uploadData.uploadUrl, {
        method: "PUT",
        headers: {
          "Content-Type": file.type || "model/gltf-binary",
        },
        body: file,
      });

      if (!putResponse.ok) {
        throw new Error("Upload failed");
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
        const body = await finalizeResponse.json().catch(() => null);
        throw new Error(body?.error ?? "Finalize failed");
      }

      const finalized = (await finalizeResponse.json()) as { planId: string };
      setStatus("Plan created successfully.");
      router.push(`/plans/${finalized.planId}`);
      router.refresh();
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Upload failed");
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section className="overflow-hidden rounded-2xl border border-[#3e6f63]/20 bg-[#f6f2e8]/95 shadow-lg">
      <div className="bg-[linear-gradient(110deg,rgba(47,59,53,0.7),rgba(47,59,53,0.35)),url('/brand/plantcircle-panel.jpg')] bg-cover bg-center px-5 py-5 text-white">
        <h2 className="text-2xl font-semibold">Import New Floor Plan (.glb)</h2>
        <p className="mt-2 max-w-3xl text-sm text-white/90">
          Upload a GLB exported from your scanner pipeline, then annotate planting positions and care tasks.
        </p>
      </div>
      <div className="p-5">
        <div className="grid gap-3 md:grid-cols-3">
          <label className="flex flex-col gap-1 text-sm text-[#2f3b35]">
            Site Name
            <input
              className="rounded-md border border-emerald-900/20 px-3 py-2"
              list="site-catalog"
              value={siteName}
              onChange={(event) => setSiteName(event.target.value)}
              placeholder="e.g. Soho Office - Floor 12"
            />
            <datalist id="site-catalog">
              {sites.map((site) => (
                <option key={site.id} value={site.name} />
              ))}
            </datalist>
            <p className="text-xs text-[#5b6a63]">
              Enter a new site name to create it automatically, or pick an existing one from suggestions.
            </p>
          </label>

          <label className="flex flex-col gap-1 text-sm text-[#2f3b35]">
            Site Address (Optional)
            <input
              className="rounded-md border border-emerald-900/20 px-3 py-2"
              value={siteAddress}
              onChange={(event) => setSiteAddress(event.target.value)}
              placeholder="Client location address"
            />
          </label>

          <label className="flex flex-col gap-1 text-sm text-[#2f3b35]">
            Units
            <select
              className="rounded-md border border-emerald-900/20 px-3 py-2"
              value={units}
              onChange={(event) => setUnits(event.target.value as "meters" | "feet")}
            >
              <option value="meters">Meters</option>
              <option value="feet">Feet</option>
            </select>
          </label>

          <label className="flex flex-col gap-1 text-sm text-[#2f3b35]">
            GLB Model
            <input
              className="rounded-md border border-emerald-900/20 px-3 py-2"
              type="file"
              accept=".glb,model/gltf-binary"
              onChange={(event) => setFile(event.target.files?.[0] ?? null)}
            />
          </label>
        </div>

        <div className="mt-4 flex items-center gap-3">
          <button
            className="rounded-md bg-[#649084] px-4 py-2 text-sm font-medium text-white transition hover:bg-[#3e6f63] disabled:cursor-not-allowed disabled:bg-[#649084]/45"
            disabled={disabled}
            type="button"
            onClick={onSubmit}
          >
            {submitting ? "Working..." : "Create Plan"}
          </button>
          {status ? <p className="text-sm text-[#5b6a63]">{status}</p> : null}
        </div>
      </div>
    </section>
  );
}
