package assistant

import (
	"context"
	"sync"
)

// Requests cancels the previous operation when a new model request starts.
type Requests struct {
	mu     sync.Mutex
	cancel context.CancelFunc
	serial uint64
}

func (a *Requests) Begin(parent context.Context) (context.Context, func()) {
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.cancel != nil {
		a.cancel()
	}
	ctx, cancel := context.WithCancel(parent)
	a.cancel = cancel
	a.serial++
	id := a.serial
	return ctx, func() {
		cancel()
		a.mu.Lock()
		defer a.mu.Unlock()
		if id == a.serial {
			a.cancel = nil
		}
	}
}

func (a *Requests) Cancel() {
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.cancel != nil {
		a.cancel()
	}
}
