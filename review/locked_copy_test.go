package review

import "testing"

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
