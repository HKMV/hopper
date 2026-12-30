package main

import (
	"testing"
	"time"

	"github.com/nsgo-dev/nsgo/core"
	"github.com/nsgo-dev/nsgo/nsgotest"
)

func TestEditorSaveWithSearch(t *testing.T) {
	env := core.Environment{OS: core.OSAndroid, Idiom: core.IdiomPhone, Locale: "en", Dark: true}
	a := nsgotest.Start(t, App, nsgotest.Size(320, 720), nsgotest.Environment(env))
	wait := func(id string) { t.Helper(); a.WaitFor("id:"+id, 3*time.Second) }
	press := func(id string) { t.Helper(); wait(id); a.Press("id:" + id); a.Settle() }
	newRequest := func(text string) {
		t.Helper()
		press("new")
		wait("text")
		a.Type("id:text", text)
	}
	wait("new")
	a.Resize(320, 720)
	newRequest("Orders")
	press("save")
	wait("item-1")
	a.Type("id:pool-search", "Orders")
	newRequest("Invoices")
	press("save")
	a.WaitFor("text:Saved request #2", 2*time.Second)
	wait("clear-search")
	wait("item-1")
	if a.Exists("id:item-2") {
		t.Fatal("new request was shown despite the active search")
	}
	press("item-1")
	wait("text")
	a.Clear("id:text")
	a.Type("id:text", "Returns")
	press("save")
	a.WaitFor("text:Saved request #1", 2*time.Second)
	wait("clear-search")
	if a.Exists("id:item-1") || a.Exists("id:item-2") {
		t.Fatal("editing reset the active search")
	}
	newRequest("Pending draft")
	a.Back()
	press("draft-keep")
	a.WaitFor("text:Draft saved on this device", 2*time.Second)
	wait("clear-search")
	press("clear-search")
	wait("item-1")
	wait("item-2")
	press("draft-resume-0")
	wait("editor-draft-state")
	a.WaitFor("text:Local draft loaded", 2*time.Second)
	a.Type("id:text", " edited")
	a.WaitFor("text:Unsaved edits", 2*time.Second)
}
