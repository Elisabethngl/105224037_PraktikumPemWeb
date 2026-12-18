# Dokumen Teknis Modul 10 — Autentikasi dan Otorisasi

Nama/NIM   : Elisabeth Nainggolan / 105224037  
Repositori : https://github.com/Elisabethngl/105224037_PraktikumPemWeb  
Pustaka    : `better-auth@1.7.30` (dengan `@prisma/adapter-pg` 7.10.1, `next` 16.4.0, `zod` 4.6.7)  
Produk     : **AgroMarket** (Platform Marketplace Sarana Pertanian, Pupuk & Pestisida Berizin Kementan RI)

---

## 1. Rancangan Autentikasi

- **Metode masuk, strategi sesi, masa berlaku, dan atribut cookie sesi**:
  - Autentikasi menggunakan **Better Auth `1.7.30`** pada `lib/auth.ts` dengan provider `emailAndPassword` (`enabled: true`) dan Route Handler `app/api/auth/[...all]/route.ts` (`toNextJsHandler(auth)`), serta Server Action `daftar`, `masuk`, dan `keluar` pada `app/(auth)/actions.ts`.
  - Pesan galat saat masuk dibuat netral (`"Email atau kata sandi salah."`) baik ketika validasi Zod gagal maupun ketika `auth.api.signInEmail` melempar `isAPIError(e)`, sehingga penyerang tidak dapat menebak email yang terdaftar.
  - **Strategi sesi** menggunakan *database-backed session* melalui `prismaAdapter(prisma, { provider: "postgresql" })` yang menyimpan baris sesi pada tabel `session` PostgreSQL (bersama tabel `user`, `account`, dan `verification`). Masa berlaku bawaan sesi adalah **7 hari** (`Max-Age=604800` detik), dan sesi dapat dicabut seketika dengan menghapus barisnya (misalnya saat memanggil `auth.api.signOut` pada aksi `keluar`).
  - **Atribut cookie sesi**: peramban hanya menerima token sesi acak pada cookie `better-auth.session_token` yang dipasang oleh plugin `nextCookies()` (elemen terakhir `plugins` di `lib/auth.ts`) dengan atribut `HttpOnly`, `SameSite=Lax`, `Path=/`, `Max-Age=604800`, serta atribut `Secure` otomatis pada mode produksi (`https`).
- **Algoritma hash kata sandi dan batas panjang kata sandi**:
  - Kata sandi di-hash menggunakan **scrypt** bawaan Better Auth dengan *salt* unik per pengguna (sesuai rekomendasi OWASP Password Storage Cheat Sheet; tidak ada implementasi hashing manual dan kata sandi tidak pernah disimpan dalam bentuk teks asli).
  - Batas panjang kata sandi disetel `minPasswordLength: 8` dan `maxPasswordLength: 128` baik di `lib/auth.ts` maupun pada skema Zod `SkemaDaftar` di `app/(auth)/actions.ts`.
- **Cara akun ADMIN dibuat dan alasan `role` tidak dapat diisi dari input**:
  - Akun `ADMIN` tidak dapat dibuat lewat formulir pendaftaran publik `/daftar`. Akun admin dipromosikan langsung di sisi server melalui skrip `prisma/jadikan-admin.ts` (`npx tsx prisma/jadikan-admin.ts <email>`) yang memperbarui kolom `role` pada tabel `user`.
  - Kolom `role` dilindungi berlapis agar tidak dapat diinjeksi dari permintaan pendaftaran:
    1. Pada `lib/auth.ts`, `user.additionalFields.role` bertipe `["PENGGUNA", "ADMIN"]` disetel `defaultValue: "PENGGUNA"`, `required: false`, dan `input: false` sehingga endpoint `POST /api/auth/sign-up/email` menolak/mengabaikan nilai `role` dari body JSON.
    2. Pada `app/(auth)/actions.ts`, `SkemaDaftar` hanya mendefinisikan `name`, `email`, dan `password`, sehingga Zod membuang kunci asing seperti `role` sebelum diteruskan ke `auth.api.signUpEmail`.
    3. Pada `lib/dal.ts`, `ambilSesi()` memetakan `sesi.user.role === "ADMIN" ? "ADMIN" : "PENGGUNA"`, sehingga nilai kosong atau tidak dikenal tetap mendapat hak akses paling kecil.

