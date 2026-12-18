# Dokumen Teknis Modul 8 — RESTful API dengan Route Handlers

**Nama/NIM**   : Elisabeth Nainggolan / 105224037  
**Repositori** : https://github.com/Elisabethngl/105224037_PraktikumPemWeb  
**Produk**     : **AgroMarket** (Platform Marketplace Sarana Pertanian, Pupuk & Pestisida Berizin Kementan RI)

---

## 1. Daftar Endpoint

Berikut adalah enam operasi endpoint RESTful API di bawah segmen `/api/v1` untuk entitas `Item` (produk sarana pertanian) dan entitas berelasinya `Ulasan` (ulasan mitra tani) pada produk **AgroMarket**. ID kebutuhan merujuk pada pemetaan kebutuhan yang dicatat pada `docs/praktikum/tugas-pendahuluan-08.md` (berkas `docs/kebutuhan.md` belum dibuat terpisah pada repositori).

| No | Metode | Path | Kebutuhan (ID) | Kode Status yang Mungkin | Ringkasan Perilaku |
|:---:|:---|:---|:---|:---|:---|
| 1 | `GET` | `/api/v1/item` | `REQ-CAT-01` | `200`, `400` | Mengambil daftar produk dengan paginasi (`halaman`, `batas`) dan filter opsional `kategori`; `400` jika parameter kueri tidak valid (mis. `batas=500`). |
| 2 | `POST` | `/api/v1/item` | `REQ-CAT-02` | `201`, `400`, `409`, `422` | Membuat item produk baru dengan header `Location: /api/v1/item/{id}`; `400` jika JSON rusak; `409` jika `judul` sudah terdaftar (`P2002`); `422` jika gagal validasi Zod. |
| 3 | `GET` | `/api/v1/item/{id}` | `REQ-CAT-03` | `200`, `400`, `404`, `405` | Mengambil detail satu item berdasarkan `id`; `400` jika `id` tidak sah (`abc`); `404` jika tidak ada; metode tidak diekspor (mis. `PUT`) otomatis dijawab `405`. |
| 4 | `PATCH` | `/api/v1/item/{id}` | `REQ-CAT-04` | `200`, `400`, `404`, `409`, `422` | Mengubah sebagian field item; `400` jika `id` atau JSON rusak; `404` jika item tidak ada (`P2025`); `409` jika `judul` bentrok (`P2002`); `422` jika `{}` atau melanggar Zod. |
| 5 | `DELETE` | `/api/v1/item/{id}` | `REQ-CAT-05` | `204`, `400`, `404`, `409` | Menghapus item tanpa isi body (`204`); `400` jika `id` tidak sah; `404` jika tidak ada; `409` jika item masih memiliki relasi `Ulasan` (`onDelete: Restrict`). |
| 6 | `GET` | `/api/v1/item/{id}/ulasan` | `REQ-REV-01` | `200`, `400`, `404` | Mengambil daftar ulasan mitra tani untuk produk `id` terurut terbaru (`id: "desc"`); `400` jika `id` tidak sah; `404` jika item induk tidak ada. |

---

## 2. Implementasi Route Handler dan Validasi

### 2.1 Struktur Folder `app/api/v1` dan Berkas Pendukung

```text
app/
└── api/
    └── v1/
        └── item/
            ├── route.ts              # Handler GET (daftar + paginasi) & POST (buat item)
            └── [id]/
                ├── route.ts          # Handler GET (detail), PATCH (ubah sebagian), DELETE (hapus)
                └── ulasan/
                    └── route.ts      # Handler GET (daftar ulasan milik item terkait)
lib/
├── api/
│   ├── problem.ts                    # Helper RFC 9457 (problem, galatValidasi, bacaJson, bacaId)
│   └── item-mapper.ts                # Pemetaan enum Kategori Prisma <-> API & helper P2025/P2002
├── prisma.ts                         # Singleton PrismaClient (@prisma/adapter-pg)
└── skema.ts                          # Skema Zod bersama (Form Server Action & API Route Handler)
```

