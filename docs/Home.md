---
title: pyrlyn/cla documentation
tags:
  - cla
  - moc
---

# pyrlyn/cla documentation

`pyrlyn/cla` is a GitHub Action that checks the pyrlyn Contributor License Agreement on pull
requests. This note is the map of the vault.

## Understand the project

- [[Overview]]: what the action is, who uses it and what works today.
- [[remaining-work]]: what is left to do, by priority.
- [[Architecture]]: the run from event to commit status, and the design decisions behind it.
- [[Modules]]: one section per source file in `src/`, plus the tests.

## Work with it

- [[Usage]]: inputs, outputs, how a contributor signs, the signatures file.
- [[Build]]: toolchain, commands, what CI and the release workflow run.

## Root files

- [README.md](../README.md): caller workflow example, permissions, release steps.
- [PLAN.md](../PLAN.md): the design (English, source of truth).
- [docs/ru/PLAN.md](ru/PLAN.md) and [docs/uk/PLAN.md](uk/PLAN.md): Russian and Ukrainian
  translations of the design.
- [roadmap.md](../roadmap.md), [todo.md](../todo.md), [done.md](../done.md),
  [ideas.md](../ideas.md): task files.
- [toolchain.md](../toolchain.md): programs and packages the repository uses.
- [AGENTS.md](../AGENTS.md): working rules for this repository.
- [brand/README.md](../brand/README.md): the logo files.
- [NOTICE](../NOTICE) and [LICENSE](../LICENSE): Apache-2.0 and attribution of ported code.

## Reviews

- [[2026-12-27-review-notes|Review notes (Dec 27)]]: remarks from the third review pass.
