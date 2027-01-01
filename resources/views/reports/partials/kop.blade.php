{{-- Kop surat resmi: nama dinas, unit kerja, alamat. Variabel: $instansi. --}}
<header class="kop">
  <img class="kop-logo" src="/api/pengaturan/logo" alt="Logo Instansi">
  <div class="kop-body">
    <div class="kop-instansi">{{ $instansi['nama_instansi'] }}</div>
    @if (!empty($instansi['unit_kerja']))
      <div class="kop-unit">{{ $instansi['unit_kerja'] }}</div>
    @endif
    @if (!empty($instansi['alamat']) || !empty($instansi['kontak']))
      <div class="kop-meta">
        {{ $instansi['alamat'] }}@if (!empty($instansi['alamat']) && !empty($instansi['kontak'])) · @endif{{ $instansi['kontak'] }}
      </div>
    @endif
  </div>
</header>