### 2.2 Isi `lib/api/problem.ts`

```ts
import { z } from "zod";
import { skemaId } from "@/lib/skema";

export function problem(
  status: number,
  title: string,
  extra: Record<string, unknown> = {},
) {
  return Response.json(
    { type: "about:blank", title, status, ...extra },
    { status, headers: { "Content-Type": "application/problem+json" } },
  );
}

export function galatValidasi(error: z.ZodError) {
  const { formErrors, fieldErrors } = z.flattenError(error);
  return problem(422, "Unprocessable Content", {
    detail: formErrors[0] ?? "Data tidak lolos validasi.",
    errors: fieldErrors,
  });
}

export async function bacaJson(request: Request) {
  try {
    return { ok: true as const, data: (await request.json()) as unknown };
  } catch {
    const res = problem(400, "Bad Request", {
      detail: "Body harus JSON yang valid.",
    });
    return { ok: false as const, res };
  }
}

export async function bacaId(params: Promise<{ id: string }>) {
  const hasil = skemaId.safeParse((await params).id);
  return hasil.success ? hasil.data : null;
}
```

### 2.3 Skema Zod yang Dipakai (`lib/skema.ts`)

Aturan field utama dipusatkan pada `skemaItemDasar` dan `KATEGORI` agar dipakai bersama oleh formulir Server Action (Modul 5/6) maupun API Route Handler (Modul 8):

1. **Konstanta Kategori & Skema Dasar (`skemaItemDasar`)**:
   - `KATEGORI = ["Pupuk Tani", "Obat Racun & Hama", "Benih Unggul", "Alat Pertanian"] as const`
   - `judul`: `z.string().trim().min(3, "Judul minimal 3 karakter").max(80, "Judul maksimal 80 karakter")`
   - `kategori`: `z.enum(KATEGORI, { error: "Kategori tidak dikenal" })`
   - `deskripsi`: `z.string().trim().min(10, "Deskripsi minimal 10 karakter").max(300, "Deskripsi maksimal 300 karakter")`
2. **Skema Body `POST` (`skemaItemBaru`)**:
   - `skemaItemDasar.extend({ tersedia: z.boolean().default(true) })`
   - Menerima `tersedia` bertipe `boolean` murni JSON dengan default `true` apabila tidak dikirim.
3. **Skema Body `PATCH` (`skemaItemUbah`)**:
   - `skemaItemDasar.extend({ tersedia: z.boolean() }).partial().refine((o) => Object.keys(o).length > 0, { error: "Kirim minimal satu field yang diubah." })`
   - Seluruh field opsional untuk pembaruan parsial, tetapi menolak objek kosong `{}`.
4. **Skema Parameter Kueri (`skemaKueriItem`)**:
   - `halaman: z.coerce.number().int().min(1).default(1)`
   - `batas: z.coerce.number().int().min(1).max(50).default(10)`
   - `kategori: z.enum(KATEGORI, { error: "Kategori tidak dikenal" }).optional()`
5. **Skema Parameter Path (`skemaId`)**:
   - `z.coerce.number().int().positive()` (memastikan `id` adalah bilangan bulat positif sebelum menyentuh basis data).

### 2.4 Aturan Pemetaan Hasil ke Kode Status

