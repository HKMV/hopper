package workspace

import (
	"context"
	"encoding/base64"
	"errors"
	"fmt"
	"syscall/js"

	"github.com/ncruces/go-sqlite3/driver"
	"github.com/ncruces/go-sqlite3/ext/serdes"
	"github.com/nsgo-dev/nsgo/core"
)

const imageKey = "hopper.sqlite3"

// Earlier Web builds used nsgo's localStorage backend. Only consult the current app's namespace.
func localValue(key string) (value string, found bool, err error) {
	defer func() {
		if v := recover(); v != nil {
			err = fmt.Errorf("localStorage: %v", v)
		}
	}()
	id := core.App().ID
	if id == "" {
		id = "default"
	}
	storage := js.Global().Get("Reflect").Call("get", js.Global(), "localStorage")
	v := storage.Call("getItem", "nsgo:"+id+":"+key)
	if v.IsNull() {
		return "", false, nil
	}
	return v.String(), true, nil
}

func (d *database) image(restore bool, data []byte) ([]byte, error) {
	c, err := d.Conn(context.Background())
	if err != nil {
		return nil, err
	}
	defer c.Close()
	err = c.Raw(func(raw any) error {
		db := raw.(driver.Conn).Raw()
		if restore {
			return serdes.Deserialize(db, "main", data)
		}
		var err error
		data, err = serdes.Serialize(db, "main")
		return err
	})
	return data, err
}

func openDatabase(cx *core.Scope) (*database, error) {
	storage := cx.Storage()
	if err := storage.Err(); err != nil {
		return nil, err
	}
	d, err := connect(":memory:")
	if err != nil {
		return nil, err
	}
	defer func() {
		if err != nil {
			d.Close()
		}
	}()
	encoded, found := storage.GetItem(imageKey)
	if found {
		var image []byte
		image, err = base64.StdEncoding.DecodeString(encoded)
		if err != nil {
			return nil, err
		}
		if len(image) < 100 || string(image[:16]) != "SQLite format 3\x00" {
			err = errors.New("invalid database image")
			return nil, err
		}
		if _, err = d.image(true, image); err != nil {
			return nil, err
		}
	}
	d.flush = func() error {
		image, err := d.image(false, nil)
		if err != nil {
			return err
		}
		return storage.SetItem(imageKey, base64.StdEncoding.EncodeToString(image))
	}
	err = d.initialize(func(key string) (string, bool, error) {
		if found {
			return "", false, errors.New("database image has no schema")
		}
		if v, ok := storage.GetItem(key); ok {
			return v, true, nil
		}
		return localValue(key)
	})
	if err != nil {
		return nil, err
	}
	return d, nil
}
