import { Suspense } from "react";
import Link from "next/link";
import type { Metadata } from "next";
import FormItem from "@/components/FormItem";
import { TombolKeluar } from "@/components/TombolKeluar";
import { sesiWajib } from "@/lib/dal";

export const metadata: Metadata = {
  title: "Tambah Item Sarana Pertanian | AgroMarket",
  description:
    "Formulir pendaftaran produk pupuk, obat hama, dan sarana pertanian baru terdaftar Kementan RI",
};

export default function HalamanTambahItem() {
  return (
    <main
      id="konten"
      className="mx-auto my-8 max-w-2xl rounded-lg border border-gray-100 bg-white p-6 shadow-sm"
    >
      <Suspense fallback={<p className="text-sm text-gray-600">Memeriksa sesi...</p>}>
        <KontenTambahItem />
      </Suspense>
    </main>
  );
}

async function KontenTambahItem() {
  const sesi = await sesiWajib();

  return (
    <>
      <div className="flex items-center justify-between border-b pb-4">
        <div>
          <h1 className="text-3xl font-bold text-gray-900">Tambah Item Katalog</h1>
          <p className="mt-1 text-sm text-gray-600">
            Peran aktif:{" "}
            <span className="font-semibold text-green-700">{sesi.peran}</span>
          </p>
        </div>
        <div className="flex items-center gap-4 text-sm">
          <Link href="/dasbor" className="font-medium text-emerald-700 underline">
            Dasbor Saya
          </Link>
          <TombolKeluar />
        </div>
      </div>
      <FormItem />
    </>
  );
}
