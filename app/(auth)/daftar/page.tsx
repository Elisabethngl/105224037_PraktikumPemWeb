import type { Metadata } from "next";
import Link from "next/link";
import { FormDaftar } from "./form-daftar";

export const metadata: Metadata = {
  title: "Daftar Akun | AgroMarket",
  description: "Pendaftaran akun baru AgroMarket dengan peran bawaan PENGGUNA.",
};

export default function HalamanDaftar() {
  return (
    <main id="konten" className="mx-auto my-8 max-w-md rounded-lg border bg-white p-6 shadow-sm">
      <h1 className="mb-4 text-2xl font-bold text-gray-900">Daftar Akun AgroMarket</h1>
      <FormDaftar />
      <p className="mt-4 text-center text-sm text-gray-600">
        Sudah punya akun?{" "}
        <Link href="/masuk" className="font-semibold text-emerald-700 underline">
          Masuk di sini
        </Link>
      </p>
    </main>
  );
}
