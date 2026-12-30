package reports

import (
	"encoding/json"
	"math"

	"github.com/HKMV/hopper/internal/planner"
)

type Changes struct {
	Known, CanMerge         bool
	Added, Removed, Updated int
	Days, Merged            string
}

// Diff on stable task IDs, independently of the localized prose and grouping.
func Compare(previous, current string) Changes {
	var old, now []row
	var out Changes
	if json.Unmarshal([]byte(previous), &old) == nil && old != nil && json.Unmarshal([]byte(current), &now) == nil && now != nil {
		out.Known = true
		base := make(map[int]row, len(old))
		var delta float64
		for _, row := range old {
			base[row.ID] = row
			delta -= row.Days
		}
		for _, row := range now {
			delta += row.Days
			if before, found := base[row.ID]; !found {
				out.Added++
			} else if before != row {
				out.Updated++
			}
			delete(base, row.ID)
		}
		out.Removed = len(base)
		delta = math.Round(delta*1e8) / 1e8
		if delta > 0 {
			out.Days = "+"
		}
		if delta == 0 {
			out.Days = "0"
		} else {
			out.Days += planner.Days(delta)
		}
	}
	return out
}
