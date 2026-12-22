<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="static/brand/logo-full-white.svg" />
    <source media="(prefers-color-scheme: light)" srcset="static/brand/logo-full-teal.svg" />
    <img src="static/brand/logo-full-teal.svg" alt="Kutubuku Logo" width="260" />
  </picture>

  <p><strong>Sistem Manajemen dan Penjadwalan Membaca Buku Berbasis Web dengan Gamifikasi dan Prediksi Waktu Selesai Membaca</strong></p>

  <p>
    <strong>Final Project LAB Database Technology (<code>COMP6852004</code>)</strong> | Class <strong>BH20</strong> | Computer Science, <strong>BINUS @Malang</strong>
  </p>
</div>

---

## Ringkasan & Tautan Output

**Kutubuku** adalah aplikasi web jurnal baca dan perencana jadwal membaca (terinspirasi dari Duolingo & Strava, khusus bagi pemilik buku fisik maupun digital). Pengguna tidak membaca isi buku di dalam aplikasi, melainkan mengelola koleksi buku pribadi, mencatat progres harian dengan stopwatch, menyusun jadwal baca, memantau prediksi tanggal selesai berbasis histori aktual, membangun kebiasaan lewat streak/XP/lencana, serta berinteraksi dengan **Sobat**.

| Output | Tautan |
| :--- | :--- |
| **GitHub Repository** | https://github.com/Abysswdh/kutubuku |
| **Live Web App (Vercel)** | https://kutubuku.vercel.app/ |
| **Video Demo** | https://drive.google.com/drive/folders/1L8VsWNPeevxkM0hsMqq5B-wWnT7J5PsY?usp=sharing |
| **Database SQL Files** | [`db/schema.sql`](db/schema.sql), [`db/reading_prediction.sql`](db/reading_prediction.sql), [`db/seed.sql`](db/seed.sql), [`db/queries.sql`](db/queries.sql) |

---

## Latar Belakang, Urgensi & Target Pengguna

### Latar Belakang
Fenomena *tsundoku*, yaitu kebiasaan membeli atau mengoleksi banyak buku fisik maupun digital tetapi tidak menyelesaikannya, kerap terjadi di kalangan pembaca kasual hingga *enthusiast*. Selain itu, maraknya istilah `#Indonesiadaruratmembaca` mencerminkan bahwa minat dan kebiasaan membaca masyarakat Indonesia masih sangat rendah.

**Kutubuku** hadir sebagai solusi dengan berfokus pada pengaturan jadwal membaca, pemantauan progres, dan pembentukan kebiasaan membaca yang konsisten melalui fitur *engaging* seperti streak, XP, lencana, tantangan tahunan, serta dukungan sosial **Sobat**:
- **Batas Fokus & Status Rak Buku:** Mengatur status (`planned`, `reading`, `paused`, `finished`, `dropped`) lengkap dengan alasan berhenti (`dropReason`) dan batas buku dibaca bersamaan (`maxConcurrentBooks`).
- **Kalender Jadwal & Prediksi 14-Hari:** Menghasilkan jadwal baca harian (`schedule_day`), membandingkan target vs prediksi selesai aktual melalui fungsi PostgreSQL `calculate_reading_prediction`, dan memberi rekomendasi penyesuaian.
- **Stopwatch Baca & Validasi Sesi:** Timer bawaan dengan target durasi, validasi catatan bacaan anti-spam, serta pencatatan progres halaman otomatis.
- **Gamifikasi & Sosial (Sobat):** Streak harian, XP (+1 XP/halaman + 10 XP/sesi), level (tiap 200 XP), lencana dinamis, tantangan baca tahunan, kartu profil publik (`/u/[userId]`), serta fitur mengikuti & apresiasi Sobat.
- **Kutu AI (Opsional, Google Gemini BYOK):** Pelatih baca berbasis Google Gemini yang menggunakan API key pribadi pengguna di `localStorage` browser (tanpa menambah tabel database) untuk fokus harian, saran jadwal, analisis kebiasaan baca, ulasan catatan baca, dan halaman obrolan `/ai`.

### Target Pengguna
- Pemilik banyak buku fisik maupun digital yang belum selesai dibaca (*tsundoku*).
- *Casual reader* yang kesulitan menjaga konsistensi membaca harian.
- Individu yang ingin membangun kebiasaan membaca rutin sekaligus meningkatkan produktivitas diri.

