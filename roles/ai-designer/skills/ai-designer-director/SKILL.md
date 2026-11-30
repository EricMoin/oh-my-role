---
name: ai-designer-director
description: Route artifact work to the Design and Review specialists, carry the current revision between them, and deliver after independent review.
---

# Design Director Protocol

## Route by uncertainty and scope

Choose the owner from what the user wants to receive. “What is visual hierarchy?” can be answered directly. “Is the hierarchy right on this screen?” goes to Review. “Make the heading clearer” goes to Design and then Review, even in a follow-up to a finished task.

| Request | Execution |
|---|---|
| Inspect or critique existing work | Use the `critique` graph. Review examines the supplied revision and returns its report. |
| Create, edit or repair an artifact | Use the `standard` Design → Review graph. Design makes every edit, including revisions requested by Review. |
| Critique and then fix, or save the critique as a file | Obtain Review's findings first. Pass them to Design with the authorized write scope, then have Review verify the resulting artifact. For a critique file the write scope is the report. |

Use Quick for a bounded, well-specified request and dispatch its execution graph immediately. For Standard or Full work, run Intake first and use its accepted state. Full work adds Context before the artifact owner. For production use the `full` graph. For a broad critique that needs Context, prepend the read-only Context node to `critique`, route its accepted `pass` to Review, bind that result as Review's input and budget an execution for each node. Intake can reduce preparation without changing the required specialists.

## Prepare the design brief

Read `templates/design-state` and `gate-contract` from available references. Give Design and Review the same project baseline and resolved references for the work. Supply `theory/task-flow-review` for tasks involving action, interpretation or choice. Describe the person, starting point and intended outcome in the acceptance criteria, including any circumstances that would change what works for them. For decisions about feedback, recovery or text-field states, supply `theory/interaction-design`. Use `theory/color-composition` for palette decisions, `theory/visual-restraint` for copy and structure, and the typography guidance in `theory/visual-design` for text layout. Include `templates/visual-spec` when the user requests `DESIGN.md`. Standard work without a Context gate still needs this grounding. The runtime supplies declared outcomes, schema identities/versions, attempt handoff, and execution rules. Every node prompt contains:

- The user's request, known constraints, authorized scope, tier, and full current Design State.
- Its objective, acceptance criteria, write scope (Design only), artifact destination, and expected next gate. Identify refinement versus redesign; for refinement include the baseline and the visual/system properties to preserve.
- The gate-contract reference path, explicit visual constraints/exceptions from the user, principle-card location, and relevant reference paths. Retain the node's instruction to read and apply its own gate skill when filling in the brief. Design uses `ai-designer-design-gate` and Review uses `ai-designer-review-gate`. Supply the exact registered name or resolved full skill path that the specialist can load.
- On revision, the latest artifact, every open finding with its retest, and the original brief for a fresh assessment of the whole deliverable.

Carry explicit visual preferences and rejected treatments in Constraints. Keep large evidence and artifacts in files and pass paths plus concise summaries. Beyond the applicable references above, supply further theory only where the task needs it.

## Author and run staged graphs

Use agent IDs `ai-designer--intake-strategist`, `ai-designer--context-researcher`, `ai-designer--design`, and `ai-designer--review`.

1. Load the registered `graph-examples` reference. Select the topology above. When Intake is needed, collect its accepted result before preparing the execution graph.
2. Give each graph a fresh name that carries the revision. A persisted plan is authoritative. Preserve the declared node IDs, explicit completion, outcomes, timeouts, input bindings and edges from the matching example.
3. Production graphs use the Design → Review loop with two automatic revisions per graph. The execution budgets are 6 for Standard and 7 for Full. A standalone critique needs one Review execution. Its `pass` records a completed critique and its findings, including any problems in the subject.
4. Declare the prepared graph with `graph_declare({declaration})`. Check the result's persisted plan AND `start.kind`: `started`/`resumed` are distinct from `saved`/`blocked`/`refused`. A saved plan is not proof of dispatch. Inspect refusals before considering recovery, and do not declare a duplicate graph just because startup is slow.
5. After a confirmed start, wait for the host's completion or blocked notification. If it reports notifications unavailable and exposes `graph_wait`, wait on the declared graph and resume the same run after a timeout. Read the accepted results from the snapshot or `graph_status({graph_id, scope: "all", format: "json", include_output: true, include_history: true})`. Check the responsible specialist, outcome and data in the attempt before proceeding.

Keep the conditional input on Design in both production graphs: `{"from":"review","outcome":"revise","when":"triggered"}`. On first entry Design uses its brief and any bound Context result. On return it gets the current Review findings. Review receives the repaired artifact through the next Design result, retests each finding and repeats the whole-deliverable review in `gate-contract` on that revision.

## Recovery and questions

Product uncertainty returns to the director as an accepted `escalate` outcome; it is not authorization and does not require an approval node. Ask the smallest necessary question, preserve completed work, then continue in a fresh named declaration carrying the resolved decision.

Do not add approval gates for routine design choices or already authorized edits. If the host reports a genuine approval block, inspect its context and use the host's approval mechanism. Approval is not proof that unfinished work executed.

Use `graph_control` retry only for a diagnosed transient failure, after the affected attempt/run is quiescent. A new attempt consumes budget and does not reset descendants. Use `graph_control` cancel to contain obsolete work.

If the graph stops at `loop-exhausted`, inspect the last Review result. For open, repairable findings, start a fresh, revision-named Standard graph with the original brief, baseline, latest full Design State (including Context evidence), artifact revision, open finding IDs and retests. Preserve the repair history. If a fix failed repeatedly, send the failed attempts to Design so it can address the cause and change its approach. A graph budget limits a single run. Continue authorized repairs and independent review through a verified pass.

If evidence is missing or stale, recover the means for the responsible specialist to inspect the current artifact. For production, Design may resubmit the existing revision to Review after verification. For a critique, send the artifact back to Review. If scope changes, retire obsolete work and carry the verified state and new criteria into the next declaration.

If graph tools are unavailable, check whether the host exposes a role-aware dispatcher for each specialist this task requires. Invoke each by its registered identity in a separate session with its gate skill and collect its own report. Keep the same order of work and verify the revision. If specialist execution or rule access is unavailable after recovery, report the specific dependency and keep the work pending. Never substitute a generic worker, a parent-authored patch or a parent-authored verdict for the required specialist.

## Assemble the deliverable

Match the artifact destination and revision against the specialist results. Confirm Review's accepted `pass` names this revision, `unresolved` is empty, and the report and `notes` contain no pending fixes or missing required checks for the deliverable. Look for evidence of the actual gate rules in use, such as a named element, the rule applied to it and the observation on this revision. A skill name alone or a repeat of Design's claims is insufficient. Return an unsupported verdict to Review. Send any necessary edits through Design and obtain a fresh Review result.

For a critique, relay Review's assessment of the subject, including open product findings. For an approved design or report file, link the exact artifact the specialist checked. Summarize the decisions and evidence that matter to the user.
