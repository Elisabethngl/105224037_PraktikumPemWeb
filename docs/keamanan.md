# Kebijakan Keamanan dan Matriks Akses — AgroMarket

Dokumen ini mendefinisikan matriks kontrol akses berbasis peran (*Role-Based Access Control* / RBAC) dengan prinsip *deny by default* dan *least privilege* pada aplikasi **AgroMarket**.

## Matriks Akses (`lib/otorisasi.ts`)

| Aksi / Izin (`resource:aksi`) | Tamu | `PENGGUNA` | `ADMIN` | Keterangan Penegakan |
| :--- | :---: | :---: | :---: | :--- |
| Melihat katalog publik (`/katalog`, `GET /api/v1/item`, `GET /api/v1/item/{id}`) | Ya | Ya | Ya | Data katalog publik; tidak memerlukan sesi |
| Membuat item baru (`item:buat`) | Tidak (`401`) | Ya | Ya | Server Action `buatItem` / `tambahItem`, `POST /api/v1/item`; `pemilikId` selalu diisi `p.id` dari sesi |
| Mengubah atau menghapus item milik sendiri (`item:buat` + kepemilikan) | Tidak (`401`) | Ya | Ya | Kueri memakai syarat `{ id, ...cakupanItem(p) }` (`pemilikId: p.id`) |
| Mengubah atau menghapus item milik pengguna lain (`item:kelola-semua`) | Tidak (`401`) | Tidak (`404`) | Ya | Kueri `deleteMany`/`updateMany`/`findFirst` dengan `cakupanItem(p)` mengembalikan `404` bagi `PENGGUNA` non-pemilik agar ID tidak terkonfirmasi |
| Melihat daftar pengguna (`pengguna:lihat`) | Tidak (`401`) | Tidak (`403`) | Ya | `GET /api/v1/pengguna` memeriksa `ambilSesi()` (`401`) lalu `boleh(p, "pengguna:lihat")` (`403`) |
| Mengubah peran pengguna (`pengguna:ubah-peran`) | Tidak (`401`) | Tidak (`403`) | Ya | Dikelola secara eksklusif oleh `ADMIN` (promosi awal via skrip server `prisma/jadikan-admin.ts`) |
| Menulis ulasan produk (`tambahUlasan`) | Tidak (`401` / pesan masuk) | Ya | Ya | Server Action `tambahUlasan` memeriksa `ambilSesi()` |
| Menghapus ulasan (`hapusUlasan` / `item:kelola-semua`) | Tidak (ditolak) | Tidak (ditolak) | Ya | Server Action `hapusUlasan` memeriksa `ambilSesi()` dan `boleh(p, "item:kelola-semua")` |

## Aturan Kepemilikan dan Kode Status Penolakan

- **Kolom kepemilikan**: `Item.pemilikId` (`String?`, relasi ke `User.id` dengan `onDelete: Cascade` dan indeks `@@index([pemilikId])`). Item lama dengan `pemilikId = null` hanya dapat dikelola oleh `ADMIN`.
- **`401 Unauthorized`**: Permintaan tanpa sesi atau dengan cookie sesi palsu/kedaluwarsa.
- **`403 Forbidden`**: Pengguna terautentikasi (`PENGGUNA`), tetapi perannya tidak memiliki izin pada matriks `IZIN` (misalnya mengakses `GET /api/v1/pengguna`).
- **`404 Not Found`**: Item tidak ditemukan atau berada di luar cakupan kepemilikan pengguna (`pemilikId !== p.id`), sehingga tidak membocorkan keberadaan ID item milik pengguna lain.
