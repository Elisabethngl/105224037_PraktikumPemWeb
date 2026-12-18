import { revalidateTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import { ambilSesi } from "@/lib/dal";
import { cakupanItem } from "@/lib/otorisasi";
import { hapusItemMilik } from "@/lib/layanan/item";
import { bacaId, bacaJson, galatValidasi, problem } from "@/lib/api/problem";
import {
  judulDuplikat,
  keKategoriPrisma,
  serialisasiItem,
} from "@/lib/api/item-mapper";
import { skemaItemUbah } from "@/lib/skema";

type Ctx = { params: Promise<{ id: string }> };

const idTidakSah = () =>
  problem(400, "Bad Request", { detail: "id harus bilangan bulat positif." });

const tidakAda = (id: number) =>
  problem(404, "Not Found", { detail: `Item ${id} tidak ditemukan.` });

// GET /api/v1/item/{id} (katalog publik)
export async function GET(_request: Request, { params }: Ctx) {
  const id = await bacaId(params);
  if (id === null) return idTidakSah();

  const item = await prisma.item.findUnique({ where: { id } });
  return item ? Response.json(serialisasiItem(item)) : tidakAda(id);
}

// PATCH /api/v1/item/{id}: wajib sesi + cakupan kepemilikan
export async function PATCH(request: Request, { params }: Ctx) {
  const p = await ambilSesi();
  if (!p) {
    return problem(401, "Unauthorized", {
      detail: "Silakan masuk terlebih dahulu.",
    });
  }

  const id = await bacaId(params);
  if (id === null) return idTidakSah();

  const body = await bacaJson(request);
  if (!body.ok) return body.res;

  const hasil = skemaItemUbah.safeParse(body.data);
  if (!hasil.success) return galatValidasi(hasil.error);

  const target = await prisma.item.findFirst({
    where: { id, ...cakupanItem(p) },
    select: { id: true },
  });
  if (!target) return tidakAda(id);

  const { kategori, ...sisa } = hasil.data;
  const data = kategori
    ? { ...sisa, kategori: keKategoriPrisma(kategori) }
    : sisa;

  try {
    const item = await prisma.item.update({ where: { id }, data });
    revalidateTag("item", "max");
    return Response.json(serialisasiItem(item));
  } catch (e) {
    if (judulDuplikat(e)) {
      return problem(409, "Conflict", {
        detail: "Judul item sudah digunakan oleh item lain.",
      });
    }
    throw e;
  }
}

// DELETE /api/v1/item/{id}: wajib sesi + cakupan kepemilikan + cek ulasan
export async function DELETE(_request: Request, { params }: Ctx) {
  const p = await ambilSesi();
  if (!p) {
    return problem(401, "Unauthorized", {
      detail: "Silakan masuk terlebih dahulu.",
    });
  }

  const id = await bacaId(params);
  if (id === null) return idTidakSah();

  // Periksa keberadaan dalam cakupan kepemilikan terlebih dahulu agar ID milik orang lain selalu 404
  const target = await prisma.item.findFirst({
    where: { id, ...cakupanItem(p) },
    select: { id: true, _count: { select: { ulasan: true } } },
  });
  if (!target) {
    return problem(404, "Not Found", { detail: "Item tidak ditemukan." });
  }

  if (target._count.ulasan > 0) {
    return problem(409, "Conflict", {
      detail: `Item ${id} masih memiliki ${target._count.ulasan} ulasan.`,
    });
  }

  if (!(await hapusItemMilik(p, id))) {
    return problem(404, "Not Found", { detail: "Item tidak ditemukan." });
  }

  revalidateTag("item", "max");
  return new Response(null, { status: 204 });
}