---

## 2. Matriks Akses

Tabel matriks akses berikut juga disalin ke [docs/keamanan.md](../keamanan.md).

### 2.1 Tabel Izin `resource:aksi` × Tamu, `PENGGUNA`, dan `ADMIN`

| Aksi / Izin (`resource:aksi`) | Tamu | `PENGGUNA` | `ADMIN` |
| :--- | :---: | :---: | :---: |
| Melihat katalog publik (`/katalog`, `GET /api/v1/item`, `GET /api/v1/item/{id}`) | Ya | Ya | Ya |
| Membuat item baru (`item:buat`) | Tidak (`401`) | Ya | Ya |
| Mengubah / menghapus item milik sendiri | Tidak (`401`) | Ya | Ya |
| Mengubah / menghapus item milik pengguna lain (`item:kelola-semua`) | Tidak (`401`) | Tidak (`404`) | Ya |
| Melihat daftar pengguna (`pengguna:lihat`) | Tidak (`401`) | Tidak (`403`) | Ya |
| Mengubah peran pengguna (`pengguna:ubah-peran`) | Tidak (`401`) | Tidak (`403`) | Ya |
| Menulis ulasan produk (`tambahUlasan`) | Tidak (`401`) | Ya | Ya |
| Menghapus ulasan (`hapusUlasan` / `item:kelola-semua`) | Tidak (`401`/ditolak) | Tidak (`403`/ditolak) | Ya |

### 2.2 Aturan Kepemilikan Objek dan Kode Status Penolakan

- **Aturan kepemilikan**: Model `Item` pada `prisma/schema.prisma` menambahkan kolom `pemilikId String?` berelasi ke `User.id` (`onDelete: Cascade`, `@@index([pemilikId])`). Kolom dibuat opsional agar item lama dari Modul 6 tetap valid saat migrasi; item lama tanpa `pemilikId` hanya dapat dikelola oleh `ADMIN`.
- **Pembatasan di kueri (`cakupanItem(p)` di `lib/otorisasi.ts`)**: untuk peran dengan izin `item:kelola-semua` (`ADMIN`), `cakupanItem(p)` mengembalikan `{}`; untuk peran `PENGGUNA`, mengembalikan `{ pemilikId: p.id }`. Fungsi `daftarItemMilik`, `hapusItemMilik`, dan `buatItemMilik` di `lib/layanan/item.ts` selalu menerapkan `cakupanItem(p)` atau mengisi `pemilikId: p.id` dari sesi DAL (tidak pernah dari body formulir).
- **Kode status penolakan**:
  - `401 Unauthorized`: belum masuk, sesi kosong, atau cookie sesi palsu/kedaluwarsa.
  - `403 Forbidden`: pengguna dikenali (`PENGGUNA`), tetapi perannya tidak berwenang pada matriks `IZIN` (misalnya `GET /api/v1/pengguna`).
  - `404 Not Found`: objek tidak ditemukan atau berada di luar cakupan kepemilikan pengguna (`pemilikId !== p.id`), sehingga tidak membocorkan keberadaan ID milik pengguna lain.

---

## 3. Penegakan di Server

### 3.1 Daftar Pintu Masuk dan Lapisan Pemeriksaan

