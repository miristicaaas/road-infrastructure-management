# Panduan Uji Manual Ekspor dan Impor Excel

Panduan ini digunakan untuk menguji perbaikan ekspor dan impor Excel (Tahap 1B) dengan berkas `.xlsx` nyata di Microsoft Excel (termasuk Excel lokal Indonesia) atau LibreOffice Calc.

## Persiapan wajib sebelum menguji

1. Pastikan `.env` mengarah ke database pengujian lokal (`DB_DATABASE=sijalan_dev`), bukan database produksi.
2. Buat backup sebelum mulai:
   ```bat
   mysqldump -u root -p sijalan_dev > backup_sebelum_uji_impor.sql
   ```
3. Catat jumlah baris awal di MySQL:
   ```sql
   SELECT 'ruas' AS tabel, COUNT(*) AS jumlah FROM ruas
   UNION ALL SELECT 'jembatan', COUNT(*) FROM jembatan
   UNION ALL SELECT 'jembatan_tahunan', COUNT(*) FROM jembatan_tahunan
   UNION ALL SELECT 'trotoar', COUNT(*) FROM trotoar;
   ```
4. Jalankan server lokal (`php artisan serve --port=8000`) dan login sebagai Admin atau Super Admin.

---

## Pemeriksaan hasil ekspor

Unduh berkas ekspor dari menu **Ekspor / Impor** untuk **Ruas Jalan**, **Jembatan**, dan **Trotoar**, lalu buka masing-masing di Microsoft Excel:

- Berkas terbuka langsung **tanpa** dialog peringatan pemulihan (*"We found a problem with some content..."*).
- **Ekspor Excel (DD-1)** dan **(DD-2)** tampil seperti formulir resmi: identitas di baris 1–4 (`NO` kosong, diisi manual), header gabungan di baris 6–8, data mulai baris 9.
- Pada **Trotoar**, baris pertama (header) tampil **tebal** dengan latar tipis. Pada semua berkas, header tetap terlihat saat tabel digulir ke bawah (*freeze pane*).
- Lebar kolom cukup terbaca tanpa semua kolom terpotong sempit.

---

## Daftar berkas Excel uji manual & hasil yang diharapkan

Mulai dengan mengekspor data dari aplikasi, lalu salin berkas hasil ekspor untuk membuat berkas uji berikut:

