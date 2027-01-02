# 0018. A lighter process

- Status: accepted
- Date: 2027-01-01
- Amended: 2027-01-02, by [D38](../plan/D38.md): GitHub Actions also runs by itself, the gate each week on the newest Medusa and `pnpm check` on each push to `main`. It was off to save minutes, and a public repository pays for none. Pull requests stay without it
- Supersedes: [0001](0001-the-process.md)

## Context

The first release was built with the Slipway plugin: typed commands, generated digests, a ledger, budgets and a fixed form for commits. It held, but it is a lot to carry for one owner. Its commands can only be typed by a person, parts of it did not work in cloud threads, and its one digest of all rules, 28 KB, was loaded in every session and was nearly at its limit. The owner decided to build the second release without it, as an experiment.

## Decision

**Slipway is removed,** with its settings, budgets and ledger. The steps of the work are a short list in `CLAUDE.md`, and the commands are those of `package.json`.

**What is kept:** the records, one short plan for each deliverable, a review of each step in a fresh context, the owner's decisions, and one full gate before a merge.

**Rules are written once, by hand,** in `.claude/rules`, in a file for each area that is loaded only for work in that area. The sections "Rules" of the records moved there unchanged. Each rule names its records.

**GitHub Actions stays off** except by hand: before a release, and for a change of the workflow, the dependencies or the build. `pnpm gate` runs the same tests where the work is done.

**Older plans and records stay as they were written.** Where a plan says `slipway run <name>`, it means the script of `package.json` with that name, and `step-check` is `pnpm check`.

## Consequences

- No tool refuses a wrong commit, a plan out of shape or a rule that no record has. Reviews have to see it.
- A rule can be changed without its record. Whoever changes one looks whether the record still holds.
- After the second release, the owner decides whether this stays.

## Alternatives

- Slipway's own areas, which also split the digest: declined with the plugin.
- Keeping the rules in the records and generating the files with a script of our own: declined; it would be a small Slipway.
- Commits without a review of each step: declined by the owner.