| Kode Status | Kondisi Pemetaan pada Handler |
|:---:|:---|
| **`400 Bad Request`** | 1. `bacaJson(request)` gagal melakukan `request.json()` (body bukan JSON valid).<br>2. `bacaId(params)` mengembalikan `null` (`id` berupa teks, `0`, negatif, atau desimal).<br>3. `skemaKueriItem.safeParse(...)` gagal (mis. `batas=500` atau `halaman=-1`). |
| **`404 Not Found`** | 1. `prisma.item.findUnique({ where: { id } })` mengembalikan `null` pada `GET /item/{id}` atau `GET /item/{id}/ulasan`.<br>2. Prisma melempar `PrismaClientKnownRequestError` kode `P2025` saat `update` atau `delete` (ditangkap lewat helper `rekamanTidakAda`). |
| **`409 Conflict`** | 1. Pada `DELETE /item/{id}`: `prisma.ulasan.count({ where: { itemId: id } }) > 0` sehingga penghapusan ditolak agar tidak melanggar relasi `onDelete: Restrict`.<br>2. Pada `POST /item` atau `PATCH /item/{id}`: Prisma melempar kode `P2002` karena `Item.judul` bersifat `@unique` (ditangkap lewat helper `judulDuplikat`). |
| **`422 Unprocessable Content`** | Body JSON valid secara sintaksis, namun `skemaItemBaru.safeParse(body.data)` atau `skemaItemUbah.safeParse(body.data)` gagal (mis. `kategori: "transportasi"`, panjang `judul`/`deskripsi` kurang, atau `{}` pada `PATCH`). |

---

## 3. Format Galat Problem Details

Seluruh respons galat mengikuti **RFC 9457** dengan `content-type: application/problem+json` (diambil langsung dari keluaran pengujian `curl.exe -i` terhadap server lokal).

### 3.1 Respons `400 Bad Request`

```http
HTTP/1.1 400 Bad Request
content-type: application/problem+json

{
  "type": "about:blank",
  "title": "Bad Request",
  "status": 400,
  "detail": "Body harus JSON yang valid."
}
```

### 3.2 Respons `404 Not Found`

```http
HTTP/1.1 404 Not Found
content-type: application/problem+json

{
  "type": "about:blank",
  "title": "Not Found",
  "status": 404,
  "detail": "Item 99999 tidak ditemukan."
}
```

### 3.3 Respons `409 Conflict`

```http
HTTP/1.1 409 Conflict
content-type: application/problem+json

{
  "type": "about:blank",
  "title": "Conflict",
  "status": 409,
  "detail": "Item 1 masih memiliki 1 ulasan."
}
```

### 3.4 Respons `422 Unprocessable Content`

```http
HTTP/1.1 422 Unprocessable Entity
content-type: application/problem+json

{
  "type": "about:blank",
  "title": "Unprocessable Content",
  "status": 422,
  "detail": "Data tidak lolos validasi.",
  "errors": {
    "judul": ["Judul minimal 3 karakter"],
    "kategori": ["Kategori tidak dikenal"],
    "deskripsi": ["Deskripsi minimal 10 karakter"]
  }
}
```

*(Catatan: pada HTTP status line bawaan Node.js/Next.js, kode `422` tertulis dengan frasa historis `Unprocessable Entity`, sedangkan anggota JSON `"title"` memakai frasa standar RFC 9110 `"Unprocessable Content"`.)*

---

## 4. Spesifikasi OpenAPI

- **Tautan Berkas**: [`docs/api/openapi.yaml`](../api/openapi.yaml) (beserta konfigurasi lint [`redocly.yaml`](../../redocly.yaml) dan keluaran HTML [`docs/api/index.html`](../api/index.html)).

### 4.1 Keluaran `npx @redocly/cli lint`

```text
> npx @redocly/cli lint docs/api/openapi.yaml
validating docs\api\openapi.yaml...
docs\api\openapi.yaml: validated in 43ms

Woohoo! Your API description is valid. 🎉
```

Dokumentasi HTML juga berhasil dibangun dengan `npx @redocly/cli build-docs docs/api/openapi.yaml -o docs/api/index.html` (`bundled successfully in: docs/api/index.html (298 KiB)`).

### 4.2 Selisih antara Spesifikasi dan Kode serta Perbaikannya

