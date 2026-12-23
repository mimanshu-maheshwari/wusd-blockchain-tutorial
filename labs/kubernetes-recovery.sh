#!/usr/bin/env bash
# Rehearsal only. Run with the clean, finished learner repository and private lab state.
set -Eeuo pipefail
umask 077
[[ $# == 3 ]] || { echo 'Usage: bash kubernetes-recovery.sh COMMAND LEARNER_REPO PRIVATE_STATE'; exit 2; }
cmd=$1
capstone=$(realpath "$2")
state=$(realpath -m "$3")
checkpoint=$(git -C "$capstone" rev-parse -q --verify "refs/tags/wusd-course-finished^{commit}") || {
  echo "Complete Finish and tag your final learner commit wusd-course-finished." >&2
  exit 2
}
[[ $(git -C "$capstone" rev-parse HEAD) == "$checkpoint" ]] || {
  echo "Check out your wusd-course-finished commit before running this lab." >&2
  exit 2
}
[[ -z $(git -C "$capstone" status --porcelain --untracked-files=normal) ]] || { echo 'Commit your lesson files or move local lab state out of the learner repository first.'; exit 2; }
for tool in docker k3d kubectl openssl age age-keygen jq forge cast curl python3 timeout; do
  command -v "$tool" >/dev/null || { echo "Missing lab tool: $tool"; exit 2; }
done
source_name=wusd-course-source
target_name=wusd-dr
source_context=k3d-$source_name
target_context=k3d-$target_name
bridge_image="wusd-course-bridge:${checkpoint:0:12}"
bank_image="wusd-course-bank:${checkpoint:0:12}"
rpc=http://127.0.0.1:18545
bank=http://127.0.0.1:18090
mkdir -p "$state"
chmod 700 "$state"
export KUBECONFIG="$state/kubeconfig"
context=$source_context
if [[ $cmd != deploy ]]; then
  [[ -f "$state/source-commit" && $(cat "$state/source-commit") == "$checkpoint" ]] || {
    echo "Use the same finished learner commit and private state from deploy." >&2
    exit 2
  }
fi
pids=()
trap 'for pid in "${pids[@]}"; do kill "$pid" 2>/dev/null || true; wait "$pid" 2>/dev/null || true; done' EXIT
k() { kubectl --context "$context" -n wusd "$@"; }
forward() {
  local service=$1 mapping=$2 log="$state/$context-$1-forward.log" pid
  kubectl --context "$context" -n wusd port-forward --address 127.0.0.1 "svc/$service" "$mapping" >"$log" 2>&1 &
  pid=$!
  pids+=("$pid")
  for ((i=0; i<15; i++)); do
    if grep -Fq "Forwarding from 127.0.0.1:${mapping%:*}" "$log"; then return; fi
    if ! kill -0 "$pid" 2>/dev/null; then break; fi
    sleep 1
  done
  printf 'Could not open the %s port-forward. See %s.\n' "$service" "$log" >&2
  return 1
}
until_ok() {
  local label=$1
  shift
  for ((i=0; i<90; i++)); do
    if "$@" >"$state/wait-$label.log" 2>&1; then printf 'Ready: %s\n' "$label"; return; fi
    sleep 2
  done
  printf 'Timed out: %s. See %s/wait-%s.log\n' "$label" "$state" "$label" >&2
  return 1
}
blocks() { local n; n=$(cast block-number --rpc-timeout 3 --rpc-url "$rpc") && [[ $n =~ ^[0-9]+$ && $n -gt 0 ]]; }
sql() {
  local pod=$1 db=$2
  shift 2
  k exec "$pod-0" -c postgres -- psql -XqAt -v ON_ERROR_STOP=1 -U "$db" -d "$db" "$@"
}
import_images() {
  local name=$1 platform
  shift
  platform=$(docker version --format '{{.Server.Os}}/{{.Server.Arch}}')
  docker image save --platform "$platform" "$@" | \
    docker exec -i "k3d-$name-server-0" ctr -n k8s.io images import --platform "$platform" -
}
set_api_endpoint() {
  local name=$1 config=$2 endpoint
  if ! endpoint=$(docker port "k3d-$name-serverlb" 6443/tcp 2>/dev/null) || [[ ! $endpoint =~ ^127\.0\.0\.1:[1-9][0-9]*$ ]]; then
    printf "Could not resolve the loopback API port. Start the disposable cluster with k3d cluster start %s.\n" "$name" >&2
    return 1
  fi
  kubectl --kubeconfig "$config" config set-cluster "k3d-$name" --server="https://$endpoint" >/dev/null
}
refresh_api_endpoint() {
  local name=$1
  [[ -f "$state/$name.kubeconfig" && -f "$KUBECONFIG" ]] || { echo "The saved lab kubeconfig is missing." >&2; return 1; }
  set_api_endpoint "$name" "$state/$name.kubeconfig"
  set_api_endpoint "$name" "$KUBECONFIG"
}
create_cluster() {
  local name=$1
  if k3d cluster get "$name" >/dev/null 2>&1; then
    printf 'Cluster %s already exists. Use only the disposable cluster created for this lab.\n' "$name" >&2
    return 1
  fi
  for image in postgres:17-alpine apache/kafka:4.1.1 hyperledger/besu:26.11.1 busybox:1.37 debian:bookworm-slim; do
    docker image inspect "$image" >/dev/null 2>&1 || docker pull "$image"
  done
  k3d cluster create "$name" --api-port 127.0.0.1:0 --image rancher/k3s:v1.35.5-k3s1 --kubeconfig-update-default=false --kubeconfig-switch-context=false --timeout 120s
  k3d kubeconfig get "$name" >"$state/$name.kubeconfig"
  set_api_endpoint "$name" "$state/$name.kubeconfig"
  if [[ $name == "$source_name" ]]; then
    cp "$state/$name.kubeconfig" "$KUBECONFIG"
  else
    KUBECONFIG="$state/$source_name.kubeconfig:$state/$target_name.kubeconfig" kubectl config view --merge --flatten --raw >"$state/merged.kubeconfig"
    mv "$state/merged.kubeconfig" "$KUBECONFIG"
  fi
  import_images "$name" postgres:17-alpine apache/kafka:4.1.1 hyperledger/besu:26.11.1 busybox:1.37 debian:bookworm-slim
}
logical_gates() {
  k exec -i bridge-db-0 -c postgres -- psql -XqAt -U wusd -d wusd <"$capstone/infrastructure/disaster-recovery/bridge-ready.sql"
  k exec -i bank-db-0 -c postgres -- psql -XqAt -U bank -d bank <"$capstone/infrastructure/disaster-recovery/bank-ready.sql"
}
assemble() {
  local module=$1 image=$2
  (cd "$capstone/$module" && bash ./gradlew bootJar --console=plain)
  mkdir -p "$state/build-$module"
  cp "$capstone/$module/build/libs/$module-0.0.1-SNAPSHOT.jar" "$state/build-$module/application.jar"
  docker build --provenance=false -t "$image" -f - "$state/build-$module" <<'DOCKER'
FROM eclipse-temurin:25-jre
WORKDIR /app
COPY --chown=10001:10001 application.jar /app/application.jar
USER 10001:10001
ENTRYPOINT ["java","-jar","/app/application.jar"]
DOCKER
}
apply_recipe() {
  sed -e "s|wusd-bridge:lesson21|$bridge_image|g" -e "s|wusd-bank:lesson21|$bank_image|g" "$capstone/infrastructure/kubernetes/$1" | k apply -f -
}
start_source() {
  [[ ! -e "$KUBECONFIG" ]] || { echo 'Choose a new private state directory for a new lab.'; exit 1; }
  [[ -f "$capstone/contracts/lib/forge-std/src/Test.sol" ]] || { echo 'Restore the pinned Foundry libraries first.'; exit 1; }
  create_cluster "$source_name"
  printf '%s\n' "$checkpoint" >"$state/source-commit"
  assemble bridge-service "$bridge_image"
  assemble core-banking-simulator "$bank_image"
  docker image inspect ghcr.io/shopify/toxiproxy:2.12.0 >/dev/null 2>&1 || docker pull ghcr.io/shopify/toxiproxy:2.12.0
  import_images "$source_name" "$bridge_image" "$bank_image" ghcr.io/shopify/toxiproxy:2.12.0
  apply_recipe 00-namespace.yaml
  for pair in bridge-db:wusd bank-db:bank; do
    name=${pair%:*}; db=${pair#*:}
    printf 'password=%s\n' "$(openssl rand -hex 32)" >"$state/$name.env"
    k create secret generic "$name-credentials" --from-env-file="$state/$name.env"
    sed -e "s/__NAME__/$name/g" -e "s/__DATABASE__/$db/g" "$capstone/infrastructure/kubernetes/postgres.template.yaml" | k apply -f -
  done
  local key wallet holder_key holder block contract nonce pair name db role genesis block_hash runtime_hash hash
  key=$(openssl rand -hex 32)
  wallet=$(cast wallet address --private-key "$key")
  wallet=${wallet,,}
  holder_key=$(openssl rand -hex 32)
  holder=$(cast wallet address --private-key "$holder_key")
  holder=${holder,,}
  printf '%s\n' "$holder_key" >"$state/holder.key"
  printf '%s\n' "$key" >"$state/validator.key"
  printf 'WUSD_MINT_PRIVATE_KEY=%s\n' "$key" >"$state/signer.env"
  sed "s/9811ebc35d7b06b3fa8dc5809a1f9c52751e1deb/${wallet#0x}/g" "$capstone/full-system-tests/src/test/resources/besu-genesis.json" | \
    jq --arg holder "${holder#0x}" '.alloc[$holder] = {"balance":"0xad78ebc5ac6200000"}' >"$state/genesis.json"
  k create configmap besu-genesis --from-file=genesis.json="$state/genesis.json"
  k create secret generic besu-validator --from-file=key="$state/validator.key"
  k create secret generic mint-signer --from-env-file="$state/signer.env"
  for role in MAKER CHECKER EXECUTOR VERIFIER; do
    printf 'WUSD_INCIDENT_%s_TOKEN=%s\n' "$role" "$(openssl rand -hex 32)"
  done >"$state/incident.env"
  k create secret generic incident-auth --from-env-file="$state/incident.env"
  printf 'BANK_OPERATION_TOKEN=%s\nBANK_AUDIT_TOKEN=%s\n' "$(openssl rand -hex 32)" "$(openssl rand -hex 32)" >"$state/bank-auth.env"
  k create secret generic bank-auth --from-env-file="$state/bank-auth.env"
  k create configmap bridge-config \
    --from-literal=SPRING_PROFILES_ACTIVE=kubernetes \
    --from-literal=DB_URL=jdbc:postgresql://bridge-db:5432/wusd --from-literal=DB_USER=wusd \
    --from-literal=KAFKA_BOOTSTRAP_SERVERS=kafka:9092 --from-literal=WUSD_BESU_RPC_URL=http://toxiproxy:8666 \
    --from-literal=WUSD_CORE_BANKING_URL=http://bank:8090 --from-literal=WUSD_CORE_BANKING_PAYOUT_URL=http://bank:8090/api/v1/fiat-payouts/ \
    --from-literal=WUSD_AUDIT_BANK_URL=http://bank:8090 --from-literal=WUSD_AUDIT_BESU_RPC_URL=http://besu:8545
  k create configmap kafka-recovery-client --from-literal=admin.properties=security.protocol=PLAINTEXT
  k create configmap toxiproxy-routes --from-literal='proxies.json=[{"name":"besu","listen":"0.0.0.0:8666","upstream":"besu:8545","enabled":true}]'
  apply_recipe 10-dependencies.yaml
  k patch deployment toxiproxy --type=strategic --patch '
spec:
  template:
    spec:
      containers:
      - name: toxiproxy
        args: ["-host", "0.0.0.0", "-config", "/etc/wusd-proxy/proxies.json"]
        volumeMounts:
        - name: routing
          mountPath: /etc/wusd-proxy
          readOnly: true
      volumes:
      - name: routing
        configMap:
          name: toxiproxy-routes'
  k patch statefulset kafka --type=strategic --patch '
spec:
  template:
    spec:
      containers:
      - name: kafka
        volumeMounts:
        - name: recovery-client
          mountPath: /etc/kafka-tls
          readOnly: true
      volumes:
      - name: recovery-client
        configMap:
          name: kafka-recovery-client'
  for workload in bridge-db bank-db kafka besu; do
    k rollout status "statefulset/$workload" --timeout=240s
  done
  until_ok kafka k exec kafka-0 -c kafka -- /opt/kafka/bin/kafka-topics.sh --bootstrap-server kafka:9092 --list
  for topic in fiat.deposited.v1 fiat.deposited.v1-dlt; do
    k exec kafka-0 -c kafka -- /opt/kafka/bin/kafka-topics.sh --bootstrap-server kafka:9092 --create --if-not-exists --topic "$topic" --partitions 6 --replication-factor 1
  done
  k rollout status deployment/toxiproxy --timeout=180s
  forward besu 18545:8545
  until_ok besu blocks
  [[ $(cast chain-id --rpc-url "$rpc") == 1337 ]]
  (cd "$capstone/contracts" && forge create src/WUSD.sol:WUSD --rpc-url "$rpc" --private-key "$key" --legacy --broadcast --json --constructor-args "$wallet" "$wallet") >"$state/deploy.json"
  contract=$(jq -er '.deployedTo | ascii_downcase' "$state/deploy.json")
  block=$(cast receipt "$(jq -er .transactionHash "$state/deploy.json")" blockNumber --rpc-url "$rpc")
  [[ $contract =~ ^0x[0-9a-f]{40}$ && $block =~ ^[0-9]+$ && $wallet =~ ^0x[0-9a-f]{40}$ ]]
  genesis=$(cast block 0 --field hash --rpc-url "$rpc")
  block_hash=$(cast block "$block" --field hash --rpc-url "$rpc")
  runtime_hash=$(cast keccak "$(cast code "$contract" --rpc-url "$rpc")")
  for hash in "$genesis" "$block_hash" "$runtime_hash"; do [[ $hash =~ ^0x[0-9a-fA-F]{64}$ ]]; done
  jq -n --arg contract "$contract" --arg signer "$wallet" --arg holder "$holder" --arg block "$block" --arg genesis "$genesis" \
    --arg blockHash "$block_hash" --arg runtimeHash "$runtime_hash" \
    '{contract:$contract,signer:$signer,holder:$holder,block:$block,genesis:$genesis,blockHash:$blockHash,runtimeHash:$runtimeHash}' >"$state/deployment.json"
  k create configmap chain-config --from-literal=BANK_CHAIN_ID=1337 --from-literal=BANK_CONTRACT_ADDRESS="$contract" \
    --from-literal=BANK_PORT=8090 --from-literal=WUSD_EXPECTED_DEPLOYMENT_BLOCK="$block" \
    --from-literal=WUSD_EXPECTED_GENESIS_HASH="$genesis" \
    --from-literal=WUSD_EXPECTED_DEPLOYMENT_BLOCK_HASH="$block_hash" \
    --from-literal=WUSD_EXPECTED_RUNTIME_CODE_HASH="$runtime_hash" \
    --from-literal=WUSD_MINT_CONTRACT="$contract" --from-literal=WUSD_MINT_SIGNER="$wallet" \
    --from-literal=WUSD_BURN_CONTRACT="$contract" --from-literal=WUSD_BURN_DEPLOYMENT_BLOCK="$block" \
    --from-literal=WUSD_AUDIT_CONTRACT="$contract" --from-literal=WUSD_AUDIT_DEPLOYMENT_BLOCK="$block"
  apply_recipe 20-migration.yaml
  k wait --for=condition=Complete job/bridge-migrate-v13 --timeout=180s
  nonce=$(cast nonce "$wallet" --block pending --rpc-url "$rpc")
  [[ $nonce =~ ^[0-9]+$ ]]
  sql bridge-db wusd -c "INSERT INTO signer_nonce_cursor(chain_id,signer_address,next_nonce) VALUES (1337,'$wallet',$nonce);
    INSERT INTO burn_scan_cursor(chain_id,contract_address,deployment_block,next_block) VALUES (1337,'$contract',$block,$block);"
  apply_recipe 40-network-policies.yaml
  apply_recipe 50-audit.yaml
  apply_recipe 30-applications.yaml
  k rollout status deployment/bank --timeout=240s
  k rollout status deployment/bridge --timeout=240s
  [[ $(k get deployment bridge -o jsonpath='{.status.readyReplicas}') == 3 ]]
  printf 'Bridge replicas ready: 3. Run settle next.\n'
}
bank_post() {
  curl --max-time 15 -fsS --config "$state/bank-curl.conf" -H 'Content-Type: application/json' --data "$2" "$bank/$1"
}
settle() {
  local holder contract deposit burn payout payload amount=2500000
  [[ ! -e "$state/settlement.json" ]] || { echo 'Settlement already recorded; continue to backup.'; exit 1; }
  [[ ! -e "$state/settlement-started.json" ]] || { echo 'The previous settlement attempt may have made changes. Inspect the saved deposit and ledger before running another.'; exit 1; }
  holder=$(jq -er .holder "$state/deployment.json")
  contract=$(jq -er .contract "$state/deployment.json")
  deposit="course-$(openssl rand -hex 5)"
  burn="0x$(openssl rand -hex 32)"
  payout="0x$(openssl rand -hex 32)"
  printf 'header = "Authorization: Bearer %s"\n' "$(sed -n 's/^BANK_OPERATION_TOKEN=//p' "$state/bank-auth.env")" >"$state/bank-curl.conf"
  forward besu 18545:8545
  forward bank 18090:8090
  until_ok bank curl --max-time 3 -fsS "$bank/actuator/health"
  until_ok besu blocks
  payload=$(jq -nc --arg id "$deposit" --arg wallet "$holder" '{depositId:$id,userId:"learner",walletAddress:$wallet,amount:2.5,currency:"USD"}')
  printf '%s\n' "$payload" >"$state/settlement-started.json"
  bank_post api/v1/fiat-deposits "$payload" >"$state/deposit.json"
  jq -e '.amountUnits=="2500000"' "$state/deposit.json" >/dev/null
  minted() {
    [[ $(sql bridge-db wusd -c "SELECT status FROM core_banking_settlement_notice WHERE deposit_id='$deposit'") == ACKED ]] &&
    [[ $(sql bank-db bank -c "SELECT count(*) FROM bank_mint_settlement_notice WHERE deposit_id='$deposit'") == 1 ]]
  }
  until_ok mint minted
  payload=$(jq -nc --arg burn "$burn" --arg payout "$payout" --arg wallet "$holder" --argjson amount "$amount" '{burnId:$burn,payoutReference:$payout,wallet:$wallet,amountUnits:$amount}')
  bank_post api/v1/payout-authorizations "$payload" >"$state/authorization.json"
  sql bridge-db wusd -c "INSERT INTO redemption_authorization(chain_id,contract_address,payout_reference,wallet_address,amount_units,bank_destination_token)
    VALUES(1337,'$contract','$payout','$holder',$amount,'course-destination');"
  cast send "$contract" 'requestBurn(bytes32,bytes32,uint256)' "$burn" "$payout" "$amount" --rpc-url "$rpc" \
    --private-key "$(cat "$state/holder.key")" --legacy --json >"$state/burn.json"
  jq -e '.status=="0x1" or .status=="0x01"' "$state/burn.json" >/dev/null
  paid() {
    [[ $(sql bank-db bank -c "SELECT count(*) FROM bank_ledger_entry WHERE posting_kind='BURN_PAYOUT_DEBIT' AND amount_units=$amount AND payout_reference='$payout'") == 1 ]] &&
    [[ $(sql bridge-db wusd -c "SELECT status FROM fiat_payout_obligation") == ACKED ]]
  }
  until_ok payout paid
  [[ $(cast call "$contract" 'totalSupply()(uint256)' --rpc-url "$rpc") == 0 ]]
  logical_gates
  local signer
  signer=$(jq -er .signer "$state/deployment.json")
  [[ $(sql bridge-db wusd -c "SELECT next_nonce FROM signer_nonce_cursor WHERE chain_id=1337 AND signer_address='$signer'") == "$(cast nonce "$signer" --block pending --rpc-url "$rpc")" ]]
  jq -n --arg deposit "$deposit" --arg payout "$payout" --arg burnTx "$(jq -er .transactionHash "$state/burn.json")" \
    '{deposit:$deposit,payout:$payout,burnTx:$burnTx,payoutCount:1}' >"$state/settlement.json"
  printf 'One mint and one payout settled. Run backup next.\n'
}
backup() {
  [[ -f "$state/settlement.json" ]] || { echo 'Settle the rehearsal before backup.'; exit 1; }
  k delete hpa bridge --ignore-not-found
  k patch cronjob independent-audit --type=merge -p '{"spec":{"suspend":true}}'
  k scale deployment --all --replicas=0
  if [[ -n $(k get pods -l 'app in (bridge,bank,toxiproxy)' -o name) ]]; then
    k wait --for=delete pod -l 'app in (bridge,bank,toxiproxy)' --timeout=240s
  fi
  logical_gates
  if [[ ! -e "$state/backup.agekey" ]]; then
    age-keygen -o "$state/backup.agekey"
    openssl genpkey -quiet -algorithm RSA -pkeyopt rsa_keygen_bits:3072 -out "$state/backup-sign.key"
    openssl pkey -in "$state/backup-sign.key" -pubout -out "$state/backup-sign.pub"
  fi
  forward besu 18545:8545
  until_ok besu blocks
  local dr="$capstone/infrastructure/disaster-recovery/dr.py"
  (cd "$capstone" && python3 "$dr" backup --context "$context" --directory "$state/checkpoint" \
    --recipient "$(age-keygen -y "$state/backup.agekey")" --sign-key "$state/backup-sign.key" \
    --contract "$(jq -er .contract "$state/deployment.json")" --signer "$(jq -er .signer "$state/deployment.json")" \
    --genesis "$(jq -er .genesis "$state/deployment.json")")
  python3 "$dr" verify --directory "$state/checkpoint" --public-key "$state/backup-sign.pub"
}
restore() {
  context=$target_context
  local dr="$capstone/infrastructure/disaster-recovery/dr.py"
  local args=(--context "$context" --directory "$state/checkpoint" --public-key "$state/backup-sign.pub" --identity "$state/backup.agekey")
  python3 "$dr" verify --directory "$state/checkpoint" --public-key "$state/backup-sign.pub"
  create_cluster "$target_name"
  python3 "$dr" restore "${args[@]}"
  k scale statefulset bridge-db bank-db kafka besu --replicas=1
  for workload in bridge-db bank-db kafka besu; do k rollout status "statefulset/$workload" --timeout=240s; done
  forward besu 18545:8545
  until_ok besu blocks
  python3 "$dr" compare "${args[@]}"
  logical_gates
  local contract payout
  contract=$(jq -er .contract "$state/deployment.json")
  payout=$(jq -er .payout "$state/settlement.json")
  [[ $(sql bank-db bank -c "SELECT count(*) FROM bank_ledger_entry WHERE posting_kind='BURN_PAYOUT_DEBIT' AND payout_reference='$payout'") == 1 ]]
  [[ $(cast call "$contract" 'totalSupply()(uint256)' --rpc-url "$rpc") == 0 ]]
  [[ $(k get deployments -o json | jq '[.items[].spec.replicas] | all(.==0)') == true ]]
  k get pods,pvc
  echo 'Restored rehearsal has one payout and zero wUSD supply. Application writers remain stopped.'
}
case "$cmd" in
  deploy) start_source ;;
  settle) refresh_api_endpoint "$source_name"; settle ;;
  backup) refresh_api_endpoint "$source_name"; backup ;;
  restore) restore ;;
  connect-source) refresh_api_endpoint "$source_name" ;;
  connect-recovery) refresh_api_endpoint "$target_name" ;;
  *) echo 'Choose deploy, settle, backup, restore, connect-source, or connect-recovery.' >&2; exit 2 ;;
esac
