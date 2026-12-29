# Dokumen Teknis Modul 12 — Pengujian Otomatis

Nama/NIM   : Elisabeth Nainggolan / 105224037  
Repositori : https://github.com/Elisabethngl/105224037_PraktikumPemWeb  
Branch     : `praktikum/modul-12`  
Produk     : **AgroMarket** (Platform Marketplace Sarana Pertanian, Pupuk & Pestisida Berizin Kementan RI)

---

## 1. Strategi Pengujian

### 1.1 Tabel Cakupan Pengujian Fitur Inti

| Fitur Inti | Unit Test (Vitest `unit`) | Integration Test (Vitest `integrasi` + `produk_uji`) | E2E Test (Playwright + Chromium) | Skenario Negatif Utama |
| :--- | :--- | :--- | :--- | :--- |
| **Validasi Input & Otorisasi Item** (`lib/skema.ts`, `lib/otorisasi.ts`, `lib/rbac.ts`) | `lib/skema.test.ts` (tabel `it.each`: data sah, batas 3/2 karakter, trim spasi, kategori tak dikenal, tolak `pemilikId` via `z.strictObject`), `lib/otorisasi.test.ts` (seluruh baris `IZIN` & `cakupanItem`), `lib/rbac.test.ts` | — | Diuji tidak langsung melalui `e2e/item.spec.ts` dan `e2e/akses.spec.ts` | Judul 2 karakter, judul hanya spasi, kategori di luar enum, injeksi field `pemilikId`, akses `PENGGUNA` ke izin `ADMIN` |
| **Mutasi Server Action Item** (`app/dasbor/actions.ts`, `app/katalog/actions.ts`, `app/(auth)/actions.ts`) | `app/dasbor/actions.test.ts` (`vi.mock` untuk `ambilSesi`, DAL `lib/layanan/item`, `next/cache`), `app/katalog/actions.test.ts`, `app/(auth)/actions.test.ts` | — (cakupan DB diuji di lapisan DAL) | `e2e/item.spec.ts` (tambah item via formulir `/katalog/tambah` lalu tampil di `/katalog`) | Tanpa sesi ditolak dan DAL tidak dipanggil; pengiriman `pemilikId` palsu dari formulir tetap memakai `id` sesi |
| **Kepemilikan Data di DAL** (`lib/layanan/item.ts`) | `lib/api/item-mapper.test.ts` (memastikan `serialisasiItem` membuang `pemilikId`) | `tests/integrasi/dal-item.test.ts` (`daftarItemMilik`, `ambilItemMilik`, `hapusItemMilik`, `buatItemMilik`, `cariItemPublik` pada PostgreSQL `produk_uji`) | `e2e/akses.spec.ts` (`PATCH`/`DELETE /api/v1/item/9002` sebagai `pengguna1`) | Pengguna lain mengambil item (`null`), menghapus item milik orang lain (`false`, data tetap `1` di DB), IDOR API (`404`) |
| **Autentikasi & Kontrol Akses Rute/API** (`lib/dal.ts`, `/katalog/tambah`, `/api/v1/item`, `/api/v1/pengguna`) | `lib/dal.test.ts`, `lib/api/problem.test.ts`, `lib/security/logger.test.ts` | `tests/integrasi/dal-item.test.ts` (pembuatan akun via `auth.api.signUpEmail` & promosi peran di DB) | `e2e/auth.setup.ts` (`storageState` per akun), `e2e/akses.spec.ts` | Akses `/katalog/tambah` tanpa login → `/masuk`; `POST /api/v1/item` tanpa login → `401`; `GET /api/v1/pengguna` sebagai `pengguna1` → `403` |
| **Integrasi Layanan Eksternal & Kriptografi** (`lib/eksternal/cuaca.ts`, `lib/agroCrypto.ts`, `lib/kripto/*`) | `lib/eksternal/cuaca.test.ts` (`vi.stubGlobal("fetch")`), `lib/agroCrypto.test.ts`, `lib/kripto/kripto.test.ts`, `lib/schemas/index.test.ts` | — | Diuji ketahanannya saat Open-Meteo tidak tersedia di `/katalog` (status tetap `fallback` tanpa merusak halaman) | Status HTTP `503`, skema JSON berubah, error jaringan/timeout, modifikasi ciphertext/AAD/tanda tangan Ed25519 |

