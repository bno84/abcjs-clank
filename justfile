# The host needs only podman and just. Node, npm and Chromium live in the dev image.
image_name := "localhost/abcjs-clank-dev"
# Changes when the image's inputs change, so _ensure-image rebuilds a stale image.
image_hash := `{ cat tools/Containerfile; grep '"playwright"' package.json; } | sha256sum | cut -c1-16`
run := "podman run --rm --security-opt label=disable --userns=keep-id -e HOME=/tmp -v " + justfile_directory() + ":/srv/app -w /srv/app " + image_name
run_i := replace(run, "podman run --rm", "podman run --rm -i")

default:
    @just --list

# Build the dev image (node + Chromium matching the pinned Playwright).
image:
    podman build -t {{image_name}} --label dev-image-hash={{image_hash}} -f tools/Containerfile .

# Build the image when it is missing or stale.
_ensure-image:
    @[ "$(podman image inspect --format '{{{{index .Labels "dev-image-hash"}}' {{image_name}} 2>/dev/null)" = "{{image_hash}}" ] || just image

# Install dependencies from the lockfile.
install: _ensure-image
    {{run}} npm ci --ignore-scripts --no-audit --no-fund

# Build dist/.
build: _ensure-image
    {{run}} npm run build

# Run the browser test suite, e.g. `just test --grep tune --json`.
test *ARGS: _ensure-image
    {{run}} node tools/run-tests.mjs {{ARGS}}

# Diff two versions on ABC input, e.g. `just oracle --abc 'X:1\nK:C\nCDE'`, `just oracle corpus`.
[positional-arguments]
[no-exit-message]
oracle *ARGS: _ensure-image
    @{{run_i}} node tools/oracle/oracle.mjs "$@"

# Shell inside the dev image.
shell: _ensure-image
    podman run --rm -it --security-opt label=disable --userns=keep-id -e HOME=/tmp -v {{justfile_directory()}}:/srv/app -w /srv/app {{image_name}} bash
