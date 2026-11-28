# Little Stroll

## Working with subagents

The owner's rule for every session and every repo: use subagents as much as possible. Act as the orchestrator. Split the work into jobs, give each to a subagent, run independent jobs in parallel, and choose each subagent's model by the job (the Agent tool's `model` option):

- `fable`: architecture, design, creative work, hard debugging, review that needs judgment.
- `opus`: substantial implementation of an agreed design, multi-file refactors, careful code review.
- `sonnet`: simple adjustments to existing logic, tuning numbers, small fixes, tests, docs, routine publishing.
- `haiku`: purely mechanical lookups (grep, listing files, formatting).

Brief each subagent fully, because it knows nothing else. Keep the conversation, the decisions and the final report in the orchestrating session, and say in the report which jobs went to which model. Do not use fable for everything: the owner wants cheaper models for simple work.
