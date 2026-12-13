# Microservices E-Commerce: Order Service Integration

Repositori ini berisi integrasi arsitektur Microservices untuk toko online yang terdiri dari `product-service`, `cart-service`, `review-service`, dan `order-service` yang dibangun menggunakan Laravel dan MySQL sebagai tugas Ujian Tengah Semester (UTS).

---

## 📌 1. Arsitektur Sistem & Pemisahan Lapisan

### Diagram Alur Komunikasi Antar-Service

```text
[ Client / Postman ]
         │
         ▼
  ┌──────────────┐          HTTP GET          ┌─────────────────┐
  │ order-service│ ─────────────────────────> │ product-service │ (Internal port 3000)
  │ (Internal 3003)                           └─────────────────┘
  └──────┬───────┘                                     │
         │ HTTP GET/DELETE                             ▼
         ▼                                        [ MySQL DB ]
  ┌──────────────┐
  │ cart-service │ (Internal port 3001)
  └──────┬───────┘
         │
         ▼
   [ Postgres DB ]
```

### Pembagian Lapisan Order Service (Layered Architecture):
- **Routes (`routes/api.php`)**: Menangani pemetaan endpoint API HTTP.
- **Form Request (`app/Http/Requests`)**: Memvalidasi aturan input request dari client.
- **Controller (`app/Http/Controllers`)**: Menangani HTTP Request/Response tanpa menyimpan logika bisnis.
- **Service Layer (`app/Services`)**: Tempat eksekusi logika bisnis checkout, transaksi database, dan aturan validasi stok.
- **HTTP Clients (`app/Clients`)**: Berkomunikasi ke `product-service` dan `cart-service` menggunakan HTTP Client dengan timeout 5 detik.
- **Eloquent Models (`app/Models`)**: Berkomunikasi langsung ke database MySQL `order_service_db`.

---

## 🚀 2. Langkah Menjalankan Sistem

1. Clone repositori ini ke komputer lokal:
   ```bash
   git clone <URL_REPOSITORI_PUBLIC>
   cd <NAMA_REPO>
   ```

2. Siapkan secret JWT untuk Docker Compose. Buat `.env` dari template:
   ```bash
   cp .env.example .env
   ```
   Isi `JWT_SECRET` dengan secret acak minimal 32 byte. Buat nilainya dengan:
   ```bash
   node -p "require('crypto').randomBytes(32).toString('hex')"
   ```

3. Buat file `.env` di dalam folder `order-service` dari `.env.example`:
   ```bash
   cp order-service/.env.example order-service/.env
   ```

4. Jalankan seluruh service menggunakan Docker Compose dari root direktori:
   ```bash
   docker compose up --build -d
   ```

5. Jalankan migrasi database di dalam container `order-service`:
   ```bash
   docker compose exec order-service php artisan migrate
   ```

6. Dari host, hanya gateway yang membuka port; service dan database lain hanya dapat diakses melalui jaringan internal Docker.
   Gateway tersedia di `http://localhost:8080`.

---

## 🌐 3. Daftar Endpoint Order Service

Endpoint berikut diakses melalui gateway dengan prefix `/api`.

| Method | Endpoint | Fungsi | Status Sukses | Condition & Status Gagal |
| :--- | :--- | :--- | :---: | :--- |
| `GET` | `/api/health` | Check kesehatan service | `200` | - |
| `POST` | `/api/orders` | Checkout pesanan dari keranjang | `201` | `403` (user_id bukan milik token), `422` (body invalid), `409` (keranjang kosong/stok kurang), `503` (service lain mati), `500` (error server) |
| `GET` | `/api/orders/{id}` | Detail pesanan milik user beserta item | `200` | `403` (bukan pemilik/admin), `404` (pesanan/ID tidak valid) |
| `GET` | `/api/orders/user/{userId}` | Daftar pesanan user (`?status=`) | `200` | `403` (bukan pemilik/admin), `422` (status tidak valid) |
| `PATCH` | `/api/orders/{id}/pay` | Bayar pesanan milik user (PENDING -> PAID) | `200` | `403` (bukan pemilik/admin), `404` (pesanan tidak ada), `409` (status bukan PENDING) |

---

## 🔑 4. Environment Variables (`order-service`)

| Variable | Deskripsi | Default Value (Docker) |
| :--- | :--- | :--- |
| `APP_ENV` | Lingkungan aplikasi | `local` |
| `APP_DEBUG` | Mode debug error | `true` |
| `DB_CONNECTION` | Driver database | `mysql` |
| `DB_HOST` | Host database MySQL internal | `order-db` |
| `DB_PORT` | Port database MySQL | `3306` |
| `DB_DATABASE` | Nama database order service | `order_service_db` |
| `DB_USERNAME` | Username MySQL | `root` |
| `DB_PASSWORD` | Password MySQL | `rootpassword` |
| `PRODUCT_SERVICE_URL` | Endpoint internal Product Service | `http://product-service:3000` |
| `CART_SERVICE_URL` | Endpoint internal Cart Service | `http://cart-service:3001` |

---

## 💡 5. Keputusan Desain & Keterbatasan