| Jenis | Pintu Masuk | Pemeriksaan Sesi | Pemeriksaan Izin (`lib/otorisasi.ts`) | Pemeriksaan Kepemilikan |
| :--- | :--- | :--- | :--- | :--- |
| Halaman | `/dasbor` (`app/dasbor/page.tsx`) | `sesiWajib()` dalam `<Suspense>` (redirect `/masuk`) | Sesuai cakupan peran | `daftarItemMilik(p)` memfilter dengan `cakupanItem(p)` |
| Halaman | `/katalog/tambah` (`app/katalog/tambah/page.tsx`) | `sesiWajib()` dalam `<Suspense>` (redirect `/masuk`) | Formulir terarah ke Server Action `buatItem` | `pemilikId` diisi `p.id` dari DAL |
| Halaman | `/katalog` & `/katalog/[id]` | Publik (tampilan katalog) | `daftarItemPublik()` (tanpa data privat) | Mutasi di halaman memanggil aksi terproteksi |
| Halaman | `/masuk`, `/daftar` | Publik (auth) | — | `SkemaDaftar` membuang kunci non-formulir |
| Server Action | `buatItem` (`app/dasbor/actions.ts`) | `ambilSesi()` di baris awal | `boleh(p, "item:buat")` | `buatItemMilik(p, h.data)` mengisi `pemilikId: p.id` |
| Server Action | `hapusItem` (`app/dasbor/actions.ts`) | `ambilSesi()` di baris awal | `cakupanItem(p)` | `hapusItemMilik(p, id)` memakai `deleteMany({ where: { id, ...cakupanItem(p) } })` |
| Server Action | `tambahItem`, `ubahItem`, `hapusItem` (`app/katalog/actions.ts`) | `ambilSesi()` di baris awal | `boleh(p, "item:buat")` pada `tambahItem` | `pemilikId: p.id` pada create; `cakupanItem(p)` pada `updateMany`/`findFirst`/`deleteMany` |
| Server Action | `tambahUlasan`, `hapusUlasan` (`app/katalog/ulasan-actions.ts`) | `ambilSesi()` di baris awal | `boleh(p, "item:kelola-semua")` pada `hapusUlasan` | — |
| Route Handler | `GET /api/v1/item` & `GET /api/v1/item/{id}` | Publik (katalog) | — | — |
| Route Handler | `POST /api/v1/item` (`app/api/v1/item/route.ts`) | `ambilSesi()` (`401` jika null) | `boleh(p, "item:buat")` (`403` jika ditolak) | `pemilikId: p.id` dari sesi |
| Route Handler | `PATCH /api/v1/item/{id}` (`app/api/v1/item/[id]/route.ts`) | `ambilSesi()` (`401` jika null) | `cakupanItem(p)` | `findFirst({ where: { id, ...cakupanItem(p) } })` (`404` jika di luar cakupan) |
| Route Handler | `DELETE /api/v1/item/{id}` (`app/api/v1/item/[id]/route.ts`) | `ambilSesi()` (`401` jika null) | `cakupanItem(p)` | `findFirst` + `hapusItemMilik(p, id)` dengan `cakupanItem(p)` (`404` untuk IDOR; `409` hanya jika milik sendiri masih berulasan) |
| Route Handler | `GET /api/v1/pengguna` (`app/api/v1/pengguna/route.ts`) | `ambilSesi()` (`401` jika null) | `boleh(p, "pengguna:lihat")` (`403` jika `PENGGUNA`) | Mengembalikan DTO minimal `{ id, name, email, role }` |
| Route Handler | `GET`/`POST /api/auth/[...all]` | Dikelola Better Auth | `input: false` pada `role` | — |

### 3.2 Peran `proxy.ts` dan Hasil Uji Cookie Palsu

- Pada Next.js 16, berkas `proxy.ts` menggantikan `middleware.ts` dan hanya bertugas melakukan **pengalihan optimistik** untuk rute `matcher: ["/dasbor/:path*", "/admin/:path*"]` menggunakan `getSessionCookie(request)` (tanpa kueri basis data dan tanpa memasukkan `/masuk`, `/daftar`, maupun `/api/auth` ke `matcher` agar tidak terjadi `ERR_TOO_MANY_REDIRECTS`).
- Merujuk dokumentasi Better Auth dan kasus kerentanan `CVE-2025-29927`, `proxy.ts` bukan pagar otorisasi karena siapa pun dapat menyisipkan cookie palsu.
- **Hasil uji tamu tanpa cookie ke `GET http://localhost:3000/dasbor`**:
  - `proxy.ts` langsung merespons `HTTP/1.1 307 Temporary Redirect` dengan header `location: /masuk`.
