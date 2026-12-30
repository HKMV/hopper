package backup

import (
	"context"
	"crypto/rand"
	"time"

	"github.com/HKMV/hopper/internal/workspace/store"
)

type Backups struct {
	db      *store.Session
	local   Local
	restore *restorePlan // guarded by the session writer
}

func New(db *store.Session, local Local) *Backups { return &Backups{db: db, local: local} }

type backupTarget Target
type backupResult Result

type restorePlan struct {
	token    string
	revision int64
	data     store.Records
}

func failure(key string) backupResult { return backupResult{Error: key} }

func (w *Backups) BackupList(ctx context.Context, target backupTarget) backupResult {
	return backupResult(w.local.List(ctx, Target(target)))
}

func (w *Backups) BackupCreate(ctx context.Context, target backupTarget) backupResult {
	if w.db.Failed() {
		return failure("storage.error")
	}
	return backupResult(w.local.Create(ctx, Target(target), w.db.Current()))
}

func (w *Backups) BackupRemove(_ context.Context, name string) string {
	return w.local.Remove(name)
}

// Freeze the exact validated bytes during review. The confirmation never
// downloads a mutable remote file a second time or overwrites intervening edits.
func (w *Backups) BackupPreview(ctx context.Context, target backupTarget, name string) backupResult {
	doc, key := w.local.Read(ctx, Target(target), name)
	if key != "" {
		return failure(key)
	}
	w.db.Writer.Lock()
	defer w.db.Writer.Unlock()
	if w.db.Failed() {
		return failure("storage.error")
	}
	data := *doc.Records
	token := rand.Text()
	w.restore = &restorePlan{token, w.db.Snapshot().Revision, data}
	result := backupResult(Compare(w.db.Current(), data))
	result.Name, result.Token, result.Created = name, token, doc.Created.Local().Format(time.DateTime)
	return result
}

func (w *Backups) CancelRestore(_ context.Context, token string) {
	w.db.Writer.Lock()
	defer w.db.Writer.Unlock()
	if w.restore != nil && w.restore.token == token {
		w.restore = nil
	}
}

func (w *Backups) BackupRestore(_ context.Context, token string) backupResult {
	w.db.Writer.Lock()
	defer w.db.Writer.Unlock()
	plan := w.restore
	if plan == nil || token != plan.token {
		return failure("backup.changed")
	}
	w.restore = nil
	if w.db.Failed() || plan.revision != w.db.Snapshot().Revision {
		return failure("backup.changed")
	}
	safety, key := w.local.SafetyCopy(w.db.Current())
	if key != "" {
		return failure(key)
	}
	if w.db.Replace(plan.data) != nil {
		return failure("storage.writeError")
	}
	return backupResult{Name: safety}
}

func (w *Backups) SetBackupSchedule(_ context.Context, hours, keep int) backupResult {
	w.db.Writer.Lock()
	defer w.db.Writer.Unlock()
	return backupResult(w.local.SetSchedule(hours, keep))
}

func (w *Backups) RunBackupSchedule(_ context.Context) backupResult {
	return w.runBackupSchedule(time.Now())
}

func (w *Backups) runBackupSchedule(now time.Time) backupResult {
	w.db.Writer.Lock()
	defer w.db.Writer.Unlock()
	if w.db.Failed() {
		return failure("storage.error")
	}
	return backupResult(w.local.RunSchedule(now, w.db.Current()))
}
