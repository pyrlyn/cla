# pyrlyn/cla

Before changes, read the current
[Pyrlyn organization policy](https://github.com/pyrlyn/.github/blob/main/docs/Home.md),
including the Markdown filename rule. Apply only
[engineering profiles](https://github.com/pyrlyn/.github/blob/main/docs/profiles/index.md)
relevant to this repository.

Follow more-specific project and nested agent instructions without silently waiving
mandatory organization safety or owner-approval rules. If applicable instructions conflict
or the canonical policy is unavailable for a policy-sensitive change, ask the maintainer.

If an `AGENTS.md` or `CLAUDE.md` exists higher in the tree, follow it too. On conflict, ask the creator.

`PLAN.md` is the design. The task tracker `plan.md` is not a second file: this volume is case-insensitive, so that name is the design document.

The action runs on `pull_request_target`. It reads pull request data through the GitHub API only. Do not check out pull request code or interpolate event text into a `run:` script.

## Commands

arbitre and hk are pinned in `mise.toml`. `.github/arbitre.yaml` applies the default profile and the
baseline `.github/arbitre-baseline.json`. `hk.pkl` runs arbitre as a pre-push hook:

```bash
mise x -- arbitre                  # lint workflows, composite actions, dependabot.yml
mise x -- arbitre --baseline-write # refresh the baseline after fixing findings
mise x -- hk install --mise            # install the pre-push hook once per clone
```

## Documentation

The repository root is the Obsidian vault (`.obsidian/`); notes live in `docs/` and start
from `docs/Home.md`. This vault uses internal wiki-links and embeds; use
Markdown links for external URLs and source files.
Follow the [organization Markdown vault rules](https://github.com/pyrlyn/.github/blob/main/docs/markdown-vault.md).

## CI workflows

The project-specific CUE definitions are in `ci/cue` and use [pyrlyn/ci](https://github.com/pyrlyn/ci).
Follow the [CUE-generated CI profile](https://github.com/pyrlyn/.github/blob/main/docs/profiles/ci-cue.md).
Use these actual generator commands:

```bash
bash ci/cue/gen.sh         # write the workflows
bash ci/cue/gen.sh check   # what CI checks
bash ci/cue/gen.sh update  # take the newest pyrlyn/ci, then write them
```
