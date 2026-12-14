# Commands run in the dev container from compose.yaml (needs podman and podman-compose).
# With Node 24 on the host, the npm scripts work directly too.

dev := "podman-compose run --rm -T dev"

default:
    @just --list

# Build or rebuild the dev image, e.g. after changing tools/Containerfile or the Playwright pin.
image:
    podman-compose build dev

install:
    {{dev}} npm ci --ignore-scripts

build:
    {{dev}} npm run build

# e.g. `just test --grep tune --json`
[positional-arguments]
test *ARGS:
    {{dev}} npm test -- "$@"

# e.g. `just oracle --abc 'X:1\nK:C\nCDE'`, `just oracle corpus`
[positional-arguments]
[no-exit-message]
oracle *ARGS:
    @{{dev}} npm run --silent oracle -- "$@"

shell:
    podman-compose run --rm dev bash
