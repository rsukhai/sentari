#!/usr/bin/env bash
# Лаб. 4, крок 00: «протокол першої години» для форка чужого проєкту.
# Запускає ВЛАСНИК у своєму терміналі (агентові запуск чужого коду відхилив захист Claude Code).
# Кожна команда пишеться в журнал дослівно разом із кодом виходу й тривалістю.
#
#   bash ~/sentari/scripts/lab4/step00-protocol.sh
#
# Журнал: ~/lab4-step00-output/protocol.log (поза обома репозиторіями: у ньому можуть бути
# фрагменти чужого коду). Установлення — з --ignore-scripts: чужі скрипти встановлення не виконуються.
set -u

FORK="${FORK:-$HOME/cockatiel-lab4}"
OUT="${OUT:-$HOME/lab4-step00-output}"
LOG="$OUT/protocol.log"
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
  return 0
}

section() { printf '\n\n########## %s\n' "$*" | tee -a "$LOG"; }

section "0. нульова точка"
run git rev-parse HEAD
run git status --short
run git remote -v

section "1. версії"
run node --version
run npm --version
run node -e 'console.log(JSON.stringify(require("./package.json").engines || "engines не оголошено"))'

section "2. встановлення (є package-lock.json → npm ci)"
run npm ci --ignore-scripts --no-fund

section "3. тести (npm test збирає dist, потім mocha, формат і markdown)"
run npm test

section "4. що проєкт уміє запускати"
run node -e 'console.log(JSON.stringify(require("./package.json").scripts, null, 2))'

section "5. точки входу"
run node -e 'const p=require("./package.json");console.log(JSON.stringify({main:p.main,types:p.types,exports:p.exports,bin:p.bin},null,2))'

section "6. що перевіряє CI"
run ls .github/workflows
run grep -n "run:" .github/workflows/ci.yml

section "7. історія: що змінювалося найчастіше"
git log --format=format: --name-only | grep -v '^$' | sort | uniq -c | sort -rn | head -10 | tee -a "$LOG"
run git log --follow --format='%h %ad %an %s' --date=short -- src/breaker/SamplingBreaker.ts
run git log --follow --format='%h %ad %an %s' --date=short -- src/CircuitBreakerPolicy.ts
run git log --format='%h %ad %s' --date=short --grep='prettier\|format\|reformat\|style'

section "8. історія: хто написав ці рядки (-w ігнорує пробіли, -C — переноси)"
run git blame -w -C -L "60,130" --date=short -- src/breaker/SamplingBreaker.ts

section "9. версії інструментів: спершу --help (прапорців не вгадуємо)"
run npx --yes dependency-cruiser@18.7.0 --help
run npx --yes madge@8.0.0 --help
run npx --yes jscpd@5.4.2 --help

section "10. карта залежностей модуля зміни: src/breaker і src/CircuitBreakerPolicy.ts"
run npx --yes dependency-cruiser@18.7.0 --no-config --ts-config tsconfig.json --output-type text src/breaker src/CircuitBreakerPolicy.ts
run npx --yes madge@8.0.0 --extensions ts --ts-config tsconfig.json --circular src
run npx --yes madge@8.0.0 --extensions ts --ts-config tsconfig.json src/breaker/SamplingBreaker.ts

section "11. дублювання коду (нічого не виправляємо)"
run npx --yes jscpd@5.4.2 src --reporters console --ignore "**/*.test.ts"

section "12. складність: правила ядра ESLint на зібраному dist (без плагінів і без зміни чужого package.json)"
run npx --yes eslint@10.13.0 --no-config-lookup --rule '{"complexity":["warn",10],"max-lines-per-function":["warn",50]}' dist

section "13. стан форка після протоколу (має бути чистим)"
run git status --short

echo
echo "Готово. Журнал: $LOG"
echo "Надішліть мені лише слова «готово»: файл я прочитаю сам."