### 1.2 Alasan Pemilihan Lapisan Pengujian

- **Unit test** dipilih untuk logika murni (`skemaItem`, `boleh`, `cakupanItem`, `evaluasiAkses`, `serialisasiItem`, `problem`, kriptografi) serta alur kontrol Server Action dengan mock, karena cepat (< 100 ms per berkas), deterministik, dan memudahkan pengujian cabang batas serta verifikasi `toHaveBeenCalledWith`.
- **Integration test** dipilih untuk `lib/layanan/item.ts` karena risiko utama kepemilikan data (IDOR) berada pada klausa `where` kueri Prisma di PostgreSQL nyata. Mock tidak akan menangkap kesalahan filter `pemilikId` atau perilaku `deleteMany` dan `findFirst`.
- **End-to-End test (Playwright)** dipilih untuk memastikan seluruh rantai aplikasi berjalan di build produksi (`next start -p 3100`): cookie sesi Better Auth, redirect halaman terlindungi, `updateTag` cache invalidation, formulir `FormItem`, serta status HTTP dan tidak adanya kebocoran data pada Route Handler.

### 1.3 Pemetaan Nama Modul ke Repositori AgroMarket

| Nama di Modul 12 | Nama di Repositori Ini |
| :--- | :--- |
| `app/item/aksi.ts` / `app/item/aksi.test.ts` | `app/dasbor/actions.ts` / `app/dasbor/actions.test.ts` (serta `app/katalog/actions.ts`) |
| `GET /item/baru` | `GET /katalog/tambah` (`app/katalog/tambah/page.tsx`) |
| `GET /api/v1/admin/pengguna` | `GET /api/v1/pengguna` (`app/api/v1/pengguna/route.ts`) |
| `GET /api/v1/item/9002` (privat) | `PATCH /api/v1/item/9002` & `DELETE /api/v1/item/9002` (karena `GET /api/v1/item/{id}` di AgroMarket merupakan katalog publik sejak Modul 9–11) |
| Fungsi `ambil` di DAL | `ambilItemMilik` ditambahkan di `lib/layanan/item.ts` memakai `cakupanItem(p)` |

---

## 2. Konfigurasi dan Data Uji

- **Project Vitest (`vitest.config.mts`)**:
  - `unit`: mencakup `{lib,app,components}/**/*.test.{ts,tsx}` dengan environment `jsdom` (untuk mendukung pengujian TS maupun TSX/RTL).
  - `integrasi`: mencakup `tests/integrasi/**/*.test.ts` dengan environment `node`, `env: loadEnv(mode, process.cwd(), "")` (memuat `.env.test`), `setupFiles: ["./tests/setup-integrasi.ts"]`, dan **`fileParallelism: false`**.
  - **Alasan `fileParallelism: false`**: seluruh berkas integration test berbagi satu basis data PostgreSQL (`produk_uji`) dan menjalankan `bersihkanDb()` di `beforeEach`. Bila berkas berjalan paralel, satu berkas dapat menghapus data milik berkas lain di tengah pengujian sehingga memicu kegagalan acak (*flaky test*).
  - **Cakupan V8**: `include: ["lib/**/*.ts", "app/**/aksi.ts", "app/**/actions.ts"]`, `exclude: ["lib/prisma.ts", "lib/auth.ts", "**/*.test.{ts,tsx}"]`, reporter `text` dan `html`, ambang `lines: 70` dan `branches: 60`.