1. **Enum `Kategori` dan Pemetaan `@map` di Prisma**:  
   - *Selisih*: Pada `prisma/schema.prisma`, anggota enum ditulis dengan garis bawah (`Pupuk_Tani @map("Pupuk Tani")`, `Obat_Racun_Hama @map("Obat Racun & Hama")`, `Benih_Unggul @map("Benih Unggul")`, `Alat_Pertanian @map("Alat Pertanian")`). Dalam kode TypeScript hasil `prisma generate` (`generated/prisma/enums.ts`), nilai enum adalah `'Pupuk_Tani'`, bukan `'Pupuk Tani'` sebagaimana tercantum di `lib/skema.ts` dan `openapi.yaml`.  
   - *Perbaikan*: Menambahkan modul helper `lib/api/item-mapper.ts` (`keKategoriPrisma` dan `serialisasiItem`) untuk mengonversi label kontrak API (`"Pupuk Tani"`) ke enum Prisma (`Kategori.Pupuk_Tani`) saat kueri serta mengembalikannya ke label kontrak API pada respons JSON, sekaligus menyelaraskan `components.schemas.Kategori.enum` di `docs/api/openapi.yaml`.
2. **Batasan Panjang `deskripsi`**:  
   - *Selisih*: Contoh modul menetapkan `maxLength: 500` tanpa panjang minimum, sedangkan `lib/skema.ts` AgroMarket sejak Modul 5/6 membatasi `deskripsi` minimal `10` karakter dan maksimal `300` karakter.  
   - *Perbaikan*: Menyesuaikan `ItemBaru` dan `ItemUbah` di `docs/api/openapi.yaml` menjadi `minLength: 10` dan `maxLength: 300` agar identik dengan `skemaItemDasar`.
3. **Penanganan Konflik Judul Unik (`409` pada `POST` dan `PATCH`)**:  
   - *Selisih*: Kolom `Item.judul` memiliki constraint `@unique` di `prisma/schema.prisma`, sehingga pengiriman judul yang sudah ada dapat memicu galat Prisma `P2002` bila tidak ditangani.  
   - *Perbaikan*: Menambahkan penangkapan `judulDuplikat(e)` (`P2002`) yang mengembalikan `409 Conflict` di `POST /api/v1/item` dan `PATCH /api/v1/item/{id}`, serta mencantumkan respons `"409"` pada operasi `post` dan `patch` di `docs/api/openapi.yaml`.
4. **Aturan Lint `security-defined` dan `no-server-example.com`**:  
   - *Selisih*: Konfigurasi `recommended` Redocly mewajibkan deklarasi `security` dan menandai URL `http://localhost:3000`.  
   - *Perbaikan*: Menambahkan `security: []` di root `docs/api/openapi.yaml` (autentikasi API dipasang pada Modul 10) serta menonaktifkan `no-server-example.com: off` di `redocly.yaml`.

---

## 5. Hasil Pengujian Manual

### 5.1 Tabel Kasus Uji (16 Kasus Uji via `curl.exe -i`)

Pengujian dijalankan langsung terhadap server lokal Next.js 16.4.0 (`http://localhost:3000/api/v1`) yang terhubung ke PostgreSQL 18 (data seed + 1 item dinamis untuk uji `POST` -> `DELETE`):

| No | Permintaan | Status Harapan | Status Aktual | Lulus/Gagal |
|:---:|:---|:---:|:---:|:---:|
| 1 | `GET /api/v1/item?halaman=1&batas=2` | `200` | `200 OK` | Lulus |
| 2 | `GET /api/v1/item?kategori=Pupuk%20Tani` | `200` | `200 OK` | Lulus |
| 3 | `GET /api/v1/item?batas=500` | `400` | `400 Bad Request` | Lulus |
| 4 | `POST /api/v1/item` (JSON sah: *Pupuk Urea Nitrea Subsidi Uji*) | `201` | `201 Created` (`location: /api/v1/item/17`) | Lulus |
| 5 | `POST /api/v1/item` (body JSON rusak `{"judul":`) | `400` | `400 Bad Request` | Lulus |
| 6 | `POST /api/v1/item` (`judul:"ab"`, `kategori:"transportasi"`, `deskripsi:"pendek"`) | `422` | `422 Unprocessable Entity` | Lulus |
| 7 | `GET /api/v1/item/1` | `200` | `200 OK` | Lulus |
| 8 | `GET /api/v1/item/abc` | `400` | `400 Bad Request` | Lulus |
| 9 | `GET /api/v1/item/99999` | `404` | `404 Not Found` | Lulus |
| 10 | `PATCH /api/v1/item/1` (`{"tersedia":false}`) | `200` | `200 OK` | Lulus |
| 11 | `PATCH /api/v1/item/1` (`{}`) | `422` | `422 Unprocessable Entity` | Lulus |
| 12 | `PUT /api/v1/item/1` | `405` | `405 Method Not Allowed` | Lulus |
| 13 | `DELETE /api/v1/item/17` (pertama kali, tanpa ulasan) | `204` | `204 No Content` | Lulus |
| 14 | `DELETE /api/v1/item/17` (diulang pada ID yang sudah dihapus) | `404` | `404 Not Found` | Lulus |
| 15 | `DELETE /api/v1/item/1` (item masih memiliki 1 ulasan) | `409` | `409 Conflict` | Lulus |
| 16 | `GET /api/v1/item/1/ulasan` | `200` | `200 OK` | Lulus |

