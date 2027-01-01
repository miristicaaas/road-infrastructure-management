<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Laporan Rekapitulasi Kegiatan — {{ $instansi['unit_kerja'] ?: 'Bina Marga' }}</title>
  <link rel="stylesheet" href="/report.css?v=21">
  @if ($orientasi === 'landscape')
    <link rel="stylesheet" href="/report-landscape.css">
  @endif
  <script src="/js/report-print.js" defer></script>
</head>
<body data-autoprint="{{ $autoprint ? '1' : '0' }}">
  <div class="report-toolbar no-print">
    <div class="report-toolbar-title">
      <strong>Laporan Rekapitulasi Kegiatan ({{ $orientasi === 'landscape' ? 'A4 Landscape' : 'A4 Portrait' }})</strong>
      <span>Klik "Simpan PDF / Cetak" lalu pilih Tujuan "Simpan sebagai PDF / Save as PDF" di browser.</span>
    </div>
    <div class="report-toolbar-actions">
      <a class="rbtn" href="{{ $toggleOrientasiUrl }}">
        Ubah ke {{ $orientasi === 'landscape' ? 'Portrait' : 'Landscape' }}
      </a>
      <button type="button" class="rbtn primary" data-print-report>Simpan PDF / Cetak</button>
      <button type="button" class="rbtn" data-close-report data-fallback="/#riw/laporan">Kembali ke Aplikasi</button>
    </div>
  </div>

  <main class="report-sheet">
    @include('reports.partials.kop')

    <section class="doc-head">
      <h1>Laporan Rekapitulasi Kegiatan Jalan, Jembatan, dan Trotoar</h1>
      <div class="sub">{{ $filterSummary }}</div>
    </section>

    <section class="kpi-grid{{ $stats['total_foto'] > 0 ? '' : ' tanpa-foto' }}">
      <div class="kpi-box">
        <div class="lbl">Total Kegiatan</div>
        <div class="val">{{ number_format($stats['total_kegiatan'], 0, ',', '.') }}</div>
        <div class="hint">Jalan {{ $stats['ruas_count'] }} · Jbt {{ $stats['jbt_count'] }} · Trotoar {{ $stats['trotoar_count'] }}</div>
      </div>
      <div class="kpi-box">
        <div class="lbl">Panjang Jalan Dipelihara</div>
        <div class="val">{{ number_format($stats['total_panjang_km'], 2, ',', '.') }} km</div>
        <div class="hint">Akumulasi segmen ruas jalan</div>
      </div>
      <div class="kpi-box">
        <div class="lbl">Total Nilai Pekerjaan</div>
        <div class="val">{{ $stats['total_nilai'] > 0 ? 'Rp ' . number_format($stats['total_nilai'], 0, ',', '.') : 'Rp 0' }}</div>
        <div class="hint">Sesuai data tercatat</div>
      </div>
      @if ($stats['total_foto'] > 0)
        <div class="kpi-box">
          <div class="lbl">Dokumentasi Foto</div>
          <div class="val">{{ $stats['dengan_foto'] }} / {{ $stats['total_kegiatan'] }}</div>
          <div class="hint">Kegiatan berfoto · {{ $stats['total_foto'] }} foto</div>
        </div>
      @endif
    </section>

    <h2 class="sec-title">1. Rekapitulasi Kegiatan</h2>
    <table class="data-table">
      <thead>
        <tr>
          <th class="ctr">No</th>
          <th class="ctr">Tahun</th>
          <th>Objek &amp; Nama</th>
          <th>Jenis &amp; Lokasi</th>
          <th class="num">Panjang</th>
          <th>Kondisi</th>
          <th class="num">Nilai</th>
          @if ($stats['total_foto'] > 0)
            <th class="ctr">Foto</th>
          @endif
        </tr>
      </thead>
      <tbody>
        @forelse ($rows as $idx => $r)
          <tr>
            <td class="ctr">{{ $idx + 1 }}</td>
            <td class="ctr">{{ $r['tahun'] }}</td>
            <td>
              <strong>{{ $r['objek_nama'] ?: '—' }}</strong>
              <div class="sub-cell">{{ $r['objek_label'] }}@if ($r['kecamatan']) · {{ $r['kecamatan'] }}@endif</div>
            </td>
            <td>
              {{ $r['jenis'] }}
              @if ($r['lokasi'] !== '')
                <div class="sub-cell">{{ $r['lokasi'] }}</div>
              @endif
              @if ($r['kontraktor'] !== '')
                <div class="sub-cell">Pelaksana: {{ $r['kontraktor'] }}</div>
              @endif
            </td>
            <td class="num">{{ $r['panjang_formatted'] }}</td>
            <td>{{ $r['kondisi_ringkas'] }}</td>
            <td class="num">{{ $r['nilai_formatted'] }}</td>
            @if ($stats['total_foto'] > 0)
              <td class="ctr">
                @if ($r['jumlah_foto'] > 0)
                  <span class="photo-status full">{{ $r['jumlah_foto'] }} foto</span>
                @else
                  —
                @endif
              </td>
            @endif
          </tr>
        @empty
          <tr>
            <td colspan="7" class="ctr">Tidak ada data kegiatan yang sesuai dengan filter.</td>
          </tr>
        @endforelse
      </tbody>
      @if (count($rows) > 0)
        <tfoot>
          <tr>
            <td colspan="4">Total ({{ count($rows) }} kegiatan)</td>
            <td class="num">{{ number_format($stats['total_panjang_km'], 2, ',', '.') }} km</td>
            <td></td>
            <td class="num">{{ $stats['total_nilai'] > 0 ? 'Rp ' . number_format($stats['total_nilai'], 0, ',', '.') : '—' }}</td>
            @if ($stats['total_foto'] > 0)
              <td class="ctr">{{ $stats['total_foto'] }} foto</td>
            @endif
          </tr>
        </tfoot>
      @endif
    </table>

    @if ($sertakanFoto && count($rowsWithFoto) > 0)
      <h2 class="sec-title">2. Lampiran Dokumentasi Foto ({{ count($rowsWithFoto) }} Kegiatan)</h2>
      @foreach ($rowsWithFoto as $pIdx => $r)
        <article class="photo-record">
          <div class="photo-record-head">
            <div>
              <div class="photo-record-title">{{ $pIdx + 1 }}. {{ $r['objek_nama'] ?: '—' }} — {{ $r['jenis'] }} ({{ $r['tahun'] }})</div>
              <div class="photo-record-meta">
                {{ $r['objek_label'] }}@if ($r['kecamatan']) · Kec. {{ $r['kecamatan'] }}@endif
                @if ($r['lokasi']) · {{ $r['lokasi'] }}@endif
                @if ($r['kondisi_ringkas'] !== '—') · Kondisi: {{ $r['kondisi_ringkas'] }}@endif
              </div>
            </div>
            <div class="photo-record-meta">ID #{{ $r['id'] }}</div>
          </div>

          @include('reports.partials.foto-kegiatan', ['r' => $r, 'besar' => false])
        </article>
      @endforeach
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
