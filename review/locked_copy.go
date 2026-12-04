package review

import (
	"encoding/json"
	"slices"
	"strings"
)

// Locked copy obligations are declared only by the approved Intent: a top-level
// kogen-locked-copy fenced block (opening line three backticks followed by the exact info
// string, closing line three backticks alone) whose JSON array names, per obligation, its
// requirement identifier and the approved surface, copy, role and name. An approval must
// carry, for every declared obligation, a retained requirements row of its identity (the
// ordinary requirement identity rule) that still qualifies under the ordinary evidence rules
// and records the rendered facts — the observed surface, visible copy, accessible role and
// accessible name — together, compared as exact strings. Ordinary rows and Intents without
// declarations are judged as before; locks are never inferred from prose, candidate files,
// passing checks or prior submissions.

// lockedCopy is one explicit locked copy declaration of the approved Intent.
type lockedCopy struct {
	Requirement string `json:"requirement"`
	Surface     string `json:"surface"`
	Copy        string `json:"copy"`
	Role        string `json:"role"`
	Name        string `json:"name"`
}

const lockedCopyFence = "```kogen-locked-copy"

// lockedCopyDeclarations are the obligations the approved Intent text declares, in declaration
// order. A block that is not a JSON array of objects with string fields, or an entry whose
// requirement identifier is blank, declares nothing.
func lockedCopyDeclarations(text string) []lockedCopy {
	var out []lockedCopy
	lines := strings.Split(strings.ReplaceAll(text, "\r\n", "\n"), "\n")
	fence := ""
	for i := 0; i < len(lines); i++ {
		line := lines[i]
		if fence != "" {
			trim := strings.TrimSpace(line)
			if strings.HasPrefix(trim, fence) && strings.Trim(trim, fence[:1]) == "" {
				fence = ""
			}
			continue
		}
		if line != lockedCopyFence {
			trim := strings.TrimSpace(line)
			if strings.HasPrefix(trim, "```") || strings.HasPrefix(trim, "~~~") {
				run := len(trim) - len(strings.TrimLeft(trim, trim[:1]))
				fence = trim[:run]
			}
			continue
		}
		end := i + 1
		for end < len(lines) && lines[end] != "```" {
			end++
		}
		// A block without its closing fence is not the declared format and declares nothing.
		if end < len(lines) {
			var declared []map[string]any
			if err := json.Unmarshal([]byte(strings.Join(lines[i+1:end], "\n")), &declared); err == nil {
				var block []lockedCopy
				valid := true
				for _, row := range declared {
					req, r := row["requirement"].(string)
					surface, s := row["surface"].(string)
					copy, c := row["copy"].(string)
					role, ro := row["role"].(string)
					name, n := row["name"].(string)
					if !r || !s || !c || !ro || !n || strings.TrimSpace(req) == "" {
						valid = false
						break
					}
					block = append(block, lockedCopy{req, surface, copy, role, name})
				}
				if valid {
					out = append(out, block...)
				}
			}
		}
		i = end
	}
	return out
}

// lockedCopyProblems are the problems of an approval's retained requirements against every
// locked copy declaration of the approved Intent text: a missing requirements row, or a row
// whose rendered observation is incomplete or does not match the declaration exactly. Other
// verdicts and Intents without declarations have none.
func lockedCopyProblems(verdict, text string, groups []Requirement) []string {
	if verdict != "approve" {
		return nil
	}
	var problems []string
	for _, d := range lockedCopyDeclarations(text) {
		id := identity(d.Requirement)
		at := slices.IndexFunc(groups, func(q Requirement) bool { return identity(q.Requirement) == id })
		if at < 0 {
			problems = append(problems, `requirement "`+d.Requirement+`" is a locked copy obligation of the approved Intent and has no requirements row: add a row for it with eligible evidence, recording in rendered the surface, visible copy, accessible role and accessible name observed at "`+d.Surface+`"`)
			continue
		}
		if !renderedFactsMatch(groups[at].Rendered, d) {
			problems = append(problems, `requirement "`+d.Requirement+`" is a locked copy obligation of the approved Intent: its requirements row must record in rendered the surface, visible copy, accessible role and accessible name observed at "`+d.Surface+`" together, exactly as strings; observe the candidate at that surface and record what the cited evidence shows, not the approved expectations`)
		}
	}
	return problems
}

// renderedFactsMatch reports whether one row's rendered observation records all four declared
// facts as exact strings: no trimming, case folding or normalization, and no fact taken from
// another row.
func renderedFactsMatch(rendered map[string]any, d lockedCopy) bool {
	for field, want := range map[string]string{"surface": d.Surface, "copy": d.Copy, "role": d.Role, "name": d.Name} {
		got, ok := rendered[field].(string)
		if !ok || got != want {
			return false
		}
	}
	return true
}