- **Persentase Kasus Lulus**: **16 / 16 = 100%** (melampaui target minimal 90%).  
- *(Pengujian tambahan)*: `OPTIONS /api/v1/item/1` mengembalikan `204 No Content` dengan header `allow: DELETE, GET, HEAD, OPTIONS, PATCH`, serta pengulangan `POST` dengan judul identik mengembalikan `409 Conflict`.

### 5.2 Keluaran Aktual `curl.exe -i`

```http
=== CASE 1: GET /item?halaman=1&batas=2 ===
HTTP/1.1 200 OK
content-type: application/json

{"data":[{"id":1,"judul":"Pupuk NPK Mutiara 16-16-16 Biru","kategori":"Pupuk Tani","deskripsi":"Pupuk majemuk NPK lengkap dengan komposisi seimbang Nitrogen, Fosfat, dan Kalium untuk memacu pertumbuhan vegetatif dan pembungaan tanaman hortikultura.","tersedia":true,"gambar":null,"dibuatPada":"2026-10-30T10:37:03.039Z"},{"id":2,"judul":"Insektisida Regent 50 SC Red","kategori":"Obat Racun & Hama","deskripsi":"Insektisida sistemik racun kontak dan lambung untuk membasmi hama wereng coklat, sundep/beluk pada padi, serta thrips pada tanaman cabai.","tersedia":true,"gambar":null,"dibuatPada":"2026-10-30T10:37:03.053Z"}],"meta":{"halaman":1,"batas":2,"total":7}}

=== CASE 2: GET /item?kategori=Pupuk%20Tani ===
HTTP/1.1 200 OK
content-type: application/json

{"data":[{"id":1,"judul":"Pupuk NPK Mutiara 16-16-16 Biru","kategori":"Pupuk Tani","deskripsi":"Pupuk majemuk NPK lengkap dengan komposisi seimbang Nitrogen, Fosfat, dan Kalium untuk memacu pertumbuhan vegetatif dan pembungaan tanaman hortikultura.","tersedia":true,"gambar":null,"dibuatPada":"2026-10-30T10:37:03.039Z"},{"id":3,"judul":"Pupuk Organik Cair (POC) Bio-Hayati Urin Kelinci","kategori":"Pupuk Tani","deskripsi":"Pupuk hayati organik hasil fermentasi urin kelinci dan bakteri pengurai EM4. Kaya hormon auksin dan giberelin untuk kesuburan daun dan akar.","tersedia":true,"gambar":null,"dibuatPada":"2026-10-30T10:37:03.057Z"},{"id":7,"judul":"Pupuk Booster Buah Organik","kategori":"Pupuk Tani","deskripsi":"Deskripsi diperbarui dengan anjuran semprot 2 minggu sekali.","tersedia":true,"gambar":null,"dibuatPada":"2026-11-05T15:19:12.534Z"}],"meta":{"halaman":1,"batas":10,"total":3}}

=== CASE 3: GET /item?batas=500 ===
HTTP/1.1 400 Bad Request
content-type: application/problem+json

{"type":"about:blank","title":"Bad Request","status":400,"detail":"Parameter kueri tidak valid.","errors":{"batas":["Too big: expected number to be <=50"]}}

=== CASE 4: POST /item (valid) ===
HTTP/1.1 201 Created
content-type: application/json
location: /api/v1/item/17

{"id":17,"judul":"Pupuk Urea Nitrea Subsidi Uji","kategori":"Pupuk Tani","deskripsi":"Pupuk nitrogen berkadar 46 persen untuk fase vegetatif tanaman padi.","tersedia":true,"gambar":null,"dibuatPada":"2026-12-04T03:06:52.415Z"}

=== CASE 5: POST /item (broken JSON) ===
HTTP/1.1 400 Bad Request
content-type: application/problem+json

{"type":"about:blank","title":"Bad Request","status":400,"detail":"Body harus JSON yang valid."}

=== CASE 6: POST /item (invalid Zod) ===
HTTP/1.1 422 Unprocessable Entity
content-type: application/problem+json

{"type":"about:blank","title":"Unprocessable Content","status":422,"detail":"Data tidak lolos validasi.","errors":{"judul":["Judul minimal 3 karakter"],"kategori":["Kategori tidak dikenal"],"deskripsi":["Deskripsi minimal 10 karakter"]}}

=== CASE 7: GET /item/1 ===
HTTP/1.1 200 OK
content-type: application/json

{"id":1,"judul":"Pupuk NPK Mutiara 16-16-16 Biru","kategori":"Pupuk Tani","deskripsi":"Pupuk majemuk NPK lengkap dengan komposisi seimbang Nitrogen, Fosfat, dan Kalium untuk memacu pertumbuhan vegetatif dan pembungaan tanaman hortikultura.","tersedia":true,"gambar":null,"dibuatPada":"2026-10-30T10:37:03.039Z"}

=== CASE 8: GET /item/abc ===
HTTP/1.1 400 Bad Request
content-type: application/problem+json

{"type":"about:blank","title":"Bad Request","status":400,"detail":"id harus bilangan bulat positif."}

=== CASE 9: GET /item/99999 ===
HTTP/1.1 404 Not Found
content-type: application/problem+json

{"type":"about:blank","title":"Not Found","status":404,"detail":"Item 99999 tidak ditemukan."}

=== CASE 10: PATCH /item/1 (tersedia=false) ===
HTTP/1.1 200 OK
content-type: application/json

{"id":1,"judul":"Pupuk NPK Mutiara 16-16-16 Biru","kategori":"Pupuk Tani","deskripsi":"Pupuk majemuk NPK lengkap dengan komposisi seimbang Nitrogen, Fosfat, dan Kalium untuk memacu pertumbuhan vegetatif dan pembungaan tanaman hortikultura.","tersedia":false,"gambar":null,"dibuatPada":"2026-10-30T10:37:03.039Z"}

=== CASE 11: PATCH /item/1 (empty {}) ===
HTTP/1.1 422 Unprocessable Entity
content-type: application/problem+json

{"type":"about:blank","title":"Unprocessable Content","status":422,"detail":"Kirim minimal satu field yang diubah.","errors":{}}

=== CASE 12: PUT /item/1 (405) ===
HTTP/1.1 405 Method Not Allowed

=== CASE 13: DELETE /item/17 (first -> 204) ===
HTTP/1.1 204 No Content

=== CASE 14: DELETE /item/17 (repeat -> 404) ===
HTTP/1.1 404 Not Found
content-type: application/problem+json

{"type":"about:blank","title":"Not Found","status":404,"detail":"Item 17 tidak ditemukan."}

=== CASE 15: DELETE /item/1 (has ulasan -> 409) ===
HTTP/1.1 409 Conflict
content-type: application/problem+json

{"type":"about:blank","title":"Conflict","status":409,"detail":"Item 1 masih memiliki 1 ulasan."}

=== CASE 16: GET /item/1/ulasan (200) ===
HTTP/1.1 200 OK
content-type: application/json

{"data":[{"id":1,"nama":"Petani Uji","nilai":5,"komentar":"Ulasan sintetis pengujian efektivitas produk sarana pertanian di lahan.","dibuatPada":"2026-10-30T10:37:03.049Z","itemId":1}]}
```

