"use server";

import { z } from "zod";
import { revalidatePath, updateTag } from "next/cache";
import { Prisma } from "@/generated/prisma/client";
import { ambilSesi } from "@/lib/dal";
import { boleh } from "@/lib/otorisasi";
import { skemaItem } from "@/lib/skema";
import { buatItemMilik, hapusItemMilik } from "@/lib/layanan/item";

export type StatusAksi = { pesan?: string };

const IdItem = z.coerce.number().int().positive();

export async function hapusItem(
  _s: StatusAksi,
  fd: FormData,
): Promise<StatusAksi> {
  const p = await ambilSesi(); // 1. sesi
  if (!p) return { pesan: "Silakan masuk terlebih dahulu." };

  const id = IdItem.safeParse(fd.get("id")); // 2. validasi
  if (!id.success) return { pesan: "ID item tidak valid." };

  const terhapus = await hapusItemMilik(p, id.data); // 3. kepemilikan di kueri
  if (!terhapus) return { pesan: "Item tidak ditemukan." };

  updateTag("item");
  revalidatePath("/katalog");
  revalidatePath("/dasbor");
  return { pesan: "Item dihapus." };
}

export async function buatItem(
  _s: StatusAksi,
  fd: FormData,
): Promise<StatusAksi> {
  const p = await ambilSesi();
  if (!p) return { pesan: "Silakan masuk terlebih dahulu." };
  if (!boleh(p, "item:buat")) return { pesan: "Akses ditolak." };

  const tersediaRaw = fd.get("tersedia");
  const h = skemaItem.safeParse({
    judul: String(fd.get("judul") ?? ""),
    kategori: String(fd.get("kategori") ?? ""),
    deskripsi: String(fd.get("deskripsi") ?? ""),
    tersedia: tersediaRaw === "on" || tersediaRaw === "true" ? "true" : "false",
  }); // pemilikId tidak pernah dibaca dari formulir
  if (!h.success) return { pesan: "Periksa kembali isian formulir." };

  try {
    await buatItemMilik(p, h.data);
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      return { pesan: "Judul item sudah terdaftar." };
    }
    throw e;
  }

  updateTag("item");
  revalidatePath("/katalog");
  revalidatePath("/dasbor");
  return { pesan: "Item tersimpan." };
}
