package ci

import (
	shared "github.com/pyrlyn/ci/steps"
)

workflows: release: {
	name: "release"
	// A tag without the `v` starts the run too, so that it fails here and does not go unnoticed.
	on: push: tags: ["v[0-9]+.[0-9]+.[0-9]+", "[0-9]+.[0-9]+.[0-9]+"]
	concurrency: {
		group:                "${{ github.workflow }}-${{ github.event.pull_request.number || github.ref }}"
		"cancel-in-progress": false
	}
	permissions: contents: "write"
	jobs: release: {
		"runs-on":         "ubuntu-latest"
		"timeout-minutes": 10
		steps: [{
			uses: shared.#Actions.checkout.ref
			with: {
				"persist-credentials": false
				"fetch-depth":         0
			}
		}, {
			name: "Require the tag commit to be on main"
			run: """
				git fetch origin main
				git merge-base --is-ancestor HEAD origin/main

				"""
		}, {
			name: "Require the tag to name the version in package.json"
			run: """
				expected="v$(jq -r .version package.json)"
				if [ "$GITHUB_REF_NAME" != "$expected" ]; then
				  echo "::error::the tag is $GITHUB_REF_NAME, but package.json asks for $expected"
				  exit 1
				fi

				"""
		}, {

			// Every release is a dev build, published as a prerelease: this repository's decision.
			// --notes is prepended to the generated notes.
			name: "Publish the GitHub release"
			env: GH_TOKEN: "${{ github.token }}"
			run: """
				gh release create "${GITHUB_REF_NAME}" --verify-tag --generate-notes --prerelease \\
				  --title "${GITHUB_REF_NAME} (dev build)" \\
				  --notes "$(printf '%s\\n%s' '> [!WARNING]' '> Dev build: a development snapshot, published as a prerelease.')"

				"""
		}]
	}
}
