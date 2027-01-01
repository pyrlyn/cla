package ci

import (
	"github.com/pyrlyn/ci/pipeline"
	shared "github.com/pyrlyn/ci/steps"
)

// Order: the linter, the type check and the check that `dist` is current, then the tests. A failed
// job stops the rest.
// A pull request starts CI once, when it is opened or marked ready for review; drafts and later
// pushes start nothing. Comment `/ci` or `run ci` on the pull request to run it for the last commit
// (ci-command.yml). GitHub does not count such a run on the pull request, so `manual-result` copies
// its result to the commit.
workflows: ci: {
	name: "ci"
	on: {
		pull_request: types: pipeline.#PullRequestTypes
		push: branches:      ["main"]
		workflow_dispatch: null
	}

	// A pull request and the manual runs on its branch share a group, so a new run replaces the old one.
	concurrency: pipeline.#Concurrency & {#push: "ref"}
	permissions: contents: "read"
	jobs: {
		workflows: pipeline.#Generated & {#stopRun: true}
		lint: {
			if:                pipeline.#NotDraft
			"runs-on":         "ubuntu-latest"
			"timeout-minutes": 15
			permissions: {
				contents: "read"
				actions:  "write" // stop the run when this job fails
			}
			steps: [{
				uses: shared.#Actions.checkout.ref
				with: "persist-credentials": false
			}, {
				uses: shared.#Actions.setupNode.ref
				with: {
					"node-version": 26
					cache:          "npm"
				}
			}, {
				run: "npm ci --ignore-scripts"
			}, {
				run: "npm run lint"
			}, {
				run: "npm run typecheck"
			}, {
				if:   "failure()"
				uses: pipeline.#Uses.stopRun
			}]
		}
		dist: {
			if:                pipeline.#NotDraft
			"runs-on":         "ubuntu-latest"
			"timeout-minutes": 15
			permissions: {
				contents: "read"
				actions:  "write" // stop the run when this job fails
			}
			steps: [{
				uses: shared.#Actions.checkout.ref
				with: "persist-credentials": false
			}, {
				uses: shared.#Actions.setupNode.ref
				with: {
					"node-version": 26
					cache:          "npm"
				}
			}, {
				run: "npm ci --ignore-scripts"
			}, {
				run: "npm run build"
			}, {
				run: "git diff --exit-code -- dist"
			}, {
				if:   "failure()"
				uses: pipeline.#Uses.stopRun
			}]
		}
		test: {
			needs:             ["workflows", "lint", "dist"]
			"runs-on":         "ubuntu-latest"
			"timeout-minutes": 15
			// Node 24 is the runtime of the action (`using: node24` in action.yml), 26 the version in mise.toml.
			strategy: matrix: node: [24, 26]
			steps: [{
				uses: shared.#Actions.checkout.ref
				with: "persist-credentials": false
			}, {
				uses: shared.#Actions.setupNode.ref
				with: {
					"node-version": "${{ matrix.node }}"
					cache:          "npm"
				}
			}, {
				run: "npm ci --ignore-scripts"
			}, {
				name: "tests skipped (SKIP_CI_TESTS)"
				if:   "vars.SKIP_CI_TESTS == 'true' || env.SKIP_CI_TESTS == 'true'"
				run:  #"echo "::notice title=SKIP_CI_TESTS::tests skipped by SKIP_CI_TESTS""#
			}, {
				if:  "vars.SKIP_CI_TESTS != 'true' && env.SKIP_CI_TESTS != 'true'"
				run: "npm test"
			}]
		}
		"manual-result": pipeline.#ManualResult & {needs: ["workflows", "lint", "dist", "test"]}
	}
}
