package workspace

import (
	"fmt"
	"syscall/js"
	"time"
)

func saveReportFile(_, name, mime string, data []byte) (_ string, err error) {
	defer func() {
		if failure := recover(); failure != nil {
			err = fmt.Errorf("browser download: %v", failure)
		}
	}()
	global := js.Global()
	bytes := global.Get("Uint8Array").New(len(data))
	js.CopyBytesToJS(bytes, data)
	blob := global.Get("Blob").New([]any{bytes}, map[string]any{"type": mime})
	urls := global.Get("URL")
	object := urls.Call("createObjectURL", blob)
	time.AfterFunc(time.Minute, func() { urls.Call("revokeObjectURL", object) })
	doc := global.Get("document")
	link := doc.Call("createElement", "a")
	link.Set("href", object)
	link.Set("download", name)
	doc.Get("body").Call("appendChild", link)
	defer link.Call("remove")
	link.Call("click")
	return "", nil
}
