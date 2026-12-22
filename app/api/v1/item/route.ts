import type { NextRequest } from "next/server";
import { revalidateTag } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { ambilSesi } from "@/lib/dal";
import { boleh } from "@/lib/otorisasi";
import { cariItemPublik } from "@/lib/layanan/item";
import { bacaJson, galatValidasi, problem } from "@/lib/api/problem";
import {
  judulDuplikat,
  keKategoriPrisma,
  serialisasiItem,
} from "@/lib/api/item-mapper";
import { skemaItemBaru, skemaKueriItem } from "@/lib/skema";

// GET /api/v1/item?halaman=1&batas=10&kategori=Pupuk%20Tani (publik)
export async function GET(request: NextRequest) {
  const kueri = skemaKueriItem.safeParse(
    Object.fromEntries(request.nextUrl.searchParams),
  );
  if (!kueri.success) {
    return problem(400, "Bad Request", {
      detail: "Parameter kueri tidak valid.",
      errors: z.flattenError(kueri.error).fieldErrors,
    });
  }

  const { halaman, batas, kategori, q } = kueri.data;

  if (q !== undefined && q.length > 0) {
    const baris = await cariItemPublik(q);
    return Response.json({
      data: baris,
      meta: { halaman: 1, batas: 50, total: baris.length },
    });
  }

  const where = kategori ? { kategori: keKategoriPrisma(kategori) } : {};

  const [baris, total] = await prisma.$transaction([
    prisma.item.findMany({
      where,
      orderBy: { id: "asc" },
      skip: (halaman - 1) * batas,
      take: batas,
    }),
    prisma.item.count({ where }),
  ]);

  return Response.json({
    data: baris.map(serialisasiItem),
    meta: { halaman, batas, total },
  });
}

// POST /api/v1/item (wajib sesi + izin item:buat; pemilikId selalu dari sesi)
export async function POST(request: Request) {
  const p = await ambilSesi();
  if (!p) {
    return problem(401, "Unauthorized", {
      detail: "Silakan masuk terlebih dahulu.",
    });
  }
  if (!boleh(p, "item:buat")) {
    return problem(403, "Forbidden", {
      detail: "Peran Anda tidak memiliki izin ini.",
    });
  }

  const body = await bacaJson(request);
  if (!body.ok) return body.res;

  const hasil = skemaItemBaru.safeParse(body.data);
  if (!hasil.success) return galatValidasi(hasil.error);

  try {
    const item = await prisma.item.create({
      data: {
        ...hasil.data,
        kategori: keKategoriPrisma(hasil.data.kategori),
        pemilikId: p.id,
      },
    });
    revalidateTag("item", "max");
    return Response.json(serialisasiItem(item), {
      status: 201,
      headers: { Location: `/api/v1/item/${item.id}` },
    });
  } catch (e) {
    if (judulDuplikat(e)) {
      return problem(409, "Conflict", {
        detail: `Item dengan judul "${hasil.data.judul}" sudah terdaftar.`,
      });
    }
    throw e;
  }
}
