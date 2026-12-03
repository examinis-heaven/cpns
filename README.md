# SSCASN CASN 2026 Vacancy Scraper

Skrip Node.js tanpa dependensi eksternal (*zero-dependency*) untuk mengambil dan memfilter daftar formasi/lowongan CASN 2026 langsung dari API publik portal SSCASN BKN berdasarkan kualifikasi pendidikan.

## Fitur

- Mengambil daftar seluruh event seleksi dari `https://api-rekrutmen.bkn.go.id/portal/api/event`.
- Mengambil seluruh data formasi per event (`https://api-rekrutmen.bkn.go.id/portal/api/spf/<event_id>`).
- Memfilter formasi berdasarkan kualifikasi pendidikan (default: `S-1 TEKNIK INFORMATIKA`).
- Mengekspor hasil lengkap beserta ringkasan per event dan per instansi ke format `.txt`, `.json`, dan `.pdf` (menggunakan template HTML [template_laporan.html](template_laporan.html)).
- Tidak menggunakan credential, cookie, atau token akun pribadi.

## Prasyarat

- **Node.js** versi 18 ke atas (mendukung `fetch` bawaan).
- **Microsoft Edge** atau **Google Chrome** (digunakan otomatis secara *headless* untuk merender PDF dari template HTML).

## Cara Menjalankan

Jalankan di terminal dari direktori proyek:

```bash
node scrape_lowongan.mjs
```

Untuk memfilter kualifikasi pendidikan lain, berikan argumen kedua:

```bash
node scrape_lowongan.mjs "S-1 SISTEM INFORMASI"
```

Jika Anda mengubah tampilan [template_laporan.html](template_laporan.html) dan ingin merender ulang PDF dari file JSON yang sudah ada tanpa *scrape* ulang:

```bash
node scrape_lowongan.mjs --pdf-only
```

## File Output

- `lowongan_s_1_teknik_informatika_lengkap.pdf` — Laporan visual siap baca/cetak dalam format PDF berdasarkan `template_laporan.html` (dilengkapi ringkasan eksekutif, tabel instansi, distribusi jabatan, dan kartu formasi).
- `lowongan_s_1_teknik_informatika_lengkap.txt` — Daftar lengkap seluruh formasi yang cocok, dikelompokkan per instansi beserta rincian jabatan, lokasi, kebutuhan, rentang usia, estimasi gaji, uraian tugas, dan persyaratan.
- `lowongan_s_1_teknik_informatika_lengkap.json` — Data mentah hasil filter dalam format JSON.

## Ringkasan Hasil (`S-1 TEKNIK INFORMATIKA`)

Berdasarkan pengambilan data pada **3 Desember 2026** dari event **Seleksi CASN Nasional 2026**:
- **Total Formasi Cocok**: 939 formasi (dari 21.429 formasi nasional)
- **Total Kebutuhan**: 4.374 kebutuhan
- **Jumlah Instansi**: 18 instansi (Kementerian dan Lembaga)
