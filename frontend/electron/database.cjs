const Database = require('better-sqlite3')
const fs = require('node:fs')
const path = require('node:path')

function openDatabase(databasePath) {
  fs.mkdirSync(path.dirname(databasePath), { recursive: true })

  const db = new Database(databasePath)

  db.pragma('foreign_keys = ON')
  db.pragma('journal_mode = WAL')
  db.pragma('busy_timeout = 5000')

  const version = db.pragma('user_version', { simple: true })

  if (version > 1) {
    db.close()
    throw new Error(`Database version ${version} is newer than supported version 1`)
  }

  if (version === 0) {
    const migrate = db.transaction(() => {
      db.exec(`
        CREATE TABLE users (
          local_id TEXT PRIMARY KEY,
          server_id INTEGER UNIQUE,
          email TEXT NOT NULL,
          display_name TEXT,
          profile_json TEXT,
          last_authenticated_at TEXT,
          last_synced_at TEXT,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE courses (
          local_id TEXT PRIMARY KEY,
          server_id INTEGER UNIQUE,
          owner_user_id TEXT NOT NULL,
          title TEXT NOT NULL,
          description TEXT DEFAULT '',
          platform TEXT NOT NULL DEFAULT 'Others',
          course_url TEXT DEFAULT '',
          progress INTEGER NOT NULL DEFAULT 0
            CHECK (progress BETWEEN 0 AND 100),
          status TEXT NOT NULL DEFAULT 'not_started'
            CHECK (status IN ('not_started', 'in_progress', 'completed')),
          completed_at TEXT,
          remote_created_at TEXT,
          is_deleted INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now')),
          FOREIGN KEY (owner_user_id) REFERENCES users(local_id)
            ON DELETE CASCADE
        );

        CREATE TABLE lessons (
          local_id TEXT PRIMARY KEY,
          server_id INTEGER UNIQUE,
          owner_user_id TEXT NOT NULL,
          course_local_id TEXT NOT NULL,
          title TEXT NOT NULL,
          video_id TEXT DEFAULT '',
          duration_seconds INTEGER NOT NULL DEFAULT 0
            CHECK (duration_seconds >= 0),
          order_index INTEGER NOT NULL DEFAULT 0,
          is_completed INTEGER NOT NULL DEFAULT 0,
          remote_created_at TEXT,
          is_deleted INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now')),
          FOREIGN KEY (owner_user_id) REFERENCES users(local_id)
            ON DELETE CASCADE,
          FOREIGN KEY (course_local_id) REFERENCES courses(local_id)
            ON DELETE CASCADE
        );

        CREATE TABLE goals (
          local_id TEXT PRIMARY KEY,
          server_id INTEGER UNIQUE,
          owner_user_id TEXT NOT NULL,
          title TEXT NOT NULL,
          description TEXT DEFAULT '',
          goal_type TEXT NOT NULL
            CHECK (goal_type IN ('course_target', 'daily_learning')),
          target_value REAL NOT NULL DEFAULT 0,
          current_value REAL NOT NULL DEFAULT 0,
          start_date TEXT,
          end_date TEXT,
          is_completed INTEGER NOT NULL DEFAULT 0,
          remote_created_at TEXT,
          is_deleted INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now')),
          FOREIGN KEY (owner_user_id) REFERENCES users(local_id)
            ON DELETE CASCADE
        );

        CREATE TABLE learning_sessions (
          local_id TEXT PRIMARY KEY,
          server_id INTEGER UNIQUE,
          owner_user_id TEXT NOT NULL,
          course_local_id TEXT,
          duration_minutes INTEGER NOT NULL
            CHECK (duration_minutes > 0),
          learning_date TEXT NOT NULL,
          notes TEXT DEFAULT '',
          remote_created_at TEXT,
          is_deleted INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now')),
          FOREIGN KEY (owner_user_id) REFERENCES users(local_id)
            ON DELETE CASCADE,
          FOREIGN KEY (course_local_id) REFERENCES courses(local_id)
            ON DELETE SET NULL
        );

        CREATE TABLE progress_history (
          local_id TEXT PRIMARY KEY,
          server_id INTEGER UNIQUE,
          owner_user_id TEXT NOT NULL,
          course_local_id TEXT NOT NULL,
          progress INTEGER NOT NULL
            CHECK (progress BETWEEN 0 AND 100),
          recorded_at TEXT NOT NULL,
          FOREIGN KEY (owner_user_id) REFERENCES users(local_id)
            ON DELETE CASCADE,
          FOREIGN KEY (course_local_id) REFERENCES courses(local_id)
            ON DELETE CASCADE
        );

        CREATE TABLE sync_queue (
          operation_id TEXT PRIMARY KEY,
          owner_user_id TEXT NOT NULL,
          entity_type TEXT NOT NULL,
          entity_local_id TEXT NOT NULL,
          operation TEXT NOT NULL
            CHECK (operation IN ('create', 'update', 'delete')),
          payload_json TEXT NOT NULL DEFAULT '{}',
          status TEXT NOT NULL DEFAULT 'pending'
            CHECK (status IN ('pending', 'processing', 'failed')),
          attempts INTEGER NOT NULL DEFAULT 0,
          last_error TEXT,
          created_at TEXT NOT NULL DEFAULT (datetime('now')),
          updated_at TEXT NOT NULL DEFAULT (datetime('now')),
          FOREIGN KEY (owner_user_id) REFERENCES users(local_id)
            ON DELETE CASCADE
        );

        CREATE INDEX idx_courses_owner
          ON courses(owner_user_id, is_deleted);

        CREATE INDEX idx_lessons_course
          ON lessons(course_local_id, is_deleted);

        CREATE INDEX idx_goals_owner
          ON goals(owner_user_id, is_deleted);

        CREATE INDEX idx_sessions_owner
          ON learning_sessions(owner_user_id, learning_date);

        CREATE INDEX idx_progress_course
          ON progress_history(course_local_id, recorded_at);

        CREATE INDEX idx_sync_pending
          ON sync_queue(owner_user_id, status, created_at);
      `)

      db.pragma('user_version = 1')
    })

    migrate()
  }

  return db
}

module.exports = { openDatabase }
