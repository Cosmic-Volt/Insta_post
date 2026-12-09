#!/usr/bin/env bash
# Usage: ./commit.sh "commit message" [--push]
# Stages all changes, shows what will be committed, commits, optionally pushes.
set -euo pipefail
[ $# -ge 1 ] || { echo 'usage: ./commit.sh "message" [--push]'; exit 1; }
git add -A
git status --short
git commit -m "$1"
[ "${2:-}" = "--push" ] && git push
