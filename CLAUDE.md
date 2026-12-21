# Little Stroll

## Working here

- `README.md` has how to play, run and deploy, and the test switches: `?pilot` (an AI as the second player) and `?debug` (dev server only: a stand-in second walker in one tab).
- **Tests**: `npx vitest run tests/<name>.test.js` for what you changed; `npm test` runs them all.
- **Trying a change**: push any branch but `main` and it is built to https://thescootai.github.io/littlestroll/staging/ (`staging/version.txt` names the branch and commit; there is one staging copy, so check it is yours). `main` is the live game, https://thescootai.github.io/littlestroll/.
- **Graphics (the Look)**: read `docs/features/look.md` first; section 8 wins where it differs from the plan above it. The Look only dresses the old scene: `?look=0` must keep showing the old picture, and placement, colliders, physics, cameras and puzzles stay as they are.
- **Pictures**: with `npm run dev -- --port 5173 --strictPort` running, `node tools/shotset.mjs --out <dir>` (views in `tools/views.json`, `--only a,b`, `--query look=0` for the old look), then `node tools/imgdiff.mjs <before> <after> --out <dir>`. Both use a globally installed Playwright (it is not in `package.json`). Open the PNGs and read `console.txt`. There is no GPU here, so frame rate and phone feel cannot be checked: say so.
- `docs/superpowers/` has the design, plan and review notes of each island and puzzle.

## Working with subagents

The owner's rule for every session and every repo: "Use sub agents as much as possible and have the orchestrator pick the appropriate model for the job. Architecture and creative tasks use fable, but simple adjustments to existing logic use sonnet and different levels in between." Act as the orchestrator. Split the work into jobs, give each to a subagent, run independent jobs in parallel, and choose each subagent's model by the job (the Agent tool's `model` option):

- `fable`: architecture, design, creative work; hard debugging or a judgment review that `opus` did not settle.
- `opus`: substantial implementation of an agreed design, multi-file refactors, careful code review, hard debugging, review that needs judgment.
- `sonnet`: simple adjustments to existing logic, tuning numbers, small fixes, tests, docs, routine publishing.
- `haiku`: purely mechanical work (grep, listing files, formatting, running a command and reporting its output).

Brief each subagent fully, because it knows nothing else. Keep the conversation, the decisions and the final report in the orchestrating session, and say in the report which jobs went to which model. Do not use fable for everything: the owner wants cheaper models for simple work.

A subagent starts from nothing and you read its report, so do a job of a few reads or one small edit yourself, and give one job to one subagent, not several.
