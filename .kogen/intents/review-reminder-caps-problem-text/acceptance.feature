Feature: The no-tool reminder caps the problems it names
  This feature builds the reminder text that the review loop appends after a turn without a tool
  call, for a list of problems, and judges the text. The reminder names the first ten problems,
  each cut at 300 runes on a rune boundary, and a note stating the total count only when more than
  ten problems were given.

  Scenario: A reminder for twelve short problems names only the first ten and states the total
    Given review-reminder-caps-problem-text: the problems are 12 problems named P01, P02 and so on
    When review-reminder-caps-problem-text: the reminder text is built for those problems
    Then review-reminder-caps-problem-text: the reminder names the problems "P01,P02,P03,P04,P05,P06,P07,P08,P09,P10" in order and not "P11,P12"
    Then review-reminder-caps-problem-text: the reminder states a total of 12 problems after problem "P10"

  Scenario: A single problem of 1000 runes is cut in the reminder
    Given review-reminder-caps-problem-text: the problems are 1 problems of 1000 runes each, the first 300 runes being "Z" and the rest "Y"
    When review-reminder-caps-problem-text: the reminder text is built for those problems
    Then review-reminder-caps-problem-text: the reminder is exactly 1 problem of 300 times "Z" joined by semicolons

  Scenario: A multi-byte problem is cut on a rune boundary
    Given review-reminder-caps-problem-text: the problems are 1 problems of 400 runes each, the first 300 runes being "é" and the rest "ü"
    When review-reminder-caps-problem-text: the reminder text is built for those problems
    Then review-reminder-caps-problem-text: the reminder is exactly 1 problem of 300 times "é" joined by semicolons
    And review-reminder-caps-problem-text: the reminder is valid UTF-8

  Scenario: A reminder with ten problems of 300 runes each has no total-count note
    Given review-reminder-caps-problem-text: the problems are 10 problems of 300 runes each, the first 300 runes being "Z" and the rest "Y"
    When review-reminder-caps-problem-text: the reminder text is built for those problems
    Then review-reminder-caps-problem-text: the reminder is exactly 10 problems of 300 times "Z" joined by semicolons
