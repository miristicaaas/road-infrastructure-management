CREATE TABLE IF NOT EXISTS jembatan_tahunan (
  tahun         SMALLINT UNSIGNED NOT NULL,
  no            VARCHAR(16)   NOT NULL,
  nama          VARCHAR(150)  NOT NULL,
  ruas_id       INT UNSIGNED  NULL,
  kecamatan     VARCHAR(40)   NOT NULL,
  panjang_m     DECIMAL(8,2)  NOT NULL,
  lebar_m       DECIMAL(6,2)  NOT NULL,
  bentang       SMALLINT UNSIGNED NOT NULL,
  tipe          JSON          NOT NULL,
  kondisi       JSON          NOT NULL,
  tipe_struktur VARCHAR(60)   NOT NULL DEFAULT '',
  sta           VARCHAR(30)   NOT NULL DEFAULT '',
  maps_url      VARCHAR(500)  NOT NULL DEFAULT '',
  lat           DECIMAL(9,6)  NULL,
  lng           DECIMAL(9,6)  NULL,
  updated_at    TIMESTAMP     NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (tahun, no),
  INDEX idx_jembatan_tahunan_no (no),
  INDEX idx_jembatan_tahunan_ruas (ruas_id),
  CONSTRAINT fk_jembatan_tahunan_no FOREIGN KEY (no) REFERENCES jembatan (no) ON DELETE CASCADE,
  CONSTRAINT fk_jembatan_tahunan_ruas FOREIGN KEY (ruas_id) REFERENCES ruas (id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT IGNORE INTO jembatan_tahunan
  (tahun, no, nama, ruas_id, kecamatan, panjang_m, lebar_m, bentang, tipe, kondisi, tipe_struktur, sta, maps_url, lat, lng)
SELECT 2026, no, nama, ruas_id, kecamatan, panjang_m, lebar_m, bentang, tipe, kondisi, tipe_struktur, sta, maps_url, lat, lng
FROM jembatan;