| No | Berkas uji | Cara menyiapkan di Excel | Hasil yang diharapkan |
|:--:|:--|:--|:--|
| 1 | `uji-01-roundtrip.xlsx` | Gunakan langsung berkas hasil ekspor **Ruas** (DD-1), **Jembatan** (DD-2), dan **Trotoar** tanpa mengubah isi apa pun. | Pratinjau menunjukkan semua baris **Tidak berubah** (DD-1/DD-2 hanya memberi peringatan informasi tentang kolom Tahun dan No Ruas). Jumlah baris diproses sama dengan jumlah baris di berkas; isi data & jumlah baris di database tidak berubah. |
| 2 | `uji-02-header-baris-3.xlsx` | Sisipkan 2 baris di atas baris header: baris 1 isi judul (`REKAP DATA RUAS 2026`), baris 2 biarkan kosong, baris 3 adalah header. | Parser otomatis mendeteksi header di **baris 3** dan impor berhasil. |
| 3 | `uji-03-kolom-opsional-dihapus.xlsx` | Ambil ruas yang sudah memiliki koordinat dan tautan peta, lalu impor ekspor DD-1-nya (formulir tidak memuat kolom tersebut). | Impor berhasil; **koordinat dan tautan peta lama tetap terjaga** (tidak ditimpa menjadi kosong/`NULL`). |
| 4 | `uji-04-sel-opsional-dikosongkan.xlsx` | Tambahkan kolom `Lintang` dan `Bujur` di kanan tabel, isi untuk ruas lain, tetapi **kosongkan selnya** pada satu ruas yang sebelumnya memiliki koordinat. | Impor berhasil; koordinat ruas tersebut **dikosongkan (`NULL`)** sesuai isi Excel. |
| 5 | `uji-05-header-salah-ketik.xlsx` | Ubah judul kolom `Kecamatan` menjadi `Kecematan` dan tambahkan satu kolom asing di kanan (mis. `Catatan Internal`). | Impor **berhasil dengan peringatan**: `Kecematan` dibaca sebagai `Kecamatan` dan `Catatan Internal` diabaikan. |
| 6 | `uji-06-angka-indonesia-teks.xlsx` | Pada berkas **Trotoar**, format sel sebagai **Text** (atau awali dengan tanda petik tunggal `'`) lalu isi kolom `Panjang (m)` dengan `'125,5`. Pada **Ruas**, isi `Panjang (km)` dengan `'1,25` (dan sesuaikan perkerasan/kondisi). | Impor **berhasil dengan peringatan konversi angka**: panjang trotoar terbaca `125.5`, panjang ruas terbaca `1.25`. |
| 7 | `uji-07-lembar-petunjuk.xlsx` | Tambahkan lembar kerja baru bernama `Petunjuk` di posisi **paling depan** berisi teks panduan pengisian, sementara data sebenarnya ada di lembar kedua. (Opsional: tambahkan lembar tersembunyi berisi data lama.) | Parser otomatis **mengabaikan lembar `Petunjuk` dan lembar tersembunyi**, memilih lembar data yang cocok, dan impor berhasil. |
| 8 | `uji-08-kecamatan-variasi.xlsx` | Ubah nilai sel kecamatan pada beberapa baris menjadi: `contoh kota`, `Kec. Contoh Timur`, dan `Selatan`. | Impor **berhasil dengan peringatan normalisasi**: masing-masing tersimpan sebagai `Contoh Kota`, `Contoh Timur`, dan `Contoh Selatan`. |
| 9 | `uji-09-akses-kosong.xlsx` | Pada berkas **Ruas**, kosongkan sel pada kolom `Kode Akses` untuk satu baris (atau baris ruas baru). | Impor **berhasil dengan peringatan**: kode akses otomatis diisi `N`. |
| 10 | `uji-10-tabel-lain.xlsx` | Ubah panjang ke meter (`Panjang (m)`), kondisi ke persen (`Baik (%)`), atau kelompokkan baris per kecamatan dengan baris `KECAMATAN …` dan `JUMLAH`. | Impor Pintar mengenali jenis tabel; nilai dikonversi ke km; baris judul kelompok dan jumlah dilewati. |
| 11 | `uji-11-tanpa-kecamatan.xlsx` | Hapus kolom `Kecamatan` dari berkas **Ruas** untuk ruas yang sudah tersimpan. | Impor berhasil; kecamatan lama dipertahankan dan disebut di peringatan. |
| 12 | `uji-12-judul-bergeser.xlsx` | Sisipkan satu sel di kiri baris judul (*Shift cells right*) sehingga judul tidak lagi tepat di atas datanya, atau hapus baris judulnya sama sekali. | Impor berhasil; pratinjau mencatat posisi kolom yang dibetulkan. |
| 13 | `uji-13-kolom-ganda.xlsx` | Tambahkan kolom `Panjang (km)` kedua dengan isi berbeda. | Kolom yang jumlahnya cocok dengan kondisi/perkerasan dipakai otomatis. |
| 14 | `uji-14-baris-bergeser.xlsx` | Sisipkan satu sel kosong di awal satu baris data, dan salin satu baris apa adanya. | Baris yang bergeser dibetulkan, baris kembar dibaca sekali; keduanya dicatat. |
| 15 | `uji-15-per-kecamatan.xlsx` | Pecah data ruas menjadi satu lembar per kecamatan. | Semua lembar digabung dalam satu impor. |
| 16 | `uji-16-kolom-meragukan.xlsx` | Ganti judul `Lebar (m)` menjadi `Ukuran X` dan sisipkan kolom angka lain bernama `Ukuran Y` di sebelahnya (pada ruas yang belum tersimpan). | Muncul satu pertanyaan *Kolom mana yang berisi Lebar (m)?* beserta contoh isinya. |

---

## Kasus negatif (tidak disimpan)

Siapkan berkas uji berikut (campurkan 1 baris salah bersama beberapa baris valid) dan pastikan **tidak ada satu pun baris** yang masuk/berubah di database selama tombol **Lewati … Baris & Lanjutkan** tidak dipilih. Bila dipilih, hanya baris yang benar yang tersimpan:

| No | Kasus negatif | Hasil yang diharapkan |
|:--:|:--|:--|
| N1 | Isi satu sel `Kecamatan` dengan `Jakarta`. | Seluruh impor **ditolak** dengan nomor baris dan pesan `Kecamatan tidak valid.` |
| N2 | Hapus kolom `No. Ruas` dan `Nama Ruas` sekaligus. | Ditolak sebelum dikirim ke server dengan pesan kolom wajib yang tidak ada di berkas. |
| N3 | Pada **Ruas**, buat panjang `5,00` dengan jumlah kondisi `4,95` (selisih `0,05 km` > `0,01 km`). | Seluruh impor **ditolak** dengan pesan menyebut angka konkret (`4,95 km` dan `5,00 km`). *(Bandingkan dengan selisih `0,006 km` ≤ `0,01 km` yang seharusnya diterima dengan peringatan.)* |
| N4 | Pada **Jembatan**, isi `Kondisi Bangunan Atas (0-5)` dengan `Rusak` atau `6`. | Seluruh impor **ditolak** dengan pesan menyebut komponen (`Bangunan atas`) dan isi selnya (`"Rusak"` / `"6"`). |

---

## Verifikasi akhir

1. Jalankan ulang query `SELECT COUNT(*)` di atas dan pastikan jumlah baris sesuai dengan perubahan yang disengaja saja (data lain tidak terhapus).
2. Jalankan seluruh tes otomatis:
   ```bat
   php artisan test
   npm run test:js
   ```