---

## 6. Keputusan Teknis dan Kendala

### 6.1 Pemilihan `400 Bad Request` vs `422 Unprocessable Content`

Berdasarkan **RFC 9110 (*HTTP Semantics*) §15.5.1** dan **§15.5.21**:
- **`400 Bad Request`** digunakan ketika permintaan rusak di level sintaksis atau parameter protokol sebelum validasi domain dijalankan, yakni saat `request.json()` melempar galat parsing (`bacaJson`), parameter path `id` tidak lolos `skemaId` (`/item/abc`), atau parameter kueri melanggar batas URL (`batas=500`).
- **`422 Unprocessable Content`** digunakan ketika JSON sudah berhasil di-parse secara sintaksis, tetapi isi datanya melanggar aturan validasi semantik Zod (`galatValidasi`), seperti kategori di luar enum (`"transportasi"`), panjang judul/deskripsi di luar batas, atau payload `PATCH` kosong `{}`. Konsumen API dapat membedakan bug format pengiriman (`400`) dari kesalahan input field yang terperinci pada objek `errors` (`422` dalam format **RFC 9457** `application/problem+json`).

### 6.2 Pemilihan `409 Conflict` pada `DELETE`

Berdasarkan **RFC 9110 §15.5.10**, `409 Conflict` menandakan permintaan berbenturan dengan keadaan sumber daya saat ini di server. Pada `prisma/schema.prisma` AgroMarket, relasi `Ulasan.item` memakai **`onDelete: Restrict`** (bukan `Cascade`) karena ulasan mitra tani berisi catatan evaluasi dosis dan efektivitas pestisida/pupuk yang tidak boleh terhapus diam-diam. Alih-alih membiarkan Prisma melempar `P2003` (`500 Internal Server Error`), handler `DELETE` menghitung `prisma.ulasan.count({ where: { itemId: id } })` terlebih dahulu dan mengembalikan `409 Conflict` (`"Item 1 masih memiliki 1 ulasan."`). Penghapusan tetap bersifat **idempoten** untuk item tanpa relasi: panggilan pertama menjawab `204`, panggilan ulang menjawab `404`, dan kondisi akhir basis data sama-sama tidak memiliki item tersebut.

