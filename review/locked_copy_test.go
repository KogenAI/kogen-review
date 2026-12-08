package review

import (
	"slices"
	"testing"
)

func TestLockedCopyDeclarationsOnlyTopLevel(t *testing.T) {
	const declaration = "```kogen-locked-copy\n[{\"requirement\":\"R\",\"surface\":\"\",\"copy\":\"\",\"role\":\"\",\"name\":\"\"}]\n```"
	for _, tc := range []struct {
		text string
		want int
	}{
		{declaration, 1},
		{"~~~markdown\n" + declaration + "\n~~~", 0},
		{"````markdown\n" + declaration + "\n````", 0},
		{"ordinary prose", 0},
		{"```kogen-locked-copy\n[{\"requirement\":\"R\"}]\n```", 0},
	} {
		if got := len(lockedCopyDeclarations(tc.text)); got != tc.want {
			t.Errorf("%q: got %d locks, want %d", tc.text, got, tc.want)
		}
	}
}

func TestLockedCopyProblemsNameTheMismatchedFacts(t *testing.T) {
	const declaration = "```kogen-locked-copy\n[{\"requirement\":\"R1\",\"surface\":\"checkout dialog\",\"copy\":\"Pay now\",\"role\":\"button\",\"name\":\"Pay\"}]\n```\n"
	const lead = `requirement "R1" is a locked copy obligation of the approved Intent: its requirements row records rendered facts that do not match the declaration: `
	const tail = `; observe the candidate at that surface and record what the cited evidence shows, not the approved expectations`
	for _, tc := range []struct {
		name     string
		rendered map[string]any
		want     string
	}{
		{"matching", map[string]any{"surface": "checkout dialog", "copy": "Pay now", "role": "button", "name": "Pay"}, ""},
		{"name differs", map[string]any{"surface": "checkout dialog", "copy": "Pay now", "role": "button", "name": "Pay later"}, "name differs from the declaration"},
		{"role missing", map[string]any{"surface": "checkout dialog", "copy": "Pay now", "name": "Pay"}, "role is missing"},
		{"surface and copy differ", map[string]any{"surface": "cart page", "copy": "Buy", "role": "button", "name": "Pay"}, "surface differs from the declaration, copy differs from the declaration"},
		{"copy is a number", map[string]any{"surface": "checkout dialog", "copy": 7.0, "role": "button", "name": "Pay"}, "copy is not a string"},
		{"no rendered observation", nil, "surface is missing, copy is missing, role is missing, name is missing"},
	} {
		got := lockedCopyProblems("approve", declaration, []Requirement{{Requirement: "R1", Rendered: tc.rendered}})
		var want []string
		if tc.want != "" {
			want = []string{lead + tc.want + tail}
		}
		if !slices.Equal(got, want) {
			t.Errorf("%s: got %q, want %q", tc.name, got, want)
		}
	}
}
