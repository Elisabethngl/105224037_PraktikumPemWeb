import { Suspense } from "react";
import Link from "next/link";
import { sesiWajib } from "@/lib/dal";
import { daftarItemMilik } from "@/lib/layanan/item";
import { FormHapusItem } from "./form-hapus-item";

export default function HalamanDasbor() {
  return (
    <main id="konten" className="mx-auto max-w-6xl p-4">
      <div className="flex items-center justify-between border-b pb-4">
        <h1 className="text-3xl font-bold text-gray-900">Item Saya</h1>
        <Link
          href="/katalog/tambah"
          className="rounded bg-emerald-700 px-4 py-2 text-sm font-semibold text-white hover:bg-emerald-800"
        >
          + Tambah Item
        </Link>
      </div>
      <Suspense fallback={<p className="mt-4 text-gray-600">Memuat item Anda...</p>}>
        <DaftarMilik />
      </Suspense>
    </main>
  );
}

async function DaftarMilik() {
  const p = await sesiWajib(); // tanpa sesi: ke /masuk
  const items = await daftarItemMilik(p); // ADMIN melihat semua item
  if (items.length === 0) {
    return <p className="mt-4 text-gray-600">Belum ada item.</p>;
  }
  return (
    <ul className="mt-4 space-y-2">
      {items.map((item) => (
        <li
          key={item.id}
          className="flex items-center justify-between rounded border bg-white p-3"
        >
          <span>{item.judul}</span>
          <FormHapusItem id={item.id} />
        </li>
      ))}
    </ul>
  );
}
