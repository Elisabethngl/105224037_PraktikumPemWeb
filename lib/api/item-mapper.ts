import {
  Kategori,
  Prisma,
  type Item as ItemPrisma,
} from "@/generated/prisma/client";
import type { KATEGORI } from "@/lib/skema";

export type KategoriApi = (typeof KATEGORI)[number];

const KE_PRISMA: Record<KategoriApi, Kategori> = {
  "Pupuk Tani": Kategori.Pupuk_Tani,
  "Obat Racun & Hama": Kategori.Obat_Racun_Hama,
  "Benih Unggul": Kategori.Benih_Unggul,
  "Alat Pertanian": Kategori.Alat_Pertanian,
};

const DARI_PRISMA: Record<Kategori, KategoriApi> = {
  [Kategori.Pupuk_Tani]: "Pupuk Tani",
  [Kategori.Obat_Racun_Hama]: "Obat Racun & Hama",
  [Kategori.Benih_Unggul]: "Benih Unggul",
  [Kategori.Alat_Pertanian]: "Alat Pertanian",
};

/** Memetakan nilai kategori API ke enum Kategori Prisma. */
export function keKategoriPrisma(kategori: KategoriApi): Kategori {
  return KE_PRISMA[kategori];
}

/** Mengubah enum Kategori Prisma menjadi label kategori kontrak API. */
export function serialisasiItem(item: ItemPrisma) {
  return {
    ...item,
    kategori: DARI_PRISMA[item.kategori],
  };
}

/** P2025: rekaman target update/delete tidak ditemukan di database. */
export function rekamanTidakAda(e: unknown) {
  return e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2025";
}

/** P2002: pelanggaran constraint unik (mis. Item.judul sudah ada). */
export function judulDuplikat(e: unknown) {
  return e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002";
}
