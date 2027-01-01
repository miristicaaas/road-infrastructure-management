<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Laporan Kegiatan — {{ $item['objek_nama'] }} ({{ $item['tahun'] }})</title>
  <link rel="stylesheet" href="/report.css?v=21">
  <script src="/js/report-print.js" defer></script>
</head>
<body data-autoprint="{{ $autoprint ? '1' : '0' }}">
  <div class="report-toolbar no-print">
    <div class="report-toolbar-title">
      <strong>Laporan Detail Kegiatan — Siap Simpan PDF / Cetak</strong>
      <span>Pilih Tujuan "Simpan sebagai PDF / Save as PDF" pada jendela cetak browser untuk mengunduh berkas PDF A4.</span>
    </div>
    <div class="report-toolbar-actions">
      <button type="button" class="rbtn primary" data-print-report>Simpan PDF / Cetak</button>
      <button type="button" class="rbtn" data-close-report data-fallback="/#riw/laporan/{{ $item['id'] }}">Kembali ke Aplikasi</button>
    </div>
  </div>

  <main class="report-sheet">
    @include('reports.partials.kop')

    <section class="doc-head">
      <h1>Laporan Kegiatan {{ $item['objek_label'] }}</h1>
      <div class="sub">
        Nomor Catatan #{{ $item['id'] }} · Tahun Pelaksanaan {{ $item['tahun'] }} · {{ $item['objek_nama'] }}
      </div>
    </section>

    <h2 class="sec-title">1. Informasi Pekerjaan</h2>
    <table class="meta-table">
      <tbody>
        <tr>
          <th>Jenis Objek</th>
          <td>{{ $item['objek_label'] }}</td>
          <th>Tahun Pelaksanaan</th>
          <td><strong>{{ $item['tahun'] }}</strong></td>
        </tr>
        <tr>
          <th>Nama Objek</th>
          <td><strong>{{ $item['objek_nama'] ?: '—' }}</strong></td>
          <th>Kecamatan</th>
          <td>{{ $item['kecamatan'] ?: '—' }}</td>
        </tr>
        <tr>
          <th>Jenis Kegiatan</th>
          <td>{{ $item['jenis'] }}</td>
          <th>Panjang Ditangani</th>
          <td>{{ $item['panjang_formatted'] }}</td>
        </tr>
        <tr>
          <th>Lokasi / Segmen</th>
          <td>{{ $item['lokasi'] ?: '—' }}</td>
          <th>Nilai Pekerjaan</th>
          <td><strong>{{ $item['nilai_formatted'] }}</strong></td>
        </tr>
        <tr>
          <th>Sumber Dana</th>
          <td>{{ $item['sumber_dana'] ?: '—' }}</td>
          <th>Kontraktor / Pelaksana</th>
          <td>{{ $item['kontraktor'] ?: '—' }}</td>
        </tr>
        @if ($item['mode_foto'] !== 'lampiran' || $item['kondisi_sebelum_label'] !== null || $item['kondisi_sesudah_label'] !== null)
        <tr>
          <th>Kondisi Sebelum</th>
          <td>
            @if ($item['kondisi_sebelum_label'] !== null)
              <span class="pill pill-{{ $item['kondisi_sebelum_tone'] }}">{{ $item['kondisi_sebelum_label'] }}</span>
            @else
              —
            @endif
          </td>
          <th>Kondisi Sesudah</th>
          <td>
            @if ($item['kondisi_sesudah_label'] !== null)
              <span class="pill pill-{{ $item['kondisi_sesudah_tone'] }}">{{ $item['kondisi_sesudah_label'] }}</span>
            @else
              —
            @endif
          </td>
        </tr>
        @endif
      </tbody>
    </table>

    <h2 class="sec-title">2. Uraian Pekerjaan</h2>
    <div class="uraian-box">{{ $item['uraian'] !== '' ? $item['uraian'] : 'Tidak ada uraian tambahan.' }}</div>

    @if ($item['jumlah_foto'] > 0)
      <h2 class="sec-title">3. {{ $item['judul_foto'] }} ({{ $item['jumlah_foto'] }} foto)</h2>
      @include('reports.partials.foto-kegiatan', ['r' => $item, 'besar' => true])
    @endif

    @if (count($dokumen) > 0)
      <h2 class="sec-title">{{ $item['jumlah_foto'] > 0 ? 4 : 3 }}. Dokumen Lampiran Terkait ({{ count($dokumen) }})</h2>
      <table class="data-table">
        <thead>
          <tr>
            <th class="ctr">No</th>
            <th>Kategori</th>
            <th>Judul Dokumen</th>
            <th>Nomor</th>
            <th>Tanggal</th>
            <th>Berkas / Tautan</th>
          </tr>
        </thead>
        <tbody>
          @foreach ($dokumen as $i => $d)
            <tr>
              <td class="ctr">{{ $i + 1 }}</td>
              <td>{{ $d['kategori'] }}</td>
              <td>{{ $d['judul'] }}</td>
              <td>{{ $d['nomor'] ?: '—' }}</td>
              <td>{{ $d['tanggal'] ?: '—' }}</td>
              <td>{{ $d['file_nama'] ?: ($d['url'] ?: '—') }}</td>
            </tr>
          @endforeach
        </tbody>
      </table>
    @endif

    @if ($pengesahan['tampil'])
      <section class="sign-wrap">
        <div class="sign-box">
          <div class="sign-place">{{ $instansi['kota'] ?: '....................' }}, {{ $pengesahan['tanggal'] }}</div>
          @if ($pengesahan['jabatan'] !== '')
            <div class="sign-role">{{ $pengesahan['jabatan'] }}</div>
          @endif
          <div class="sign-space"></div>
          @if ($pengesahan['nama_pejabat'] !== '')
            <div class="sign-name">{{ $pengesahan['nama_pejabat'] }}</div>
          @endif
          @if ($pengesahan['nip'] !== '')
            <div class="sign-nip">NIP. {{ $pengesahan['nip'] }}</div>
          @endif
        </div>
      </section>
    @endif

    <footer class="report-footer">
      <span>{{ $instansi['footer_laporan'] ?: $instansi['nama_instansi'] }}</span>
      <span>Dicetak oleh {{ $user['full_name'] ?: $user['username'] }} · {{ $printedAt }}</span>
    </footer>
  </main>
</body>
</html>
