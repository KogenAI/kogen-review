Feature: Structured native repair boundary
  This feature regresses Issue f1230081-f0eb-4fbf-a4d8-83c5fcc71cb6.
  Run 71322199 supplied a matching paraphrase twice; the historical literal text is not available.
  These synthetic examples exercise that same verbatim-containment failure without a model.

  Background:
    Given review-structured-repair-boundary: a model-free native verdict validator and a tracked app file

  Scenario: Accept a concrete paraphrased repair boundary
    When review-structured-repair-boundary: the reviewer submits:
      """
      {"verdict":"changes","cannot_repair":"app.txt is protected by the approved baseline; fixing this defect requires editing it.","findings":[{"path":"app.txt","line":1,"severity":"blocking","message":"The incorrect output needs a correction in this file, but the approved protection forbids that edit."}]}
      """
    Then review-structured-repair-boundary: the structured verdict is accepted

  Scenario Outline: Reject absent or empty repair reasons
    When review-structured-repair-boundary: the reviewer submits:
      """
      {"verdict":"changes",<reason>"findings":[{"path":"app.txt","line":1,"severity":"blocking","message":"The incorrect output needs an edit in this protected file."}]}
      """
    Then review-structured-repair-boundary: the structured verdict is rejected
    Examples:
      | reason                     |
      |                            |
      | "cannot_repair":"",         |
      | "cannot_repair":"  ",       |

  Scenario Outline: Reject a missing blocking path or line finding
    When review-structured-repair-boundary: the reviewer submits:
      """
      {"verdict":"changes","cannot_repair":"app.txt is protected", "findings":<findings>}
      """
    Then review-structured-repair-boundary: the structured verdict is rejected
    Examples:
      | findings |
      | [] |
      | [{"path":"app.txt","line":1,"severity":"note","message":"app.txt is protected"}] |
      | [{"line":1,"severity":"blocking","message":"app.txt is protected"}] |
      | [{"path":"app.txt","severity":"blocking","message":"app.txt is protected"}] |
