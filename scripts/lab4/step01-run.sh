#!/usr/bin/env bash
# Лаб. 4, крок 01: прогін характеризаційних тестів у форку. Запускає ВЛАСНИК у своєму терміналі.
#
#   bash ~/sentari/scripts/lab4/step01-run.sh observe   # етап 1: хибні очікування, падіння показують правду
#   bash ~/sentari/scripts/lab4/step01-run.sh verify    # етап 2: набір має бути зеленим на незміненому коді
#
# Журнал: ~/lab4-step01-output/<режим>.log (дослівно, з кодами виходу). Нічого не встановлюється.
set -u

MODE="${1:-observe}"
FORK="${FORK:-$HOME/cockatiel-lab4}"
BASE="7d53faff11ebe4d892b17b85135f7dbeb86cfd78"
OUT="$HOME/lab4-step01-output"
LOG="$OUT/$MODE.log"
mkdir -p "$OUT"
: > "$LOG"
cd "$FORK" || { echo "Немає $FORK"; exit 2; }

run() {
  local started code
  printf '\n$ %s\n' "$*" | tee -a "$LOG"
  started=$(date +%s)
  "$@" >> "$LOG" 2>&1
  code=$?
  printf '[код виходу: %s, секунд: %s]\n' "$code" "$(( $(date +%s) - started ))" | tee -a "$LOG"
}

echo "режим: $MODE · гілка: $(git branch --show-current) · HEAD: $(git rev-parse --short HEAD)" | tee -a "$LOG"

case "$MODE" in
  observe)
    run git status --short
    run npx tsc
    # лише наш файл; падіння — очікувані, вони містять фактичні значення
    run npx mocha dist/breaker/SamplingBreaker.characterization.test.js
    ;;
  verify)
    # 1. доказ, що реалізація недоторкана: у дифі проти нульової точки лише тести
    run git diff --stat "$BASE"
    run git diff --name-only "$BASE"
    # 2. прогін на незміненому коді
    run npm test
    # 3. покриття області: nyc уже є в проєкті
    run npx nyc --reporter=text --exclude '**/*.test.{ts,js}' npm run test:unit
    # 4. час останньої зміни тестів
    run git log --oneline -- src/breaker/SamplingBreaker.test.ts
    run git status --short
    ;;
  *)
    echo "Режим: observe | verify"; exit 2 ;;
esac

echo
echo "Готово. Журнал: $LOG — напишіть мені «готово»."