- **Hasil uji cookie palsu (`curl.exe -s -i -H "Cookie: better-auth.session_token=palsu" http://localhost:3000/dasbor`)**:
  - `proxy.ts` meloloskan permintaan karena cookie `better-auth.session_token` ada, namun fungsi `sesiWajib()` di `lib/dal.ts` (yang memanggil `auth.api.getSession` ke PostgreSQL) gagal menemukan sesi sah dan langsung memicu pengalihan ke `/masuk` (`NEXT_REDIRECT;replace;/masuk;307;` dan `<meta id="__next-page-redirect" http-equiv="refresh" content="1;url=/masuk"/>`), tanpa merender satu pun data item milik pengguna mana pun.

---

## 4. Bukti Uji Akses Tidak Sah

### 4.1 Tabel Skenario Uji

| No | Jenis Uji | Peran / Kondisi | Permintaan / Pemanggilan | Status / Pesan Diharapkan | Status / Pesan Aktual | Hasil |
| :---: | :--- | :--- | :--- | :--- | :--- | :---: |
| 1 | Vitest Route Handler | Tamu (`null`) | `DELETE /api/v1/item/{id}` | `401` (`application/problem+json`) | `401` | Lulus |
| 2 | Vitest Route Handler (IDOR) | `PENGGUNA B` | `DELETE /api/v1/item/{id}` (milik `A`) | `404` (`Item tidak ditemukan.`) | `404` | Lulus |
| 3 | Vitest Route Handler | `PENGGUNA A` (pemilik) | `DELETE /api/v1/item/{id}` (milik `A`) | `204` | `204` | Lulus |
| 4 | Vitest Route Handler | `ADMIN` | `DELETE /api/v1/item/{id}` (milik `A`) | `204` | `204` | Lulus |
| 5 | Vitest Route Handler | Tamu (`null`) | `GET /api/v1/pengguna` | `401` | `401` | Lulus |
| 6 | Vitest Route Handler | `PENGGUNA A` | `GET /api/v1/pengguna` | `403` | `403` | Lulus |
| 7 | Vitest Route Handler | `ADMIN` | `GET /api/v1/pengguna` | `200` | `200` | Lulus |
| 8 | Vitest Server Action | Tamu (`null`) | `hapusItem({}, fd)` | `"Silakan masuk terlebih dahulu."`, sisa `1` | `"Silakan masuk terlebih dahulu."`, sisa `1` | Lulus |
| 9 | Vitest Server Action (IDOR) | `PENGGUNA B` | `hapusItem({}, fd)` (ID milik `A`) | `"Item tidak ditemukan."`, sisa `1` | `"Item tidak ditemukan."`, sisa `1` | Lulus |
| 10 | Vitest Server Action | `PENGGUNA A` (pemilik) | `hapusItem({}, fd)` (ID milik `A`) | `"Item dihapus."`, sisa `0` | `"Item dihapus."`, sisa `0` | Lulus |
| 11 | Uji Manual `curl` | Tanpa cookie | `GET http://localhost:3000/api/v1/pengguna` | `401 Unauthorized` | `401 Unauthorized` | Lulus |
| 12 | Uji Manual `curl` | Cookie `PENGGUNA A` | `GET http://localhost:3000/api/v1/pengguna` | `403 Forbidden` | `403 Forbidden` | Lulus |
| 13 | Uji Manual `curl` | Cookie `ADMIN` | `GET http://localhost:3000/api/v1/pengguna` | `200 OK` (DTO minimal) | `200 OK` | Lulus |
| 14 | Uji Injeksi Peran | Payload `"role":"ADMIN"` | `POST /api/auth/sign-up/email` | Ditolak atau tersimpan `PENGGUNA` | `200 OK`, tersimpan `"role":"PENGGUNA"` | Lulus |

### 4.2 Keluaran `npx vitest run` (Seluruh Uji Lulus)

Uji akses tidak sah (`tests/api/akses-item.test.ts` dan `tests/aksi/hapus-item.test.ts` — 10 tes):

```text
 RUN  v5.1.2 C:/Users/elisabeth nainggolan/.gemini/antigravity/scratch/PraktikumPemWeb

 ✓ tests/api/akses-item.test.ts (7 tests) 286ms
 ✓ tests/aksi/hapus-item.test.ts (3 tests) 269ms

 Test Files  2 passed (2)
      Tests  10 passed (10)
   Start at  12:04:24
   Duration  1.49s (tests 47%, import 32%, transform 19%, worker 1%)
```

