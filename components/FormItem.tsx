"use client";

import { useActionState } from "react";
import { buatItem, type StatusAksi } from "@/app/dasbor/actions";

const awal: StatusAksi = {};
const kolom =
  "mt-1 block w-full rounded border border-gray-300 px-3 py-2 focus:border-green-600 focus:outline-none focus:ring-1 focus:ring-green-600";

export default function FormItem() {
  const [status, aksi, pending] = useActionState(buatItem, awal);

  return (
    <form action={aksi} className="mt-6 space-y-4">
      <div>
        <label htmlFor="judul" className="font-medium text-gray-800">
          Nama Sarana Pertanian / Produk
        </label>
        <input
          id="judul"
          name="judul"
          required
          minLength={3}
          maxLength={80}
          className={kolom}
        />
      </div>

      <div>
        <label htmlFor="kategori" className="font-medium text-gray-800">
          Kategori
        </label>
        <select
          id="kategori"
          name="kategori"
          required
          defaultValue=""
          className={kolom}
        >
          <option value="" disabled>
            Pilih kategori
          </option>
          <option value="Pupuk Tani">Pupuk Tani</option>
          <option value="Obat Racun & Hama">Obat Racun & Hama</option>
          <option value="Benih Unggul">Benih Unggul</option>
          <option value="Alat Pertanian">Alat Pertanian</option>
        </select>
      </div>

      <div>
        <label htmlFor="deskripsi" className="font-medium text-gray-800">
          Deskripsi Produk & SOP Dosis
        </label>
        <textarea
          id="deskripsi"
          name="deskripsi"
          required
          minLength={10}
          maxLength={300}
          rows={4}
          className={kolom}
        />
      </div>

      <label className="flex items-center gap-2 cursor-pointer text-gray-800 font-medium">
        <input
          type="checkbox"
          name="tersedia"
          defaultChecked
          className="h-4 w-4 rounded border-gray-300 text-green-600 focus:ring-green-500"
        />
        Tersedia di Etalase AgroMarket
      </label>

      <button
        type="submit"
        disabled={pending}
        className="rounded bg-green-700 px-5 py-2.5 font-medium text-white hover:bg-green-800 disabled:opacity-60 transition shadow-sm"
      >
        {pending ? "Menyimpan..." : "Simpan"}
      </button>

      <p role="status" aria-live="polite" className="text-sm font-semibold text-amber-700">
        {status.pesan}
      </p>
    </form>
  );
}
