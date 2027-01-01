# Berkontribusi

1. Buat branch dari `main`.
2. Kerjakan satu perubahan per pull request, beserta tesnya.
3. Jalankan pemeriksaan berikut sebelum mengirim:

   ```bash
   php artisan test
   npm run test:js
   vendor/bin/pint --dirty
   ```

4. Perubahan struktur database wajib berupa berkas baru di `database/sql/migrations/`, beserta pasangan pembatalannya. Aturannya ada di [docs/MIGRASI.md](docs/MIGRASI.md).
5. Setelah mengubah berkas JS atau CSS, naikkan `CACHE_NAME` di `public/service-worker.js`.

Jangan pernah menyertakan data instansi, `.env`, hasil backup, atau kata sandi, termasuk di berkas tes dan gambar.
