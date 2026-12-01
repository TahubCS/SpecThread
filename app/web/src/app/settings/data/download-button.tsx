"use client";

import { useState } from "react";

export function DownloadButton() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function download() {
    setPending(true);
    setError(null);
    try {
      const response = await fetch("/api/me/data");
      if (response.status === 401) {
        setError("Your session ended. Sign in again to download your data.");
        return;
      }
      if (!response.ok) throw new Error("Download failed");
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement("a");
      link.href = url;
      link.download = "specthread-personal-data.json";
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1_000);
    } catch {
      setError("Your data could not be downloaded. Please try again.");
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <button className="button" type="button" onClick={download} disabled={pending}>
        {pending ? "Preparing download..." : "Download my data (JSON)"}
      </button>
      {error && <p role="alert" className="notice notice-error">{error}</p>}
    </>
  );
}
