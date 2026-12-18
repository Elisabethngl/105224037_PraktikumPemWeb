import type { Metadata } from "next";
import Link from "next/link";
import { FormMasuk } from "./form-masuk";

export const metadata: Metadata = {
  title: "Masuk Akun | AgroMarket",
  description: "Masuk ke akun AgroMarket menggunakan email dan kata sandi.",
};

export default function HalamanMasuk() {
  return (
    <main id="konten" className="mx-auto my-8 max-w-md rounded-lg border bg-white p-6 shadow-sm">
      <h1 className="mb-4 text-2xl font-bold text-gray-900">Masuk ke AgroMarket</h1>
      <FormMasuk />
      <p className="mt-4 text-center text-sm text-gray-600">
        Belum punya akun?{" "}
        <Link href="/daftar" className="font-semibold text-emerald-700 underline">
          Daftar di sini
        </Link>
      </p>
    </main>
  );
}
