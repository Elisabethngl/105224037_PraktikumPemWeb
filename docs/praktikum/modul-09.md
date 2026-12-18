# Dokumen Teknis Modul 9 — Konsumsi Layanan dan Pengujian API

**Nama/NIM**   : Elisabeth Nainggolan / 105224037  
**Repositori** : https://github.com/Elisabethngl/105224037_PraktikumPemWeb  
**Produk**     : **AgroMarket** (Platform Marketplace Sarana Pertanian, Pupuk & Pestisida Berizin Kementan RI)

---

## 1. Layanan Eksternal

### 1.1 Identitas Layanan dan Ketentuan Pemakaian

- **Nama layanan**: Open-Meteo Forecast API
- **URL dokumentasi**: https://open-meteo.com/en/docs
- **Data yang diambil**: suhu udara terkini (`current=temperature_2m`) dan waktu pengukuran (`current.time`) untuk koordinat sekitar kampus (`latitude=-6.23`, `longitude=106.78`, `timezone=Asia/Jakarta`), dipetakan ke `{ suhuC: number, waktu: string }`.
- **Ketentuan pemakaian**: layanan terbuka untuk penggunaan non-komersial tanpa kunci API (terdapat batas laju wajar sehingga tidak boleh dipanggil dari uji otomatis dan harus menerapkan *timeout* serta *fallback* bila gagal/429).

### 1.2 Environment Variable dan Isi `.env.example`

- **Variabel yang dipakai (tanpa nilai rahasia)**:
  - `DATABASE_URL` — string koneksi PostgreSQL (berbeda antara `.env` pengembangan `produk` dan `.env.test` uji `produk_test`).
  - `CUACA_API_URL` — URL endpoint Open-Meteo yang hanya dibaca dari sisi server (tanpa awalan `NEXT_PUBLIC_`), diisi di `.env.local` dan ditimpa ke domain `.invalid` di `.env.test`.
  - `CUACA_API_KEY` — disiapkan sebagai komentar di `.env.local` dan nama variabel kosong di `.env.example` untuk layanan berkunci.
- **Isi `.env.example`** (dengan pengecualian `!.env.example` di bawah `.env*` pada `.gitignore`):

```env
DATABASE_URL=
CUACA_API_URL=
CUACA_API_KEY=
DEMO_EMAIL=
DEMO_HASH_SALT=
DEMO_PASSWORD_HASH=
```

### 1.3 Batas Waktu, Validasi, dan Fallback (`lib/eksternal/cuaca.ts` & `app/api/v1/cuaca/route.ts`)

1. **Isolasi Server**: baris pertama `lib/eksternal/cuaca.ts` mengimpor `"server-only"` agar *build* gagal jika terimpor oleh Client Component.
2. **Batas waktu (*Timeout*)**: pemanggilan `fetch` memakai `signal: AbortSignal.timeout(3000)` (3 detik).
3. **Pemeriksaan status HTTP**: memeriksa `if (!res.ok)` lalu mencatat `console.error("cuaca: status", res.status)` dan mengembalikan `null`.
4. **Validasi skema Zod**: memvalidasi respons JSON dengan `skemaOpenMeteo.safeParse(mentah)` (`{ current: { time: string, temperature_2m: number } }`). Jika struktur berubah, mencatat `console.error("cuaca: format respons berubah")` dan mengembalikan `null`.
5. **Fallback tanpa melempar galat**: blok `try/catch` menangkap galat jaringan/DNS/timeout (`console.error("cuaca: gagal", namaGalat)`) dan mengembalikan `null`. Pada `GET /api/v1/cuaca`, nilai `null` dipetakan menjadi respons `503 Service Unavailable` dalam format RFC 9457 (`application/problem+json`) menggunakan helper `problem()`, sedangkan hasil sukses mengembalikan JSON dengan header `Cache-Control: no-store`.

### 1.4 Keluaran `curl` `GET /api/v1/cuaca` (Kondisi 200 dan 503)

