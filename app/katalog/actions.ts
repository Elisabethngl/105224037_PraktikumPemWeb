"use server";

import { z } from "zod";
import { revalidatePath, revalidateTag } from "next/cache";
import { redirect } from "next/navigation";
import { Prisma } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { keKategoriPrisma } from "@/lib/api/item-mapper";
import { ambilSesi } from "@/lib/dal";
import { boleh, cakupanItem } from "@/lib/otorisasi";
import { skemaId, skemaItem } from "@/lib/skema";
import type { StatusForm } from "@/lib/status-form";

function bacaForm(formData: FormData) {
  const tersediaRaw = formData.get("tersedia");
  const mentah = {
    judul: String(formData.get("judul") ?? ""),
    kategori: String(formData.get("kategori") ?? ""),
    deskripsi: String(formData.get("deskripsi") ?? ""),
    tersedia: tersediaRaw === "on" || tersediaRaw === "true" ? "true" : "false",
  };
  const hasil = skemaItem.safeParse(mentah);
  return { hasil, mentah };
}

export async function tambahItem(
  _prev: StatusForm,
  formData: FormData,
): Promise<StatusForm> {
  const p = await ambilSesi();
  if (!p) return { pesan: "Silakan masuk terlebih dahulu." };
  if (!boleh(p, "item:buat")) return { pesan: "Akses ditolak." };

  const { hasil, mentah } = bacaForm(formData);
  const nilai = {
    judul: String(mentah.judul ?? ""),
    kategori: String(mentah.kategori ?? ""),
    deskripsi: String(mentah.deskripsi ?? ""),
  };

  if (!hasil.success) {
    return {
      galat: z.flattenError(hasil.error).fieldErrors,
      pesan: "Periksa kembali isian formulir.",
      nilai,
    };
  }

  let id: number;
  try {
    const item = await prisma.item.create({
      data: {
        judul: hasil.data.judul,
        kategori: keKategoriPrisma(hasil.data.kategori),
        deskripsi: hasil.data.deskripsi,
        tersedia: Boolean(hasil.data.tersedia),
        pemilikId: p.id,
      },
    });
    id = item.id;
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      return {
        galat: { judul: ["Judul item sudah terdaftar"] },
        pesan: "Judul produk sudah digunakan.",
        nilai,
      };
    }
    console.error("tambahItem gagal:", e);
    return { pesan: "Item gagal disimpan. Coba lagi.", nilai };
  }

  revalidateTag("item", "max");
  revalidatePath("/katalog");
  revalidatePath("/dasbor");
  redirect(`/katalog/${id}`);
}

export const simpanItem = tambahItem;

export async function ubahItem(
  id: number,
  _prev: StatusForm,
  formData: FormData,
): Promise<StatusForm> {
  const p = await ambilSesi();
  if (!p) return { pesan: "Silakan masuk terlebih dahulu." };

  const idSah = skemaId.safeParse(id);
  if (!idSah.success) return { pesan: "ID item tidak valid." };

  const { hasil, mentah } = bacaForm(formData);
  const nilai = {
    judul: String(mentah.judul ?? ""),
    kategori: String(mentah.kategori ?? ""),
    deskripsi: String(mentah.deskripsi ?? ""),
  };

  if (!hasil.success) {
    return {
      galat: z.flattenError(hasil.error).fieldErrors,
      pesan: "Periksa kembali isian formulir.",
      nilai,
    };
  }

  try {
    const diperbarui = await prisma.item.updateMany({
      where: { id: idSah.data, ...cakupanItem(p) },
      data: {
        judul: hasil.data.judul,
        kategori: keKategoriPrisma(hasil.data.kategori),
        deskripsi: hasil.data.deskripsi,
        tersedia: Boolean(hasil.data.tersedia),
      },
    });
    if (diperbarui.count === 0) {
      return { pesan: "Item tidak ditemukan atau bukan milik Anda." };
    }
  } catch (e) {
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      return {
        galat: { judul: ["Judul item sudah terdaftar"] },
        pesan: "Judul sudah digunakan item lain.",
        nilai,
      };
    }
    console.error("ubahItem gagal:", e);
    return { pesan: "Perubahan gagal disimpan.", nilai };
  }

  revalidateTag("item", "max");
  revalidatePath("/katalog");
  revalidatePath(`/katalog/${idSah.data}`);
  return { pesan: "Perubahan disimpan." };
}

export async function hapusItem(id: number) {
  const p = await ambilSesi();
  if (!p) redirect("/masuk");

  const idSah = skemaId.safeParse(id);
  if (!idSah.success) redirect("/katalog");

  const cakupan = cakupanItem(p);
  const target = await prisma.item.findFirst({
    where: { id: idSah.data, ...cakupan },
    select: { id: true },
  });
  if (!target) {
    redirect("/katalog");
  }

  await prisma.$transaction([
    prisma.ulasan.deleteMany({
      where: { item: { id: idSah.data, ...cakupan } },
    }),
    prisma.item.deleteMany({ where: { id: idSah.data, ...cakupan } }),
  ]);

  revalidateTag("item", "max");
  revalidatePath("/katalog");
  revalidatePath("/dasbor");
  redirect("/katalog");
}
