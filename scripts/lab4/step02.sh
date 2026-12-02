#!/usr/bin/env bash
# Лаб. 4, крок 02: обмежена зміна у форку. Усе, що виконує чужий код, запускає ВЛАСНИК.
#
#   bash ~/sentari/scripts/lab4/step02.sh red     # доказ: новий тест на цьому коміті ЧЕРВОНИЙ
#   bash ~/sentari/scripts/lab4/step02.sh agent   # прогін агента харнеса в робочому дереві (≤ $0.50, ≤ 12 ходів)
#   bash ~/sentari/scripts/lab4/step02.sh redo    # ПОВТОР: повернути файл до HEAD, довести червоний, прогнати агента. НЕ переривати (Ctrl-C)
#
# Журнал: ~/lab4-step02-output/<режим>.log (дослівно, з кодами виходу).
set -u

MODE="${1:-red}"
TREE="${CHANGE_TREE:-$HOME/cockatiel-change}"
OUT="$HOME/lab4-step02-output"
LOG="$OUT/$MODE.log"
mkdir -p "$OUT"
: > "$LOG"

run() {
  local started code
  printf '\n$ %s\n' "$*" | tee -a "$LOG"
  started=$(date +%s)
  "$@" >> "$LOG" 2>&1
  code=$?
  printf '[код виходу: %s, секунд: %s]\n' "$code" "$(( $(date +%s) - started ))" | tee -a "$LOG"
}

[ -d "$TREE" ] || { echo "Немає робочого дерева $TREE"; exit 2; }
cd "$TREE" || exit 2
echo "режим: $MODE · дерево: $TREE · гілка: $(git branch --show-current) · HEAD: $(git rev-parse --short HEAD)" | tee -a "$LOG"
if [ "$(git branch --show-current)" != "lab4/change" ]; then
  echo "Очікувалась гілка lab4/change. Зупиняюсь." | tee -a "$LOG"; exit 3
fi

case "$MODE" in
  red)
    run git log --oneline -4
    run npm ci --ignore-scripts --no-fund
    run npm run compile
    # очікуємо ЧЕРВОНИЙ: 2 тести з «issue 137» мають впасти
    run npx mocha --grep "issue 137"
    run git status --short
    ;;
  agent)
    run git status --short
    run claude --version
    # драйвер лежить у sentari: він викликає runTask харнеса Лаб. 3 і пише артефакти в docs/lab4/traces/change-run/
    ( cd "$HOME/sentari" && printf '\n$ npx tsx scripts/lab4/run-change.ts\n' | tee -a "$LOG" && npx tsx scripts/lab4/run-change.ts >> "$LOG" 2>&1; echo "[код виходу: $?]" | tee -a "$LOG" )
    run git status --short
    run git diff HEAD
    ;;
  redo)
    # Перший прогін було перервано, і агент устиг змінити файл ДО «червоного» етапу, тому доказ «червоний» був недійсний.
    # Тут усе в одному місці й у правильному порядку: чисте дерево → червоний → агент.
    run git status --short
    run git restore --staged --worktree -- src/breaker/SamplingBreaker.ts
    run git status --short
    run npm run compile
    # очікуємо ЧЕРВОНИЙ: код виходу не 0, два тести з «issue 137» падають
    run npx mocha --grep "issue 137"
    run claude --version
    ( cd "$HOME/sentari" && printf '\n$ npx tsx scripts/lab4/run-change.ts\n' | tee -a "$LOG" && npx tsx scripts/lab4/run-change.ts >> "$LOG" 2>&1; echo "[код виходу: $?]" | tee -a "$LOG" )
    run git status --short
    run git diff HEAD
    ;;
  *)
    echo "Режим: red | agent | redo"; exit 2 ;;
esac

echo
echo "Готово. Журнал: $LOG — напишіть мені «готово»."
