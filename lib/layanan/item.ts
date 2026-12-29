import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import { keKategoriPrisma, serialisasiItem } from "@/lib/api/item-mapper";
import { cakupanItem, type Pengguna } from "@/lib/otorisasi";
import type { MasukanItem } from "@/lib/skema";

/**
 * Mengambil daftar seluruh item katalog publik dengan Cache Components
 * (profil "hours" dan tag "item").
 */
export async function daftarItemPublik() {
  "use cache";
  cacheLife("hours");
  cacheTag("item");

  const baris = await prisma.item.findMany({
    orderBy: { id: "asc" },
  });

  return {
    items: baris.map(serialisasiItem),
    diambilPada: new Date().toISOString(),
  };
}

export function daftarItemMilik(p: Pengguna) {
  return prisma.item.findMany({
    where: cakupanItem(p),
    select: { id: true, judul: true, kategori: true, tersedia: true },
    orderBy: { id: "desc" },
  });
}

export function ambilItemMilik(p: Pengguna, id: number) {
  return prisma.item.findFirst({
    where: { id, ...cakupanItem(p) },
  });
}

export async function hapusItemMilik(p: Pengguna, id: number) {
  const hasil = await prisma.item.deleteMany({
    where: { id, ...cakupanItem(p) },
  });
  return hasil.count > 0; // false: tidak ada, atau bukan milik p
}

export function buatItemMilik(p: Pengguna, data: MasukanItem) {
  // pemilikId selalu dari sesi, tidak pernah dari formulir
  return prisma.item.create({
    data: {
      judul: data.judul,
      kategori: keKategoriPrisma(data.kategori),
      deskripsi: data.deskripsi,
      tersedia: data.tersedia,
      pemilikId: p.id,
    },
  });
}

/**
 * Pencarian katalog publik aman menggunakan query builder terparameterisasi Prisma.
 * Hanya mengembalikan item dengan tersedia = true (maksimal 50 hasil).
 */
export async function cariItemPublik(q: string) {
  const baris = await prisma.item.findMany({
    where: {
      tersedia: true,
      judul: { contains: q, mode: "insensitive" },
    },
    orderBy: { id: "asc" },
    take: 50,
  });
  return baris.map(serialisasiItem);
}
