# Dokumen Teknis Modul 11 — Keamanan Aplikasi Web (OWASP Top 10:2025)

Nama/NIM   : Elisabeth Nainggolan / 105224037  
Repositori : https://github.com/Elisabethngl/105224037_PraktikumPemWeb  
Branch     : `praktikum/modul-11`  
Varian     : Multi-Role Access Control (`ADMIN` & `PENGGUNA`)  
Produk     : **AgroMarket** (Platform Marketplace Sarana Pertanian, Pupuk & Pestisida Berizin Kementan RI)

---

## 1. Lingkungan, Branch, dan Akun Sintetis

### 1.1 Versi Perangkat Lunak dan Persiapan Direktori

| Komponen | Versi / Konfigurasi |
| :--- | :--- |
| Node.js | `v24.21.0` |
| `next` | `16.4.0` (memenuhi syarat minimal `16.3.8`) |
| `better-auth` | `1.7.30` |
| `@prisma/client` | `7.10.1` |
| Basis data lokal | PostgreSQL 18 (`postgresql-x64-18`, database dev `/produk`, database uji `/produk_test`) |
| Branch kerja | `praktikum/modul-11` (dibuat dari `main`) |
| Direktori bukti audit | `docs/bukti/` |
| Direktori cookie sesi sementara | `.lab/` (ditambahkan ke `.gitignore` agar cookie sesi tidak pernah ter-commit) |

### 1.2 Akun Uji Sintetis dan Data Item Uji

Seluruh pengujian menggunakan akun sintetis berdomain `@contoh.test` pada lingkungan lokal `http://localhost:3000`:

| Nama | Email | Peran (DB) | Keterangan |
| :--- | :--- | :---: | :--- |
| Ani | `ani@contoh.test` | `PENGGUNA` | Pemilik 2 item uji (id `18` `tersedia: true`, id `19` `tersedia: false`) |
| Budi | `budi@contoh.test` | `PENGGUNA` | Pengguna lain untuk skenario serangan IDOR terhadap item Ani |
| Admin Agro | `admin@contoh.test` | `ADMIN` | Akun admin dipromosikan via `npx tsx prisma/jadikan-admin.ts admin@contoh.test` |

Item sintetis milik Ani di basis data lokal:
- **ID `18`**: `Benih Cabai Rawit Ori 212 Ani` (`Benih Unggul`, `tersedia: true`)
- **ID `19`**: `Pupuk Kandang Fermentasi Habis Ani` (`Pupuk Tani`, `tersedia: false`)

---

## 2. Bagian 1 — A01:2025 Broken Access Control (IDOR + Bypass Admin)

### 2.1 Reproduksi Celah (Bukti Sebelum)

Pada `app/api/v1/item/[id]/route.ts` (handler `PATCH`), dibuat versi rentan sementara bertanda `// LAB, RENTAN: login diperiksa, kepemilikan tidak` yang hanya memeriksa sesi login (`ambilSesi()`) lalu memanggil `prisma.item.update({ where: { id }, data })` tanpa filter kepemilikan `pemilikId`.

Pengujian `curl.exe` sebagai Budi (`.lab/budi.txt`) ke `PATCH http://localhost:3000/api/v1/item/18` dengan payload `{"judul":"Judul Diubah Budi IDOR"}` berhasil mengubah data milik Ani (status **`200 OK`**).

Bukti lengkap tersimpan pada [docs/bukti/a01-sebelum.txt](../bukti/a01-sebelum.txt):
```http
HTTP/1.1 200 OK
content-type: application/json

{"id":18,"judul":"Judul Diubah Budi IDOR","kategori":"Benih Unggul","deskripsi":"Benih cabai rawit hibrida sintetis milik Ani untuk pengujian Modul 11.","tersedia":true,"gambar":null,"dibuatPada":"2026-12-22T06:21:19.516Z"}
```

Judul item ID `18` segera dikembalikan ke nilai semula (`Benih Cabai Rawit Ori 212 Ani`) sebelum tahap mitigasi.

### 2.2 Mitigasi yang Diterapkan

Perubahan pada `lib/skema.ts`, `lib/security/logger.ts`, dan `app/api/v1/item/[id]/route.ts`:

1. **Validasi ketat parameter & body (`422 Unprocessable Content`)**:
   - Parameter `id` divalidasi dengan `skemaId` (`z.coerce.number().int().positive()`); mengembalikan status `422` jika tidak valid.
   - `skemaItemUbah` diubah ke `z.strictObject({ ... })` sehingga field asing (mis. upaya *mass assignment* `pemilikId`) langsung ditolak dengan status `422`.
