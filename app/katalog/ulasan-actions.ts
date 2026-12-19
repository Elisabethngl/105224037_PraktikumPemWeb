"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { ambilSesi } from "@/lib/dal";
import { boleh } from "@/lib/otorisasi";
import { skemaId, skemaUlasan } from "@/lib/skema";
import type { StatusForm } from "@/lib/status-form";

export async function tambahUlasan(
  itemId: number,
  _prev: StatusForm,
  formData: FormData,
): Promise<StatusForm> {
  const p = await ambilSesi();
  if (!p) {
    return { pesan: "Silakan masuk terlebih dahulu." };
  }

  const itemIdSah = skemaId.safeParse(itemId);
  if (!itemIdSah.success) {
    return { pesan: "ID item tidak valid." };
  }

  const hasil = skemaUlasan.safeParse(Object.fromEntries(formData));
  if (!hasil.success) {
    return { galat: z.flattenError(hasil.error).fieldErrors };
  }
  try {
    await prisma.ulasan.create({ data: { ...hasil.data, itemId: itemIdSah.data } });
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError) {
      if (e.code === "P2002") {
        return { galat: { nama: ["Nama ini sudah mengulas item ini"] } };
      }
      if (e.code === "P2003") {
        return { pesan: "Item tidak ditemukan." };
      }
    }
    console.error("tambahUlasan gagal:", e);
    return { pesan: "Gagal menyimpan ulasan. Coba lagi." };
  }
  revalidatePath(`/katalog/${itemIdSah.data}`);
  return { pesan: "Ulasan tersimpan." };
}

export async function hapusUlasan(id: number, itemId: number) {
  const p = await ambilSesi();
  if (!p || !boleh(p, "item:kelola-semua")) {
    return;
  }
  const idSah = skemaId.safeParse(id);
  const itemIdSah = skemaId.safeParse(itemId);
  if (!idSah.success || !itemIdSah.success) {
    return;
  }
  await prisma.ulasan.deleteMany({
    where: { id: idSah.data, itemId: itemIdSah.data },
  });
  revalidatePath(`/katalog/${itemIdSah.data}`);
}
