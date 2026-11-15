# Panduan Presentasi Demo — E-Commerce UI (React)

**Durasi:** 5–7 menit
**URL Demo:** http://localhost:5173 (dev) / http://localhost:4173 (preview)
**Repo:** https://github.com/muhammadsyaiful2601/sistem-enterprise

---

## 0. Persiapan Sebelum Kelas (5–10 menit sebelum presentasi)

```bash
# 1. Pastikan Docker hidup
docker ps

# 2. Jalankan semua service
cd "D:\coding kuliah\sistem enterprise"
docker compose up -d

# 3. Tunggu semua container healthy (cek dengan docker ps)
# 4. Jalankan frontend
cd ecommerce-ui
npm run dev
# -> http://localhost:5173

# Alternatif: build produksi (sesuai panduan Langkah 15)
npm run build && npm run preview
# -> http://localhost:4173
```

**Checklist siap:**
- [ ] Semua container status `Up` dan `healthy`
- [ ] `http://localhost:5173` bisa dibuka di browser
- [ ] Daftar produk tampil (3 produk dengan rating)
- [ ] Keranjang bisa dibuka
- [ ] Review bisa ditulis dan tampil

---

## 1. Pembukaan (30 detik)

> "Hari ini saya akan mendemonstrasikan E-Commerce UI yang dibangun dengan React. Aplikasi ini menghubungkan tiga microservice secara langsung dari browser: product-service, cart-service, dan review-service. Setiap halaman butuh data dari lebih dari satu service, dan frontend bertugas menggabungkan data tersebut."

---

## 2. Gambaran Arsitektur (30 detik)

Tampilkan diagram sederhana (atau tulis di papan):

```
Browser (React, localhost:5173)
  |-- product-service (localhost:3000)
  |-- cart-service    (localhost:3001)
  `-- review-service  (localhost:3002)
```

**Poin yang disampaikan:**
- Tidak ada API Gateway — browser memanggil tiga service satu per satu
- CORS diatur di setiap service (product-service: Express `cors()`, review-service: `flask-cors`, cart-service: `config/cors.php`)
- Penggabungan data (produk + rating, keranjang + nama/harga) dilakukan di browser

---

## 3. Demo Live (3–4 menit)

### A. Daftar Produk (`/`)
1. Buka `http://localhost:5173`
2. **Tunjukkan:** 3 produk tampil dengan harga rupiah dan rating (bintang + angka)
3. **Tunjukkan:** Search bar di navbar — ketik nama produk, grid filter otomatis
4. **Tunjukkan:** Setiap produk menampilkan "Belum ada ulasan" atau rating dari review-service
5. **Poin:** "Rating ini berasal dari review-service. Kalau review-service mati, produk tetap tampil dengan keterangan 'Rating tidak tersedia' — ini pola kegagalan sebagian (partial failure)."

### B. Detail Produk (`/products/1`)
1. Klik salah satu produk
2. **Tunjukkan:** Nama produk, harga, stok, rating rata-rata
3. **Tunjukkan:** Badge "Layanan: product-service" dan status "Tersedia/Habis"
4. **Tunjukkan:** Daftar review (jika ada) dan formulir "Tulis ulasan"
5. **Demo tulis review:**
   - Pilih rating 4, tulis komentar "Test dari demo"
   - Klik "Kirim review"
   - Review muncul di daftar
   - Kembali ke daftar produk → rating produk kini tampil
6. **Demo review ganda:**
   - Kirim review lagi sebagai user yang sama → pesan "sudah pernah mengulas produk" dari review-service
   - Ganti user lewat dropdown → review kedua berhasil
7. **Demo masuk keranjang:**
   - Isi jumlah 2 → klik "Masukkan ke Keranjang"
   - Toast notification muncul di pojok kanan bawah

### C. Keranjang (`/cart`)
1. Klik "Keranjang" di navbar
2. **Tunjukkan:** Folder interaktif berisi item keranjang (FlipCard)
3. **Demo flip card:** Klik kartu → flip ke sisi belakang (detail produk), klik lagi → flip kembali
4. **Demo drag & drop:** Seret kartu keluar folder → kartu bisa dipindah-pindah
5. **Demo hapus:** Seret kartu ke tempat sampah 🗑️ → popup konfirmasi muncul → "Ya, hapus"
6. **Tunjukkan:** Tabel detail di bawah folder — edit jumlah dengan −/+, hapus per item
7. **Tunjukkan:** Ringkasan belanja (jumlah item, total) dan tombol "Kosongkan keranjang"

### D. Uji Kegagalan Sebagian (opsional, jika waktu cukup)
1. Matikan review-service: `docker stop review-service`
2. Muat ulang halaman daftar produk → produk tetap tampil, rating "Rating tidak tersedia"
3. Nyalakan lagi: `docker start review-service`
4. (Jangan lakukan ini kalau waktu mepet — cukup jelaskan verbal)

