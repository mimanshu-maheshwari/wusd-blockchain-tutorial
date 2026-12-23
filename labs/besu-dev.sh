#!/usr/bin/env bash
# Local, single-validator IBFT2 lab based on the capstone's full-system genesis.
set -euo pipefail
umask 077

usage() {
  printf '%s\n' 'Usage: bash besu-dev.sh init STATE_DIR FUNDED_ADDRESS' \
    '       bash besu-dev.sh {start|stop} STATE_DIR' >&2
  exit 2
}
[[ $# -ge 2 ]] || usage
action=$1
directory=$2
case "$action" in
  init)
    [[ $# -eq 3 && $3 =~ ^0x[[:xdigit:]]{40}$ ]] || usage
    if [[ -e "$directory" ]]; then
      printf 'State path already exists. Use start, or choose a new private path.\n' >&2
      exit 1
    fi
    mkdir -p "$(dirname "$directory")"
    mkdir "$directory"
    directory=$(realpath "$directory")
    template=$(realpath "$(dirname "${BASH_SOURCE[0]}")/besu-genesis.json")
    openssl rand -hex 32 >"$directory/validator.key"
    validator=$(cast wallet address --private-key "$(cat "$directory/validator.key")")
    validator=${validator,,}
    recipient=${3,,}
    sed "s/9811ebc35d7b06b3fa8dc5809a1f9c52751e1deb/${validator#0x}/g" "$template" \
      | jq --arg funded "${recipient#0x}" '.alloc[$funded] = {"balance": "0xad78ebc5ac6200000"}' >"$directory/genesis.json"
    printf '%s\n' "$recipient" >"$directory/funded-address"
    printf 'Initialized development genesis. Run start with the same state directory.\n'
    exit
    ;;
  start|stop) [[ $# -eq 2 ]] || usage ;;
  *) usage ;;
esac

directory=$(realpath "$directory")
[[ -f "$directory/genesis.json" && -f "$directory/validator.key" ]] || {
  printf 'Besu state is missing. Initialize a new lab or locate your existing state directory.\n' >&2
  exit 1
}
name="wusd-lesson-besu-$(printf '%s' "$directory" | sha256sum | cut -c1-10)"
port=${WUSD_DEV_BESU_PORT:-8545}
if [[ $action == stop ]]; then
  docker stop "$name"
  exit
fi

if ! docker container inspect "$name" >/dev/null 2>&1; then
  docker create --name "$name" --publish "127.0.0.1:$port:8545" \
    --mount "type=volume,source=$name-data,target=/opt/besu/database" \
    hyperledger/besu:26.11.1 \
    --data-path=/opt/besu/database --genesis-file=/tmp/course-genesis.json \
    --node-private-key-file=/tmp/course-validator.key --rpc-http-enabled=true \
    --rpc-http-host=0.0.0.0 --rpc-http-api=ETH,NET,WEB3 \
    --host-allowlist=localhost,127.0.0.1 --min-gas-price=0 --discovery-enabled=false >/dev/null
  copy=$(mktemp -d "$directory/.container-input.XXXXXX")
  trap 'rm -f -- "$copy/genesis.json" "$copy/validator.key"; rmdir "$copy"' EXIT
  install -m 644 "$directory/genesis.json" "$copy/genesis.json"
  install -m 644 "$directory/validator.key" "$copy/validator.key"
  docker cp "$copy/genesis.json" "$name:/tmp/course-genesis.json"
  docker cp "$copy/validator.key" "$name:/tmp/course-validator.key"
fi
docker start "$name" >/dev/null
rpc="http://127.0.0.1:$port"
for ((attempt=0; attempt<45; attempt++)); do
  if height=$(cast block-number --rpc-timeout 2 --rpc-url "$rpc" 2>/dev/null) && [[ $height =~ ^[0-9]+$ && $height -gt 0 ]]; then
    printf 'Besu ready at %s · block %s\n' "$rpc" "$height"
    exit
  fi
  if [[ $(docker inspect --format '{{.State.Running}}' "$name") != true ]]; then break; fi
  sleep 1
done
printf 'Besu did not begin producing blocks. Check docker logs %s.\n' "$name" >&2
exit 1