Seluruh rangkaian uji Vitest (Modul 9 + Modul 10 — 6 berkas uji, 30 tes):

```text
 RUN  v5.1.2 C:/Users/elisabeth nainggolan/.gemini/antigravity/scratch/PraktikumPemWeb

 ✓ tests/api/akses-item.test.ts (7 tests) 304ms
 ✓ tests/aksi/hapus-item.test.ts (3 tests) 330ms
 ✓ tests/api/item-id.test.ts (8 tests) 303ms
 ✓ tests/api/item.test.ts (6 tests) 345ms
 ✓ tests/eksternal/cuaca.test.ts (4 tests) 40ms
 ✓ tests/api/cuaca.test.ts (2 tests) 33ms

 Test Files  6 passed (6)
      Tests  30 passed (30)
   Start at  12:06:03
   Duration  3.48s (tests 55%, import 39%, transform 4%, worker 1%, environment 1%)
```

### 4.3 Keluaran Uji Regresi IDOR (Saat `cakupanItem` Dilepas Sementara menjadi `() => ({})`)

```text
 RUN  v5.1.2 C:/Users/elisabeth nainggolan/.gemini/antigravity/scratch/PraktikumPemWeb

 ❯ tests/api/akses-item.test.ts (7 tests | 1 failed) 284ms
   ❯ DELETE /api/v1/item/{id} (4)
     ✓ tanpa sesi menghasilkan 401 209ms
     × pengguna lain (IDOR) menghasilkan 404 27ms
     ✓ pemilik menghasilkan 204 9ms
     ✓ admin menghasilkan 204 10ms
   ✓ GET /api/v1/pengguna (3)
     ✓ sesi null menghasilkan 401 8ms
     ✓ sesi { id: 'uji-a', peran: 'PENGGUNA' } menghasilkan 403 7ms
     ✓ sesi { id: 'uji-admin', peran: 'ADMIN' } menghasilkan 200 11ms
 ❯ tests/aksi/hapus-item.test.ts (3 tests | 1 failed) 284ms
   ❯ Server Action hapusItem dipanggil langsung (3)
     ✓ tanpa sesi 255ms
     × pengguna lain (IDOR) 17ms
     ✓ pemilik 9ms
 ✓ tests/api/item-id.test.ts (8 tests) 407ms
 ✓ tests/api/item.test.ts (6 tests) 274ms
 ✓ tests/eksternal/cuaca.test.ts (4 tests) 41ms
 ✓ tests/api/cuaca.test.ts (2 tests) 29ms

⎯⎯⎯⎯⎯⎯⎯ Failed Tests 2 ⎯⎯⎯⎯⎯⎯⎯

 FAIL  tests/aksi/hapus-item.test.ts > Server Action hapusItem dipanggil langsung > pengguna lain (IDOR)
AssertionError: expected 'Item dihapus.' to be 'Item tidak ditemukan.' // Object.is equality

Expected: "Item tidak ditemukan."
Received: "Item dihapus."

 ❯ tests/aksi/hapus-item.test.ts:34:35

 FAIL  tests/api/akses-item.test.ts > DELETE /api/v1/item/{id} > pengguna lain (IDOR) menghasilkan 404
AssertionError: expected 204 to be 404 // Object.is equality

- Expected
+ Received

- 404
+ 204

 ❯ tests/api/akses-item.test.ts:33:36

 Test Files  2 failed | 4 passed (6)
      Tests  2 failed | 28 passed (30)
```

Setelah `cakupanItem` dikembalikan ke implementasi semula, seluruh 6 berkas / 30 uji kembali lulus (`30 passed (30)`), `npx tsc --noEmit` bersih (`0` galat), ESLint terarah pada seluruh berkas Modul 10 bersih (`0` galat), dan `npm run build` berhasil (`exit code 0`).

### 4.4 Keluaran `curl` (401, 403, 200), Cookie Sesi, dan Uji Injeksi `role=ADMIN`

*(Nilai cookie sesi dan token disensor demi keamanan sesuai ketentuan modul.)*

**1. `GET /api/auth/get-session` tanpa sesi (Checkpoint 1):**

