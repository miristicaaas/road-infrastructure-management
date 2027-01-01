SET @drop_riwayat_check = IF(
  VERSION() LIKE '%MariaDB%',
  'ALTER TABLE riwayat DROP CONSTRAINT chk_riwayat_objek',
  'ALTER TABLE riwayat DROP CHECK chk_riwayat_objek'
);
PREPARE drop_riwayat_check_stmt FROM @drop_riwayat_check;
EXECUTE drop_riwayat_check_stmt;
DEALLOCATE PREPARE drop_riwayat_check_stmt;

ALTER TABLE riwayat
  MODIFY objek ENUM('ruas','jbt','trotoar') NOT NULL,
  ADD COLUMN trotoar_tahun SMALLINT UNSIGNED NULL AFTER jembatan_no,
  ADD COLUMN trotoar_no SMALLINT UNSIGNED NULL AFTER trotoar_tahun,
  ADD INDEX idx_riwayat_trotoar (trotoar_tahun, trotoar_no),
  ADD CONSTRAINT fk_riwayat_trotoar FOREIGN KEY (trotoar_tahun, trotoar_no)
    REFERENCES trotoar (tahun, no) ON DELETE RESTRICT,
  ADD CONSTRAINT chk_riwayat_objek CHECK (
    (objek = 'ruas' AND ruas_id IS NOT NULL AND jembatan_no IS NULL AND trotoar_tahun IS NULL AND trotoar_no IS NULL) OR
    (objek = 'jbt' AND jembatan_no IS NOT NULL AND ruas_id IS NULL AND trotoar_tahun IS NULL AND trotoar_no IS NULL) OR
    (objek = 'trotoar' AND trotoar_tahun IS NOT NULL AND trotoar_no IS NOT NULL AND ruas_id IS NULL AND jembatan_no IS NULL)
  );