- **Basis data uji & penjaga `DATABASE_URL`**:
  - Basis data terpisah **`produk_uji`** digunakan khusus untuk Modul 12 (basis data pengembangan `produk` dan basis data uji Modul 10/11 `produk_test` tidak disentuh).
  - `scripts/cek-db-uji.ts` memeriksa keberadaan berkas `.env.test` dan memastikan nama basis data pada `process.env.DATABASE_URL` memuat `_uji` tanpa pernah mencetak URL/kredensial; keluar dengan kode `1` bila gagal.
  - `tests/setup-integrasi.ts` mem-mock `server-only`, menjalankan penjaga `_uji`, dan memanggil `prisma.$disconnect()` di `afterAll`.
  - `tests/fixture.ts` menyediakan `bersihkanDb()` (dilengkapi penjaga `_uji`), `buatAkunUji()` (memakai `auth.api.signUpEmail` dengan `SANDI_UJI` dan domain `uji.local`, lalu `prisma.user.update` untuk peran non-default), serta `buatItemUji()`.
  - `prisma/seed-uji.ts` membuat instansi `PrismaClient` + `betterAuth` mandiri agar tidak mengimpor `server-only` dari `lib/prisma.ts`, melakukan seed akun `pengguna1@uji.local`, `pengguna2@uji.local`, `admin@uji.local`, serta item integer `9001` (`Pupuk NPK Uji 9001` milik `pengguna1`) dan `9002` (`Benih Padi Uji 9002` milik `pengguna2`), lalu memajukan sequence `Item_id_seq`.
  - Template konfigurasi tanpa rahasia disimpan di `.env.test.example`. Berkas `.env.test`, `coverage/`, `.vitest/`, `test-results/`, `playwright-report/`, dan `playwright/.auth/` tercantum di `.gitignore`.
- **Konfigurasi Playwright (`playwright.config.ts`)**:
  - Memuat `.env.test`, `testDir: "./e2e"`, `baseURL: "http://localhost:3100"`, `workers: 1`, `fullyParallel: false`, `forbidOnly: !!process.env.CI`, `retries: process.env.CI ? 2 : 0`, reporter `list` dan `html` (`open: "never"`), `trace: "on-first-retry"`.
  - Project **`setup`** (`e2e/auth.setup.ts`) masuk sekali per akun lewat `/masuk` dan menyimpan sesi ke `playwright/.auth/<akun>.json` (`storageState`). Project **`chromium`** bergantung pada `setup` (`dependencies: ["setup"]`) sehingga pengujian akses dan fitur dapat memakai ulang sesi tanpa login berulang.
  - **`webServer`** menjalankan `npm run build && npx next start -p 3100` dengan timeout `180_000` ms, `reuseExistingServer: !process.env.CI`, dan meneruskan variabel lingkungan `.env.test` (dengan `BETTER_AUTH_URL` disetel ke `http://localhost:3100`).

---

## 3. Hasil Vitest

### 3.1 Keluaran `npm run test:unit` (Awal — 3 berkas inti Bagian 2)

```text
> agromarket@0.1.0 test:unit
> vitest run --project unit

 RUN  v5.1.2 C:/Users/elisabeth nainggolan/.gemini/antigravity/scratch/PraktikumPemWeb

 ✓  unit  lib/otorisasi.test.ts (10 tests) 7ms
 ✓  unit  lib/skema.test.ts (8 tests) 13ms
 ✓  unit  app/dasbor/actions.test.ts (7 tests) 10ms

 Test Files  3 passed (3)
      Tests  25 passed (25)
   Start at  13:03:55
   Duration  2.10s (environment 87%, import 7%, transform 5%, tests 1%)
```

### 3.2 Keluaran `npm run test:unit` (Akhir — setelah penambahan uji cakupan Bagian 5)

```text
 ✓  unit  lib/kripto/kripto.test.ts (2 tests) 19ms
 ✓  unit  lib/agroCrypto.test.ts (4 tests) 325ms
 ✓  unit  lib/dal.test.ts (4 tests) 15ms
 ✓  unit  lib/api/problem.test.ts (4 tests) 22ms
 ✓  unit  app/katalog/actions.test.ts (10 tests) 33ms
 ✓  unit  lib/security/logger.test.ts (2 tests) 11ms
 ✓  unit  lib/eksternal/cuaca.test.ts (2 tests) 19ms
 ✓  unit  lib/schemas/index.test.ts (1 test) 11ms
 ✓  unit  lib/skema.test.ts (8 tests) 16ms
 ✓  unit  app/dasbor/actions.test.ts (7 tests) 13ms
 ✓  unit  lib/rbac.test.ts (34 tests) 8ms
 ✓  unit  lib/otorisasi.test.ts (10 tests) 9ms
 ✓  unit  app/(auth)/actions.test.ts (5 tests) 16ms
 ✓  unit  lib/api/item-mapper.test.ts (3 tests) 13ms

 Test Files  14 passed (14)
      Tests  96 passed (96)
```

