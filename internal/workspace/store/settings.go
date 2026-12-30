package store

type Preferences struct {
	Theme, Language, Mode, Logo string
	NoShortcut                  bool
}

// The key is excluded from both the workspace database and the TSX read model.
type ModelPreferences struct {
	Enabled         bool
	Endpoint, Model string
	Models          []string
	Secret          string `json:"-"`
	CredentialError bool   `json:"-"`
}
