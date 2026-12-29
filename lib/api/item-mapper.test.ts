import { describe, expect, it } from "vitest";
import { Kategori, Prisma } from "@/generated/prisma/client";
import {
  judulDuplikat,
  keKategoriPrisma,
  rekamanTidakAda,
  serialisasiItem,
} from "./item-mapper";

describe("lib/api/item-mapper.ts", () => {
  it("memetakan semua kategori API ke enum Prisma", () => {
    expect(keKategoriPrisma("Pupuk Tani")).toBe(Kategori.Pupuk_Tani);
    expect(keKategoriPrisma("Obat Racun & Hama")).toBe(Kategori.Obat_Racun_Hama);
    expect(keKategoriPrisma("Benih Unggul")).toBe(Kategori.Benih_Unggul);
    expect(keKategoriPrisma("Alat Pertanian")).toBe(Kategori.Alat_Pertanian);
  });

  it("serialisasiItem menghapus pemilikId dari DTO publik", () => {
    const tanggal = new Date("2026-12-29T00:00:00.000Z");
    const dto = serialisasiItem({
      id: 10,
      judul: "Pupuk NPK",
      kategori: Kategori.Pupuk_Tani,
      deskripsi: "Deskripsi sintetis.",
      tersedia: true,
      gambar: null,
      dibuatPada: tanggal,
      pemilikId: "rahasia-pemilik",
    });

    expect(dto).toEqual({
      id: 10,
      judul: "Pupuk NPK",
      kategori: "Pupuk Tani",
      deskripsi: "Deskripsi sintetis.",
      tersedia: true,
      gambar: null,
      dibuatPada: tanggal,
    });
    expect("pemilikId" in dto).toBe(false);
  });

  it("mendeteksi kode galat Prisma P2025 dan P2002", () => {
    const p2025 = new Prisma.PrismaClientKnownRequestError("missing", {
      code: "P2025",
      clientVersion: "7.10.1",
    });
    const p2002 = new Prisma.PrismaClientKnownRequestError("dup", {
      code: "P2002",
      clientVersion: "7.10.1",
    });
    expect(rekamanTidakAda(p2025)).toBe(true);
    expect(rekamanTidakAda(p2002)).toBe(false);
    expect(judulDuplikat(p2002)).toBe(true);
    expect(judulDuplikat(new Error("lain"))).toBe(false);
  });
});
