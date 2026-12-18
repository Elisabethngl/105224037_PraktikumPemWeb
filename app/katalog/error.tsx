"use client";

import { useEffect } from "react";

export default function GalatKatalog({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  useEffect(() => {
    console.error("galat katalog", error.digest);
  }, [error.digest]);

  return (
    <main role="alert" className="mx-auto max-w-2xl p-6 my-8 rounded-lg border border-red-200 bg-red-50 space-y-3">
      <h1 className="text-xl font-bold text-red-900">Katalog gagal dimuat</h1>
      <p className="text-sm text-red-800">
        Periksa koneksi Anda, lalu coba lagi.
      </p>
      {error.digest && (
        <p className="text-xs text-red-700 font-mono">Kode: {error.digest}</p>
      )}
      <button
        type="button"
        onClick={() => retry()}
        className="rounded bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800 transition"
      >
        Coba lagi
      </button>
    </main>
  );
}
