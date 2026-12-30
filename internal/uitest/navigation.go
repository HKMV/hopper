package uitest

import (
	"fmt"
	"time"

	"github.com/nsgo-dev/nsgo/nsgotest"
)

// The center command opens a short form on narrow screens. Tests of advanced
// editing explicitly follow the same transition as the user.
func ExpandNew(a *nsgotest.App) {
	a.WaitFor("id:text", 3*time.Second)
	if a.Exists("id:editor-expand") {
		a.Advance(350 * time.Millisecond)
		a.Press("id:editor-expand")
		a.WaitUntil(3*time.Second, func() bool { return !a.Exists("id:editor-expand") && a.Exists("id:open-studio") })
	}
}

func SelectSection(a *nsgotest.App, index int) {
	a.Press(fmt.Sprintf("id:nav-%d", index))
}
