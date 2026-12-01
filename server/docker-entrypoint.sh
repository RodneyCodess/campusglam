#!/bin/sh
# Runs when the container starts (see Dockerfile): migrations first, then
# the server. Set RUN_MIGRATIONS=false to skip the migrations step.
set -e

case "${RUN_MIGRATIONS:-true}" in
  true)
    echo "Running database migrations..."
    # Same command as `npm run migrate`. The knex CLI reads knexfile.ts and
    # the .ts migrations through ts-node. TS_NODE_TRANSPILE_ONLY skips type
    # checking: much faster, and the build already type-checked the code.
    # If a migration fails, `set -e` stops here and the server never starts.
    TS_NODE_TRANSPILE_ONLY=true node node_modules/knex/bin/cli.js migrate:latest
    ;;
  false)
    echo "RUN_MIGRATIONS=false: skipping database migrations."
    ;;
  *)
    echo "RUN_MIGRATIONS must be true or false (got \"$RUN_MIGRATIONS\")." >&2
    exit 1
    ;;
esac

# `exec` replaces this shell with Node, so Node becomes the container's main
# process and receives SIGTERM directly when the container is stopped.
exec node dist/index.js
