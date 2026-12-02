#!/usr/bin/env bash
# Лаб. 4, крок 02: обмежена зміна у форку. Усе, що виконує чужий код, запускає ВЛАСНИК.
#
#   bash ~/sentari/scripts/lab4/step02.sh red     # доказ: новий тест на цьому коміті ЧЕРВОНИЙ
#   bash ~/sentari/scripts/lab4/step02.sh agent   # прогін агента харнеса в робочому дереві (≤ $0.50, ≤ 12 ходів)
#   bash ~/sentari/scripts/lab4/step02.sh redo    # ПОВТОР: повернути файл до HEAD, довести червоний, прогнати агента. НЕ переривати (Ctrl-C)
#   bash ~/sentari/scripts/lab4/step02.sh commit-change  # ви читаєте диф, відповідаєте «так» → коміт зміни, докази 1–3
#   bash ~/sentari/scripts/lab4/step02.sh rollback       # навчання відкоту на гілці lab4/rollback-drill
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
  commit-change)
    # 1. ВЛАСНИК читає диф рядок за рядком ДО першого прогону тестів. Скрипт далі не піде без відповіді «так».
    echo; echo "=== ДИФ ЗМІНИ (те, що зробив агент) ==="; git diff HEAD | tee -a "$LOG"
    echo; echo "=== ОНОВЛЕННЯ ДВОХ ХАРАКТЕРИЗАЦІЙНИХ ТВЕРДЖЕНЬ (патч агента, застосовуєте ви) ==="; cat "$HOME/sentari/scripts/lab4/characterization-update.patch" | tee -a "$LOG"
    echo
    read -r -p "Ви прочитали обидва диф-и рядок за рядком і можете пояснити кожен змінений рядок? (так/ні) " ANSWER
    echo "відповідь власника: $ANSWER" | tee -a "$LOG"
    [ "$ANSWER" = "так" ] || { echo "Зупиняюсь: прочитайте диф і запустіть знову." | tee -a "$LOG"; exit 4; }
    run git apply "$HOME/sentari/scripts/lab4/characterization-update.patch"
    run git add src/breaker/SamplingBreaker.ts src/breaker/SamplingBreaker.characterization.test.ts
    run git status --short
    run git commit -q -m "fix(breaker): treat minimumRps 0 as an explicit value (upstream issue #137)

Replace the truthiness check with an undefined check so minimumRps: 0 is stored as 0
instead of falling back to the default floor. Two characterization assertions about the
old behaviour are updated in the same commit, deliberately.

Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>"
    run git log --oneline -4
    run git show --stat --format='%h %an %s' HEAD
    # 2. докази 1 і 2
    run npm test
    run npx mocha --grep "issue 137"
    run npx mocha --grep "characterization"
    # 3. доказ «до / після» на вході з самого проєкту: відтворення з issue #137
    REPRO="$OUT/repro137.mjs"
    printf '%s\n' \
      "const root = process.argv[2];" \
      "const { SamplingBreaker } = await import(root + '/dist/breaker/SamplingBreaker.js');" \
      "const { CircuitState } = await import(root + '/dist/CircuitBreakerPolicy.js');" \
      "const opens = (minimumRps) => new SamplingBreaker({ threshold: 0.5, duration: 10_000, ...(minimumRps === undefined ? {} : { minimumRps }) }).failure(CircuitState.Closed);" \
      "console.log('minimumRps: 0.0001 ->', opens(0.0001));" \
      "console.log('minimumRps: 0      ->', opens(0));" \
      "console.log('minimumRps omitted ->', opens(undefined));" > "$REPRO"
    echo "--- ПІСЛЯ (це дерево, коміт зміни)" | tee -a "$LOG"
    run node "$REPRO" "$TREE"
    BEFORE="$HOME/cockatiel-before"
    echo "--- ДО (батьківський коміт, де лежить червоний тест)" | tee -a "$LOG"
    [ -d "$BEFORE" ] || run git worktree add --detach "$BEFORE" HEAD~1
    ( cd "$BEFORE" && run npm ci --ignore-scripts --no-fund && run npm run compile && run node "$REPRO" "$BEFORE" )
    run git status --short
    ;;
  rollback)
    # Навчання відкоту: ОДИН коміт зміни, на окремій гілці-доказі. Основна гілка lab4/change лишається цілою.
    CHANGE="$(git rev-parse HEAD)"
    run git log --oneline -4
    echo "коміт зміни (відкочуємо рівно його): $CHANGE" | tee -a "$LOG"
    run git switch -c lab4/rollback-drill
    ROLL_START=$(date +%s)
    run git revert --no-edit "$CHANGE"
    run git rev-parse HEAD
    run git log --oneline -5
    run npm run compile
    # спостереження 1: характеризаційні тести ЗЕЛЕНІ (з двома твердженнями про баг у початковому вигляді)
    run npx mocha --grep "characterization"
    # спостереження 2: новий тест ЧЕРВОНИЙ, і його файл НА МІСЦІ
    run npx mocha --grep "issue 137"
    run test -f src/breaker/SamplingBreaker.issue137.test.ts
    # решта проєкту без нових тестів: зелена
    run npx mocha --grep "issue 137" --invert
    echo "секунд від початку відкоту до зелених тестів: $(( $(date +%s) - ROLL_START ))" | tee -a "$LOG"
    run git switch lab4/change
    run git status --short
    ;;
  *)
    echo "Режим: red | agent | redo | commit-change | rollback"; exit 2 ;;
esac

echo
echo "Готово. Журнал: $LOG — напишіть мені «готово»."
