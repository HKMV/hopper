CREATE TABLE settings(id INTEGER PRIMARY KEY CHECK(id=1),revision INTEGER NOT NULL,theme TEXT,language TEXT,mode TEXT,no_shortcut INTEGER,logo TEXT NOT NULL DEFAULT '');
CREATE TABLE tasks(id INTEGER PRIMARY KEY,position INTEGER NOT NULL,body TEXT,project TEXT,module TEXT,owner TEXT,source TEXT,days REAL,created TEXT,plan TEXT,done TEXT);
CREATE TABLE directory(kind TEXT,project TEXT,name TEXT,position INTEGER NOT NULL,PRIMARY KEY(kind,project,name)) WITHOUT ROWID;
PRAGMA user_version=2;
ALTER TABLE settings ADD COLUMN assistant TEXT NOT NULL DEFAULT '{}';
ALTER TABLE tasks ADD COLUMN headline TEXT NOT NULL DEFAULT '';
ALTER TABLE tasks ADD COLUMN design TEXT NOT NULL DEFAULT '';
PRAGMA user_version=3;