```http
HTTP/1.1 200 OK
vary: rsc, next-router-state-tree, next-router-prefetch, next-router-segment-prefetch
cache-control: no-store
content-type: application/json
pragma: no-cache

null
```

**2. `GET /api/v1/pengguna` — Tanpa sesi (401), Sesi `PENGGUNA A` (403), dan Sesi `ADMIN` (200):**

```http
# 1) Tanpa sesi -> 401
HTTP/1.1 401 Unauthorized
vary: rsc, next-router-state-tree, next-router-prefetch, next-router-segment-prefetch
content-type: application/problem+json

{"type":"about:blank","title":"Unauthorized","status":401,"detail":"Silakan masuk terlebih dahulu."}

# 2) Sesi PENGGUNA A -> 403
HTTP/1.1 403 Forbidden
vary: rsc, next-router-state-tree, next-router-prefetch, next-router-segment-prefetch
content-type: application/problem+json

{"type":"about:blank","title":"Forbidden","status":403,"detail":"Peran Anda tidak memiliki izin ini."}

# 3) Sesi ADMIN -> 200
HTTP/1.1 200 OK
vary: rsc, next-router-state-tree, next-router-prefetch, next-router-segment-prefetch
content-type: application/json

{"data":[{"id":"vsEcnNdUGDrGRUoPtZqH1NBnoQZ1LWf5","name":"Pengguna A","email":"a@contoh.test","role":"PENGGUNA"},{"id":"02yfVGMUJJUH7HuJr3GYm3LwKzwnh45d","name":"Pengguna B","email":"b@contoh.test","role":"PENGGUNA"},{"id":"R2fKBjSYbVxo7P1zDRDMTV66TKdTIK18","name":"Admin Agro","email":"admin@contoh.test","role":"ADMIN"},{"id":"GSnn4WHBYbFSvXhozJVG4FVeZY5r3jEJ","name":"Penyusup","email":"penyusup@contoh.test","role":"PENGGUNA"}]}
```

**3. Atribut cookie `HttpOnly` saat masuk, pencabutan saat keluar, dan uji injeksi `role=ADMIN`:**

```http
# Masuk (sign-in)
HTTP/1.1 200 OK
content-type: application/json
set-cookie: better-auth.session_token=<MASKED_TOKEN>; Max-Age=604800; Path=/; HttpOnly; SameSite=Lax

# Keluar (sign-out)
HTTP/1.1 200 OK
content-type: application/json
set-cookie: better-auth.session_token=; Max-Age=0; Path=/; HttpOnly; SameSite=Lax
...
{"success":true}

# Uji injeksi role=ADMIN ke POST /api/auth/sign-up/email
HTTP/1.1 200 OK
content-type: application/json
set-cookie: better-auth.session_token=<MASKED_TOKEN>; Max-Age=604800; Path=/; HttpOnly; SameSite=Lax

{"token":"<MASKED_TOKEN>","user":{"name":"Penyusup","email":"penyusup@contoh.test","emailVerified":false,"image":null,"createdAt":"2026-12-18T05:02:41.463Z","updatedAt":"2026-12-18T05:02:41.463Z","role":"PENGGUNA","id":"GSnn4WHBYbFSvXhozJVG4FVeZY5r3jEJ"}}
```

---

## 5. Keputusan Teknis

1. **Pemilihan Better Auth `1.7.30` dibanding Auth.js v5 (`next-auth@beta`) dan konsekuensinya bagi produk bersama**:
   - **Alasan**: Auth.js v5 (`next-auth@beta`) masih berstatus beta dan sejak September 2025 dikelola tim Better Auth, sedangkan Better Auth `1.x` sudah stabil, memiliki adaptor resmi `@prisma/adapter-pg` / Prisma 7, plugin `nextCookies()` untuk Server Action Next.js 16, hashing `scrypt` bawaan (sesuai OWASP Password Storage Cheat Sheet), serta konfigurasi `additionalFields.role` dengan `input: false` untuk mencegah injeksi peran.
   - **Konsekuensi bagi produk bersama**: sesi dikelola di tabel database `session` (bukan sekadar stateless cookie), sehingga pencabutan sesi (saat keluar atau perubahan hak akses) berlaku seketika. Setiap pembacaan sesi pada halaman atau Route Handler memerlukan kueri/validasi melalui `lib/dal.ts`, dan seluruh anggota tim wajib mengakses identitas hanya melalui `ambilSesi()` / `sesiWajib()` serta menempatkan `nextCookies()` sebagai plugin terakhir pada `lib/auth.ts`.
