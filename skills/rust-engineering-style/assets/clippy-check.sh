#!/usr/bin/env bash
set -euo pipefail

echo "[1/3] Checking formatting with rustfmt..."
cargo fmt --all -- --check

echo "[2/3] Running strict clippy lints..."
cargo clippy --workspace --all-targets -- -D warnings \
  -W clippy::pedantic \
  -A clippy::module_name_repetitions \
  -A clippy::must_use_candidate

echo "[3/3] Running unit & doc tests..."
cargo test --workspace