**Kondisi 200 (`CUACA_API_URL=https://api.open-meteo.com/v1/forecast`):**

```http
HTTP/1.1 200 OK
vary: rsc, next-router-state-tree, next-router-prefetch, next-router-segment-prefetch
cache-control: no-store
content-type: application/json
Date: Thu, 10 Dec 2026 12:25:21 GMT
Connection: keep-alive
Keep-Alive: timeout=5
Transfer-Encoding: chunked

{"suhuC":26.7,"waktu":"2026-12-10T19:15"}
```

**Kondisi 503 (`CUACA_API_URL=https://api.open-meteo.invalid/v1/forecast`):**

```http
HTTP/1.1 503 Service Unavailable
vary: rsc, next-router-state-tree, next-router-prefetch, next-router-segment-prefetch
content-type: application/problem+json
Date: Thu, 10 Dec 2026 12:25:56 GMT
Connection: keep-alive
Keep-Alive: timeout=5
Transfer-Encoding: chunked

{"type":"about:blank","title":"Service Unavailable","status":503,"detail":"Layanan cuaca belum dapat dihubungi. Coba lagi beberapa saat."}
```

Log server saat kondisi 503: `cuaca: gagal TypeError`.

---

## 2. Strategi Cache

### 2.1 Isi `next.config.ts` (Cache Components)

```ts
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  experimental: {
    agentFeedback: true,
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
```

### 2.2 Tabel Strategi Data (Bersama vs Per Pengguna / Real-time)

| Jenis Data | Lokasi Kode | Sifat Data | Profil `cacheLife` | Tag Cache | Fungsi Pembatalan |
|---|---|---|---|---|---|
| Daftar katalog item publik (`daftarItemPublik`) | `lib/layanan/item.ts` | Bersama (publik) | `"hours"` (`"use cache"`) | `"item"` (`cacheTag("item")`) | `revalidateTag("item", "max")` pada Route Handler `POST`, `PATCH`, `DELETE` |
| Data suhu kampus (`KartuCuaca` / `ambilCuaca`) | `components/KartuCuaca.tsx`, `app/api/v1/cuaca/route.ts` | Real-time eksternal | Tidak di-cache (di dalam `<Suspense>`, API `Cache-Control: no-store`) | — | — (diambil segar tiap permintaan) |
| Data sesi pengguna (`bacaSesi`) | `lib/sesi.ts`, `app/katalog/tambah/page.tsx` | Per pengguna (`cookies()`) | Tidak di-cache | — | `hapusSesi()` saat keluar |

### 2.3 Hasil Pengamatan Waktu `"Data diambil pukul"` Sebelum dan Sesudah `PATCH`

Pengamatan dilakukan terhadap rute `/katalog` pada server lokal (`http://127.0.0.1:3000/katalog`), diikuti pengiriman `PATCH /api/v1/item/1` (`{"tersedia": false}`, lalu dikembalikan ke `{"tersedia": true}`), serta dua kali muat ulang:

1. **Muat ulang 1–3 sebelum `PATCH` (tetap / ter-cache)**:
   - Muat ulang 1 (awal): `19.43.58 WIB`
   - Muat ulang 2 (sebelum `PATCH`): `19.43.58 WIB`
   - Muat ulang 3 (sebelum `PATCH`): `19.43.58 WIB`
2. **Muat ulang pertama setelah `PATCH` (masih data lama karena `stale-while-revalidate`)**: `19.43.58 WIB` (tetap sama dengan waktu sebelum `PATCH` sambil memicu regenerasi cache di latar belakang).
3. **Muat ulang kedua setelah `PATCH` (data baru)**: `19.44.06 WIB` (berubah ke waktu baru setelah cache `"item"` selesai diregenerasi).

---

## 3. Kondisi Antarmuka

Tiga kondisi antarmuka pada rute `/katalog`:

