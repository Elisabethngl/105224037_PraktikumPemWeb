# Tugas Pendahuluan Modul 8: RESTful API dengan Route Handlers

**Nama Lengkap / NIM** : Elisabeth Nainggolan / 105224037  
**Mata Kuliah / Kelas** : Praktikum Pengembangan Aplikasi Web (052356) / CS2  
**Produk Aplikasi Web** : **AgroMarket** (Platform Marketplace Sarana Pertanian, Pupuk & Pestisida Berizin Kementan RI)  
**Tautan Repositori GitHub** : https://github.com/Elisabethngl/105224037_PraktikumPemWeb  
**Tenggat Pengumpulan** : Jumat, 27 November 2026, 13.30 WIB (sebelum sesi praktikum)  
**Bobot Penilaian** : 1,5% nilai akhir praktikum  

---

## 1. Tabel Minimal Lima Endpoint Produk AgroMarket

Berikut adalah 6 (enam) operasi endpoint RESTful API di bawah segmen `/api/v1` untuk entitas `Item` (komoditas sarana pertanian) dan entitas relasi `Ulasan` (penilaian mitra tani) pada platform **AgroMarket**, dipetakan dengan ID kebutuhan fungsional dan seluruh kemungkinan kode status HTTP:

| No | Metode HTTP | Path Endpoint | Kebutuhan yang Dilayani (ID Kebutuhan) | Kemungkinan Kode Status HTTP | Keterangan & Kasus Penggunaan pada AgroMarket |
|:---:|:---:|:---|:---|:---|:---|
| **1** | `GET` | `/api/v1/item` | `REQ-CAT-01` (Daftar & Pencarian Produk Pertanian) | `200 OK`, `400 Bad Request` | **200**: Mengembalikan array daftar produk dengan paginasi (`halaman`, `batas`, `total`) serta filter kategori.<br>**400**: Parameter kueri tidak valid (misal: `batas=500` melebihi maks 50, atau `halaman=-1`). |
| **2** | `POST` | `/api/v1/item` | `REQ-CAT-02` (Pendaftaran Komoditas Produk Baru) | `201 Created`, `400 Bad Request`, `422 Unprocessable Content` | **201**: Produk sarana tani berhasil dibuat, menyertakan header `Location: /api/v1/item/{id}`.<br>**400**: Body permintaan rusak atau bukan format JSON valid.<br>**422**: JSON valid tetapi melanggar validasi Zod (panjang judul < 3 char, kategori di luar enum resmi). |
| **3** | `GET` | `/api/v1/item/{id}` | `REQ-CAT-03` (Detail Spesifikasi & SOP Dosis Produk) | `200 OK`, `400 Bad Request`, `404 Not Found` | **200**: Mengembalikan objek detail spesifikasi produk pertanian berdasarkan ID.<br>**400**: Format `id` pada path parameter tidak valid (bukan bilangan bulat positif, misal: `/item/abc`).<br>**404**: Produk pertanian dengan `id` tersebut tidak ditemukan di database. |
| **4** | `PATCH` | `/api/v1/item/{id}` | `REQ-CAT-04` (Pembaruan Sebagian Informasi Produk) | `200 OK`, `400 Bad Request`, `404 Not Found`, `422 Unprocessable Content` | **200**: Berhasil mengubah atribut tertentu (misal: memperbarui status `tersedia: false` atau stok).<br>**400**: Body bukan JSON valid atau `id` bukan bilangan bulat positif.<br>**404**: Produk target pembaruan tidak ditemukan (Prisma P2025).<br>**422**: Body kosong `{}` atau nilai field tidak lolos validasi parsial. |
| **5** | `DELETE` | `/api/v1/item/{id}` | `REQ-CAT-05` (Penghapusan Produk Pertanian) | `204 No Content`, `400 Bad Request`, `404 Not Found`, `409 Conflict` | **204**: Item tanpa relasi ulasan berhasil dihapus tanpa body balasan.<br>**400**: Format parameter `id` salah.<br>**404**: Produk tidak ditemukan saat akan dihapus (atau diulang).<br>**409**: Ditolak karena produk masih memiliki relasi data ulasan mitra tani (`onDelete: Restrict`). |
| **6** | `GET` | `/api/v1/item/{id}/ulasan` | `REQ-REV-01` (Daftar Ulasan Mitra Tani per Produk) | `200 OK`, `400 Bad Request`, `404 Not Found` | **200**: Mengembalikan koleksi ulasan aplikasi lapangan (rating, komentar efektivitas dosis) untuk produk terkait.<br>**400**: Parameter `id` bukan integer positif.<br>**404**: Produk induk tidak ditemukan di sistem. |

---

