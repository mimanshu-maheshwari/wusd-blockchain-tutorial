#!/usr/bin/env bash
set -euo pipefail

if [[ $# -ne 3 ]]; then
  printf 'Usage: bash launch-service.sh LAB_ROOT PRIVATE_ENV {bridge-service|core-banking-simulator}\n' >&2
  exit 2
fi
root="$(realpath "$1")"
config="$(realpath "$2")"
module="$3"
case "$module" in
  bridge-service|core-banking-simulator) ;;
  *) printf 'Unknown service module: %s\n' "$module" >&2; exit 2 ;;
esac
if [[ ! -f "$config" || ! -r "$config" ]]; then
  printf 'Cannot read private environment file: %s\n' "$config" >&2
  exit 1
fi
if [[ ! -f "$root/$module/gradlew" ]]; then
  printf 'No Gradle wrapper at %s/%s/gradlew\n' "$root" "$module" >&2
  exit 1
fi
# Load settings from a Bash file the learner created and trusts.
set -a
source "$config"
set +a
cd "$root/$module"
exec bash ./gradlew bootRun
