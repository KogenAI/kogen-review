package review

import "testing"

func TestExpOn(t *testing.T) {
	t.Setenv("KOGEN_EXP", "")
	if expOn("SH-003") {
		t.Fatal("switch on with KOGEN_EXP empty")
	}
	t.Setenv("KOGEN_EXP", "SH-003, RX-001")
	if !expOn("SH-003") || !expOn("RX-001") || expOn("SH-00") {
		t.Fatal("expOn does not match whole ids")
	}
}
