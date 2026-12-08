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
		kept := cappedProblems(problems)
		list := strings.Join(kept, "; ")
		if len(problems) > len(kept) {
			list += fmt.Sprintf("; %d problems total", len(problems))
		}
		text = "Not a valid verdict: " + list + ". "
	}
	if len(unread) == 0 {
		return text + "Call submit_review."
	}
	return text + fmt.Sprintf("%d pinned part(s) unread; call read_file on %s before a verdict. Use separate read_file calls in one response when the group fits.",
		len(unread), strings.Join(unread[:min(maxReminderParts, len(unread))], ", "))
}

// submitExample is a minimal valid submit_review call for the intended verdict, shown when a
// submission is missing or mis-typing verdict or findings: an approve may carry an empty findings
// list, a changes one blocking finding with path, line, severity and message.
func submitExample(verdict string) string {
	if verdict == "changes" {
		return `{"verdict":"changes","cannot_repair":"why scoped repair cannot proceed","findings":[{"path":"app.txt","line":1,"severity":"blocking","message":"the concrete defect"}]}`
	}
	return `{"verdict":"approve","findings":[]}`
}

const stalledReadNotice = "Required source delivery is stalled. "

// unreadNotice prefixes the non-forcing current unread inventory sent on every post-target
// request while required parts of this tree remain unread, so the reviewer follows the parts
// still missing rather than a stale list from an earlier refused submission.
const unreadNotice = "Required source remains unread. "

func isReadNotice(text string) bool {
	return strings.HasPrefix(text, reviewBudgetNotice) || strings.HasPrefix(text, stalledReadNotice) || strings.HasPrefix(text, unreadNotice)
}