## 2. Pengertian Aman (*Safe*) dan Idempoten (*Idempotent*), Serta Sifat Metode HTTP

### A. Pengertian Berdasarkan RFC 9110 (HTTP Semantics §9.2)

1. **Metode Aman (*Safe Methods*)**:  
   Suatu metode HTTP dikatakan **aman (*safe*)** apabila pemanggilan permintaan tersebut memiliki semantik esensial **hanya untuk pembacaan (*read-only*)** dan **tidak menimbulkan efek samping (*side-effects*)** berupa perubahan status data pada server. Karena bersifat aman, klien dapat memanggilnya berulang kali, menyimpannya di dalam *cache* (*cacheable*), serta *web crawler/prefetcher* bebas mengaksesnya tanpa khawatir merusak status basis data.

2. **Metode Idempoten (*Idempotent Methods*)**:  
   Suatu metode HTTP dikatakan **idempoten (*idempotent*)** apabila dampak atau efek samping yang dihasilkan pada status server (*server state*) adalah **persis sama**, baik permintaan identik tersebut dieksekusi **satu kali maupun dieksekusi berkali-kali secara berurutan**. Perlu dicatat bahwa kode respons status HTTP boleh saja berbeda antara pemanggilan pertama dan kedua (misal: 204 pada panggilan pertama, 404 pada panggilan berikutnya), asalkan keadaan data akhir di server tetap konsisten sama.

---

### B. Analisis Sifat Metode HTTP dan Contoh Kasus pada AgroMarket

| Metode HTTP | Bersifat Aman? | Bersifat Idempoten? | Contoh Kasus Nyata pada Produk AgroMarket |
|:---:|:---:|:---:|:---|
| **`GET`** | **Ya** | **Ya** | `GET /api/v1/item/1`<br>Hanya membaca data produk *"Pupuk NPK Mutiara 16-16-16"* dari PostgreSQL tanpa mengubah data apa pun. Dipanggil 1 kali maupun 100 kali, kondisi data di server tidak mengalami mutasi dan responsnya dapat di-cache. |
| **`POST`** | **Tidak** | **Tidak** | `POST /api/v1/item` dengan payload `{"judul": "Urea Nitrea", ...}`<br>Setiap kali dieksekusi, permintaan ini membuat baris baru di tabel `Item` (atau memicu galat duplikasi). Jika dikirim 3 kali akibat klik berulang atau *network retry*, sistem akan mencoba membuat 3 record terpisah (menghasilkan duplikasi sumber daya). |
| **`PATCH`** | **Tidak** | **Tidak Dijamin** *(Non-Idempotent by default)* | `PATCH /api/v1/item/1` dengan payload `{"tersedia": false}`<br>Tidak aman karena mengubah kolom `tersedia`. Secara umum standar RFC 9110 tidak menjamin PATCH idempoten karena instruksi *patch* bisa bersifat inkremental (misalnya: operasi penambahan stok `stok += 5` yang jika diulang akan terus menambah stok). Namun, jika modifikasinya berupa penetapan nilai mutlak statis seperti `{"tersedia": false}`, perilakunya di level aplikasi mendekati idempoten. |
| **`DELETE`** | **Tidak** | **Ya** | `DELETE /api/v1/item/10`<br>Tidak aman karena menghapus baris data dari database. Bersifat **idempoten** karena pada eksekusi pertama item ID 10 dihapus (menjawab `204 No Content`). Jika permintaan yang sama diulang kedua kalinya, server menjawab `404 Not Found` (item sudah tidak ada), namun keadaan akhir server tetap identik: **item ID 10 sama-sama tidak ada di basis data**. |

---

## 3. Penentuan Kode Status dan Alasan untuk Empat Kasus Khusus

### 1. Kasus: *Body* Permintaan Bukan JSON Valid (Sintaks Rusak / Cacat)
* **Kode Status**: **`400 Bad Request`**
* **Alasan Teknis**:  
  Berdasarkan RFC 9110 §15.5.1, status `400 Bad Request` dialokasikan untuk kesalahan di tingkat sintaksis pesan (*client syntactical malformation*). Ketika klien mengirimkan *Content-Type: application/json* tetapi string yang dikirim tidak dapat di-parse oleh parser `request.json()` (misalnya terpotong `{"judul":` atau kurung kurawal tidak tertutup), server tidak dapat menafsirkan pesan permintaan tersebut sama sekali. Kegagalan terjadi di gerbang awal sebelum data mencapai lapisan validasi skema semantik.

