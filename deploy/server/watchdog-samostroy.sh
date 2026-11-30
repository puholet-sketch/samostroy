#!/usr/bin/env bash
# Host-side health for СамоСтрой on Lenovo: Docker API + LHR tunnel.
# Intended for systemd --user timer (every few minutes). Do not run from Pages.
set -euo pipefail

ROOT="${SAMOSTROY_ROOT:-$HOME/samostroy}"
STATE_DIR="${SAMOSTROY_STATE_DIR:-$HOME/.config/samostroy}"
URL_FILE="$STATE_DIR/public_api_url"
LOG_FILE="${SAMOSTROY_WATCHDOG_LOG:-$HOME/samostroy-watchdog.log}"
LOG_MAX_BYTES="${SAMOSTROY_WATCHDOG_LOG_MAX:-524288}" # 512 KiB
LOCAL_HEALTH="http://127.0.0.1:8787/health"
COMPOSE_FILE="$ROOT/docker-compose.yml"
LHR_UNIT="samostroy-lhr"
RESTART_STAMP="$STATE_DIR/lhr_last_restart"
FAIL_STREAK_FILE="$STATE_DIR/lhr_fail_streak"
# Free LHR is slow/busy — wait before declaring dead; avoid restart thrash.
SETTLE_SEC="${SAMOSTROY_LHR_SETTLE:-18}"
HEALTH_RETRIES="${SAMOSTROY_LHR_HEALTH_RETRIES:-4}"
MIN_RESTART_GAP_SEC="${SAMOSTROY_LHR_MIN_RESTART_GAP:-900}" # 15 min
MAX_FAIL_STREAK_NOTIFY="${SAMOSTROY_LHR_FAIL_NOTIFY:-3}"

mkdir -p "$STATE_DIR"
touch "$LOG_FILE"

log() {
  local line
  line="$(date -Iseconds) $*"
  printf '%s\n' "$line" >>"$LOG_FILE"
  printf '%s\n' "$line"
}

rotate_log() {
  local size
  size="$(wc -c <"$LOG_FILE" 2>/dev/null || echo 0)"
  if [[ "$size" -gt "$LOG_MAX_BYTES" ]]; then
    tail -c "$((LOG_MAX_BYTES / 2))" "$LOG_FILE" >"${LOG_FILE}.tmp" || true
    mv -f "${LOG_FILE}.tmp" "$LOG_FILE"
    log "log truncated (was ${size} bytes)"
  fi
}

notify_telegram() {
  local text="$1"
  local token chat
  if [[ ! -f "$ROOT/.env" ]]; then
    return 0
  fi
  # shellcheck disable=SC1091
  token="$(grep -E '^TELEGRAM_BOT_TOKEN=' "$ROOT/.env" | head -1 | cut -d= -f2- | tr -d '\r' || true)"
  chat="$(grep -E '^TELEGRAM_CHAT_ID=' "$ROOT/.env" | head -1 | cut -d= -f2- | tr -d '\r' || true)"
  if [[ -z "${token:-}" || -z "${chat:-}" ]]; then
    return 0
  fi
  curl -sf --max-time 15 \
    -X POST "https://api.telegram.org/bot${token}/sendMessage" \
    -d "chat_id=${chat}" \
    --data-urlencode "text=${text}" >/dev/null || log "WARN telegram notify failed"
}

extract_lhr_url() {
  # Prefer recent journal; both *.lhr.life and *.app.lhr.life
  # Do NOT match api.trycloudflare.com or other non-LHR hosts.
  local raw
  raw="$(journalctl --user -u "$LHR_UNIT" -n 120 --no-pager 2>/dev/null || true)"
  printf '%s\n' "$raw" \
    | grep -oE 'https://[a-z0-9]+\.(app\.)?lhr\.life' \
    | tail -1 \
    || printf '%s\n' "$raw" \
      | grep -oE '[a-z0-9]+\.(app\.)?lhr\.life' \
      | tail -1 \
      | sed 's|^|https://|' \
    || true
}

read_saved_url() {
  if [[ -f "$URL_FILE" ]]; then
    tr -d '[:space:]' <"$URL_FILE"
  fi
}