2. **Pemilihan status `404 Not Found` dibanding `403 Forbidden` untuk objek milik pengguna lain**:
   - Merujuk dokumentasi OWASP A01:2025 (*Broken Access Control*) dan *Authorization Cheat Sheet*, mengembalikan `403 Forbidden` untuk ID objek milik pengguna lain justru membocorkan informasi bahwa ID tersebut eksis di basis data (*object enumeration*).
   - Dengan menyaring kueri langsung melalui `cakupanItem(p)` (`deleteMany({ where: { id, ...cakupanItem(p) } })` dan `findFirst({ where: { id, ...cakupanItem(p) } })`), server tidak membedakan antara ID yang memang tidak ada dan ID milik pengguna lain—keduanya mengembalikan `404 Not Found`. Status `403 Forbidden` dikhususkan untuk endpoint berbasis peran murni (seperti `GET /api/v1/pengguna`) ketika pengguna sudah terautentikasi tetapi perannya tidak berwenang.

---

## 6. Kendala dan Penyelesaian

1. **`npx auth@latest generate` gagal memuat `lib/auth.ts` karena `import "server-only"` pada `lib/prisma.ts`**:
   - CLI `auth` melempar galat `Please remove import 'server-only' from your auth config file temporarily`.
   - **Penyelesaian**: melepas sementara `import "server-only";` di `lib/prisma.ts` saat menjalankan `npx auth@latest generate`, kemudian langsung mengembalikan baris tersebut setelah skema Prisma berhasil diperbarui.
2. **Konflik rute `/masuk` lama dari Modul 5, `Cache Components`, dan penyesuaian mock DAL pada uji Modul 9**:
   - Repositori sebelumnya memiliki `app/masuk/page.tsx`, `app/masuk/actions.ts`, dan `components/FormMasuk.tsx` dari Modul 5 serta `app/katalog/tambah/page.tsx` yang membaca sesi di luar `<Suspense>`.
   - **Penyelesaian**: memindahkan rute `/masuk` sepenuhnya ke `app/(auth)/masuk/page.tsx` dan `app/(auth)/actions.ts`, menghapus `app/masuk/` dan `components/FormMasuk.tsx` lama, membungkus pemanggil `sesiWajib()` pada `app/dasbor/page.tsx` dan `app/katalog/tambah/page.tsx` dengan `<Suspense>`, serta menambahkan mock `@/lib/dal` (`ambilSesi`) pada `tests/api/item.test.ts` dan `tests/api/item-id.test.ts` agar seluruh uji Modul 9 dan Modul 10 berjalan bersama.
3. **Urutan pengecekan relasi `Ulasan` pada `DELETE /api/v1/item/{id}`**:
   - Pada AgroMarket (Modul 8/9), `DELETE /api/v1/item/{id}` (singular `item`) memeriksa keberadaan `Ulasan` (`409 Conflict`). Jika pemeriksaan `ulasan.count` dijalankan sebelum `cakupanItem(p)`, akses IDOR terhadap item milik orang lain yang memiliki ulasan akan membocorkan status `409`.
   - **Penyelesaian**: memeriksa `prisma.item.findFirst({ where: { id, ...cakupanItem(p) } })` terlebih dahulu sebelum mengecek jumlah ulasan, sehingga akses di luar cakupan selalu menjawab `404 Not Found`.
4. **Kutip JSON di PowerShell 5.1 dan format judul `it.each` pada Vitest 5**:
   - Pada PowerShell Windows, parameter JSON inline pada `curl.exe` rawan berubah kutipnya sehingga pengujian HTTP dilakukan memakai berkas payload `--data-binary @payload.json`. Pada `tests/api/akses-item.test.ts`, format `it.each` memakai objek `{ nama, p, status }` dengan template `"$nama menghasilkan $status"` agar Vitest tidak mencetak `NaN` pada argumen objek kedua.

