#!/usr/bin/env bash
# Uji asap: menjalankan aplikasi pada database kosong, login, lalu membuka setiap modul.
set -euo pipefail
ALAMAT=http://127.0.0.1:8123
KUKI=$(mktemp)
php artisan serve --port=8123 > /tmp/serve.log 2>&1 &
PID=$!
trap 'kill $PID 2>/dev/null || true' EXIT
for _ in $(seq 1 30); do curl -fs "$ALAMAT/up" > /dev/null && break; sleep 1; done

periksa() { # periksa <status> <nama> <argumen curl...>
  local harap=$1 nama=$2; shift 2
  local hasil; hasil=$(curl -s -o /tmp/isi -w '%{http_code}' -b "$KUKI" -c "$KUKI" -H 'Accept: application/json' "$@")
  if [ "$hasil" != "$harap" ]; then echo "GAGAL $nama: $hasil (harus $harap)"; head -c 600 /tmp/isi; echo; tail -n 40 storage/logs/laravel.log 2>/dev/null | cut -c1-300; exit 1; fi
  echo "ok $nama ($hasil)"
}
token() { curl -s -b "$KUKI" -c "$KUKI" "$ALAMAT/api/auth/csrf" | php -r 'echo json_decode(stream_get_contents(STDIN), true)["token"];'; }
kirim() { # kirim <status> <nama> <jalur> <json> [argumen curl...]
  local status=$1 nama=$2 jalur=$3 json=$4; shift 4
  periksa "$status" "$nama" -X POST "$ALAMAT$jalur" -H "X-CSRF-TOKEN: $(token)" -H 'Content-Type: application/json' -d "$json" "$@"
}

TAHUN=$(date +%Y)
periksa 200 'halaman utama' "$ALAMAT/"
grep -q 'id="data-wilayah"' /tmp/isi
periksa 401 'data tanpa login ditolak' "$ALAMAT/api/ruas"
kirim 401 'kata sandi salah ditolak' /api/auth/login '{"username":"superadmin","password":"salah"}'
kirim 200 'login' /api/auth/login '{"username":"superadmin","password":"Uji-Otomatis-2027"}'
for jalur in dashboard tahun ruas jembatan trotoar riwayat dokumen pengguna audit pengaturan; do
  periksa 200 "$jalur" "$ALAMAT/api/$jalur"
done
kirim 200 'tambah ruas' /api/ruas "{\"id\":901,\"tahun\":$TAHUN,\"nama\":\"Jl. Uji\",\"kecamatan\":\"Contoh Kota\",\"akses\":\"K\",\"panjang\":1,\"lebar\":5,\"perkerasan\":[1,0,0,0,0],\"kondisi\":[1,0,0,0]}"
kirim 200 'tambah jembatan' /api/jembatan "{\"no\":\"99.99.901.001\",\"tahun\":$TAHUN,\"nama\":\"Jembatan Uji\",\"ruas_id\":901,\"kecamatan\":\"Contoh Kota\",\"panjang\":5,\"lebar\":5,\"bentang\":1,\"tipe\":[\"G\",\"A\",\"T\",\"TA\"],\"kondisi\":[0,0,0,0]}"
periksa 200 'baca jembatan' "$ALAMAT/api/jembatan/99.99.901.001?tahun=$TAHUN"
periksa 200 'laporan rekap' "$ALAMAT/laporan/pemeliharaan?tahun=$TAHUN"

# Verifikasi dua langkah: aktifkan, keluar, lalu login kembali dengan kode.
isi() { php -r '$d = json_decode(file_get_contents("/tmp/isi"), true); foreach (explode(".", $argv[1]) as $k) { $d = $d[$k]; } echo $d;' "$1"; }
totp() { php -r 'require "app/Support/Totp.php"; echo App\Support\Totp::kode($argv[1], intdiv(time(), 30) + (int) $argv[2]);' "$1" "$2"; }
SANDI='Uji-Otomatis-2027'
kirim 200 'siapkan 2FA' /api/auth/2fa/siapkan "{\"password\":\"$SANDI\"}"
KUNCI=$(isi data.kunci)
kirim 200 'aktifkan 2FA' /api/auth/2fa/aktifkan "{\"kode\":\"$(totp "$KUNCI" 0)\"}"
PEMULIHAN=$(isi data.kode_pemulihan.0)
kirim 200 'keluar' /api/auth/logout '{}'
kirim 401 'login tanpa kode ditolak' /api/auth/login "{\"username\":\"superadmin\",\"password\":\"$SANDI\"}"
grep -q perlu_kode /tmp/isi
periksa 401 'belum masuk sebelum kode benar' "$ALAMAT/api/ruas"
kirim 401 'kode salah ditolak' /api/auth/login "{\"username\":\"superadmin\",\"password\":\"$SANDI\",\"kode\":\"abcdef\"}"
kirim 200 'login dengan kode' /api/auth/login "{\"username\":\"superadmin\",\"password\":\"$SANDI\",\"kode\":\"$(totp "$KUNCI" 1)\"}"
kirim 200 'keluar' /api/auth/logout '{}'
kirim 200 'login dengan kode pemulihan' /api/auth/login "{\"username\":\"superadmin\",\"password\":\"$SANDI\",\"kode\":\"$PEMULIHAN\"}"
kirim 200 'keluar' /api/auth/logout '{}'
php artisan sijalan:matikan-2fa superadmin

# Salah login dari satu IP hanya mengunci IP itu, bukan akunnya (server memercayai proxy lokal saat uji).
for _ in 1 2 3 4 5; do kirim 401 'salah login dari IP lain' /api/auth/login '{"username":"superadmin","password":"x"}' -H 'X-Forwarded-For: 203.0.113.9'; done
kirim 429 'IP itu terkunci' /api/auth/login "{\"username\":\"superadmin\",\"password\":\"$SANDI\"}" -H 'X-Forwarded-For: 203.0.113.9'
kirim 200 'pemilik akun tetap bisa masuk' /api/auth/login "{\"username\":\"superadmin\",\"password\":\"$SANDI\"}"
echo 'Semua uji asap lulus.'
