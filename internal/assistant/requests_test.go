package assistant

import "testing"

func TestRequestsCancelLatest(t *testing.T) {
	var requests Requests
	first, finishFirst := requests.Begin(t.Context())
	second, finishSecond := requests.Begin(t.Context())
	defer finishSecond()
	if first.Err() == nil || second.Err() != nil {
		t.Fatal("a new request must cancel only the preceding operation")
	}
	// A late completion from the first operation must not clear the second cancel function.
	finishFirst()
	requests.Cancel()
	if second.Err() == nil {
		t.Fatal("latest operation was not canceled")
	}
}