2. **Otorisasi berbasis peran dan kepemilikan**:
   - `const cakupan = p.peran === "ADMIN" ? {} : { pemilikId: p.id };`
   - Pembaruan menggunakan `prisma.item.updateMany({ where: { id: id.data, ...cakupan }, data })`.
3. **Logging insiden & pencegahan enumerasi objek (`404`)**:
   - Ditambahkan fungsi `catatKejadian(event, details)` pada `lib/security/logger.ts` yang membungkus logger terstruktur JSON (`logSecurityEvent`).
   - Jika `diperbarui.count === 0`, server memanggil `catatKejadian("akses_ditolak", { userId: p.id, itemId: id.data, rute: "PATCH /api/v1/item/[id]" })` lalu mengembalikan status `404 Not Found` (`application/problem+json`) agar keberadaan item milik pengguna lain tidak bocor.

### 2.3 Verifikasi Setelah Mitigasi (Bukti Sesudah)

Pengujian `curl.exe` terhadap server lokal setelah mitigasi (bukti lengkap pada [docs/bukti/a01-sesudah.txt](../bukti/a01-sesudah.txt)):

| Pemanggil | Permintaan | Status Aktual | Keterangan |
| :--- | :--- | :---: | :--- |
| Budi (`PENGGUNA`, bukan pemilik) | `PATCH /api/v1/item/18` | **`404 Not Found`** | Ditolak, mencatat `akses_ditolak`, format `application/problem+json` |
| Ani (`PENGGUNA`, pemilik) | `PATCH /api/v1/item/18` | **`200 OK`** | Pemilik sah tetap dapat mengubah itemnya |
| Admin (`ADMIN`) | `PATCH /api/v1/item/18` | **`200 OK`** | Admin dapat mengelola seluruh item |

Output [docs/bukti/a01-sesudah.txt](../bukti/a01-sesudah.txt):
```http
HTTP/1.1 404 Not Found
content-type: application/problem+json

{"type":"about:blank","title":"Not Found","status":404,"detail":"Item 18 tidak ditemukan."}
```

### 2.4 Uji Regresi Otomatis Vitest (`tests/api/item-idor.test.ts`)

Unit test baru `tests/api/item-idor.test.ts` menggunakan mock pada `server-only`, `next/cache`, `@/lib/dal`, `@/lib/prisma`, dan `@/lib/security/logger` untuk menguji 4 skenario:
1. Tanpa sesi menghasilkan `401` dan tidak memanggil `updateMany`.
2. Pengguna biasa (`PENGGUNA` Budi, `u-budi`) mengubah item milik Ani menghasilkan `404`, `updateMany` dipanggil dengan filter `{ id: 18, pemilikId: "u-budi" }`, dan `catatKejadian("akses_ditolak", ...)` dipanggil.
3. Pengguna dengan peran `ADMIN` (`u-admin`) mengubah item milik Ani berhasil (`200`) dengan `updateMany` tanpa pembatasan `pemilikId` (`where: { id: 18 }`), serta respons tidak membocorkan `pemilikId`.
4. Parameter `id` tidak valid (`"abc"`) atau field asing (`pemilikId: "u-ani"`) ditolak dengan `422`.

---

## 3. Bagian 2 — A05:2025 Injection (SQL Injection & Stored XSS)

### 3.1 SQL Injection pada Pencarian Item (`GET /api/v1/item?q=`)

> Catatan penamaan rute: pada proyek **AgroMarket**, fungsi layanan item berada di `lib/layanan/item.ts` dan endpoint REST berada di `GET /api/v1/item`.

- **Reproduksi (Bukti Sebelum)**:
  Ditambahkan fungsi sementara `cariItemPublik(q)` bertanda `// LAB, RENTAN` menggunakan `prisma.$queryRawUnsafe` dengan interpolasi string `'%${q}%'` yang seharusnya hanya mengembalikan item `tersedia = true`.
  Saat diuji dengan `curl.exe -s -G --data-urlencode "q=%' OR 1=1-- " http://localhost:3000/api/v1/item`, seluruh **9 item** bocor, termasuk **2 item dengan `tersedia: false`** (ID `6` *Sprayer Elektrik Pertanian Swan 16 Liter* dan ID `19` *Pupuk Kandang Fermentasi Habis Ani*). Bukti tersimpan di [docs/bukti/a05-sql-sebelum.txt](../bukti/a05-sql-sebelum.txt).