### 2. Kasus: JSON Valid, Namun Berisi Kategori yang Tidak Dikenal (Misal: `"transportasi"`)
* **Kode Status**: **`422 Unprocessable Content`**
* **Alasan Teknis**:  
  Berdasarkan RFC 9110 §15.5.21 (dan RFC 4918), status `422 Unprocessable Content` digunakan ketika sintaks dokumen JSON telah sah dan terbaca sempurna oleh parser server, namun instruksi semantiknya melanggar aturan bisnis (*validation constraints*). Kategori `"transportasi"` bukan merupakan anggota dari enum resmi kategori produk sarana pertanian AgroMarket (`"Pupuk Tani"`, `"Obat Racun & Hama"`, `"Benih Unggul"`, `"Alat Pertanian"`). Zod mendeteksi kegagalan tipe data semantik ini dan menerbitkan galat validasi terstruktur.

### 3. Kasus: Parameter ID yang Diminta Tidak Ada di Basis Data (Misal: ID 99999)
* **Kode Status**: **`404 Not Found`**
* **Alasan Teknis**:  
  Berdasarkan RFC 9110 §15.5.5, status `404 Not Found` wajib dikembalikan ketika server berhasil memahami permintaan dan parameter path memiliki format yang benar, namun *origin server* tidak menemukan representasi sumber daya saat ini untuk URI target. Kueri `prisma.item.findUnique({ where: { id: 99999 } })` mengembalikan nilai `null`, sehingga endpoint menginformasikan bahwa produk pertanian yang dicari tidak eksis.

### 4. Kasus: Menghapus Item yang Masih Memiliki Data Relasi (Produk Masih Berulasan)
* **Kode Status**: **`409 Conflict`**
* **Alasan Teknis**:  
  Berdasarkan RFC 9110 §15.5.10, status `409 Conflict` menandakan bahwa permintaan penghapusan tidak dapat diselesaikan karena terjadi konflik langsung dengan kondisi (*state*) sumber daya saat ini di server. Pada skema database AgroMarket, relasi foreign key dikonfigurasi dengan aturan `onDelete: Restrict`. Menghapus produk yang masih memuat ulasan mitra tani melanggar integritas data historis. Menjawab dengan `409 Conflict` (bukan 500 error) memberi tahu klien secara transparan bahwa operasi ditolak karena status ketergantungan relasi data dan meminta tindakan resolusi terlebih dahulu.

---

## 4. Contoh Respons Galat Problem Details (RFC 9457) untuk Kasus 404 pada AgroMarket

Sesuai standar **RFC 9457 (*Problem Details for HTTP APIs*)**, respons galat wajib menyertakan header `Content-Type: application/problem+json` dan struktur objek JSON standar (`type`, `title`, `status`, `detail`, serta anggota ekstensi kontekstual seperti `instance`):

```http
HTTP/1.1 404 Not Found
Date: Fri, 27 Nov 2026 06:30:00 GMT
Content-Type: application/problem+json
Content-Length: 172

{
  "type": "about:blank",
  "title": "Not Found",
  "status": 404,
  "detail": "Produk sarana pertanian dengan ID 99999 tidak ditemukan di etalase AgroMarket.",
  "instance": "/api/v1/item/99999"
}
```

### Penjelasan Elemen Anggota RFC 9457:
* **`Content-Type: application/problem+json`**: Header standar resmi penanda bahwa isi respons adalah dokumen spesifikasi Problem Details.
* **`type`**: URI pengenal tipe galat. Nilai `"about:blank"` menandakan galat tidak memiliki dokumentasi URI khusus dan cukup merujuk semantik judul status HTTP.
* **`title`**: Ringkasan singkat jenis galat yang dapat dipahami manusia (`"Not Found"`).
* **`status`**: Kode status HTTP numerik (`404`) yang wajib identik dengan kode status pada baris awal respons HTTP.
* **`detail`**: Penjelasan spesifik dan aman mengenai konteks kegagalan pada sumber daya yang diminta tanpa mengekspos data internal backend.
* **`instance`**: URI endpoint spesifik tempat terjadinya galat tersebut.

---

## 5. Alasan `params` pada Next.js 16 Wajib Di-await dan Urgensi Validasi Sebelum Kueri Prisma

### A. Mengapa `params` Harus Di-await pada Route Handlers Next.js 16?

1. **Transisi Asinkron Dinamis (*Asynchronous Dynamic APIs*)**:  
   Mulai Next.js 15 dan berlanjut di Next.js 16, Vercel mengubah tipe data parameter rute dinamis (`params`) dari objek sinkron biasa menjadi **`Promise<{ [key: string]: string }>`**.
2. **Penyelarasan Runtime Turbopack & Fitur *Cache Components* / PPR**:  
   Perubahan ini dilakukan demi mendukung arsitektur *Partial Prerendering (PPR)* dan *streaming*. Next.js perlu menunda resolusi parameter rute hingga segmen permintaan benar-benar dibutuhkan saat runtime datang.