1. **Kondisi Memuat (`app/katalog/loading.tsx`)**: menampilkan kerangka (*skeleton*) dengan `<main aria-busy="true">`, teks `sr-only` `"Memuat katalog…"`, serta blok judul dan grid kartu (`grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-3`) beranimasi `animate-pulse`.

   ![Kondisi Memuat Katalog](../hasil%20screenshot/modul9-memuat.png)

2. **Kondisi Sebagian (`components/KartuCuaca.tsx` dalam `<Suspense>`)**: ketika `CUACA_API_URL` diarahkan ke domain `.invalid`, daftar item katalog tetap tampil normal sedangkan kartu suhu menampilkan `<p role="status">` berbingkai amber berisi `"Data suhu kampus belum tersedia. Katalog tetap dapat digunakan."`.

   ![Kondisi Sebagian Cuaca Gagal](../hasil%20screenshot/modul9-sebagian.png)

3. **Kondisi Galat (`app/katalog/error.tsx`)**: Client Component yang mencatat `console.error("galat katalog", error.digest)`, menampilkan `<main role="alert">` berjudul `"Katalog gagal dimuat"`, pesan `"Periksa koneksi Anda, lalu coba lagi."`, serta tombol `"Coba lagi"` yang memanggil `retry()`.

   ![Kondisi Galat Katalog](../hasil%20screenshot/modul9-galat.png)

---

## 4. Pengujian API

### 4.1 Tabel Rencana dan Hasil Uji (Berdasarkan `docs/api/openapi.yaml`)

| No | Endpoint / Unit | Skenario | Status & Header Harapan (`openapi.yaml`) | Hasil |
|:---:|:---|:---|:---|:---|
| 1 | `GET /api/v1/item` | Ambil daftar dengan 1 data sintetis | `200`, JSON `{ data, meta }` | Lulus |
| 2 | `GET /api/v1/item` | Parameter kueri tidak sah (`batas=500`) | `400`, `application/problem+json` | Lulus |
| 3 | `POST /api/v1/item` | Payload item baru sah (`Benih Unggul`) | `201`, `Location: /api/v1/item/{id}`, `revalidateTag("item", "max")` | Lulus |
| 4 | `POST /api/v1/item` | Body JSON rusak | `400`, `application/problem+json`, `revalidateTag` tidak dipanggil | Lulus |
| 5 | `POST /api/v1/item` | Field wajib kosong (`judul: ""`, `deskripsi: ""`) | `422`, `application/problem+json`, `revalidateTag` tidak dipanggil | Lulus |
| 6 | `POST /api/v1/item` | Nilai enum `kategori` di luar pilihan (`"Elektronik"`) | `422`, `application/problem+json`, `revalidateTag` tidak dipanggil | Lulus |
| 7 | `GET /api/v1/item/{id}` | ID ditemukan | `200`, objek `Item` | Lulus |
| 8 | `GET /api/v1/item/{id}` | ID tidak ditemukan (`999999`) | `404`, `application/problem+json` | Lulus |
| 9 | `GET /api/v1/item/{id}` | ID bukan bilangan bulat positif (`abc`) | `400`, `application/problem+json` | Lulus |
| 10 | `PATCH /api/v1/item/{id}` | Ubah sebagian field sah (`{ tersedia: false }`) | `200`, `revalidateTag("item", "max")` | Lulus |
| 11 | `PATCH /api/v1/item/{id}` | Payload kosong `{}` | `422`, `application/problem+json`, `revalidateTag` tidak dipanggil | Lulus |
| 12 | `DELETE /api/v1/item/{id}` | Hapus item tanpa ulasan lalu `GET` ulang | `204` (`revalidateTag("item", "max")`), lalu `GET` -> `404` | Lulus |
| 13 | `DELETE /api/v1/item/{id}` | Hapus ID yang tidak ditemukan (`999999`) | `404`, `application/problem+json`, `revalidateTag` tidak dipanggil | Lulus |
| 14 | `DELETE /api/v1/item/{id}` | Hapus item yang masih memiliki relasi `Ulasan` | `409`, `application/problem+json`, `revalidateTag` tidak dipanggil | Lulus |
| 15 | `ambilCuaca()` | Respons Open-Meteo valid | `{ suhuC: 31.2, waktu: "2026-10-16T15:30" }`, URL berisi `current=temperature_2m` | Lulus |
| 16 | `ambilCuaca()` | Status HTTP `503` dari layanan eksternal | Mengembalikan `null` tanpa melempar galat | Lulus |
| 17 | `ambilCuaca()` | Format respons berubah (`{ current: { temp: "panas" } }`) | Mengembalikan `null` | Lulus |
| 18 | `ambilCuaca()` | `fetch` melempar `DOMException("habis", "TimeoutError")` | Mengembalikan `null` | Lulus |
| 19 | `GET /api/v1/cuaca` | `ambilCuaca()` mengembalikan objek cuaca | `200`, `Cache-Control: no-store`, body sesuai tiruan | Lulus |
| 20 | `GET /api/v1/cuaca` | `ambilCuaca()` mengembalikan `null` | `503`, `application/problem+json` | Lulus |