save_url() {
  local url="$1"
  printf '%s\n' "$url" >"$URL_FILE"
  log "saved public URL → $URL_FILE : $url"
}

read_fail_streak() {
  local n=0
  if [[ -f "$FAIL_STREAK_FILE" ]]; then
    n="$(tr -d '[:space:]' <"$FAIL_STREAK_FILE" || echo 0)"
  fi
  [[ "$n" =~ ^[0-9]+$ ]] || n=0
  printf '%s' "$n"
}

set_fail_streak() {
  printf '%s\n' "$1" >"$FAIL_STREAK_FILE"
}

# Publish URL to GitHub Pages api-config.json (no Vite rebuild).
# Needs GITHUB_TOKEN in ~/.config/samostroy/github.env or ~/samostroy/.env
# → repository_dispatch samostroy_api_url. Else ASUS: deploy/sync-api-config.ps1
publish_api_config() {
  local url="$1"
  local script="$ROOT/deploy/server/publish-api-config.sh"
  local out rc
  if [[ ! -x "$script" && -f "$script" ]]; then
    chmod +x "$script" || true
  fi
  if [[ ! -f "$script" ]]; then
    log "WARN missing $script — copy from repo; use ASUS sync-api-config.ps1"
    return 1
  fi
  set +e
  out="$(bash "$script" "$url" 2>&1)"
  rc=$?
  set -e
  printf '%s\n' "$out" >>"$LOG_FILE"
  if [[ "$rc" -eq 0 ]] && grep -q 'dispatched samostroy_api_url' <<<"$out"; then
    log "published api-config via dispatch: $url"
    return 0
  fi
  if grep -qiE 'no GITHUB_TOKEN|skip publish' <<<"$out"; then
    log "WARN no GITHUB_TOKEN — Pages NOT updated; run ASUS: pwsh deploy/sync-api-config.ps1"
    return 1
  fi
  log "WARN publish-api-config failed (rc=$rc); use ASUS sync-api-config.ps1"
  return 1
}

curl_ok() {
  local url="$1"
  curl -sf --max-time 20 -o /dev/null "$url"
}

public_health_ok() {
  local base="$1"
  [[ -n "$base" ]] && curl_ok "${base%/}/health"
}

# Retry health — free LHR often returns 502 briefly while busy/throttled.
public_health_ok_retry() {
  local base="$1"
  local i
  [[ -n "$base" ]] || return 1
  for i in $(seq 1 "$HEALTH_RETRIES"); do
    if public_health_ok "$base"; then
      return 0
    fi
    sleep 3
  done
  return 1
}

docker_api_ok() {
  docker inspect -f '{{.State.Status}}' samostroy-api 2>/dev/null | grep -qx running \
    && docker inspect -f '{{.State.Health.Status}}' samostroy-postgres 2>/dev/null | grep -qx healthy \
    && curl_ok "$LOCAL_HEALTH"
}

ensure_docker() {
  if docker_api_ok; then
    return 0
  fi
  log "REPAIR docker: api/postgres/local health failed → compose up -d"
  if [[ ! -f "$COMPOSE_FILE" ]]; then
    log "ERROR missing $COMPOSE_FILE"
    return 1
  fi
  (cd "$ROOT" && docker compose up -d) || {
    log "ERROR docker compose up -d failed"
    return 1
  }
  local i
  for i in 1 2 3 4 5 6 7 8 9 10; do
    if docker_api_ok; then
      log "docker OK after repair"
      return 0
    fi
    sleep 2
  done
  log "ERROR docker still unhealthy after compose up"
  return 1
}

seconds_since_restart() {
  if [[ ! -f "$RESTART_STAMP" ]]; then
    echo 999999
    return
  fi
  local then now
  then="$(tr -d '[:space:]' <"$RESTART_STAMP" || echo 0)"
  now="$(date +%s)"
  if [[ ! "$then" =~ ^[0-9]+$ ]]; then
    echo 999999
    return
  fi
  echo $((now - then))
}