- **Mitigasi & Verifikasi (Bukti Sesudah)**:
  1. Pada `lib/skema.ts`, ditambahkan validasi `q: z.string().trim().max(50).optional()` di `skemaKueriItem`.
  2. Pada `lib/layanan/item.ts`, `cariItemPublik(q)` diganti dengan query builder terparameterisasi Prisma:
     ```ts
     const baris = await prisma.item.findMany({
       where: {
         tersedia: true,
         judul: { contains: q, mode: "insensitive" },
       },
       orderBy: { id: "asc" },
       take: 50,
     });
     return baris.map(serialisasiItem);
     ```
  3. Saat diulang dengan payload injeksi `q=%' OR 1=1-- `, respons menghasilkan array kosong (bukti di [docs/bukti/a05-sql-sesudah.txt](../bukti/a05-sql-sesudah.txt)):
     ```json
     {"data":[],"meta":{"halaman":1,"batas":50,"total":0}}
     ```
  4. Pencarian normal `q=Cabai` mengembalikan 1 item (`id: 18`), pencarian item habis `q=Habis` mengembalikan `[]`, dan parameter `q` sepanjang 51 karakter ditolak dengan **`HTTP 400`**.

### 3.2 Stored XSS pada Halaman Detail Item (`app/katalog/[id]/page.tsx`)

- **Reproduksi (Bukti Sebelum)**:
  Elemen deskripsi pada `app/katalog/[id]/page.tsx` diubah sementara menjadi `<p dangerouslySetInnerHTML={{ __html: item.deskripsi }} />` bertanda `// LAB, RENTAN`, dan deskripsi item ID `18` diisi payload uji lokal `<img src="x" onerror="alert('XSS-Modul11')">`.
  Hasil HTML mentah dari `GET http://localhost:3000/katalog/18` ([docs/bukti/a05-xss-sebelum.txt](../bukti/a05-xss-sebelum.txt)):
  ```html
  <p><img src="x" onerror="alert('XSS-Modul11')"></p>
  ```
  Payload dirender sebagai elemen DOM aktif (`<img>` dengan atribut `onerror`) sehingga browser akan mengeksekusi `alert('XSS-Modul11')`.

- **Mitigasi & Verifikasi (Bukti Sesudah)**:
  `dangerouslySetInnerHTML` dihapus dan dikembalikan ke rendering teks standar React `<p>{item.deskripsi}</p>`.
  Hasil HTML mentah dari `GET http://localhost:3000/katalog/18` ([docs/bukti/a05-xss-sesudah.txt](../bukti/a05-xss-sesudah.txt)):
  ```html
  <p>&lt;img src=&quot;x&quot; onerror=&quot;alert(&#x27;XSS-Modul11&#x27;)&quot;&gt;</p>
  ```
  Seluruh karakter HTML berbahaya di-escape otomatis oleh React dan tampil sebagai teks biasa. Setelah verifikasi, deskripsi item ID `18` dikembalikan ke nilai semula (`Benih cabai rawit hibrida sintetis milik Ani untuk pengujian Modul 11.`).

---

## 4. Ringkasan Verifikasi Akhir

| Pemeriksaan | Perintah | Hasil |
| :--- | :--- | :--- |
| Audit pola kode rentan | `git grep -n "dangerouslySetInnerHTML\|queryRawUnsafe"` | **Bersih** (tidak ada kecocokan) |
| Pemeriksaan tipe TypeScript | `npx tsc --noEmit` | **LULUS** (`0` galat) |
| ESLint berkas yang diubah | `npx eslint app/api/v1/item/route.ts "app/api/v1/item/[id]/route.ts" lib/layanan/item.ts lib/skema.ts lib/security/logger.ts "app/katalog/[id]/page.tsx" tests/api/item-idor.test.ts` | **LULUS** (`0` galat, `0` peringatan) |
| Uji regresi IDOR | `npx vitest run tests/api/item-idor.test.ts` | **1 passed (1), 4 passed (4)** (`479ms`) |
| Seluruh rangkaian Vitest | `npx dotenv -e .env.test -- vitest run` | **9 passed (9), 59 passed (59)** (`5.36s`) |