Isolasi basis data: jumlah baris tabel `"Item"` pada basis data pengembangan (`produk`) **sebelum** uji adalah `7` dan **sesudah** uji tetap `7` karena Vitest memuat `.env.test` (`produk_test`) dengan `fileParallelism: false`.

### 4.2 Keluaran `npm run test:run` dan `lint openapi.yaml`

```text
> npm run test:run

> agromarket@0.1.0 test:run
> vitest run

 RUN  v5.1.2 C:/Users/elisabeth nainggolan/.gemini/antigravity/scratch/PraktikumPemWeb

 ✓ tests/api/item.test.ts (6 tests) 372ms
   ✓ Route Handler /api/v1/item (6)
     ✓ GET mengembalikan 200 beserta satu data sintetis 337ms
 ✓ tests/api/item-id.test.ts (8 tests) 526ms
   ✓ Route Handler /api/v1/item/[id] (8)
     ✓ GET mengembalikan 200 untuk id yang ada 461ms
 ✓ tests/eksternal/cuaca.test.ts (4 tests) 34ms
 ✓ tests/api/cuaca.test.ts (2 tests) 28ms

 Test Files  4 passed (4)
      Tests  20 passed (20)
   Duration  7.53s
```

```text
> npx @redocly/cli lint docs/api/openapi.yaml

validating docs\api\openapi.yaml...
[1] docs\api\openapi.yaml:145:7 at #/paths/~1cuaca/get/responses

Operation must have at least one `4XX` response.

docs\api\openapi.yaml: validated in 50ms

Woohoo! Your API description is valid. 🎉
You have 1 warning.
```

### 4.3 Tautan Koleksi Postman

- **Koleksi Postman yang diperbarui** (mencakup seluruh endpoint `/api/v1/item` dan endpoint baru `GET /api/v1/cuaca`): [agromarket-modul-09.postman_collection.json](../api/agromarket-modul-09.postman_collection.json) (`docs/api/agromarket-modul-09.postman_collection.json`)

### 4.4 Bukti Uji Mutasi

**1. Saat kode dirusak sementara** (status validasi `POST /api/v1/item` di `app/api/v1/item/route.ts` diubah sementara dari `422` menjadi `400`):

```text
 ❯ tests/api/item.test.ts (6 tests | 2 failed) 419ms
   ❯ Route Handler /api/v1/item (6)
     ✓ GET mengembalikan 200 beserta satu data sintetis 354ms
     ✓ GET dengan parameter kueri tidak sah mengembalikan 400 Problem Details 11ms
     ✓ POST valid mengembalikan 201, header Location, dan memanggil revalidateTag 16ms
     ✓ POST gagal (JSON rusak) mengembalikan 400 tanpa memanggil revalidateTag 8ms
     × POST gagal (field wajib kosong) mengembalikan 422 tanpa memanggil revalidateTag 14ms
     × POST gagal (kategori di luar pilihan) mengembalikan 422 tanpa memanggil revalidateTag 14ms

 FAIL  tests/api/item.test.ts > Route Handler /api/v1/item > POST gagal (field wajib kosong) mengembalikan 422 tanpa memanggil revalidateTag
 FAIL  tests/api/item.test.ts > Route Handler /api/v1/item > POST gagal (kategori di luar pilihan) mengembalikan 422 tanpa memanggil revalidateTag
AssertionError: expected 400 to be 422 // Object.is equality

- Expected
+ Received

- 422
+ 400

 ❯ tests/api/item.test.ts:107:26

 Test Files  1 failed | 3 passed (4)
      Tests  2 failed | 18 passed (20)
```

