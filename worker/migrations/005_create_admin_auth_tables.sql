
-- Migration number: 0005
-- Create admin users and authentication sessions.

CREATE TABLE admin_users (
    id TEXT PRIMARY KEY,

    email TEXT NOT NULL COLLATE NOCASE UNIQUE,

    -- Stores the complete encoded password hash.
    -- Algorithm and parameters will be selected by the
    -- authentication implementation.
    password_hash TEXT NOT NULL,

    role TEXT NOT NULL DEFAULT 'admin'
        CHECK (role IN ('owner', 'admin')),

    is_active INTEGER NOT NULL DEFAULT 1
        CHECK (is_active IN (0, 1)),

    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    updated_at TEXT NOT NULL DEFAULT (datetime('now')),
    last_login_at TEXT
);

CREATE TABLE admin_sessions (
    id TEXT PRIMARY KEY,

    admin_user_id TEXT NOT NULL,

    -- SHA-256 hash of the random session token.
    -- Never store the raw session token.
    token_hash TEXT NOT NULL UNIQUE,

    expires_at TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now')),
    last_used_at TEXT,
    revoked_at TEXT,

    FOREIGN KEY (admin_user_id)
        REFERENCES admin_users(id)
        ON DELETE CASCADE
);

-- Find all sessions belonging to an administrator.
CREATE INDEX idx_admin_sessions_user
ON admin_sessions(admin_user_id);

-- Find expired sessions for cleanup.
CREATE INDEX idx_admin_sessions_expiry
ON admin_sessions(expires_at);

-- Find active sessions belonging to a user.
CREATE INDEX idx_admin_sessions_active
ON admin_sessions(admin_user_id, expires_at)
WHERE revoked_at IS NULL;