capture_and_persist_url() {
  local url old hostname_changed=0
  sleep "$SETTLE_SEC"
  url="$(extract_lhr_url)"
  if [[ -z "$url" ]]; then
    log "WARN no LHR URL in journal yet"
    return 1
  fi
  old="$(read_saved_url || true)"
  if [[ "$url" != "$old" ]]; then
    hostname_changed=1
  fi
  save_url "$url"
  if [[ "$hostname_changed" -eq 1 ]]; then
    log "hostname changed: ${old:-<none>} → $url"
    publish_api_config "$url" || true
    notify_telegram "СамоСтрой watchdog: новый public API URL
$url
api-config.json: нужен GITHUB_TOKEN на Lenovo или ASUS sync-api-config.ps1
Стабильный вариант: named CF tunnel + DNS."
  fi
  if public_health_ok_retry "$url"; then
    log "public health OK $url"
    set_fail_streak 0
    return 0
  fi
  log "WARN public /health still failing for $url after ${HEALTH_RETRIES} tries"
  return 1
}

ensure_lhr() {
  local url ago streak
  url="$(read_saved_url || true)"
  if [[ -z "$url" ]]; then
    url="$(extract_lhr_url)"
    if [[ -n "$url" ]]; then
      save_url "$url"
    fi
  fi

  if public_health_ok_retry "$url"; then
    set_fail_streak 0
    # Refresh file if journal shows a newer working hostname without restart
    local journal_url
    journal_url="$(extract_lhr_url)"
    if [[ -n "$journal_url" && "$journal_url" != "$url" ]]; then
      if public_health_ok_retry "$journal_url"; then
        log "journal has newer live URL (no restart): $url → $journal_url"
        save_url "$journal_url"
        publish_api_config "$journal_url" || true
        notify_telegram "СамоСтрой watchdog: LHR hostname сменился без рестарта
$journal_url
api-config: dispatch/ASUS sync (Vite rebuild не обязателен)."
      fi
    fi
    return 0
  fi

  # Also try journal URL before restarting (saved URL may be stale after rotation)
  local journal_url
  journal_url="$(extract_lhr_url)"
  if [[ -n "$journal_url" && "$journal_url" != "$url" ]]; then
    log "saved URL unhealthy; trying journal URL $journal_url"
    if public_health_ok_retry "$journal_url"; then
      save_url "$journal_url"
      publish_api_config "$journal_url" || true
      set_fail_streak 0
      return 0
    fi
  fi

  ago="$(seconds_since_restart)"
  if [[ "$ago" -lt "$MIN_RESTART_GAP_SEC" ]]; then
    streak="$(read_fail_streak)"
    streak=$((streak + 1))
    set_fail_streak "$streak"
    log "SKIP restart: last LHR restart ${ago}s ago (<${MIN_RESTART_GAP_SEC}s); fail_streak=$streak url=${url:-no-url}"
    if [[ "$streak" -eq "$MAX_FAIL_STREAK_NOTIFY" ]] || [[ $((streak % 6)) -eq 0 ]]; then
      notify_telegram "СамоСтрой watchdog: публичный LHR всё ещё down (${url:-no-url}), рестарт отложен (анти-thrash). LAN :8787 ок? Смотри ~/samostroy-watchdog.log. ASUS: sync-api-config.ps1"
    fi
    return 1
  fi

  log "REPAIR tunnel: public health fail (${url:-no-url}) → systemctl --user restart $LHR_UNIT"
  date +%s >"$RESTART_STAMP"
  systemctl --user restart "$LHR_UNIT" || {
    log "ERROR restart $LHR_UNIT failed"
    return 1
  }
  if capture_and_persist_url; then
    return 0
  fi
  streak="$(read_fail_streak)"
  streak=$((streak + 1))
  set_fail_streak "$streak"
  return 1
}

main() {
  rotate_log
  log "check start"
  if ! ensure_docker; then
    notify_telegram "СамоСтрой watchdog: Docker API/Postgres на Lenovo не поднялись. Смотри ~/samostroy-watchdog.log"
    log "check end FAIL docker"
    exit 1
  fi
  ensure_lhr || true
  log "check end ok=$(public_health_ok "$(read_saved_url)" && echo yes || echo no) url=$(read_saved_url || echo none)"
}

main "$@"
