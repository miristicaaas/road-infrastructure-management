CREATE TABLE IF NOT EXISTS audit_log (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    user_id INT UNSIGNED NULL,
    username VARCHAR(100) NOT NULL,
    aksi VARCHAR(20) NOT NULL,
    entitas VARCHAR(20) NOT NULL,
    kunci VARCHAR(60) NOT NULL,
    sebelum JSON NULL,
    sesudah JSON NULL,
    ip VARCHAR(45) NOT NULL,
    dibuat_pada DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    INDEX idx_audit_log_entitas_kunci (entitas, kunci),
    INDEX idx_audit_log_dibuat_pada (dibuat_pada)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
