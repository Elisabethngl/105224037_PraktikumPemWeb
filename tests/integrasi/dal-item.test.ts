import { beforeEach, describe, expect, it } from "vitest";
import { Kategori } from "@/generated/prisma/client";
import { prisma } from "@/lib/prisma";
import {
  ambilItemMilik,
  buatItemMilik,
  cariItemPublik,
  daftarItemMilik,
  hapusItemMilik,
} from "@/lib/layanan/item";
import { bersihkanDb, buatAkunUji, buatItemUji } from "../fixture";

describe("DAL Item (tests/integrasi/dal-item.test.ts)", () => {
  beforeEach(async () => {
    await bersihkanDb();
  });

  it("daftarItemMilik hanya mengembalikan item milik pemanggil (ADMIN melihat semua)", async () => {
    const a = await buatAkunUji({ slug: "ani-dal", peran: "PENGGUNA" });
    const b = await buatAkunUji({ slug: "budi-dal", peran: "PENGGUNA" });
    const admin = await buatAkunUji({ slug: "admin-dal", peran: "ADMIN" });

    const itemA = await buatItemUji(a.id, { judul: "Pupuk Organik Milik A" });
    const itemB = await buatItemUji(b.id, { judul: "Benih Unggul Milik B" });

    const milikA = await daftarItemMilik(a);
    const milikB = await daftarItemMilik(b);
    const milikAdmin = await daftarItemMilik(admin);

    expect(milikA.map((i) => i.id)).toEqual([itemA.id]);
    expect(milikB.map((i) => i.id)).toEqual([itemB.id]);
    expect(milikAdmin.map((i) => i.id).sort((x, y) => x - y)).toEqual(
      [itemA.id, itemB.id].sort((x, y) => x - y),
    );
  });

  it("ambilItemMilik mengembalikan null untuk item milik pengguna lain", async () => {
    const a = await buatAkunUji({ slug: "pemilik-ambil", peran: "PENGGUNA" });
    const b = await buatAkunUji({ slug: "orang-lain-ambil", peran: "PENGGUNA" });
    const admin = await buatAkunUji({ slug: "admin-ambil", peran: "ADMIN" });

    const itemA = await buatItemUji(a.id, { judul: "Pestisida Hayati Milik A" });

    const olehA = await ambilItemMilik(a, itemA.id);
    const olehB = await ambilItemMilik(b, itemA.id);
    const olehAdmin = await ambilItemMilik(admin, itemA.id);

    expect(olehA?.id).toBe(itemA.id);
    expect(olehB).toBeNull();
    expect(olehAdmin?.id).toBe(itemA.id);
  });

  it("hapusItemMilik menolak menghapus item milik orang lain dan data tetap utuh", async () => {
    const a = await buatAkunUji({ slug: "pemilik-hapus", peran: "PENGGUNA" });
    const b = await buatAkunUji({ slug: "penyerang-hapus", peran: "PENGGUNA" });

    const itemA = await buatItemUji(a.id, { judul: "Alat Semprot Milik A" });

    const hasilB = await hapusItemMilik(b, itemA.id);
    expect(hasilB).toBe(false);
    expect(await prisma.item.count({ where: { id: itemA.id } })).toBe(1);

    const hasilA = await hapusItemMilik(a, itemA.id);
    expect(hasilA).toBe(true);
    expect(await prisma.item.count({ where: { id: itemA.id } })).toBe(0);
  });

  it("buatItemMilik selalu menyimpan pemilikId dari sesi pemanggil", async () => {
    const a = await buatAkunUji({ slug: "pembuat", peran: "PENGGUNA" });

    const dibuat = await buatItemMilik(a, {
      judul: "Pupuk Hayati Cair Baru",
      kategori: "Pupuk Tani",
      deskripsi: "Pupuk cair organik untuk pengujian pembuatan item lewat DAL.",
      tersedia: true,
    });

    expect(dibuat.pemilikId).toBe(a.id);
    expect(dibuat.kategori).toBe(Kategori.Pupuk_Tani);
  });

  it("cariItemPublik hanya mengembalikan item tersedia dan menyembunyikan pemilikId", async () => {
    const a = await buatAkunUji({ slug: "pencari", peran: "PENGGUNA" });
    await buatItemUji(a.id, { judul: "Pupuk Khusus Tersedia", tersedia: true });
    await buatItemUji(a.id, { judul: "Pupuk Khusus Habis", tersedia: false });

    const hasil = await cariItemPublik("Pupuk Khusus");
    expect(hasil.map((i) => i.judul)).toEqual(["Pupuk Khusus Tersedia"]);
    expect("pemilikId" in hasil[0]).toBe(false);
  });
});