### 6.3 Batas Maksimum Paginasi (`batas <= 50`)

Parameter `batas` dibatasi antara `1` sampai `50` (`default(10)`) pada `skemaKueriItem` serta dijalankan bersama `prisma.$transaction([findMany, count])` agar jumlah `data` konsisten dengan `meta.total`. Pembatasan ini mencegah satu permintaan seperti `batas=1000000` menguras memori Node.js dan koneksi PostgreSQL (*resource exhaustion* / OWASP API4: Unrestricted Resource Consumption).

### 6.4 Struktur Path API, Versi Kontrak, dan `await params`

- Seluruh Route Handler ditempatkan di `app/api/v1/item/...` terpisah dari segmen UI `app/katalog/...` karena Next.js App Router melarang `route.ts` berada di direktori yang sama dengan `page.tsx`.
- Prefix `v1` berfungsi sebagai versi kontrak API: penambahan endpoint atau field opsional dilakukan pada `v1`, sedangkan penghapusan atau perubahan tipe field yang mematahkan klien akan dipindah ke `/api/v2`.
- Resource bersarang `/api/v1/item/{id}/ulasan` memodelkan relasi `1:N` `Item -> Ulasan`.
- Karena pada Next.js 16 `params` bertipe `Promise<{ id: string }>`, seluruh handler dinamis wajib melakukan `await` melalui helper `bacaId(params)`.

