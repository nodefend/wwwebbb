CREATE TABLE IF NOT EXISTS note_password_attempts (
    note_id INT UNSIGNED NOT NULL,
    user_id INT UNSIGNED NOT NULL,
    failed_attempts TINYINT UNSIGNED NOT NULL,
    expires_at DATETIME NOT NULL,
    PRIMARY KEY (note_id,user_id),
    FOREIGN KEY (note_id) REFERENCES notes(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;
