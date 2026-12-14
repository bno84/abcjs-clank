# The host needs only podman and just. Node, npm and Chromium live in the dev image.
image_name := "localhost/abcjs-clank-dev"
run := "podman run --rm --security-opt label=disable --userns=keep-id -e HOME=/tmp -v " + justfile_directory() + ":/srv/app -w /srv/app " + image_name

default:
    @just --list

# Build the dev image (node + Chromium matching the pinned Playwright).
image:
    podman build -t {{image_name}} -f tools/Containerfile .

# Build the image only when it is missing.
_ensure-image:
    @podman image exists {{image_name}} || just image

# Install dependencies from the lockfile.
install: _ensure-image
    {{run}} npm ci --ignore-scripts --no-audit --no-fund

# Build dist/.
build: _ensure-image
    {{run}} npm run build

# Run the browser test suite, e.g. `just test --grep tune --json`.
test *ARGS: _ensure-image
    {{run}} node tools/run-tests.mjs {{ARGS}}

# Shell inside the dev image.
shell: _ensure-image
    podman run --rm -it --security-opt label=disable --userns=keep-id -e HOME=/tmp -v {{justfile_directory()}}:/srv/app -w /srv/app {{image_name}} bash
