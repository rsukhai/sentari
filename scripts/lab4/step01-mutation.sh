#!/usr/bin/env bash
# Лаб. 4, крок 01: мутаційний прогін Stryker по області SamplingBreaker. Запускає ВЛАСНИК.
#
#   bash ~/sentari/scripts/lab4/step01-mutation.sh install   # один раз: ставить Stryker на гілці lab4/tools
#   bash ~/sentari/scripts/lab4/step01-mutation.sh run       # сам прогін; тривалість міряється і пишеться в журнал
#   bash ~/sentari/scripts/lab4/step01-mutation.sh run2      # повторний ПОВНИЙ прогін (--force) після нових тестів
#
# Журнал: ~/lab4-step01-output/mutation-<режим>.log. Залежності ставляться ЛИШЕ на гілці lab4/tools:
# вона не зливається, тож package.json і lock-файл кроку 02 лишаються чужими, як були.
set -u

MODE="${1:-run}"
FORK="${FORK:-$HOME/cockatiel-lab4}"
OUT="$HOME/lab4-step01-output"
LOG="$OUT/mutation-$MODE.log"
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

BRANCH="$(git branch --show-current)"
echo "режим: $MODE · гілка: $BRANCH · HEAD: $(git rev-parse --short HEAD)" | tee -a "$LOG"
if [ "$BRANCH" != "lab4/tools" ]; then
  echo "Очікувалась гілка lab4/tools (зараз $BRANCH). Зупиняюсь, щоб не змінити чужі залежності не там." | tee -a "$LOG"
  exit 3
fi

case "$MODE" in
  install)
    run node --version
    run npm install --save-dev --ignore-scripts --no-fund @stryker-mutator/core@10.0.0 @stryker-mutator/typescript-checker@10.0.0
    run npx stryker --version
    run git status --short
    ;;
  run)
    run git status --short
    # те саме, що надрукував би генератор: npx stryker run; повторні прогони — з --incremental
    run npx stryker run
    run ls -la reports/mutation
    run git status --short
    ;;
  run2)
    # --force: перерахувати всіх мутантів, а не лише змінених за incremental-файлом, щоб число було порівнянним
    run git status --short
    run npx stryker run --force
    run ls -la reports/mutation
    run git status --short
    ;;
  *)
    echo "Режим: install | run | run2"; exit 2 ;;
esac

echo
echo "Готово. Журнал: $LOG — напишіть мені «готово»."
