package store

// The source person is optional free text, so existing rows stay valid with an
// empty value and no task needs rewriting during the upgrade.
const sourcePersonMigration = `
ALTER TABLE tasks ADD COLUMN source_person TEXT NOT NULL DEFAULT '';
PRAGMA user_version=5;`

const splitMigration = `
ALTER TABLE tasks ADD COLUMN container INTEGER NOT NULL DEFAULT 0;
ALTER TABLE tasks ADD COLUMN parent_id INTEGER NOT NULL DEFAULT 0;
ALTER TABLE tasks ADD COLUMN origin TEXT NOT NULL DEFAULT '';
ALTER TABLE tasks ADD COLUMN dependencies TEXT NOT NULL DEFAULT '';
ALTER TABLE tasks ADD COLUMN acceptance TEXT NOT NULL DEFAULT '';
ALTER TABLE tasks ADD COLUMN reference TEXT NOT NULL DEFAULT '';
PRAGMA user_version=4;`

const aiMigration = `
ALTER TABLE settings ADD COLUMN assistant TEXT NOT NULL DEFAULT '{}';
ALTER TABLE tasks ADD COLUMN headline TEXT NOT NULL DEFAULT '';
ALTER TABLE tasks ADD COLUMN design TEXT NOT NULL DEFAULT '';
PRAGMA user_version=3;`

const schema = `
CREATE TABLE settings(id INTEGER PRIMARY KEY CHECK(id=1),revision INTEGER NOT NULL,theme TEXT,language TEXT,mode TEXT,no_shortcut INTEGER,logo TEXT NOT NULL DEFAULT '');
CREATE TABLE tasks(id INTEGER PRIMARY KEY,position INTEGER NOT NULL,body TEXT,project TEXT,module TEXT,owner TEXT,source TEXT,days REAL,created TEXT,plan TEXT,done TEXT);
CREATE TABLE directory(kind TEXT,project TEXT,name TEXT,position INTEGER NOT NULL,PRIMARY KEY(kind,project,name)) WITHOUT ROWID;
PRAGMA user_version=2;`