---

## 7. Catatan Pemanfaatan AI

| Aspek | Uraian |
| :--- | :--- |
| **Alat AI** | Antigravity AI Assistant (Model Gemini 4 Hydrogen) |
| **Perintah Utama** | Menjalankan 7 prompt terurut Modul 10:<br>- **Prompt 1**: verifikasi uji Modul 9, pembuatan branch `praktikum/modul-10`, pemasangan `better-auth@1.7.30`, pencatatan versi di `README.md`, serta penambahan `BETTER_AUTH_SECRET` dan `BETTER_AUTH_URL` ke `.env` dan `.env.example`.<br>- **Prompt 2**: konfigurasi `lib/auth.ts`, `app/api/auth/[...all]/route.ts`, pembangkitan skema Better Auth, penambahan relasi `pemilikId` pada `Item` dan `items` pada `User`, migrasi `auth-dan-pemilik`, `prisma generate`, dan `npm run db:test`.<br>- **Prompt 3**: pembuatan `app/(auth)/actions.ts`, formulir `masuk` dan `daftar`, `components/TombolKeluar.tsx`, `prisma/jadikan-admin.ts`, pendaftaran akun uji, promosi admin, dan uji injeksi `role=ADMIN`.<br>- **Prompt 4**: pembuatan `lib/otorisasi.ts`, `lib/dal.ts`, `proxy.ts`, pembaruan `lib/layanan/item.ts`, dan pembuatan `app/dasbor/page.tsx`.<br>- **Prompt 5**: pembuatan `app/dasbor/actions.ts`, `app/dasbor/form-hapus-item.tsx`, perlindungan seluruh Server Action (`app/katalog/actions.ts`, `app/katalog/ulasan-actions.ts`) dan Route Handler (`POST /api/v1/item`, `PATCH`/`DELETE /api/v1/item/[id]`, `GET /api/v1/pengguna`), serta uji `curl` 401/403/200.<br>- **Prompt 6**: penulisan `tests/data-uji.ts`, `tests/api/akses-item.test.ts`, `tests/aksi/hapus-item.test.ts`, pembaruan mock DAL pada uji Modul 9, serta uji regresi IDOR.<br>- **Prompt 7**: penyusunan `docs/keamanan.md` dan `docs/praktikum/modul-10.md` berdasarkan hasil eksekusi nyata. |
| **Bagian yang Digunakan** | Konfigurasi Better Auth (`lib/auth.ts`), skema Prisma dan skrip `prisma/jadikan-admin.ts`, modul otorisasi (`lib/otorisasi.ts`), DAL (`lib/dal.ts`), `proxy.ts`, layanan item, halaman `/masuk`, `/daftar`, `/dasbor`, Route Handler `/api/v1/pengguna` & pembaruan `/api/v1/item`, tiga berkas uji Vitest Modul 10, serta dokumen `docs/keamanan.md` dan `docs/praktikum/modul-10.md`. |
| **Cara Memverifikasi** | 1. Menjalankan `npx tsc --noEmit` (`0` galat), `npx eslint` terarah pada seluruh berkas Modul 10 (`0` galat), dan `npm run build` (`exit code 0`).<br>2. Menjalankan server lokal dan menguji `GET /api/auth/get-session` (`null`), pendaftaran 3 akun uji + `npx tsx prisma/jadikan-admin.ts admin@contoh.test`, uji injeksi `role=ADMIN` (tersimpan `PENGGUNA`), cookie `HttpOnly` & `sign-out`, pengalihan `proxy.ts` + uji cookie palsu ke `/dasbor` (`NEXT_REDIRECT` ke `/masuk`), serta `curl` `GET /api/v1/pengguna` (`401`, `403`, `200`).<br>3. Menjalankan `npx vitest run` (`6 test files passed`, `30 tests passed`) serta uji regresi dengan melepas sementara `cakupanItem` menjadi `() => ({})` (`expected 204 to be 404` dan `expected 'Item dihapus.' to be 'Item tidak ditemukan.'`) lalu mengembalikannya. |
