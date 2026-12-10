import { revalidateTag } from "next/cache";
import { prisma } from "@/lib/prisma";
import { bacaId, bacaJson, galatValidasi, problem } from "@/lib/api/problem";
import {
  judulDuplikat,
  keKategoriPrisma,
  rekamanTidakAda,
  serialisasiItem,
} from "@/lib/api/item-mapper";
import { skemaItemUbah } from "@/lib/skema";

type Ctx = { params: Promise<{ id: string }> };

const idTidakSah = () =>
  problem(400, "Bad Request", { detail: "id harus bilangan bulat positif." });

const tidakAda = (id: number) =>
  problem(404, "Not Found", { detail: `Item ${id} tidak ditemukan.` });

// GET /api/v1/item/{id}
export async function GET(_request: Request, { params }: Ctx) {
  const id = await bacaId(params);
  if (id === null) return idTidakSah();

  const item = await prisma.item.findUnique({ where: { id } });
  return item ? Response.json(serialisasiItem(item)) : tidakAda(id);
}

// PATCH /api/v1/item/{id}: ubah sebagian field
export async function PATCH(request: Request, { params }: Ctx) {
  const id = await bacaId(params);
  if (id === null) return idTidakSah();

  const body = await bacaJson(request);
  if (!body.ok) return body.res;

  const hasil = skemaItemUbah.safeParse(body.data);
  if (!hasil.success) return galatValidasi(hasil.error);

  const { kategori, ...sisa } = hasil.data;
  const data = kategori
    ? { ...sisa, kategori: keKategoriPrisma(kategori) }
    : sisa;

  try {
    const item = await prisma.item.update({ where: { id }, data });
    revalidateTag("item", "max");
    return Response.json(serialisasiItem(item));
  } catch (e) {
    if (rekamanTidakAda(e)) return tidakAda(id);
    if (judulDuplikat(e)) {
      return problem(409, "Conflict", {
        detail: "Judul item sudah digunakan oleh item lain.",
      });
    }
    throw e;
  }
}

// DELETE /api/v1/item/{id}
export async function DELETE(_request: Request, { params }: Ctx) {
  const id = await bacaId(params);
  if (id === null) return idTidakSah();

  const jumlahUlasan = await prisma.ulasan.count({ where: { itemId: id } });
  if (jumlahUlasan > 0) {
    return problem(409, "Conflict", {
      detail: `Item ${id} masih memiliki ${jumlahUlasan} ulasan.`,
    });
  }

  try {
    await prisma.item.delete({ where: { id } });
    revalidateTag("item", "max");
  } catch (e) {
    if (rekamanTidakAda(e)) return tidakAda(id);
    throw e;
  }

  return new Response(null, { status: 204 });
}