Contoh log keamanan terstruktur JSON yang tercatat saat uji IDOR pada `tests/api/akses-item.test.ts`:
```json
{"ts":"2026-12-22T06:52:43.474Z","service":"agromarket-app","env":"test","event":"akses_ditolak","severity":"MEDIUM","src_ip":"unknown","actor":"uji-b","role":"TAMU","target":"item:298","method":null,"path":"PATCH /api/v1/item/[id]","status":404,"req_id":null,"details":{"userId":"uji-b","itemId":298,"rute":"PATCH /api/v1/item/[id]"}}
```

---

## 5. Daftar Berkas Bukti Audit (`docs/bukti/`)

| Berkas | Isi |
| :--- | :--- |
| [a01-sebelum.txt](../bukti/a01-sebelum.txt) | Respons `HTTP/1.1 200 OK` saat Budi berhasil mengubah item milik Ani |
| [a01-sesudah.txt](../bukti/a01-sesudah.txt) | Respons `HTTP/1.1 404 Not Found` (`application/problem+json`) setelah mitigasi |
| [a05-sql-sebelum.txt](../bukti/a05-sql-sebelum.txt) | Respons kebocoran 9 item (termasuk `tersedia: false`) akibat `$queryRawUnsafe` |
| [a05-sql-sesudah.txt](../bukti/a05-sql-sesudah.txt) | Respons kosong `{"data":[],"meta":{"halaman":1,"batas":50,"total":0}}` setelah mitigasi |
| [a05-xss-sebelum.txt](../bukti/a05-xss-sebelum.txt) | Potongan HTML mentah dengan `<img src="x" onerror="alert('XSS-Modul11')">` aktif |
| [a05-xss-sesudah.txt](../bukti/a05-xss-sesudah.txt) | Potongan HTML ter-escape otomatis oleh React JSX |

---

## 6. Kendala dan Catatan Pengerjaan

1. **Penyesuaian nama berkas dan rute**: pada repositori AgroMarket, endpoint API item menggunakan bentuk tunggal (`/api/v1/item` dan `/api/v1/item/[id]`) dan layanan item berada di `lib/layanan/item.ts` (bukan `/api/v1/items` dan `lib/dal/item.ts`).
2. **Tangkapan layar browser Stored XSS**: subagen browser mengalami batas kuota (`RESOURCE_EXHAUSTED`), sehingga bukti *sebelum* dan *sesudah* Stored XSS direkam langsung dari HTML respons server di `docs/bukti/a05-xss-sebelum.txt` dan `docs/bukti/a05-xss-sesudah.txt`. Tangkapan layar dialog browser opsional dapat diambil manual jika diperlukan oleh asisten praktikum.
3. **Akun `admin@contoh.test` lama**: akun `admin@contoh.test` sudah ada dari pengujian Modul 10 dengan kata sandi berbeda, sehingga kata sandinya disetel ulang menggunakan `hashPassword("Lab-Admin-2026!")` dari `better-auth/crypto` dan dipastikan berperan `ADMIN`.

---

## 7. Catatan Pemanfaatan AI

- **Alat**: Antigravity (Google Deepmind AI Assistant).
- **Perintah utama**: menjalankan panduan Praktikum Modul 11 (OWASP Top 10:2025) varian dengan peran `ADMIN` secara berurutan (Prompt 1, Prompt 2A, Prompt 2B, dan Prompt 3) serta menyusun dokumen teknis `docs/praktikum/modul-11.md`.
- **Bagian yang digunakan**: penyiapan branch & `.gitignore`, reproduksi dan mitigasi IDOR pada `app/api/v1/item/[id]/route.ts`, penambahan `catatKejadian` pada `lib/security/logger.ts`, pengetatan `skemaItemUbah` (`z.strictObject`) dan `skemaKueriItem` (`q`) pada `lib/skema.ts`, reproduksi dan mitigasi SQLi pada `lib/layanan/item.ts` dan `app/api/v1/item/route.ts`, reproduksi dan mitigasi Stored XSS pada `app/katalog/[id]/page.tsx`, pembuatan unit test `tests/api/item-idor.test.ts`, serta penyusunan dokumen ini.
- **Cara memverifikasi**: seluruh kerentanan direproduksi terlebih dahulu dan disimpan ke `docs/bukti/*-sebelum.txt`, lalu dimitigasi dan diuji ulang ke `docs/bukti/*-sesudah.txt`, diperiksa dengan `git grep -n "dangerouslySetInnerHTML\|queryRawUnsafe"`, `npx tsc --noEmit`, `npx eslint`, dan seluruh 59 tes Vitest (`9/9` file lulus).
