{{-- Dokumentasi foto satu kegiatan: pasangan sebelum/sesudah lalu lampiran. Kotak tanpa foto tidak dicetak. Variabel: $r (baris hasil decorateRow), $besar (bool). --}}

@for ($i = 0; $i < max(count($r['foto_sebelum']), count($r['foto_sesudah'])); $i++)
  <div class="photo-pair">
    @foreach (['sebelum' => 'before', 'sesudah' => 'after'] as $kategori => $tone)
      @php($foto = $r['foto_'.$kategori][$i] ?? null)
      @if ($foto !== null)
        <div class="photo-card">
          <div class="photo-card-bar {{ $tone }}">
            <span>{{ ucfirst($kategori) }}{{ count($r['foto_'.$kategori]) > 1 ? ' '.($i + 1) : '' }}</span>
            @if ($r['kondisi_'.$kategori.'_label'] !== null)
              <span>{{ $r['kondisi_'.$kategori.'_label'] }}</span>
            @endif
          </div>
          <div class="photo-frame {{ $besar ? 'detail-lg' : '' }}">
            <img src="{{ $foto['url'] }}" alt="Foto {{ $kategori }} {{ $r['objek_nama'] }}">
          </div>
          @if ($foto['keterangan'] !== '')
            <div class="photo-caption">{{ $foto['keterangan'] }}</div>
          @endif
        </div>
      @elseif (count($r['foto_'.$kategori]) > 0)
        <div></div>
      @endif
    @endforeach
  </div>
@endfor

@if (count($r['foto_lampiran']) > 0)
  @if (count($r['foto_sebelum']) + count($r['foto_sesudah']) > 0)
    <h3 class="photo-subhead">Lampiran Foto Lainnya</h3>
  @endif
  @foreach (array_chunk($r['foto_lampiran'], 2) as $baris => $pasangan)
    <div class="photo-pair">
      @foreach ($pasangan as $kolom => $foto)
        <div class="photo-card">
          <div class="photo-frame {{ $besar ? 'detail-lg' : '' }}">
            <img src="{{ $foto['url'] }}" alt="Lampiran foto {{ $r['objek_nama'] }}">
          </div>
          <div class="photo-caption">Foto {{ $baris * 2 + $kolom + 1 }}{{ $foto['keterangan'] !== '' ? ' — '.$foto['keterangan'] : '' }}</div>
        </div>
      @endforeach
    </div>
  @endforeach
@endif
