package review

import (
	"fmt"
	"strings"
	"testing"
	"unicode/utf8"
)

func TestReminderToolForcesReadFileWhilePartUnread(t *testing.T) {
	if got := reminderTool([]string{"p1"}); got != "read_file" {
		t.Fatalf("reminderTool with one unread part = %q, want read_file", got)
	}
}

func TestReminderToolForcesSubmitReviewWhenNothingUnread(t *testing.T) {
	if got := reminderTool(nil); got != SubmitReviewTool {
		t.Fatalf("reminderTool with no unread part = %q, want %q", got, SubmitReviewTool)
	}
}

func TestReminderTextJoinsProblemsAndCallsSubmitReview(t *testing.T) {
	got := reminderText([]string{"first problem", "second problem"}, nil)
	want := "Not a valid verdict: first problem; second problem. Call submit_review."
	if got != want {
		t.Fatalf("reminderText = %q, want %q", got, want)
	}
}

func TestReminderTextStatesCountAndNamesUnreadIDsInOrder(t *testing.T) {
	got := reminderText([]string{"unread parts"}, []string{"p1", "p2"})
	want := "Not a valid verdict: unread parts. 2 pinned part(s) unread; call read_file on p1, p2 before a verdict. Use separate read_file calls in one response when the group fits."
	if got != want {
		t.Fatalf("reminderText = %q, want %q", got, want)
	}
}

func TestReminderTextNamesAtMostEightUnreadIDsButStatesFullCount(t *testing.T) {
	unread := make([]string, 0, 10)
	for i := 1; i <= 10; i++ {
		unread = append(unread, fmt.Sprintf("p%d", i))
	}
	got := reminderText([]string{"unread parts"}, unread)
	want := "Not a valid verdict: unread parts. 10 pinned part(s) unread; call read_file on p1, p2, p3, p4, p5, p6, p7, p8 before a verdict. Use separate read_file calls in one response when the group fits."
	if got != want {
		t.Fatalf("reminderText = %q, want %q", got, want)
	}
	for _, id := range []string{"p9", "p10"} {
		if strings.Contains(got, id) {
			t.Fatalf("reminderText names %s beyond the cap of 8: %q", id, got)
		}
	}
}

func TestReminderTextCapsProblems(t *testing.T) {
	short := make([]string, 12)
	for i := range short {
		short[i] = fmt.Sprintf("P%02d", i+1)
	}
	type testCase struct {
		name     string
		problems []string
		list     string
	}
	tests := []testCase{
		{"twelve short problems", short, strings.Join(short[:10], "; ") + "; 12 problems total"},
		{"one long problem", []string{strings.Repeat("Z", 300) + strings.Repeat("Y", 700)}, strings.Repeat("Z", 300)},
		{"multi-byte problem", []string{strings.Repeat("é", 300) + strings.Repeat("ü", 100)}, strings.Repeat("é", 300)},
		{"nine problems", short[:9], strings.Join(short[:9], "; ")},
		{"eleven problems", short[:11], strings.Join(short[:10], "; ") + "; 11 problems total"},
	}
	ten := make([]string, 10)
	for i := range ten {
		ten[i] = strings.Repeat("Z", 300)
	}
	tests = append(tests, testCase{"ten full problems", ten, strings.Join(ten, "; ")})
	for _, n := range []int{299, 301} {
		tests = append(tests, testCase{
			fmt.Sprintf("%d runes", n), []string{strings.Repeat("Z", n)}, strings.Repeat("Z", min(n, 300)),
		})
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			got := reminderText(tt.problems, nil)
			want := "Not a valid verdict: " + tt.list + ". Call submit_review."
			if got != want {
				t.Fatalf("reminderText = %q, want %q", got, want)
			}
			if !utf8.ValidString(got) {
				t.Fatal("reminderText is not valid UTF-8")
			}
		})
	}
}
