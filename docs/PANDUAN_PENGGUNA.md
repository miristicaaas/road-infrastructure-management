# Panduan Pengguna SI-JALAN

Panduan ringkas operasional harian untuk **Admin** dan **Super Admin**.

## 1. Masuk & Keamanan Akun

1. Buka alamat aplikasi di peramban dan masuk dengan **Username** dan **Kata Sandi** Anda.
2. Jika kata sandi baru saja direset oleh Super Admin, sistem akan mengarahkan langsung ke menu **Akun Saya** untuk mengganti kata sandi (minimal **12 karakter**) sebelum dapat membuka menu lain.
3. Ganti kata sandi berkala melalui **Akun Saya**.
4. Aktifkan **Verifikasi Dua Langkah** di menu **Akun Saya**, terutama untuk Super Admin: masukkan kata sandi, pindai kode QR dengan aplikasi autentikator di ponsel, lalu ketik 6 angka yang muncul. Simpan kode pemulihan di tempat aman karena hanya ditampilkan sekali.

> **Ponsel hilang:** masuk dengan salah satu kode pemulihan. Bila kodenya juga hilang, administrator server menjalankan `php artisan sijalan:matikan-2fa <username>`.

> **Pemulihan Super Admin Lupa Password:** Jalankan dari server (terminal):
> `php artisan sijalan:reset-password <username>`

## 2. Mengelola Tahun Inventaris & Dashboard

1. Buka menu **Kelola Tahun** untuk melihat seluruh tahun terdaftar dan jumlah data masing-masing.
2. Untuk menambah tahun baru:
   - Secara bawaan tahun baru dibuat **kosong** agar kondisi lapangan tahun sebelumnya tidak otomatis dianggap kondisi tahun baru.
   - Bila ingin menyalin data dasar tahun sebelumnya, centang opsi *Salin data awal*, baca peringatan, lalu konfirmasi bahwa kondisi hasil salinan akan diperbarui sesuai hasil survei.
3. Pilihan tahun di **Dashboard**, **Ruas Jalan**, **Jembatan**, **Trotoar**, **Peta**, dan **Ekspor / Impor** diingat selama sesi login Anda.
4. Catatan mengenai **Riwayat Penanganan**: riwayat merupakan log pekerjaan/proyek dan **tidak otomatis mengubah** angka kondisi tahunan di ruas/jembatan; perbarui kondisi tahunan langsung saat survei/impor tahunan.

## 3. Ekspor & Impor Excel

**Ekspor**

- **Ekspor Excel (DD-1)** pada kartu Ruas Jalan dan **Ekspor Excel (DD-2)** pada kartu Jembatan menghasilkan tabel sesuai formulir resmi (judul, sel gabung, rumus persen, garis tabel). **Unduh Template** memberi formulir kosong yang sama.
- Baris **NO** di kepala formulir sengaja dikosongkan; isi langsung di Excel bila diperlukan.
- Formulir tidak memuat koordinat, tautan peta, tipe struktur, dan STA. Koordinat dan tautan peta diubah lewat formulir edit ruas/jembatan; tipe struktur dan STA jembatan lewat kolom `Tipe Struktur` dan `STA` pada berkas yang diimpor.

**Impor**

1. Buka **Ekspor / Impor** (atau **Riwayat** untuk impor riwayat).
   - **Impor Pintar** menerima satu atau beberapa berkas sekaligus dan mengenali sendiri mana Ruas Jalan, Jembatan, atau Trotoar. Bila berkas dipilih di kartu yang keliru, sistem menawarkan untuk memindahkannya.
   - Bentuk tabel tidak harus sama dengan formulir: letak dan urutan kolom, judul kolom, satuan (m atau km), kondisi dalam persen, tabel yang dikelompokkan per kecamatan, dan CSV tetap terbaca. Baris jumlah, nomor kolom, dan tanda tangan dilewati.
   - Tabel yang salah susunan **dibetulkan otomatis** tanpa pengaturan apa pun: judul kolom hilang, bergeser, tertukar, atau salah ketik; kolom baru atau ganda; baris yang isinya bergeser atau kembar; dan data yang dipecah per lembar (mis. satu lembar per kecamatan). Semua pembetulan ditulis di pratinjau.
   - Bila sistem benar-benar tidak dapat memastikan suatu kolom atau lembar, muncul **satu pertanyaan** berisi pilihan kolom beserta contoh isinya. Pilih yang sesuai, atau **Tidak ada di berkas ini** agar data lama dipertahankan.
   - Kolom yang tidak ada di berkas **mempertahankan data lama**. Bila kolom nomor tidak ada, baris dicocokkan dari nama yang sudah tersimpan.
   - Excel lama (`.xls`) belum didukung; simpan ulang sebagai `.xlsx`.
2. Pilih **Tahun Tujuan** untuk Ruas Jalan, Jembatan, dan Trotoar (atau isi kolom opsional `Tahun` pada baris Excel untuk mengimpor multi-tahun sekaligus).
   - **Trotoar** menerima format *Rekap Kegiatan Pembangunan Trotoar* dinas (satu lembar per tahun, mis. lembar `2025` dan `2026`). Lembar yang sesuai Tahun Tujuan dipilih otomatis; ulangi impor dengan Tahun Tujuan lain untuk lembar tahun berikutnya.
   - Bila kolom `Jalan`/`Kecamatan` tidak ada, keduanya dibaca otomatis dari teks `Nama Kegiatan` (mis. "... Jl. Teuku Umar Kec. Contoh Kota ..."). Kolom `Nilai Kontrak` dan `Nama Perusahaan` diabaikan; nilai yang sudah tersimpan tidak ikut terhapus.