1. **Snapshot Harga & Nama Produk**: Nama dan harga produk disalin (*price snapshot*) ke tabel `order_items` saat pesanan dibuat. Perubahan harga di katalog `product-service` selanjutnya tidak mempengaruhi nilai pesanan historis yang telah berhasil dibuat.
2. **Database Transaction (`DB::transaction`)**: Proses penyimpanan pesanan di tabel `orders` dan item di `order_items` dibungkus dalam transaksi database untuk menjamin integritas data secara atomic.
3. **Resilience & Fallback Pengosongan Keranjang**: Jika pesanan berhasil disimpan di database tetapi `cart-service` gagal dikosongkan (misal karena gangguan sementara), transaksi pesanan tetap bernilai `201 Created` dan kegagalan pengosongan keranjang dicatat ke log aplikasi (`Log::warning`).
4. **Keterbatasan Solusi**: Sistem ini belum mencakup pembatalan pesanan (*order cancellation*), pembayaran riil (hanya simulasi status), dan pengurangan jumlah stok riil di `product-service`.

---

## 🚪 6. Menjalankan dan Menguji API Gateway

Gateway menjadi satu-satunya alamat masuk dari host untuk `product-service`, `cart-service`, `review-service`, dan `order-service`.

| Prefix | Service tujuan |
| :--- | :--- |
| `/catalog` | Gabungan produk dan ringkasan rating dari Product dan Review Service |
| `/products` | Product Service |
| `/carts` | Cart Service |
| `/reviews` | Review Service |
| `/api` | Order Service |

Endpoint `GET /catalog` tetap mengembalikan produk jika Review Service bermasalah; dalam kondisi itu nilai `rating` produk terkait menjadi `null`.

Jalankan gateway beserta service dan database yang dibutuhkannya dari direktori root:

```bash
docker compose up --build -d gateway
```

Pastikan container `gateway` berstatus `healthy`:

```bash
docker compose ps
```

Login mengembalikan token JWT. Gunakan token itu untuk endpoint yang memerlukan autentikasi:

```powershell
Invoke-RestMethod http://localhost:8080/health
Invoke-RestMethod http://localhost:8080/catalog
Invoke-RestMethod http://localhost:8080/products
Invoke-RestMethod http://localhost:8080/reviews/product/1
Invoke-RestMethod http://localhost:8080/api/health

$login = Invoke-RestMethod -Method Post `
  -Uri http://localhost:8080/auth/login `
  -ContentType 'application/json' `
  -Body (@{ username = 'budi'; password = 'rahasia123' } | ConvertTo-Json)
$headers = @{ Authorization = "Bearer $($login.data.token)" }
Invoke-RestMethod http://localhost:8080/carts/1 -Headers $headers
```

Semua akun demo (`budi`, `siti`, dan `admin`) memakai password `rahasia123`.
Endpoint layanan tidak dipublikasikan langsung ke host; bila perlu menguji layanan secara terpisah, buka portnya sementara dan tutup kembali setelah pengujian.

Untuk melihat log gateway jika ada permintaan yang gagal:

```bash
docker compose logs -f gateway
```

### Pengujian Resilience dan Chaos

`GET /catalog` memakai timeout per percobaan, retry dengan exponential backoff+jitter, circuit breaker Opossum, dan fallback cache katalog terakhir. Chaos pada Product Service nonaktif secara default; aktifkan di PowerShell sebelum menjalankan Compose:

```powershell
$env:CHAOS_ENABLED = 'true'
docker compose up --build -d
docker compose logs -f gateway product-service
```

Kirim header `X-Chaos-Mode` dengan nilai `latency`, `error`, atau `drop` ke `GET http://localhost:8080/catalog` untuk menyimulasikan gangguan Product Service. Langkah uji, parameter, respons yang diharapkan, dan placeholder bukti screenshot tersedia di [LAPORAN_PRAKTIKUM_RESILIENCE.md](./LAPORAN_PRAKTIKUM_RESILIENCE.md).

Setelah pengujian, matikan chaos dan terapkan ulang konfigurasi service:

```powershell
$env:CHAOS_ENABLED = 'false'
docker compose up -d product-service
```

Untuk pengujian Gateway secara terpisah tanpa menjalankan seluruh stack, tersedia mock Product dan Review:

```powershell
cd gateway
npm run stubs
```

Mock Product tersedia di `http://localhost:3100` dan mock Review di `http://localhost:3102`. Jalankan Gateway dari folder `gateway` dalam terminal lain melalui `npm start`. Stub mendukung header `X-Chaos-Mode` bernilai `latency`, `error`, atau `drop`. Konfigurasi lengkap dan hasil pengujian ada di [LAPORAN_PRAKTIKUM_RESILIENCE.md](./LAPORAN_PRAKTIKUM_RESILIENCE.md).

Jika ingin frontend memakai gateway juga, buat `ecommerce-ui/.env.local` dengan isi berikut, lalu jalankan ulang Vite:

```env
VITE_PRODUCT_URL=http://localhost:8080
VITE_CART_URL=http://localhost:8080
VITE_REVIEW_URL=http://localhost:8080
VITE_ORDER_URL=http://localhost:8080
```

Hentikan container setelah selesai:

```bash
docker compose down
```


---