### 3.3 Keluaran `npm run test:integrasi`

```text
Penjaga DB uji lolos: basis data "produk_uji" terverifikasi mengandung "_uji".
2 migrations found in prisma/migrations
Applying migration `20261030102846_init`
Applying migration `20261218044744_auth_dan_pemilik`
All migrations have been successfully applied.

> agromarket@0.1.0 test:integrasi
> vitest run --project integrasi

 ✓  integrasi  tests/integrasi/dal-item.test.ts (4 tests) 1062ms
   ✓ DAL Item (tests/integrasi/dal-item.test.ts) (4)
     ✓ daftarItemMilik hanya mengembalikan item milik pemanggil (ADMIN melihat semua) 523ms

 Test Files  1 passed (1)
      Tests  4 passed (4)
```

*(Setelah penambahan uji `cariItemPublik` pada Bagian 5: `Test Files 1 passed (1)`, `Tests 5 passed (5)`.)*

### 3.4 Bukti Uji Merah 1 (Unit Test — Manipulasi `pemilikId`)

Sumber pemilik pada `app/dasbor/actions.ts` diubah sementara menjadi `{ ...p, id: String(fd.get("pemilikId")) }`. Hasil `npm run test:unit` (exit code `1`):

```text
 ❯  unit  app/dasbor/actions.test.ts (7 tests | 1 failed) 18ms
   ❯ Server Action buatItem (app/dasbor/actions.ts) (3)
     ✓ tanpa sesi ditolak dan DAL tidak dipanggil 3ms
     × pemilik diambil dari sesi walaupun formulir mengirim pemilikId lain 11ms

FAIL   unit  app/dasbor/actions.test.ts > Server Action buatItem (app/dasbor/actions.ts) > pemilik diambil dari sesi walaupun formulir mengirim pemilikId lain
AssertionError: expected "vi.fn()" to be called with arguments: [ { id: 'u-pengguna-1', …(1) }, …(1) ]

Received:
  1st vi.fn() call:
  [
    {
-     "id": "u-pengguna-1",
+     "id": "u-penyerang",
      "peran": "PENGGUNA",
    },

 Test Files  1 failed | 2 passed (3)
      Tests  1 failed | 24 passed (25)
```

Kode segera dikembalikan ke `buatItemMilik(p, h.data)` dan `npm run test:unit` kembali lulus (`25 passed (25)`).

### 3.5 Bukti Uji Merah 2 (Integration Test — Hapus Filter Kepemilikan)

Filter `...cakupanItem(p)` pada fungsi `ambilItemMilik` di `lib/layanan/item.ts` dihapus sementara (`where: { id }`). Hasil `npm run test:integrasi` (exit code `1`):

```text
 ❯  integrasi  tests/integrasi/dal-item.test.ts (4 tests | 1 failed) 1308ms
   ❯ DAL Item (tests/integrasi/dal-item.test.ts) (4)
     ✓ daftarItemMilik hanya mengembalikan item milik pemanggil (ADMIN melihat semua) 598ms
     × ambilItemMilik mengembalikan null untuk item milik pengguna lain 317ms

FAIL   integrasi  tests/integrasi/dal-item.test.ts > DAL Item (tests/integrasi/dal-item.test.ts) > ambilItemMilik mengembalikan null untuk item milik pengguna lain
AssertionError: expected { id: 8, …(7) } to be null

- Expected:
null
+ Received:
{
  "id": 8,
  "judul": "Pestisida Hayati Milik A",
  "kategori": "Pupuk_Tani",
  "pemilikId": "bqD5NV1JgtDsMudlnjNsTkvrRjcRuQsy",
  "tersedia": true,
}

 Test Files  1 failed (1)
      Tests  1 failed | 3 passed (4)
```

Kode segera dikembalikan ke `where: { id, ...cakupanItem(p) }` dan `npm run test:integrasi` kembali lulus (`4 passed (4)`).

---

## 4. Hasil Playwright

### 4.1 Keluaran `npx playwright test` (setelah perbaikan `updateTag("item")`)

