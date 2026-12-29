import { describe, expect, it } from "vitest";
import { skemaItem, skemaItemBaru } from "./skema";

const dasarSah = {
  judul: "Pupuk NPK Organik",
  kategori: "Pupuk Tani",
  deskripsi: "Pupuk berimbang untuk tanaman pangan dengan dosis standar.",
  tersedia: "true",
};

describe("skemaItem (z.strictObject & trim sebelum min(3))", () => {
  it.each<[string, Record<string, unknown>, boolean, string?]>([
    ["data sah lengkap", dasarSah, true],
    [
      "judul tepat 3 karakter (nilai batas sah)",
      { ...dasarSah, judul: "NPK" },
      true,
    ],
    [
      "judul dengan spasi di tepi di-trim lalu sah",
      { ...dasarSah, judul: "   NPK   " },
      true,
    ],
    [
      "judul tepat 2 karakter (nilai batas gagal)",
      { ...dasarSah, judul: "NP" },
      false,
      "judul",
    ],
    [
      "judul hanya spasi gagal setelah trim",
      { ...dasarSah, judul: "     " },
      false,
      "judul",
    ],
    [
      "kategori di luar pilihan ditolak",
      { ...dasarSah, kategori: "Elektronik" },
      false,
      "kategori",
    ],
    [
      "field tambahan pemilikId ditolak oleh strictObject",
      { ...dasarSah, pemilikId: "akun-orang-lain" },
      false,
    ],
  ])("%s", (_kasus, masukan, harapanSah, kolomGalat) => {
    const hasil = skemaItem.safeParse(masukan);
    expect(hasil.success).toBe(harapanSah);
    if (!harapanSah && kolomGalat && !hasil.success) {
      expect(hasil.error.issues.map((i) => i.path[0])).toContain(kolomGalat);
    }
    if (!harapanSah && !kolomGalat && !hasil.success) {
      expect(hasil.error.issues[0].code).toBe("unrecognized_keys");
    }
  });

  it("skemaItemBaru juga menolak field tambahan pemilikId", () => {
    const hasil = skemaItemBaru.safeParse({
      judul: "Benih Jagung Hibrida",
      kategori: "Benih Unggul",
      deskripsi: "Benih unggul tahan penyakit bulai untuk dataran rendah.",
      tersedia: true,
      pemilikId: "akun-orang-lain",
    });
    expect(hasil.success).toBe(false);
    if (!hasil.success) {
      expect(hasil.error.issues[0].code).toBe("unrecognized_keys");
    }
  });
});