### Urgensi
- **Indeks Minat Baca UNESCO:** Indonesia berada pada angka **0,001**.
- **Hasil PISA 2022:** Skor literasi membaca Indonesia berada di angka **359**, jauh di bawah rata-rata OECD sebesar **476**.
- Banyak pembaca juga kesulitan menuntaskan buku yang sudah dibeli. Menetapkan target, *scheduling*, dan *progress tracking* terbukti menjadi solusi utama untuk membangun konsistensi membaca.

### Sumber Data & Referensi
1. Perpusnas RI: [Kepala Perpusnas: Kondisi Literasi Harus Dipahami dari Hulu hingga Hilir](https://perpusnas.go.id/berita/kepala-perpusnas:-kondisi-literasi-harus-dipahami-dari-hulu-hingga-hilir)
2. OECD: [PISA 2022 Results: Country Note Indonesia](https://www.oecd.org/en/publications/pisa-2022-results-volume-i-and-ii-country-notes_ed6fbcc5-en/indonesia_c2e1ae0e-en.html)
3. [Nellodee 2.0: A Quantified Self Reading App for Tracking Reading Goals (2017)](https://asu.elsevierpure.com/en/publications/nellodee-20-a-quantified-self-reading-app-for-tracking-reading-go/)
4. [A Cross-Country Study on Cultural Similarities Based on Book Preferences (2020)](https://www.researchgate.net/publication/345388595_A_cross-country_study_on_cultural_similarities_based_on_book_preferences)

---

## Fitur CRUD & Sinkronisasi Database (3 Aktor)

Seluruh operasi aplikasi terhubung langsung (real-time sync) ke **PostgreSQL di Supabase**:

| Aktor | Hak Akses & Operasi CRUD |
| :--- | :--- |
| **Guest** | **Read:** Menjelajahi & mencari Katalog Terverifikasi (`/catalog`), melihat Kartu Profil Publik lewat tautan (`/u/[userId]`). **Create:** Registrasi akun baru (Email/Password atau Google OAuth). |
| **Reader** | **Create:** Tambah buku ke rak pribadi (custom atau dari katalog), catat sesi baca (`progress_log`), buat jadwal baca (`reading_schedule` + `schedule_day`), ikuti Sobat (`user_sobat`), beri apresiasi (`sobat_celebration`).<br>**Read:** Beranda & target harian, Kalender Jadwal bulanan, Rak Buku & Katalog, Prediksi & Rekomendasi baca, Statistik/Lencana/Tantangan di halaman Kamu (`/profile`), Kabar & Peringkat Sobat (`/sobat`), Kutu AI (`/ai`).<br>**Update:** Edit detail buku, ubah status rak & alasan berhenti, ubah profil/bahasa/zona waktu/kata sandi/avatar, perbarui target tahunan & jadwal aktif.<br>**Delete:** Hapus buku dari rak pribadi, batal ikuti Sobat, batalkan apresiasi aktivitas. |
| **Administrator** | Terpisah total dari fitur baca pribadi (akses halaman baca & API Reader otomatis diblokir).<br>**Create:** Tambah buku resmi ke katalog, buat lencana (`badge`) baru.<br>**Read:** Antrean moderasi buku, direktori katalog, daftar pengguna & pratinjau profil publik, daftar lencana, ekspor data platform (CSV/JSON).<br>**Update:** Verifikasi / tolak buku kiriman pengguna (`verificationStatus`), edit metadata buku katalog, ubah peran pengguna (`user` / `admin`), pengaturan akun admin.<br>**Delete:** Hapus buku dari katalog database, hapus lencana. |

---

## Arsitektur Database (17 Tabel Ternormalisasi di Supabase PostgreSQL)

Skema database dirancang dalam **3NF / BCNF** dengan 17 tabel relasional (melebihi syarat minimal 10 tabel), lengkap dengan Primary Key berformat `CHAR(10)` tervalidasi regex (`^BK\d{8}$`, `^US\d{8}$`, dst.), Foreign Key, `CHECK` constraints, partial unique indexes, serta fungsi prediksi `calculate_reading_prediction`.

### File SQL di Folder `db/`
1. [`db/schema.sql`](db/schema.sql): DDL `CREATE TABLE`, `CHECK` constraints, dan `INDEX` untuk seluruh 17 tabel.
2. [`db/reading_prediction.sql`](db/reading_prediction.sql): PostgreSQL SQL Function `calculate_reading_prediction(p_user_book_id, p_today)` menggunakan metode *14-Day Moving Average Forecasting*.
3. [`db/seed.sql`](db/seed.sql): Data awal (DML `INSERT INTO`) untuk penerbit, penulis, genre, buku terverifikasi, pengguna contoh, log baca, jadwal, lencana, dan tantangan.
4. [`db/queries.sql`](db/queries.sql): Kumpulan 7 query analitik multi-tabel untuk kebutuhan laporan dan verifikasi data.

### Diagram Relasi Entitas (ERD)

```mermaid
erDiagram
    publisher ||--o{ book : "publishes"
    book ||--o{ book_author : "has"
    author ||--o{ book_author : "writes"
    book ||--o{ book_genre : "has"
    genre ||--o{ book_genre : "classifies"
    app_user ||--o{ user_book : "owns"
    book ||--o{ user_book : "added to"
    user_book ||--o{ progress_log : "records"
    user_book ||--o{ reading_schedule : "has"
    reading_schedule ||--o{ schedule_reading_day : "specifies"
    reading_schedule ||--o{ schedule_day : "contains"
    app_user ||--o{ user_badge : "earns"
    badge ||--o{ user_badge : "awarded to"
    app_user ||--o{ reading_challenge : "participates in"
    app_user ||--o{ user_sobat : "follows"
    app_user ||--o{ user_sobat : "followed by"
    app_user ||--o{ sobat_celebration : "celebrates"
```

### Daftar 17 Tabel

| # | Nama Tabel | Format PK | Deskripsi |
| :- | :--- | :--- | :--- |
| **1** | `publisher` | `PU\d{8}` | Master data penerbit buku (`publisherName`). |
| **2** | `author` | `AU\d{8}` | Master data penulis (`authorName`, `biography`, `birthDate`, `nationality`). |
| **3** | `genre` | `GN\d{8}` | Master kategori/genre buku unik (`genreName`). |
| **4** | `book` | `BK\d{8}` | Katalog buku global (`title`, `isbn13`, `pageCount`, `verificationStatus`). |
| **5** | `book_author` | Composite PK | Tabel relasi M:N antara `book` dan `author`. |
| **6** | `book_genre` | Composite PK | Tabel relasi M:N antara `book` dan `genre`. |
| **7** | `app_user` | `US\d{8}` | Akun pengguna, `role` (`user`/`admin`), `timezone`, `maxConcurrentBooks`, `currentStreak`, `longestStreak`. |
| **8** | `user_book` | `UB\d{8}` | Koleksi rak pribadi, `status`, `currentPage`, `startDate`, `endDate`, `dropReason`. |
| **9** | `progress_log` | `PL\d{8}` | Histori sesi baca (`startPage`, `pagesRead`, `currentPage`, `minutesRead`, `note`). |
| **10** | `reading_schedule` | `RS\d{8}` | Header jadwal baca aktif, target halaman harian, dan estimasi/prediksi selesai. |
| **11** | `schedule_reading_day` | Composite PK | Pilihan hari baca dalam seminggu (`dayOfWeek` 1 sampai 7). |
| **12** | `schedule_day` | `SD\d{8}` | Target baca harian pada tanggal kalender tertentu (`pending`, `completed`, `missed`). |
| **13** | `badge` | `BD\d{8}` | Master lencana pencapaian (`criteriaType`: `streak_days`, `books_finished`, `pages_read`). |
| **14** | `user_badge` | Composite PK | Daftar lencana yang sudah dibuka oleh pengguna (`awardedAt`). |
| **15** | `reading_challenge` | `RC\d{8}` | Target tahunan jumlah buku dan halaman per pengguna. |
| **16** | `user_sobat` | Composite PK | Relasi mengikuti antar pengguna pada fitur Sobat (`userID <> sobatUserID`). |
| **17** | `sobat_celebration` | Composite PK | Catatan apresiasi pengguna terhadap aktivitas baca Sobat. |

---

## Tech Stack

- **Frontend & Backend:** SvelteKit (`@sveltejs/kit` v3) + Svelte 5 Runes + TypeScript
- **Styling:** Tailwind CSS v4
- **Database:** PostgreSQL via **Supabase** (`postgres` client + Transaction Pooler)
- **Authentication:** Session Cookie (`AUTH_SECRET`) + **Google OAuth** (`arctic`)
- **AI (Opsional BYOK):** Google Gemini API via server proxy stateless (`/api/ai/gemini`)
- **Deployment:** Vercel

---

## Langkah-Langkah Menjalankan Project (Local Setup)

### Prasyarat
- **Node.js** versi 20 atau lebih baru (`node -v`)
- **npm** (`npm -v`)
- Akun **Supabase** gratis ([supabase.com](https://supabase.com)) untuk database PostgreSQL

### 1. Clone Repository & Install Dependencies
```bash
git clone https://github.com/Abysswdh/kutubuku.git
cd kutubuku
npm install
```

### 2. Siapkan Database PostgreSQL di Supabase
1. Buat project baru di [Supabase Dashboard](https://supabase.com/dashboard).
2. Buka menu **SQL Editor** -> **New Query**.
3. Jalankan file SQL berikut **secara berurutan**:
   - Pertama: salin & jalankan seluruh isi [`db/schema.sql`](db/schema.sql) (membuat 17 tabel, constraints, dan index).
   - Kedua: salin & jalankan seluruh isi [`db/reading_prediction.sql`](db/reading_prediction.sql) (membuat fungsi `calculate_reading_prediction`).
   - Ketiga (opsional, disarankan untuk data awal): salin & jalankan [`db/seed.sql`](db/seed.sql).

### 3. Konfigurasi Environment Variables (`.env`)
Salin file `.env.example` menjadi `.env`:
```bash
cp .env.example .env
```
*(Di Windows PowerShell: `Copy-Item .env.example .env`)*

Lalu isi nilai di dalam `.env`:
```env
# Ambil dari Supabase Dashboard -> Connect -> Transaction Pooler (port 6543)
DATABASE_URL="postgresql://postgres.<project-ref>:<password>@aws-0-<region>.pooler.supabase.com:6543/postgres"

# String acak minimal 32 karakter untuk signing session cookie
AUTH_SECRET="ganti-dengan-string-acak-minimal-32-karakter"

# Opsional: isi jika ingin mengaktifkan tombol "Lanjut dengan Google"
# Redirect URI di Google Cloud Console: http://localhost:5173/auth/google/callback
GOOGLE_CLIENT_ID=""
GOOGLE_CLIENT_SECRET=""
```

### 4. Jalankan Development Server
```bash
npm run dev
```
Buka browser ke **`http://localhost:5173`**.

### 5. Menguji 3 Peran Pengguna (Guest, Reader, Administrator)
- **Guest:** Langsung buka `http://localhost:5173` dan `/catalog` tanpa login.
- **Reader:** Klik **Mulai Gratis** -> daftar akun baru di `/auth`, lalu selesaikan alur onboarding 9 langkah.
- **Administrator:** Setelah mendaftar akun baru, ubah perannya lewat Supabase SQL Editor:
  ```sql
  UPDATE app_user
  SET role = 'admin'
  WHERE userEmail = 'email-admin-kamu@example.com';
  ```
  Lalu login ulang dengan akun tersebut untuk masuk ke **Panel Admin** (`/admin`).
- **Kutu AI (Opsional):** Dapatkan API key gratis di [Google AI Studio](https://aistudio.google.com/apikey), lalu tempelkan di menu **Kutu AI** (`/ai`) atau **Pengaturan** (`/settings`).

### 6. Verifikasi Typecheck & Production Build (Opsional)
```bash
npm run check
npm run build
```

---

## Anggota Tim (Class BH20, BINUS @Malang)

| No | NIM | Nama | GitHub |
| :- | :--- | :--- | :--- |
| 1 | `2902583635` | **Putra Abyasa Wedha** | [@Abysswdh](https://github.com/Abysswdh) |
| 2 | `2902567631` | **Ricky Satria Ardana** | [@RickySAT](https://github.com/RickySAT) |
| 3 | `2902652922` | **Stella Olivia Setiadi** | [@stellaollie](https://github.com/stellaollie) |