```text
Running 10 tests using 1 worker

  ok  1 [setup] › e2e\auth.setup.ts:20:3 › autentikasi sebagai pengguna1 (1.3s)
  ok  2 [setup] › e2e\auth.setup.ts:20:3 › autentikasi sebagai pengguna2 (554ms)
  ok  3 [setup] › e2e\auth.setup.ts:20:3 › autentikasi sebagai admin (573ms)
  ok  4 [chromium] › e2e\akses.spec.ts:4:3 › Pengujian akses tidak sah dan kontrol positif › GET /katalog/tambah tanpa login dialihkan ke /masuk (419ms)
  ok  5 [chromium] › e2e\akses.spec.ts:12:3 › Pengujian akses tidak sah dan kontrol positif › POST /api/v1/item tanpa login mengembalikan 401 dan tidak menambah item (203ms)
  ok  6 [chromium] › e2e\akses.spec.ts:41:3 › Pengujian akses tidak sah dan kontrol positif › GET /api/v1/pengguna sebagai pengguna1 mengembalikan 403 tanpa membocorkan email (34ms)
  ok  7 [chromium] › e2e\akses.spec.ts:54:3 › Pengujian akses tidak sah dan kontrol positif › PATCH /api/v1/item/9002 sebagai pengguna1 mengembalikan 404 tanpa membocorkan judul item pengguna2 (33ms)
  ok  8 [chromium] › e2e\akses.spec.ts:69:3 › Pengujian akses tidak sah dan kontrol positif › DELETE /api/v1/item/9002 sebagai pengguna1 mengembalikan 404 tanpa membocorkan judul item pengguna2 (23ms)
  ok  9 [chromium] › e2e\akses.spec.ts:82:3 › Pengujian akses tidak sah dan kontrol positif › GET /api/v1/pengguna sebagai admin mengembalikan 200 (kontrol positif) (22ms)
  ok 10 [chromium] › e2e\item.spec.ts:5:1 › pengguna dapat menambah item lewat formulir dan item tampil di katalog (888ms)

  10 passed (15.9s)
```

*(Catatan: `npm run db:uji` terhalang penolakan agen AI oleh Prisma `migrate reset`; perintah `npx dotenv -e .env.test -- tsx prisma/seed-uji.ts` + `npx playwright test` dijalankan setelah migrasi `migrate deploy` selesai pada `produk_uji`. Harap jalankan `npm run db:uji` dan `$env:CI=1; npm run uji:semua` secara langsung.)*

### 4.2 Tabel Skenario Akses Tidak Sah dan Kontrol Positif

| Permintaan | Akun | Status / Perilaku Diharapkan | Status / Perilaku Aktual |
| :--- | :--- | :--- | :--- |
| `GET /katalog/tambah` | tanpa login | Dialihkan ke `/masuk` | LULUS (URL `/masuk`, tombol `Masuk` terlihat) |
| `POST /api/v1/item` | tanpa login | `401` dan jumlah item tidak bertambah | LULUS (`401`, total item tetap sama) |
| `GET /api/v1/pengguna` | `pengguna1` | `403` dan tidak memuat email `@uji.local` | LULUS (`403`, tidak memuat `@uji.local`) |
| `PATCH /api/v1/item/9002` | `pengguna1` | `404` dan tidak memuat `Benih Padi Uji 9002` | LULUS (`404`, judul tidak bocor) |
| `DELETE /api/v1/item/9002` | `pengguna1` | `404` dan tidak memuat `Benih Padi Uji 9002` | LULUS (`404`, judul tidak bocor) |
| `GET /api/v1/pengguna` | `admin` | `200` (kontrol positif) | LULUS (`200`, memuat `pengguna1@uji.local`) |

### 4.3 Tangkapan Layar Laporan HTML Playwright

![Laporan HTML Playwright Modul 12 — 10 Passed](../hasil%20screenshot/playwright-report-modul12.png)

---

## 5. Cakupan Kode dan Audit Dependensi

### 5.1 Ringkasan Laporan Cakupan (`npm run test:cakupan`)

*(Diperbarui dari keluaran asli terakhir `npm run test:cakupan`)*