**2. Setelah kode dikembalikan ke `galatValidasi(hasil.error)`**: seluruh `4 test files` / `20 tests` kembali lulus (`20 passed (20)`).

---

## 5. Keputusan Teknis

1. **Pemilihan profil `cacheLife("hours")`**: daftar produk pada katalog AgroMarket merupakan data publik bersama yang tidak berubah setiap detik, sehingga caching berdurasi jam secara signifikan mengurangi kueri berulang ke PostgreSQL tanpa mengorbankan kesegaran katalog saat mutasi dilakukan.
2. **Pemilihan `revalidateTag("item", "max")` daripada `{ expire: 0 }`**: bentuk satu argumen `revalidateTag(tag)` sudah usang di Next.js 16. Profil `"max"` menerapkan semantik *stale-while-revalidate*—permintaan pertama setelah `POST`/`PATCH`/`DELETE` tetap dilayani cepat dari cache sambil memicu regenerasi di latar belakang, dan permintaan berikutnya memperoleh data terbaru—tanpa menahan respons sebagaimana `{ expire: 0 }`. Fungsi `updateTag()` tidak dipakai karena hanya berlaku di Server Action, bukan di Route Handler.
3. **Teknik tiruan (*mocking* / *stubbing*) yang dipakai**:
   - `vi.stubGlobal("fetch", vi.fn(...))` pada `tests/eksternal/cuaca.test.ts` untuk menggantikan `fetch` global agar pengujian `ambilCuaca()` berjalan deterministik tanpa ketergantungan jaringan eksternal.
   - `vi.mock("@/lib/eksternal/cuaca", ...)` pada `tests/api/cuaca.test.ts` untuk memisahkan pengujian Route Handler `/api/v1/cuaca` (kasus `200` dan `503`) dari implementasi `fetch` di dalam modul layanan.
   - `vi.mock("next/cache", ...)` pada `tests/api/item.test.ts` dan `tests/api/item-id.test.ts` karena `revalidateTag`, `cacheLife`, dan `cacheTag` memerlukan runtime Next.js, sekaligus untuk menegaskan bahwa mutasi sukses memanggil `revalidateTag("item", "max")` dan cabang galat tidak memanggilnya.
   - `vi.mock("server-only", () => ({}))` agar modul yang mengimpor `"server-only"` (seperti `lib/prisma.ts` dan `lib/eksternal/cuaca.ts`) dapat diuji di lingkungan Vitest Node tanpa melempar galat batas Client Component.

---

## 6. Kendala dan Penyelesaian

1. **Konflik peer dependency `@types/node` saat memasang Vitest 5**: `vitest@5.1.2` mensyaratkan `@types/node` versi `^22.0.0 || >=24.0.0`, sedangkan proyek sebelumnya memakai `@types/node@^20`. Kendala diselesaikan dengan memperbarui `@types/node` ke `^24` agar selaras dengan runtime Node.js 24 (`v24.21.0`).
2. **Perbedaan lokasi berkas OpenAPI dan aturan lint pada berkas lama**: di repositori ini spesifikasi OpenAPI berada di `docs/api/openapi.yaml` (bukan `docs/openapi.yaml`), dan `npm run lint` masih melaporkan galat `no-explicit-any` pada berkas Modul 6 (`app/katalog/actions.ts`, `scripts/test_modul6.ts`). Seluruh berkas Modul 9 diverifikasi bersih menggunakan `npx eslint` terarah tanpa galat maupun peringatan.
3. **Kutip argumen JSON di PowerShell Windows dan isolasi `server-only` pada Vitest**: saat menguji `PATCH` di PowerShell, tanda kutip JSON perlu di-escape atau dikirim melalui `fetch`/file body agar valid; sedangkan di Vitest, modul yang mengimpor `"server-only"` (seperti `lib/prisma.ts` dan `lib/eksternal/cuaca.ts`) perlu di-mock dengan `vi.mock("server-only", () => ({}))` agar dapat dijalankan di luar runtime Next.js.