3. Saat memilih berkas `.xlsx`, sistem akan menampilkan **Dialog Pratinjau**:
   - Jumlah baris **Baru**, **Diperbarui**, dan **Tidak Berubah**.
   - **Catatan penyesuaian otomatis** (mis. kolom yang dibetulkan, salah ketik kolom ringan, angka `"Rp 1.500.000"`, koma desimal, kecamatan tanpa huruf kapital).
   - Pemberitahuan bila tahun pada judul berkas berbeda dari Tahun Tujuan.
   - Bila terdapat kesalahan (kecamatan tak dikenal, koordinat di luar rentang, selisih > 0,01 km), tabel galat menampilkan **Baris, Kolom (di Excel), Nilai, Masalah** dan tombol **Unduh Laporan Galat (.xlsx)**.
4. Bila ada baris yang isinya salah, belum ada data yang disimpan. Perbaiki di Excel lalu impor lagi, atau klik **Lewati … Baris & Lanjutkan** untuk menyimpan baris yang sudah benar saja; data lama baris yang dilewati tidak berubah.
5. Impor **tidak menghapus** data lama yang tidak tercantum dalam berkas.

## 4. Foto & Cetak PDF Kegiatan

1. Di formulir **Kegiatan**, bagian *Dokumentasi Foto*, pilih salah satu:
   - **Sertakan Sebelum & Sesudah**: foto dipisah sebelum dan sesudah, tampil berdampingan di PDF, dan boleh ditambah lampiran lain.
   - **Lampiran Foto Saja**: untuk kegiatan tanpa perbandingan sebelum/sesudah.
2. Klik **+ Tambah Foto** (boleh memilih banyak sekaligus) atau seret foto ke kotaknya. Jumlah foto tidak dibatasi; foto besar otomatis diperkecil. Keterangan tiap foto bersifat opsional.
3. Beralih ke *Lampiran Foto Saja* lalu menyimpan akan menjadikan foto sebelum/sesudah sebagai lampiran biasa.
4. Klik **Cetak PDF** pada baris kegiatan untuk langsung mencetak satu kegiatan beserta seluruh fotonya. Bila tidak ada foto, bagian foto tidak ikut dicetak. **Rekap PDF** mencetak banyak kegiatan sesuai filter. Data penandatangan diatur di halaman **Lihat** atau **Rekap PDF** dan diingat di peramban tersebut.

### Kegiatan dan kondisi aset

- Bila **Kondisi sesudah** diisi dan **Perbarui data … secara otomatis** dicentang, kondisi ruas, jembatan, atau trotoar ikut berubah saat kegiatan disimpan.
- Bila kegiatan itu diubah atau dihapus, hanya perubahan kondisi yang dibuat kegiatan tersebut yang dikembalikan. Untuk trotoar, nama kegiatan, nilai, dan pelaksana tidak dikembalikan.
- Bila kondisi asetnya sudah diubah lagi setelah kegiatan itu, atau kegiatannya dicatat dengan versi lama, aplikasi menampilkan pesan agar kondisinya diperiksa manual.

## 5. Foto & Dokumen Aset

1. Buka detail **Ruas Jalan**, **Jembatan**, atau **Trotoar**, lalu tab **Dokumen & Foto**.
2. **Foto saja**: klik **+ Tambah Foto** (boleh memilih banyak sekaligus) atau seret foto ke kotak *Foto*, isi keterangan bila perlu, lalu klik **Simpan … Foto**. Tanpa keterangan, nama berkas dipakai sebagai judul. Foto juga tampil di menu **Dokumen** dengan kategori *Foto Dokumentasi*.
3. **Dokumen**: klik **+ Tambah Dokumen**. Bila kategori yang dibutuhkan belum ada, pilih **+ Tambah kategori baru…** pada *Kategori dokumen* dan ketik namanya (maks. 60 karakter). Kategori itu muncul di daftar pilihan selama masih ada dokumen yang memakainya.
4. **Melihat isi**: klik **Buka** untuk menampilkan PDF, foto, Word (.docx), atau Excel (.xlsx) di dalam aplikasi tanpa mengunduh. Word hanya menampilkan teks dan tabel. Berkas .doc, .xls, dan .zip hanya bisa diunduh; simpan ulang sebagai .docx, .xlsx, atau PDF bila ingin bisa dibuka langsung.

## 6. Cetak Laporan & Pemeliharaan Teknis

- Gunakan tombol **Cetak** / **Cetak Detail** di halaman daftar atau detail aset untuk mencetak laporan atau menyimpan sebagai **PDF** melalui dialog cetak peramban (`Ctrl+P`). Kop dan footer laporan diatur pada menu **Pengaturan Instansi**.
- Proses **Backup & Restore** serta pemeriksaan **Status Sistem** dilakukan langsung melalui server/CLI oleh administrator teknis; lihat [BACKUP.md](./BACKUP.md) dan [STATUS_SISTEM.md](./STATUS_SISTEM.md).