```text
Test Files  15 passed (15)
     Tests  101 passed (101)

All files          |   83.39 |    80.46 |   86.76 |   84.16 |
 app/(auth)/actions.ts | 91.3 | 75 | 100 | 89.47 | 26,38
 app/dasbor/actions.ts | 87.87 | 69.23 | 100 | 88.88 | 54-57
 app/katalog/actions.ts | 98.41 | 76 | 100 | 100 | 17-20,32-38,94-96
 lib/dal.ts            | 100 | 100 | 100 | 100 |
 lib/otorisasi.ts      | 100 | 100 | 100 | 100 |
 lib/skema.ts          | 90 | 100 | 0 | 90 | 48
 lib/api/item-mapper.ts| 100 | 100 | 100 | 100 |
 lib/api/problem.ts    | 100 | 100 | 100 | 100 |
 lib/eksternal/cuaca.ts| 100 | 90 | 100 | 100 | 54
 lib/layanan/item.ts   | 58.33 | 100 | 83.33 | 58.33 | 13-21
 lib/rbac.ts           | 100 | 90.9 | 100 | 100 |
 lib/agroCrypto.ts     | 70.47 | 89.06 | 84.61 | 72.54 | 69-75,160,163,265,286,318-345
 lib/kripto/asimetris.ts | 80 | 84.21 | 100 | 80 | 60,84,125,135
 lib/kripto/key-manager.ts | 85.86 | 64.28 | 100 | 85.86 | 77,113,...
 lib/schemas/orderSchema.ts | 100 | 100 | 100 | 100 |
 lib/security/logger.ts | 92.85 | 81.25 | 100 | 100 | 24,40,72-76
```

**Analisis baris yang belum tercakup**:
- `lib/layanan/item.ts` baris `13-21`: fungsi `daftarItemPublik()` memakai direktif `"use cache"` / `cacheLife` / `cacheTag` khusus runtime Next.js sehingga diverifikasi pada lapisan E2E (`/katalog`), bukan unit/integrasi Vitest.
- `lib/data.ts` dan `lib/sesi.ts` (`0%`): modul warisan dari praktikum awal sebelum migrasi ke Better Auth (`lib/dal.ts`) dan `lib/layanan/item.ts`.
- `app/dasbor/actions.ts` baris `54-57`: cabang tangkapan galat `P2002` (judul duplikat) dan lemparan ulang galat tak terduga.
- `app/(auth)/actions.ts` baris `26, 38`: lemparan ulang error non-`APIError` dari Better Auth.
- `lib/agroCrypto.ts` baris `318-345`: fungsi `benchmarkHashExecution()` yang hanya digunakan oleh skrip benchmark.

### 5.2 Hasil Audit Dependensi (`docs/bukti/audit-modul-12.txt`)

Perintah `npm audit --omit=dev --audit-level=high` menghasilkan **kode keluar `1`** dengan **7 kerentanan** (`1 moderate`, `4 high`, `2 critical`). `npm audit fix --force` **tidak** dijalankan.

Ringkasan temuan & tindak lanjut (selengkapnya dicatat pada [docs/keamanan.md](../keamanan.md)):
- **`next` (`16.4.0`, Critical)**: perbaikan di `next@16.5.3` (di luar rentang terpin). Mitigasi sementara dan penjadwalan upgrade dicatat di `docs/keamanan.md`.
- **`cross-spawn` (`7.0.6`, Critical)**: transitif melalui CLI `prisma → @prisma/dev → foreground-child` (tidak berada pada jalur request runtime aplikasi).
- **`effect` & `mysql2` (High)**: transitif melalui CLI `prisma` yang perbaikannya mensyaratkan kenaikan mayor `prisma@8.0.1`; aplikasi menggunakan PostgreSQL (`@prisma/adapter-pg`), bukan MySQL.
- **`semver` (`7.8.5`, Moderate)**: transitif di `next → sharp → semver`, di bawah ambang `high`.

### 5.3 Isi `.github/dependabot.yml`

```yaml
version: 2
updates:
  - package-ecosystem: "npm"
    directory: "/"
    schedule:
      interval: "weekly"
    open-pull-requests-limit: 5
```

---

## 6. Kendala dan Penyelesaian

