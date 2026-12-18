"use client";

import { useActionState } from "react";
import { masuk } from "../actions";

export function FormMasuk() {
  const [status, aksi, pending] = useActionState(masuk, {});
  return (
    <form action={aksi} className="mx-auto max-w-sm space-y-3">
      <div>
        <label htmlFor="email" className="block font-medium text-gray-800">
          Email
        </label>
        <input
          id="email"
          name="email"
          type="email"
          autoComplete="email"
          required
          className="mt-1 w-full rounded border px-3 py-2"
        />
      </div>
      <div>
        <label htmlFor="password" className="block font-medium text-gray-800">
          Kata sandi
        </label>
        <input
          id="password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          className="mt-1 w-full rounded border px-3 py-2"
        />
      </div>
      <button
        type="submit"
        disabled={pending}
        className="w-full rounded bg-emerald-700 px-4 py-2 font-medium text-white hover:bg-emerald-800 disabled:opacity-60"
      >
        {pending ? "Memproses..." : "Masuk"}
      </button>
      <p aria-live="polite" className="text-sm text-red-700">
        {status.pesan}
      </p>
    </form>
  );
}
