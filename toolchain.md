# Toolchain

| Program | How to install | Why here | Source |
| --- | --- | --- | --- |
| node | mise (`mise.toml` pins 26; the action runs on `node24`, and CI runs the tests on both) | Run the action, tests, and the bundle | https://nodejs.org/ |
| npm | bundled with node | Install packages and run CI | https://github.com/npm/cli |
| arbitre | mise (`mise.toml` pins `github:jdx/arbitre` 3.2.0) | Lint the workflows, `action.yml` and `dependabot.yml` (the pre-push hook and `mise x -- arbitre`); CI lints through pyrlyn/ci's `lint.yml` | https://github.com/jdx/arbitre |
| hk | mise (`mise.toml` pins 2.5.0) | Runs arbitre as a pre-push hook (`hk.pkl`) | https://github.com/jdx/hk |
| shellcheck | mise (`mise.toml` pins 0.11.0) | Checks `run:` scripts inside arbitre | https://github.com/koalaman/shellcheck |
| mise | brew | Pins node, arbitre, hk and shellcheck | https://github.com/jdx/mise |

| Package | Where | Source | Why here |
| --- | --- | --- | --- |
| @actions/core | local | https://github.com/actions/toolkit | Action inputs, outputs, and the step summary |
| @actions/github | local | https://github.com/actions/toolkit | GitHub API client used by the action |
| @octokit/plugin-retry | local | https://github.com/octokit/plugin-retry.js | Retry transient GitHub API failures |
| @typescript/native (`tsc`) | local | https://github.com/microsoft/TypeScript | Typecheck (TypeScript 7 native compiler) |
| typescript (`tsc6`, JS API) | local | https://github.com/microsoft/TypeScript | TypeScript 6 API for typescript-eslint (`npm:@typescript/typescript6`) |
| vitest | local | https://github.com/vitest-dev/vitest | Unit and integration tests |
| esbuild | local | https://github.com/evanw/esbuild | Bundle `dist/index.js` |
| eslint | local | https://github.com/eslint/eslint | Lint |
| typescript-eslint | local | https://github.com/typescript-eslint/typescript-eslint | TypeScript lint rules |
| msw | local | https://github.com/mswjs/msw | Fake GitHub API in tests |
| @types/node | local | https://github.com/DefinitelyTyped/DefinitelyTyped | Node types |