---

## 7. Catatan Pemanfaatan AI

| Aspek | Uraian |
|---|---|
| **Alat AI** | Antigravity AI Assistant (Model Gemini 4 Hydrogen) |
| **Ringkasan Perintah Utama per Bagian** | Mengikuti rangkaian Prompt Modul 9 secara berurutan:<br>- **Prompt 0**: analisis struktur repositori AgroMarket, pemetaan entitas `Item`, dan pembuatan branch `praktikum/modul-09`.<br>- **Prompt 1**: instalasi `vitest`, `vite`, `vite-tsconfig-paths`, `dotenv-cli`, pembuatan database `produk_test`, `.env.test`, serta migrasi `db:test`.<br>- **Prompt 2**: pembuatan `lib/eksternal/cuaca.ts`, `app/api/v1/cuaca/route.ts`, `.env.local`, `.env.example`, pembaruan `docs/api/openapi.yaml`, dan verifikasi `curl` 200/503.<br>- **Prompt 3**: pembuatan `lib/layanan/item.ts` (`daftarItemPublik`), integrasi ke `app/katalog/page.tsx`, serta `revalidateTag("item", "max")` pada `POST`/`PATCH`/`DELETE`.<br>- **Prompt 4**: pembuatan `components/KartuCuaca.tsx` dalam `<Suspense>`, pembaruan `app/katalog/loading.tsx` dan `app/katalog/error.tsx`.<br>- **Prompt 5 & 6**: konfigurasi `vitest.config.mts`, penulisan 20 uji di `tests/api/` dan `tests/eksternal/`, isolasi `produk_test`, uji mutasi `422 -> 400`, serta verifikasi akhir.<br>- **Prompt 8**: penyusunan draf `docs/praktikum/modul-09.md` berdasarkan bukti nyata di repositori dan `notes/modul-09-bukti.md`. |
| **Bagian yang Digunakan** | Seluruh kode modul layanan eksternal (`lib/eksternal/cuaca.ts`), Route Handler `/api/v1/cuaca`, fungsi cache `lib/layanan/item.ts`, pembaruan `app/katalog/{page,loading,error}.tsx`, `components/KartuCuaca.tsx`, konfigurasi `vitest.config.mts`, empat berkas uji Vitest (`20` skenario), pembaruan `docs/api/openapi.yaml`, serta draf dokumen teknis ini. |
| **Cara Memverifikasi** | 1. Menjalankan `npx tsc --noEmit` (`0` galat) dan `npx eslint` pada seluruh berkas Modul 9 (`0` galat).<br>2. Menjalankan `npm run build` untuk memastikan `Cache Components` aktif (`○ /katalog 1h 1d`, `◐ /katalog/[id]`, tanpa peringatan *blocking-route*).<br>3. Menguji `GET /api/v1/cuaca` langsung ke dev server dengan `curl.exe -i` untuk kondisi `200` (`cache-control: no-store`) dan `503` (`application/problem+json` + log `cuaca: gagal TypeError`).<br>4. Menjalankan `npm run test:run` (`4 test files passed`, `20 tests passed`), mengecek jumlah baris `"Item"` di DB `produk` tetap `7` sebelum dan sesudah uji, menjalankan uji mutasi `422 -> 400` (`expected 400 to be 422`), serta memvalidasi `npx @redocly/cli lint docs/api/openapi.yaml`. |
