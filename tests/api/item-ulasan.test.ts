import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { Kategori } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import { GET } from "@/app/api/v1/item/[id]/ulasan/route";

describe("Route Handler /api/v1/item/[id]/ulasan", () => {
  let idItem: number;

  const buatCtx = (id: string | number) => ({
    params: Promise.resolve({ id: String(id) }),
  });

  beforeEach(async () => {
    if (!process.env.DATABASE_URL?.includes("produk_test")) {
      throw new Error("Uji wajib menggunakan basis data produk_test!");
    }
    await prisma.ulasan.deleteMany();
    await prisma.item.deleteMany();
    const item = await prisma.item.create({
      data: {
        judul: "Pupuk Hayati Uji Ulasan",
        kategori: Kategori.Pupuk_Tani,
        deskripsi: "Pupuk hayati sintetis untuk pengujian endpoint ulasan.",
        tersedia: true,
      },
    });
    idItem = item.id;
  });

  it("GET mengembalikan 200 dengan array kosong bila belum ada ulasan", async () => {
    const res = await GET(
      new Request(`http://localhost:3000/api/v1/item/${idItem}/ulasan`),
      buatCtx(idItem),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ data: [] });
  });

  it("GET mengembalikan 200 beserta daftar ulasan item", async () => {
    await prisma.ulasan.create({
      data: {
        nama: "Petani Sintetis",
        nilai: 5,
        komentar: "Pupuk sangat membantu pertumbuhan vegetatif tanaman.",
        itemId: idItem,
      },
    });

    const res = await GET(
      new Request(`http://localhost:3000/api/v1/item/${idItem}/ulasan`),
      buatCtx(idItem),
    );
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.data).toHaveLength(1);
    expect(body.data[0].nama).toBe("Petani Sintetis");
    expect(body.data[0].nilai).toBe(5);
    expect(body.data[0].itemId).toBe(idItem);
  });

  it("GET mengembalikan 400 Problem Details untuk id tidak valid", async () => {
    const res = await GET(
      new Request("http://localhost:3000/api/v1/item/bukan-angka/ulasan"),
      buatCtx("bukan-angka"),
    );
    expect(res.status).toBe(400);
    expect(res.headers.get("content-type")).toContain("application/problem+json");
  });

  it("GET mengembalikan 404 Problem Details untuk item yang tidak ditemukan", async () => {
    const res = await GET(
      new Request("http://localhost:3000/api/v1/item/999999/ulasan"),
      buatCtx(999999),
    );
    expect(res.status).toBe(404);
    expect(res.headers.get("content-type")).toContain("application/problem+json");
  });
});
