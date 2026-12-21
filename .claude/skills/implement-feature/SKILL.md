---
name: implement-feature
description: Implement the next uncommitted task from an approved Trip Expense Tracker feature plan using the developer agent, then verify it and commit only after explicit user approval.
argument-hint: F<N> (e.g. F1)
model: haiku
---

# Implement one feature-plan task

Implement exactly one task per invocation. Never edit the feature spec or plan.

Feature: **$ARGUMENTS**

## Role separation

`/implement-feature` is the orchestrator procedure: select a task, delegate it, verify the result, report, and request approval before committing. The `developer` is a separate agent with its own configuration, tools, model, and limits. Invoke it as a worker for the selected task; do not treat this skill as the Developer agent or inline its implementation work.

## 1. Identify the feature and plan

- Accept a feature ID such as `F1`, `f1`, or `1`. If omitted, list available feature specs and plans and ask which approved feature to implement.
- Locate exactly one matching feature spec and plan under `docs/specs/features/` and `docs/plans/`. Read their headings and status. If the plan is missing, ambiguous, or not Approved, stop and report the issue. Do not create or revise a plan here.
- Read `CLAUDE.md` and every file under `docs/rules/` before implementation. Read the spec as needed to extract the acceptance criteria for the selected task.

## 2. Select the next uncommitted task

- Read the plan's task IDs and their dependency order.
- Determine completed tasks from commits reachable from the current branch whose subjects begin with the exact ID pattern `F<N>.T<k>:`. Run `git log --format=%s` and match subjects against `^F<N>\.T<k>: ` for each task ID. A separate completed-task record may be used if the plan explicitly identifies one; do not infer completion from files merely existing or from code changes.
- Select the first plan task whose dependencies are complete and which has no completion record. Select only one task.
- Check the working tree before delegating. If there are pre-existing uncommitted changes, do not overwrite, stage, or claim them as task work. Stop and report the paths so the user can decide how to proceed.
- If all tasks are complete, report that there is no uncommitted task and stop.

## 3. Enforce the developer-agent run limit

Track agent runs in `.claude/implement-feature-state.json`, separate from the plan. Use a `tasks` object keyed by task ID, with each record containing `agentRunsSinceClarification` and `awaitingClarification`. Do not include this workflow state file in a feature commit.

- Before every agent launch, check the selected task's state.
- Never launch the developer agent more than twice for a task without first stopping and receiving user clarification.
- After two runs without a completed task, record `awaitingClarification: true`, summarize both run outcomes and blockers, then stop. Do not launch again until the user provides clarification or new direction. After that clarification, reset the run counter and launch no more than two times before stopping again if needed.
- Increment the run count before each launch so a failed launch is still accounted for.

## 4. Delegate exactly one task

Use the `developer` agent for the selected task. Pass only:

- The exact task ID and its task text (dependencies, files, named tests/reviews, and Done-when check).
- The full text of only the acceptance criteria that task covers.
- The paths to that feature's spec and plan, plus `CLAUDE.md` and `docs/rules/`.
- The requirement to implement only this task, never change the spec or plan, and not commit or push.

Do not pass the full plan or unrelated acceptance criteria. The agent may read the relevant task and criteria in the referenced files, but must not use other plan tasks as implementation scope.

## 5. Rerun verification and report

- After the agent finishes, independently rerun the selected task's named tests using the test command and working directory specified by `CLAUDE.md`, the plan, and the app's package manifest. Run from the app directory with a file filter, for example `npm test -- <test file>` from `app/api/` or `app/web/`. Do not substitute a broader or unrelated test command when a focused one exists.
- If the task requires a code-review check that cannot be established by tests, perform and report that check separately.
- Report the exact commands, test results, acceptance criteria covered, changed files, remaining work, and files needing human review. Clearly distinguish the developer agent's test report from the independent rerun.
- If verification fails or the agent reports Partial/Blocked, do not commit. Follow the run-limit rule; on the second unsuccessful run, stop and ask the user for clarification.

## 6. Require approval before committing

- Once verification passes, show the report and ask the user whether to commit this task. Do not stage or commit in the meantime.
- Only an explicit user reply of **"yes"** authorizes the commit. If the user does not say yes, stop without committing.
- After approval, use the `/commit` workflow to commit only this task's reviewed changes, with a subject exactly in the form `F<N>.T<k>: <concise description>`. End the commit message with the trailer `Co-Authored-By: Claude Haiku 5.5 <noreply@anthropic.com>`. Do not include unrelated or pre-existing changes, the workflow state file, or other tasks.
- Verify that the resulting commit subject has the required task-ID prefix. Do not push.
- Once committed, the task is complete for task selection. Keep the spec and plan unchanged.
