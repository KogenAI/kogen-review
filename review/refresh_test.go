package review

import (
	"context"
	"reflect"
	"testing"
)

func TestRefreshRefusesInvalidArgumentsWithoutChangingSession(t *testing.T) {
	for _, tc := range []struct {
		name string
		args map[string]any
		used bool
		want string
	}{
		{"false", map[string]any{"refresh_verification": false}, false, "refresh_verification refused: it must be the boolean true"},
		{"null", map[string]any{"refresh_verification": nil}, false, "refresh_verification refused: it must be the boolean true"},
		{"string", map[string]any{"refresh_verification": "true"}, false, "refresh_verification refused: it must be the boolean true"},
		{"verdict", map[string]any{"refresh_verification": true, "verdict": "approve"}, false, "refresh_verification refused: it is a request, not a verdict; submit it without verdict, findings or requirements"},
		{"findings", map[string]any{"refresh_verification": true, "findings": []any{}}, false, "refresh_verification refused: it is a request, not a verdict; submit it without verdict, findings or requirements"},
		{"requirements", map[string]any{"refresh_verification": true, "requirements": []any{}}, false, "refresh_verification refused: it is a request, not a verdict; submit it without verdict, findings or requirements"},
		{"used", map[string]any{"refresh_verification": true}, true, "refresh_verification refused: this review already used its one fresh verification"},
	} {
		t.Run(tc.name, func(t *testing.T) {
			r := &run{sess: Session{Refreshed: tc.used, Seen: "seen", GreenTree: "green"}}
			before := r.sess
			text, problems, err := r.refreshVerification(context.Background(), tc.args)
			if err != nil || text != "" || !reflect.DeepEqual(problems, []string{tc.want}) || !reflect.DeepEqual(before, r.sess) {
				t.Fatalf("text=%q problems=%v err=%v session=%+v", text, problems, err, r.sess)
			}
		})
	}
}
