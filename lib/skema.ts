import { z } from "zod";

export const KATEGORI = [
  "Pupuk Tani",
  "Obat Racun & Hama",
  "Benih Unggul",
  "Alat Pertanian",
] as const;

export const skemaItemDasar = z.strictObject({
  judul: z
    .string()
    .trim()
    .min(3, "Judul minimal 3 karakter")
    .max(80, "Judul maksimal 80 karakter"),
  kategori: z.enum(KATEGORI, {
    error: "Kategori tidak dikenal",
  }),
  deskripsi: z
    .string()
    .trim()
    .min(10, "Deskripsi minimal 10 karakter")
    .max(300, "Deskripsi maksimal 300 karakter"),
});

// Formulir Modul 5/6 (FormData string) — strictObject menolak field asing seperti pemilikId
export const skemaItem = z.strictObject({
  ...skemaItemDasar.shape,
  tersedia: z.stringbool().default(false),
});

export type MasukanItem = z.infer<typeof skemaItem>;

// POST /api/v1/item (JSON bertipe; tersedia opsional default true) — strictObject
export const skemaItemBaru = z.strictObject({
  ...skemaItemDasar.shape,
  tersedia: z.boolean().default(true),
});

// PATCH /api/v1/item/{id} (strictObject: tolak field asing, minimal satu field dikirim)
export const skemaItemUbah = z
  .strictObject({
    judul: skemaItemDasar.shape.judul.optional(),
    kategori: skemaItemDasar.shape.kategori.optional(),
    deskripsi: skemaItemDasar.shape.deskripsi.optional(),
    tersedia: z.boolean().optional(),
  })
  .refine((o) => Object.keys(o).length > 0, {
    error: "Kirim minimal satu field yang diubah.",
  });

// GET /api/v1/item (parameter kueri paginasi, filter kategori & pencarian q)
export const skemaKueriItem = z.object({
  halaman: z.coerce.number().int().min(1).default(1),
  batas: z.coerce.number().int().min(1).max(50).default(10),
  kategori: z.enum(KATEGORI, { error: "Kategori tidak dikenal" }).optional(),
  q: z.string().trim().max(50).optional(),
});

// Parameter path {id}
export const skemaId = z.coerce.number().int().positive();

export const skemaMasuk = z.object({
  email: z.string().trim().email("Format email tidak valid"),
  kataSandi: z.string().min(8, "Kata sandi minimal 8 karakter"),
});

export type MasukanMasuk = z.infer<typeof skemaMasuk>;

export const skemaUlasan = z.object({
  nama: z
    .string()
    .trim()
    .min(2, "Nama minimal 2 karakter")
    .max(60, "Nama maksimal 60 karakter"),
  nilai: z.coerce
    .number()
    .int("Nilai rating harus bilangan bulat")
    .min(1, "Nilai minimal 1")
    .max(5, "Nilai maksimal 5"),
  komentar: z
    .string()
    .trim()
    .min(5, "Komentar minimal 5 karakter")
    .max(500, "Komentar maksimal 500 karakter"),
});

export type MasukanUlasan = z.infer<typeof skemaUlasan>;

// Re-export untuk kompatibilitas folder lib/schemas/
export { skemaItem as productSchema, skemaMasuk as authSchema };
export type { MasukanItem as ProductSchemaType, MasukanMasuk as AuthSchemaType };
