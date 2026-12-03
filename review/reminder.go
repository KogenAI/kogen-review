package review

import (
	"fmt"
	"strings"
)

// maxReminderParts is the most unread parts a reminder names.
const maxReminderParts = 8

// reminderTool is the tool a reminder request forces: read_file while pinned parts are unread
// (a verdict is then guaranteed invalid), submit_review otherwise.
func reminderTool(unread []string) string {
	if len(unread) > 0 {
		return "read_file"
	}
	return SubmitReviewTool
}

// reminderText is the reminder sent after a turn without a valid verdict: the problems, then
// the next unread parts to read or the call to submit_review.
func reminderText(problems, unread []string) string {
	text := ""
	if len(problems) > 0 {
		text = "Not a valid verdict: " + strings.Join(problems, "; ") + ". "
	}
	if len(unread) == 0 {
		return text + "Call submit_review."
	}
	return text + fmt.Sprintf("%d pinned part(s) unread; call read_file on %s before a verdict. Use separate read_file calls in one response when the group fits.",
		len(unread), strings.Join(unread[:min(maxReminderParts, len(unread))], ", "))
}

const stalledReadNotice = "Required source delivery is stalled. "

// unreadNotice prefixes the non-forcing current unread inventory sent on every post-target
// request while required parts of this tree remain unread, so the reviewer follows the parts
// still missing rather than a stale list from an earlier refused submission.
const unreadNotice = "Required source remains unread. "

func isReadNotice(text string) bool {
	return strings.HasPrefix(text, reviewBudgetNotice) || strings.HasPrefix(text, stalledReadNotice) || strings.HasPrefix(text, unreadNotice)
}
