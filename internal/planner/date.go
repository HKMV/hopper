package planner

import "time"

// Date formats an optional calendar date for storage or display.
func Date(t time.Time) string {
	if t.IsZero() {
		return ""
	}
	return t.Format(time.DateOnly)
}

// ParseDate returns the zero time for a missing or invalid calendar date.
func ParseDate(s string) time.Time {
	d, _ := time.Parse(time.DateOnly, s)
	return d
}
