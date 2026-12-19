import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({
  revalidateTag: vi.fn(),
  cacheLife: vi.fn(),
  cacheTag: vi.fn(),
}));
vi.mock("@/lib/dal", () => ({ ambilSesi: vi.fn() }));

import { revalidateTag } from "next/cache";
import { Kategori } from "@/generated/prisma/client";
import { ambilSesi } from "@/lib/dal";
import { prisma } from "@/lib/prisma";
import { GET, POST } from "@/app/api/v1/item/route";

describe("Route Handler /api/v1/item", () => {
  beforeEach(async () => {
    if (!process.env.DATABASE_URL?.includes("produk_test")) {
      throw new Error("Uji wajib menggunakan basis data produk_test!");
    }
    vi.clearAllMocks();
    await prisma.ulasan.deleteMany();
    await prisma.item.deleteMany();
    await prisma.user.upsert({
      where: { id: "uji-admin" },
      update: {},
      create: {
        id: "uji-admin",
        name: "uji-admin",
        email: "uji-admin@contoh.test",
        emailVerified: false,
        role: "ADMIN",
      },
    });
    vi.mocked(ambilSesi).mockResolvedValue({ id: "uji-admin", peran: "ADMIN" });
    await prisma.item.create({
      data: {
        judul: "Pupuk Uji Sintetis NPK 16-16-16",
        kategori: Kategori.Pupuk_Tani,
        deskripsi: "Pupuk sintetis untuk pengujian otomatis API AgroMarket.",
        tersedia: true,
      },
    });
  });

  it("GET mengembalikan 200 beserta satu data sintetis", async () => {
    const req = new NextRequest("http://localhost:3000/api/v1/item");
    const res = await GET(req);
    expect(res.status).toBe(200);

    const body = await res.json();
    expect(body.data).toHaveLength(1);
    expect(body.data[0].judul).toBe("Pupuk Uji Sintetis NPK 16-16-16");
    expect(body.data[0].kategori).toBe("Pupuk Tani");
    expect(body.data[0]).not.toHaveProperty("pemilikId");
    expect(body.meta).toEqual({ halaman: 1, batas: 10, total: 1 });
  });

  it("GET dengan parameter kueri tidak sah mengembalikan 400 Problem Details", async () => {
    const req = new NextRequest("http://localhost:3000/api/v1/item?batas=500");
    const res = await GET(req);
    expect(res.status).toBe(400);
    expect(res.headers.get("content-type")).toContain("application/problem+json");
  });

  it("POST valid mengembalikan 201, header Location, dan memanggil revalidateTag", async () => {
    const req = new Request("http://localhost:3000/api/v1/item", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        judul: "Benih Padi Inpari 32 Uji",
        kategori: "Benih Unggul",
        deskripsi: "Benih padi unggul tahan hama wereng untuk lahan sawah irigasi.",
        tersedia: true,
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(res.headers.get("location")).toBe(`/api/v1/item/${body.id}`);
    expect(body.kategori).toBe("Benih Unggul");
    expect(revalidateTag).toHaveBeenCalledWith("item", "max");
  });

  it("POST gagal (judul duplikat) mengembalikan 409 Problem Details tanpa revalidateTag", async () => {
    const req = new Request("http://localhost:3000/api/v1/item", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        judul: "Pupuk Uji Sintetis NPK 16-16-16",
        kategori: "Pupuk Tani",
        deskripsi: "Mencoba menambahkan judul duplikat untuk uji 409 Conflict.",
      }),
    });

    const res = await POST(req);
    expect(res.status).toBe(409);
    expect(res.headers.get("content-type")).toContain("application/problem+json");
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it.each([
    {
      nama: "JSON rusak",
      body: "{json-rusak",
      statusHarapan: 400,
    },
    {
      nama: "field wajib kosong",
      body: JSON.stringify({
        judul: "",
        kategori: "Pupuk Tani",
        deskripsi: "",
      }),
      statusHarapan: 422,
    },
    {
      nama: "kategori di luar pilihan",
      body: JSON.stringify({
        judul: "Pupuk Uji Kategori Salah",
        kategori: "Elektronik",
        deskripsi: "Deskripsi valid lebih dari sepuluh karakter.",
      }),
      statusHarapan: 422,
    },
  ])(
    "POST gagal ($nama) mengembalikan $statusHarapan tanpa memanggil revalidateTag",
    async ({ body, statusHarapan }) => {
      const req = new Request("http://localhost:3000/api/v1/item", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
      });

      const res = await POST(req);
      expect(res.status).toBe(statusHarapan);
      expect(res.headers.get("content-type")).toContain("application/problem+json");
      expect(revalidateTag).not.toHaveBeenCalled();
    },
  );
});