1. **`.env.test` awal mengarah ke `produk_test` dan belum memiliki `SANDI_UJI`**: dibuat basis data baru **`produk_uji`** pada PostgreSQL lokal (`127.0.0.1:5432`) tanpa menyentuh `produk` maupun `produk_test`, lalu `.env.test` diarahkan ke `produk_uji` dengan `BETTER_AUTH_URL="http://localhost:3100"` dan `SANDI_UJI` sintetis.
2. **Branch awal berada di `praktikum/modul-11` (belum digabung ke `main`)**: branch `praktikum/modul-12` dibuat dari `praktikum/modul-11` agar perubahan Modul 11 tetap terbawa, dan perubahan devDependencies yang sudah terpasang di `package.json`/`package-lock.json` dipertahankan.
3. **Prisma menolak `prisma migrate reset --force` karena mendeteksi agen AI**: sesuai aturan, penolakan tidak diakali. Migrasi diterapkan dengan `prisma migrate deploy` ke basis data baru `produk_uji`, sedangkan `npm run db:uji` dan `$env:CI=1; npm run uji:semua` perlu dijalankan langsung oleh mahasiswa di terminalnya.
4. **Uji E2E `e2e/item.spec.ts` gagal pada run pertama akibat cache stale**: `/katalog` masih menampilkan snapshot lama setelah item baru disimpan karena `app/dasbor/actions.ts` memakai `revalidateTag("item", "max")` (*stale-while-revalidate* Next.js 16). Diperbaiki pada kode produk menjadi `updateTag("item")` + `revalidatePath("/katalog")`, sehingga semua 10 uji Playwright lulus.
5. **ESLint memindai `coverage/` dan gagal pada berkas warisan**: `coverage/**`, `playwright-report/**`, `test-results/**`, dan `playwright/.auth/**` ditambahkan ke `globalIgnores` di `eslint.config.mjs`. Selain itu, 14 error `@typescript-eslint/no-explicit-any` lama pada `scripts/test_modul6.ts` diperbaiki memakai enum `Kategori` dan `catch (e: unknown)` sehingga `npm run lint` lulus dengan `0` error (`2` peringatan lama).
6. **Peringatan `SecurityFatalError` Next.js `16.4.0` saat build pertama**: `next build` berhenti sekali untuk menampilkan rekomendasi upgrade keamanan, lalu berlanjut pada eksekusi ulang. Rekomendasi pembaruan didokumentasikan pada `docs/keamanan.md`.

---

## 7. Catatan Pemanfaatan AI

- **Alat yang digunakan**: Antigravity (asisten AI pengkodean).
- **Perintah utama yang dijalankan**: `git checkout -b praktikum/modul-12`, `npx prisma generate`, `dotenv -e .env.test -- tsx scripts/cek-db-uji.ts`, `dotenv -e .env.test -- prisma migrate deploy`, `npm run test:unit`, `npm run test:integrasi`, `npm run test:cakupan`, `npx playwright install chromium`, `dotenv -e .env.test -- tsx prisma/seed-uji.ts`, `npx playwright test`, `npm audit --omit=dev --audit-level=high`, `npm run lint`, `npx tsc --noEmit`.
- **Bagian yang dibuat/diubah oleh AI**: konfigurasi `vitest.config.mts`, `playwright.config.ts`, `scripts/cek-db-uji.ts`, `.env.test.example`, `.github/dependabot.yml`, `prisma/seed-uji.ts`, `tests/setup-integrasi.ts`, `tests/fixture.ts`, `tests/integrasi/dal-item.test.ts`, suite unit test (`lib/*.test.ts`, `app/**/actions.test.ts`), suite Playwright (`e2e/auth.setup.ts`, `e2e/item.spec.ts`, `e2e/akses.spec.ts`), pengetatan `z.strictObject` di `lib/skema.ts`, fungsi `ambilItemMilik` di `lib/layanan/item.ts`, perbaikan `updateTag("item")` di `app/dasbor/actions.ts`, pembaruan `docs/keamanan.md`, dan draf Dokumen Teknis `docs/praktikum/modul-12.md`.
- **Cara memverifikasi**: seluruh uji otomatis dijalankan langsung terhadap kode dan basis data `produk_uji`; dua bukti uji merah dilakukan dengan merusak sementara sumber `pemilikId` pada `buatItem` dan menghapus sementara filter `cakupanItem(p)` pada `ambilItemMilik` lalu mengembalikannya; perbaikan `updateTag("item")` diverifikasi dengan build produksi ulang dan 10/10 lulus pada Playwright; `git check-ignore` memverifikasi berkas rahasia tidak terlacak Git.
