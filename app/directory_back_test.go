package main

import (
	"testing"
	"time"

	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/nsgotest"
)

func TestDirectoryBackProtection(t *testing.T) {
	env := core.Environment{OS: core.OSAndroid, Idiom: core.IdiomPhone, Locale: "en"}
	a := nsgotest.Start(t, App, nsgotest.Size(360, 780), nsgotest.Environment(env))
	wait := func(key string) { t.Helper(); a.WaitFor("id:"+key, 3*time.Second) }
	press := func(key string) { t.Helper(); wait(key); a.Press("id:" + key) }
	wait("manage-projects")
	a.Resize(360, 780)
	press("manage-projects")
	wait("directory-name")
	a.Type("id:directory-name", "Portal")
	press("directory-save")
	press("modules-Portal")
	wait("back-projects")
	a.Type("id:directory-name", "Checkout")
	a.Back()
	wait("directory-discard")
	press("directory-stay")
	press("directory-save")
	wait("rename-Checkout")
	press("rename-Checkout")
	a.Type("id:directory-name", " changed")
	press("back-projects")
	press("directory-discard")
	press("modules-Portal")
	wait("rename-Checkout")
	a.Back()
	wait("modules-Portal")
	a.Back()
	a.WaitUntil(time.Second, func() bool { return !a.Exists("id:directory-dialog") })
}