### 6.5 Kendala yang Ditemukan & Penyelesaian

1. **Ketidaksesuaian String Enum Prisma `Kategori`**: `generated/prisma/enums.ts` menghasilkan nilai `'Pupuk_Tani'` akibat aturan `@map("Pupuk Tani")`, sedangkan kontrak API dan `lib/skema.ts` memakai `"Pupuk Tani"`. Kendala diselesaikan dengan menambahkan `lib/api/item-mapper.ts` (`keKategoriPrisma` & `serialisasiItem`).
2. **Perbedaan `npm run lint` pada Berkas Lama**: Saat menjalankan `npm run lint`, ESLint melaporkan galat `@typescript-eslint/no-explicit-any` pada berkas lama dari branch sebelumnya (`app/katalog/actions.ts` dan `scripts/test_modul6.ts`). Seluruh berkas baru Modul 8 (`app/api/v1/**`, `lib/api/**`, `lib/skema.ts`) terverifikasi bersih dengan `npx eslint app/api lib/api lib/skema.ts` tanpa galat maupun peringatan.
3. **Kutip JSON `curl` di PowerShell Windows**: Pada PowerShell, `curl` merupakan alias `Invoke-WebRequest` dan tanda kutip JSON rentan rusak. Pengujian dijalankan memakai `curl.exe -i --data-binary "@file.json"` ber-encoding UTF-8 tanpa BOM sehingga seluruh 16 kasus uji berjalan akurat.

---

## 7. Catatan Pemanfaatan AI

| Aspek | Uraian |
|---|---|
| **Alat AI** | Antigravity AI Assistant (Model Gemini 4 Hydrogen) |
| **Perintah Utama** | Meminta bantuan mengimplementasikan Route Handlers Modul 8 untuk produk AgroMarket, menyusun spesifikasi OpenAPI 3.1.0, menjalankan pengujian aktual, serta menyusun dokumen teknis lengkap pada `docs/praktikum/modul-08.md`. |
| **Bagian yang Digunakan** | - Pembuatan helper `lib/api/problem.ts` (RFC 9457) dan `lib/api/item-mapper.ts` (pemetaan enum Prisma `Kategori` serta deteksi `P2025`/`P2002`).<br>- Pembaruan `lib/skema.ts` untuk memisahkan `skemaItemDasar`, `skemaItemBaru`, `skemaItemUbah`, `skemaKueriItem`, dan `skemaId` tanpa mematahkan formulir Modul 5/6.<br>- Implementasi Route Handlers pada `app/api/v1/item/route.ts`, `app/api/v1/item/[id]/route.ts`, dan `app/api/v1/item/[id]/ulasan/route.ts`.<br>- Penyusunan `docs/api/openapi.yaml`, `redocly.yaml`, pembangunan `docs/api/index.html`, serta penyusunan dokumen teknis `docs/praktikum/modul-08.md`. |
| **Cara Memverifikasi** | 1. **Pemeriksaan tipe TypeScript**: menjalankan `npx tsc --noEmit` -> lulus (`0` galat).<br>2. **Pemeriksaan ESLint & unit test keamanan/kriptografi**: menjalankan `npx eslint app/api lib/api lib/skema.ts` (`0` galat/peringatan) dan `npm test` (`27/27` uji lulus).<br>3. **Pemeriksaan kontrak OpenAPI**: menjalankan `npx @redocly/cli lint docs/api/openapi.yaml` (`Woohoo! Your API description is valid.`) dan `npx @redocly/cli build-docs docs/api/openapi.yaml -o docs/api/index.html`.<br>4. **Pengujian endpoint langsung**: menjalankan `npm run dev` terhubung ke PostgreSQL 18 lokal lalu mengeksekusi 16 kasus uji `curl.exe -i` (+ `OPTIONS`), memastikan seluruh kode status (`200`, `201`, `204`, `400`, `404`, `405`, `409`, `422`) dan struktur `application/problem+json` sesuai spesifikasi. |
