# Відновлений контекст: cockatiel

- Дата: 2026-12-02
- Оригінал: https://github.com/connor4312/cockatiel · мій форк: https://github.com/rsukhai/cockatiel
- Ліцензія: MIT, файл: [LICENSE](https://github.com/rsukhai/cockatiel/blob/7d53faff11ebe4d892b17b85135f7dbeb86cfd78/LICENSE) (`"license": "MIT"` у `package.json`). Автоматичне визначення GitHub ліцензію не показало (`licenseInfo` порожній), тому перевірено сам файл: «MIT License, Copyright (c) 2019 Connor Peet»
- Нульова точка (SHA базового коміту форка): `7d53faff11ebe4d892b17b85135f7dbeb86cfd78` (2026-10-29, «fix: emit execution events for admitted bulkhead calls (#134)»)
- Node у мене: v24.11.1 · Node, якого просить проєкт (`engines`): `>=22`
- Режим читання агента: **Explore** — вбудований субагент Claude Code, який лабораторна описує як «A fast, read-only agent optimized for searching and analyzing codebases», де «Write and Edit are denied». Запущено двічі (карта модуля; карта модуля зміни), конфігураційного файлу немає, підтвердження — [запис у журналі автономності](autonomy-log.md). Агент у режимі auto, який керував субагентом, у форку нічого не змінював: `git status --short` після протоколу порожній ([traces/step00-protocol.log](traces/step00-protocol.log), розділ 13). Установлення залежностей — з `--ignore-scripts` (відхилення від лабораторного протоколу: чужі скрипти встановлення не виконувались)

## 1. Що проєкт робить

Cockatiel — бібліотека TypeScript без залежностей для стійкості викликів до збоїв: політики retry, circuit breaker, timeout, bulkhead, fallback, які можна комбінувати. Вона призначена для розробників застосунків на Node.js, які обгортають нестабільні виклики; результат віддає як клас політики з методом `execute`, що повертає або кидає те, що повернула обгорнута функція. Мені потрібен модуль circuit breaker: він вирішує, коли «розімкнути ланцюг» після серії відмов, і це та сама ідея, що в моєму харнесі з Лаб. 3.

## 2. Як його запустити й протестувати

| крок | команда дослівно | код виходу | що побачив |
|---|---|---|---|
| встановлення | `npm ci --ignore-scripts --no-fund` | 0 (3 с) | 391 пакет; одне попередження про застарілий `glob@10.5.0`; `npm audit`: 18 вразливостей у залежностях розробки (2 low, 14 moderate, 1 high, 1 critical); попереджень про peer-залежності немає |
| запуск | окремого запуску немає: це бібліотека без CLI | — | точка входу `"main": "dist/index.js"` (`package.json`), `bin` і `exports` не оголошено |
| тести | `npm test` | 0 (3 с) | `rimraf dist && tsc && mocha`: **173 тести проходять за 839 мс**; далі `prettier --list-different` і `remark` теж без зауважень |
| що перевіряє CI | `npm ci`, `npm test` | — | `.github/workflows/ci.yml`, рядки 15–16; окремого лінтера немає, його роль виконує `prettier --list-different` усередині `npm test` |

Скрипти проєкту: `test`, `test:cover`, `test:unit`, `test:fmt`, `test:md`, `fmt`, `compile`, `watch`, `prepublishOnly`. Тести проєкту лежать поруч із кодом (`src/**/*.test.ts`) і запускаються з `dist/`, тому голий `npm run test:unit` без попередньої збірки дає «No test files found: dist/**/*.test.js» (це вже траплялось мені до протоколу). Повний вивід — [traces/step00-protocol.log](traces/step00-protocol.log).

## 3. Пʼять файлів, що мають значення

| файл (permalink) | чому саме він | звідки знаю |
|---|---|---|
| [src/breaker/SamplingBreaker.ts](https://github.com/rsukhai/cockatiel/blob/7d53faff11ebe4d892b17b85135f7dbeb86cfd78/src/breaker/SamplingBreaker.ts) | модуль моєї майбутньої зміни; тут вирішується, чи відкрити ланцюг за часткою відмов у вікні | issue #137; прочитав; 7 комітів в історії (`git log --follow`) |
| [src/CircuitBreakerPolicy.ts](https://github.com/rsukhai/cockatiel/blob/7d53faff11ebe4d892b17b85135f7dbeb86cfd78/src/CircuitBreakerPolicy.ts) | тримає стан «закрито / відкрито / напіввідкрито» і викликає брейкер | 19 комітів, третій серед файлів `src/` за частотою змін; граф залежностей |
| [src/breaker/Breaker.ts](https://github.com/rsukhai/cockatiel/blob/7d53faff11ebe4d892b17b85135f7dbeb86cfd78/src/breaker/Breaker.ts) | контракт `IBreaker` і повторний експорт трьох реалізацій | граф залежностей (madge); прочитав |
| [src/breaker/CountBreaker.ts](https://github.com/rsukhai/cockatiel/blob/7d53faff11ebe4d892b17b85135f7dbeb86cfd78/src/breaker/CountBreaker.ts) | сусідня реалізація з тими самими опціями, але з коректною перевіркою; зразок для порівняння | прочитав |
| [src/breaker/SamplingBreaker.test.ts](https://github.com/rsukhai/cockatiel/blob/7d53faff11ebe4d892b17b85135f7dbeb86cfd78/src/breaker/SamplingBreaker.test.ts) | єдині тести модуля: 10 тестів у трьох групах | прочитав; `grep minimumRps` |

## 4. Карта залежностей модуля зміни

Модуль: `src/breaker/SamplingBreaker.ts` (разом із `src/CircuitBreakerPolicy.ts`).

Команди дослівно:

```
npx --yes madge@8.0.0 --extensions ts --ts-config tsconfig.json src/breaker/SamplingBreaker.ts
npx --yes madge@8.0.0 --extensions ts --ts-config tsconfig.json --circular src
npx --yes dependency-cruiser@18.7.0 --no-config --ts-config tsconfig.json --output-type text src/breaker src/CircuitBreakerPolicy.ts
```

Звіт: у [traces/step00-protocol.log](traces/step00-protocol.log), розділ 10. Окремих файлів звіту залежностей у форку немає: вивід інструментів записано в журнал протоколу, а у форк запушено лише гілки кроків 01–02.

- `SamplingBreaker.ts` імпортує: `../CircuitBreakerPolicy.ts` (значення enum `CircuitState`) і `Breaker.ts` (інтерфейс `IBreaker`).
- `SamplingBreaker.ts` імпортується з: `Breaker.ts` (повторний експорт) і власного тесту; через `Breaker.ts` він потрапляє в публічний `src/index.ts`. У коді `src/` його ніхто не створює, його передає користувач бібліотеки.
- Цикли: **є**. madge знайшов 18 циклів на весь `src`, і чотири з них — наш модуль: `CircuitBreakerPolicy.ts ↔ breaker/Breaker.ts`, `Breaker.ts ↔ SamplingBreaker.ts`, а також `CircuitBreakerPolicy.ts > Breaker.ts > SamplingBreaker.ts` і `Policy.ts ↔ CircuitBreakerPolicy.ts`. Тести при цьому проходять.
- Обмеження інструмента: `dependency-cruiser` у форматі `text` вивів лише ребра від `CircuitBreakerPolicy.ts` і не вивів ребер файлів теки `src/breaker`; тому карту модуля зведено за madge.

## 5. Як воно працює — три перевірені твердження

1. **Нуль у `minimumRps` обробляється як «не задано».** У конструкторі стоїть `if (minimumRps)`, тому `0` потрапляє в гілку за замовчуванням (поріг, за якого потрібно 5 відмов на секунду, поділені на частку відмов). — [SamplingBreaker.ts#L87](https://github.com/rsukhai/cockatiel/blob/7d53faff11ebe4d892b17b85135f7dbeb86cfd78/src/breaker/SamplingBreaker.ts#L87) (гілка за замовчуванням — `#L89-L92`) — перевірив: відкрив рядки 71–93. За `git blame -w -C` цей рядок написано в першому коміті модуля `2fa5d850` («feat: implement circuit breaker», 2019-11-17), тож це не наслідок пізнішого рефакторингу.
2. **Поріг мінімальної частоти запитів стоїть перед порогом відмов, і нульовий поріг цю перевірку прибрав би.** `failure()` спершу записує невдачу, потім порівнює `total < this.duration * this.minimumRpms`; лише якщо вибірки достатньо, перевіряє `currentFailures > threshold * total`. Оскільки `total` після запису не менший за 1, за `minimumRpms = 0` перша умова ніколи не спрацює. — [SamplingBreaker.ts#L123](https://github.com/rsukhai/cockatiel/blob/7d53faff11ebe4d892b17b85135f7dbeb86cfd78/src/breaker/SamplingBreaker.ts#L123) і [#L130](https://github.com/rsukhai/cockatiel/blob/7d53faff11ebe4d892b17b85135f7dbeb86cfd78/src/breaker/SamplingBreaker.ts#L130) — перевірив: відкрив рядки 110–135 (висновок про нуль — арифметика з цих рядків, прогоном я його не перевіряв).
3. **Сусідній `CountBreaker` ту саму ситуацію обробляє правильно.** Опція має значення за замовчуванням через деструктурування (`minimumNumberOfCalls = size`), яке спрацьовує лише на `undefined`, а далі явно відкидаються значення менші за 1. — [CountBreaker.ts#L69](https://github.com/rsukhai/cockatiel/blob/7d53faff11ebe4d892b17b85135f7dbeb86cfd78/src/breaker/CountBreaker.ts#L69) і [#L76-L80](https://github.com/rsukhai/cockatiel/blob/7d53faff11ebe4d892b17b85135f7dbeb86cfd78/src/breaker/CountBreaker.ts#L76-L80) — перевірив: відкрив рядки 66–82.

Додатково перевірено: документація каже лише про значення за замовчуванням, а про `0` мовчить — [readme.md#L689](https://github.com/rsukhai/cockatiel/blob/7d53faff11ebe4d892b17b85135f7dbeb86cfd78/readme.md#L689); жоден тест модуля не передає `minimumRps: 0` (у тестах значення лише `5` і `3`, `grep minimumRps src/breaker/SamplingBreaker.test.ts`).

## 6. Зони ризику

| зона | чим підтверджено | чому це ризик для зміни кроку 02 |
|---|---|---|
| Конструктор `SamplingBreaker` (рядки 71–93) | 7 комітів в історії; у функціях реалізації немає попереджень `complexity` і `max-lines-per-function` (ESLint на `dist`, розділ 12 журналу); дублювання 0% (jscpd, розділ 11) | сам код простий, ризик не в складності, а в тому, що **немає жодного тесту на нуль чи інші межі** `minimumRps`: від'ємне значення теж іде в гілку «задано» (за рядками 87–88, не перевірено прогоном) |
| Цикл імпортів `CircuitBreakerPolicy ↔ Breaker ↔ SamplingBreaker` | madge, цикли 9, 13, 14 | зміна імпортів у цьому місці могла б змінити порядок завантаження; моя зміна імпортів не торкається, але саме тому вона має лишитись на одному рядку |
| Сеттер стану `SamplingBreaker` (рядки 62–64) | `Object.assign(this, structuredClone(value))` без перевірки вхідного значення (за `git blame`, останній коміт 2026-05-24) | стан відновлюється з довільного значення; зміна опції `minimumRps` не має зачіпати цей шлях |
| Вікна відліку (`rotateWindow`) | прочитано (за твердженням субагента, мною повністю не перевірено) | підміна мінімального порогу змінює момент, коли ланцюг відкривається, тож тест кроку 01 має чекати точної умови, а не «приблизно» |

## 7. Три питання, на які я відповіді не знайшов

1. **Що автор бібліотеки хоче від `minimumRps: 0`?** Issue #137 стверджує «без порогу», але коментарів у ньому немає (0), а JSDoc і README про нуль мовчать. Де шукав: `SamplingBreaker.ts` (JSDoc, рядки 22–26), `readme.md`, сторінка issue. Що блокує: відповідь можуть дати лише супровідники проєкту.
2. **Чи безпечні цикли імпортів у зібраному ESM-коді?** Статично madge їх бачить, тести проходять, але чи не змінює порядок завантаження збірка в `dist/`, я не перевіряв. Де шукав: madge, `package.json`, `tsconfig.json`. Що блокує: потрібна перевірка зібраного `dist/` у Node, а цього кроку в протоколі немає.
3. **Що відбувається на межах після виправлення?** Наприклад, округлення розміру вікна при дуже малій тривалості або поведінка ротації, коли між викликами минуло значно більше за розмір вікна (за прочитаним, ротація зсувається на один слот за виклик). Де шукав: `SamplingBreaker.ts` (конструктор, `push`, `rotateWindow`), тести. Що блокує: прочитаного замало, потрібен прогін характеризаційного тесту.

## Походження зміни, яку я збираюся робити

Основа кроку 02 — відкритий issue [#137 «SamplingBreaker: minimumRps: 0 is treated as unset»](https://github.com/connor4312/cockatiel/issues/137) (створено 2026-11-27, коментарів немає). У тексті issue автор прямо зазначає, що його написав ШІ-агент, а відтворення виконано на `master` `7d53faf` перед публікацією. Тому тут його опис я не приймаю на віру: поведінку має підтвердити мій характеризаційний тест на кроці 01. Зміна робиться лише у моєму форку, в оригінальний репозиторій нічого не надсилається.

## 8. Перевірка одногрупником

Хто: **не проводилась** · дата: 2026-12-02
За рішенням власника перевірку одногрупником на цьому кроці пропущено. Тому пункт критеріїв «Готово, коли» про перевірку на одногрупникові для кроку 00 **не виконано**; розбіжність між тим, що я не знайшов, і тим, на чому спіткнувся б інший читач, лишається неперевіреною. Взаємну перевірку відтворюваності всього пакета (крок 08) це не скасовує.