---

## 4. Penjelasan Teknis (1–2 menit)

### Lapisan API (`src/api/`)
- **`http.js`**: pembungkus `fetch` dengan timeout 5 detik (`AbortController`) dan error seragam (`ApiError`)
- **`productApi.js`, `cartApi.js`, `reviewApi.js`**: satu fungsi per endpoint, alamat dari `.env`
- **`aggregate.js`**: penggabungan data antar service:
  - `getProductsWithRating()` → 1 permintaan produk + N permintaan review (`Promise.all`)
  - `getProductDetail()` → `Promise.allSettled` (produk wajib, review boleh gagal)
  - `getCartDetail()` → 1 permintaan cart + N permintaan produk

### Hook (`useAsync.js`)
- Mengelola status `loading`, `data`, `error`
- `key` dari `deps` + `reloadCount` → data dimuat ulang saat param berubah
- `cancelled` mencegah hasil permintaan lama menimpa tampilan

### Komponen UI
- **AsyncView**: tampilkan "Memuat..." atau error dengan tombol "Coba lagi"
- **ProductCard**: kartu produk dengan rating (ada/null)
- **ReviewForm**: formulir kirim review, state `submitting` mencegah double-submit
- **Navbar**: navigasi + pemilih user (disimpan di `localStorage`)

### CORS (Langkah 12)
- **product-service** (Express): `app.use(cors())` — sudah ada sejak awal
- **review-service** (Flask): `flask-cors==6.0.5` + `CORS(app)` di `__init__.py`
- **cart-service** (Laravel): `config/cors.php` dengan `paths => ['carts', 'carts/*']`

### Alamat Service
- Dari `.env`: `VITE_PRODUCT_URL=http://localhost:3000`, dll.
- Browser memanggil tiga service **langsung** (tanpa proxy) — sesuai panduan
- Hanya variabel `VITE_` yang bisa dibaca di browser

---

## 5. Perhitungan Permintaan (jika ditanya)

- Halaman daftar produk: **1 + N** permintaan (1 ke product-service + N ke review-service)
- Dengan 3 produk → 4 permintaan
- Dengan 50 produk → 51 permintaan
- `Promise.all` menjalankan semua bersamaan → waktu ≈ permintaan terlambat

---

## 6. Penutup (30 detik)

> "Aplikasi ini menunjukkan tantangan menghubungkan banyak service langsung dari browser: CORS harus diatur di setiap service, jumlah permintaan membengkak (N+1), dan penggabungan data dilakukan di frontend. Semua ini adalah alasan mengapa kita butuh API Gateway di pembahasan berikutnya."

---

## Catatan Demo

### Jika ditanya "kenapa tidak pakai Axios?"
> "Kebutuhan kita sederhana, dan fetch bawaan membuat kita memahami timeout dan error lebih dalam. Axios tidak menambah value di sini."

### Jika ditanya "kenapa tidak pakai library UI (Tailwind/Bootstrap)?"
> "Fokus kita adalah cara menghubungkan service, bukan tampilan. CSS biasa cukup dan tidak menambah dependency."

### Jika ditanya "bagaimana kalau service mati?"
> "Kegagalan sebagian ditangani per item. Kalau review-service mati, produk tetap tampil dengan 'Rating tidak tersedia'. Kalau cart-service mati, halaman keranjang error tapi daftar produk tetap normal."

### Jika ditanya "bagaimana CORS bekerja?"
> "Browser memblokir permintaan lintas origin kecuali server mengirim header `Access-Control-Allow-Origin`. Kita perbaiki di tiga service dengan tiga cara berbeda (Express, Flask, Laravel)."

---

## Checklist Cepat Sebelum Presentasi

- [ ] Docker hidup, semua container `healthy`
- [ ] `npm run dev` berjalan di `http://localhost:5173`
- [ ] Daftar produk tampil dengan rating
- [ ] Review bisa ditulis dan tampil
- [ ] Keranjang bisa dibuka, item bisa diubah jumlahnya
- [ ] Tab browser siap di `http://localhost:5173`
- [ ] DevTools (F12) siap untuk tunjukkan Network tab (opsional)
- [ ] Presentasi 5–7 menit, fokus pada alur dan koneksi service

---

## Urutan Demo (Ringkas)

1. **Buka `/`** → tunjukkan 3 produk + rating
2. **Buka `/products/1`** → info, review, tulis review baru, masuk keranjang
3. **Buka `/cart`** → tunjukkan isi keranjang, ubah jumlah, hapus
4. **Jelaskan teknis** → API layer, useAsync, aggregate, CORS
5. **Penutup** → tantangan dan motivasi API Gateway

**Waktu:** ~5–7 menit
**Fokus:** alur pengguna + koneksi service, bukan detail kode
**Tone:** percaya diri, fokus pada "apa yang terjadi" bukan "bagaimana kode ditulis"