3. **Mencegah Akses Nilai Kosong / Galat Eksepsi**:  
   Jika pengembang mengakses `params.id` secara langsung tanpa `await`, kode hanya akan membaca properti dari objek `Promise` yang belum terselesaikan (*unresolved*), sehingga `params.id` bernilai `undefined` atau melempar galat kompilasi TypeScript:  
   `Property 'id' does not exist on type 'Promise<{ id: string }>'`.  
   Oleh karena itu, penulisan wajib berupa `const { id } = await params;` atau menggunakan helper `await bacaId(params)`.

---

### B. Mengapa Nilai `params` Perlu Divalidasi Ketat Sebelum Dipakai pada Kueri Prisma?

1. **Perbedaan Tipe Data Primitif (`string` vs `number`)**:  
   Nilai dari URL path parameter selalu diekstrak oleh Next.js sebagai tipe data teks (`string`), misal `"7"` atau `"abc"`. Sementara itu, kunci primer `Item.id` pada skema Prisma bertipe integer (`Int`). Mengirimkan string mentah ke kueri `prisma.item.findUnique({ where: { id: ... } })` akan memicu eksepsi runtime `PrismaClientValidationError`.
2. **Penolakan Input Ilegal Sejak Lapisan Terluar (*Early Return / Defense in Depth*)**:  
   Jika pengguna menginput ID non-angka (seperti `/api/v1/item/abc`) atau bilangan negatif (`/api/v1/item/-5`) atau desimal (`/api/v1/item/1.5`), konversi primitif sederhana seperti `Number("abc")` menghasilkan `NaN`. Validasi Zod `skemaId = z.coerce.number().int().positive()` secara tegas menolak nilai tersebut dan segera mengembalikan respons `400 Bad Request`.
3. **Mencegah Beban Kueri yang Sia-Sia pada PostgreSQL**:  
   Dengan validasi di gerbang Route Handler, server tidak perlu membuang koneksi pool basis data dan tidak perlu mengeksekusi kueri SQL `SELECT ... WHERE id = ...` untuk input yang sejak awal sudah pasti cacat.
4. **Pencegahan Eksploitasi dan Kerentanan Injeksi**:  
   Memastikan integritas tipe data mencegah anomali logika (*business logic bypass*) dan mematuhi prinsip kebersihan API standar OWASP API Security.

---

## Catatan Pemanfaatan Kecerdasan Artifisial (AI)

Sesuai ketentuan umum Tugas Pendahuluan Modul 8:

| Aspek | Uraian Catatan Pemanfaatan AI |
|---|---|
| **Alat / Perangkat AI** | Antigravity AI Assistant (Model Generatif DeepMind) |
| **Perintah Utama (*Prompt*)** | 1. *"Susun tabel minimal 5 endpoint untuk platform AgroMarket di bawah /api/v1 beserta mapping ID kebutuhan, metode, path, dan seluruh kode status yang mungkin."*<br>2. *"Jelaskan konsep aman dan idempoten sesuai RFC 9110 dan tentukan sifat GET, POST, PATCH, DELETE disertai contoh pada produk AgroMarket."*<br>3. *"Tentukan kode status dan analisis teknis untuk 4 kasus: body non-JSON, kategori salah, ID tidak ada, dan DELETE item berelasi."*<br>4. *"Tuliskan contoh respons Problem Details RFC 9457 untuk kasus 404 lengkap dengan header dan body."*<br>5. *"Jelaskan alasan params Next.js 16 bertipe Promise yang harus di-await dan pentingnya validasi Zod sebelum kueri Prisma."* |
| **Bagian yang Dibantu** | - Penstrukturan tabel endpoint terintegrasi dengan kode status modul 8.<br>- Rujukan spesifikasi standar RFC 9110 (HTTP Semantics) dan RFC 9457 (Problem Details).<br>- Format dokumen markdown profesional dan siap unggah di e-learning. |
| **Cara Memverifikasi** | 1. **Verifikasi Standar HTTP**: Memeriksa kesesuaian kode status (200, 201, 204, 400, 404, 409, 422) dengan Tabel 2 pada Modul 8 dan RFC 9110.<br>2. **Verifikasi Tipe Next.js**: Menguji penanganan `await params` pada Route Handler Next.js 16 dan validasi `skemaId.safeParse()` Zod.<br>3. **Verifikasi Prisma**: Menguji keharusan konversi integer positif pada `findUnique` Prisma PostgreSQL. |

---
*Tugas Pendahuluan Modul 8 ini disusun secara lengkap dan akurat untuk memenuhi syarat kehadiran sesi laboratorium Praktikum Pengembangan Aplikasi Web.*
