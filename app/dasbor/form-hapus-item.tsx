"use client";

import { useActionState } from "react";
import { hapusItem } from "./actions";

export function FormHapusItem({ id }: { id: number }) {
  const [status, aksi, pending] = useActionState(hapusItem, {});
  return (
    <form action={aksi} className="flex items-center gap-2">
      {/* nilai id dapat diubah pengguna; server tetap memeriksa pemilik */}
      <input type="hidden" name="id" value={id} />
      <button
        type="submit"
        disabled={pending}
        className="rounded border px-3 py-1 text-red-700 hover:bg-red-50 disabled:opacity-60"
      >
        {pending ? "Menghapus..." : "Hapus"}
      </button>
      <span aria-live="polite" className="text-sm text-gray-700">
        {status.pesan}
      </span>
    </form>
  );
}
