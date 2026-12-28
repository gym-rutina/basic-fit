# Gym Rutina — Positioning

The base idea of the app, and approved copy for websites, app stores and promo material.

## Core idea

Everything needed to train well already exists:

- **the gym**, full of machines;
- **an AI** (ChatGPT, Claude, …) that can write a training program;
- **manufacturer guides and videos** for every machine;
- **a phone** in your pocket.

What's missing is the thing that ties them together. **Gym Rutina is that harness.** It knows your club's equipment, turns an AI-written plan into a clear workout, and tracks every set, weight and session: offline, with no account and nothing new to buy.

Gym Rutina is a **meta fitness app**. It doesn't compete with the tools the user already has. It sits on top of them and makes them work as one.

## Product principle

> **Gym Rutina is a harness, not a replacement.**
> We don't rebuild what already exists. We connect it.

In practice:

- **No AI of our own.** We work with any AI through the prompt and `rutina.json` (see `docs/llm-rutina-prompt.*.md`).
- **No video or instruction library of our own.** We use the manufacturer's material.
- **No backend or account required.** Training works offline, and you can back it up to a file. The published app is connected: it offers an optional account and opt-in sync (off unless you turn it on), and with a club selected it sends anonymous equipment reports. See "Optional backend" in `README.md`.

Use this filter for every new feature: *does it connect what the user already has more simply than before?* If it replaces one of those tools instead, it doesn't belong in the app.

## Taglines

| Use | Tagline | Chars |
|---|---|---|
| Website hero (headline) | **Your AI writes it. Your gym runs it.** | 36 |
| Website hero (subline), screenshots, banners | **Harness your Gym Rutina.** | 24 |
| App Store subtitle (≤ 30) | Your AI writes. Your gym runs. | 30 |

Notes:

- "Harness your Gym Rutina" is a play on words: it means "take control of your gym routine" and it also names the product. Don't put it in the App Store subtitle, because the app name is already indexed and the subtitle would just repeat it.
- In Spanish, *rutina* is an everyday word, so the pun works even better there.

### Website hero

> # Your AI writes it. Your gym runs it.
> Harness your Gym Rutina.

## Copy by language

The app's six languages (EN, ES, BE, FR, NL, DE), plus RU.

### EN

- **Process:** Your AI writes it. Your gym runs it.
- **Pun:** Harness your Gym Rutina.
- **One-liner:** Gym Rutina is the meta fitness app: it doesn't replace your tools, it harnesses them.
- **Short description (≤ 80):** You have the gym, the AI and the phone. Gym Rutina harnesses them.
- **Paragraph:**
  > Gym Rutina is a meta fitness app. Everything you need to train already exists: a gym full of machines, an AI that can write your program, manufacturer guides for every exercise, and a phone in your pocket. Gym Rutina is the harness that ties them together. It knows your club's equipment, turns an AI-written plan into a clear workout, and tracks every set, weight and session. Offline, no account, nothing new to buy.

### ES

- **Process:** Tu IA la escribe. Tu gym la ejecuta.
- **Pun:** Domina tu Gym Rutina.
- **One-liner:** Gym Rutina es la meta-app de fitness: no sustituye tus herramientas, las conecta.
- **Short description (≤ 80):** Ya tienes el gimnasio, la IA y el móvil. Gym Rutina los une en una rutina.
- **Paragraph:**
  > Gym Rutina es una meta-app de fitness. Todo lo que necesitas para entrenar ya existe: un gimnasio lleno de máquinas, una IA que escribe tu programa, las guías del fabricante para cada ejercicio y un móvil en tu bolsillo. Gym Rutina es lo que lo une todo. Conoce el equipamiento de tu club, convierte el plan de la IA en un entrenamiento claro y registra cada serie, peso y sesión. Sin conexión, sin cuenta, sin comprar nada nuevo.

### BE

- **Process:** Твой ШІ піша. Твая зала выконвае.
- **Pun:** Вазьмі сваю руціну пад кантроль.
- **One-liner:** Gym Rutina — мета-фітнес-праграма: яна не замяняе твае інструменты, а звязвае іх.
- **Short description (≤ 80):** Зала, ШІ і тэлефон у цябе ўжо ёсць. Gym Rutina звязвае іх разам.
- **Paragraph:**
  > Gym Rutina — мета-фітнес-праграма. Усё для трэніровак ужо існуе: зала з трэнажорамі, ШІ, які напіша праграму, інструкцыі вытворцы да кожнага практыкавання і тэлефон у кішэні. Gym Rutina звязвае гэта разам. Праграма ведае абсталяванне твайго клуба, ператварае план ад ШІ ў зразумелую трэніроўку і запісвае кожны падыход, вагу і занятак. Працуе афлайн, без рэгістрацыі і без лішніх пакупак.

### FR

- **Process:** Ton IA l'écrit. Ta salle l'exécute.
- **Pun:** Maîtrise ta Gym Rutina.
- **One-liner:** Gym Rutina est la méta-app fitness : elle ne remplace pas tes outils, elle les relie.
- **Short description (≤ 80):** Tu as la salle, l'IA et le téléphone. Gym Rutina les fait travailler ensemble.
- **Paragraph:**
  > Gym Rutina est une méta-app fitness. Tout ce qu'il faut pour s'entraîner existe déjà : une salle pleine de machines, une IA qui écrit ton programme, les guides du fabricant pour chaque exercice et un téléphone dans ta poche. Gym Rutina relie le tout. L'app connaît l'équipement de ton club, transforme le plan de l'IA en séance claire et enregistre chaque série, chaque charge et chaque séance. Hors ligne, sans compte, rien de plus à acheter.

### NL

- **Process:** Je AI schrijft het. Je gym voert het uit.
- **Pun:** Neem je Gym Rutina in handen.
- **One-liner:** Gym Rutina is de meta-fitnessapp: hij vervangt je tools niet, hij verbindt ze.
- **Short description (≤ 80):** Je hebt de gym, de AI en je telefoon. Gym Rutina laat ze samenwerken.
- **Paragraph:**
  > Gym Rutina is een meta-fitnessapp. Alles wat je nodig hebt om te trainen bestaat al: een gym vol toestellen, een AI die je schema schrijft, handleidingen van de fabrikant voor elke oefening en een telefoon in je zak. Gym Rutina verbindt het allemaal. De app kent de toestellen in jouw club, maakt van het AI-schema een duidelijke training en houdt elke set, elk gewicht en elke sessie bij. Offline, zonder account, niets extra's te kopen.

### DE

- **Process:** Deine KI schreibt ihn. Dein Gym setzt ihn um.
- **Pun:** Nimm deine Gym Rutina in die Hand.
- **One-liner:** Gym Rutina ist die Meta-Fitness-App: Sie ersetzt deine Tools nicht, sie verbindet sie.
- **Short description (≤ 80):** Gym, KI und Handy hast du schon. Gym Rutina lässt sie zusammenarbeiten.
- **Paragraph:**
  > Gym Rutina ist eine Meta-Fitness-App. Alles, was du zum Trainieren brauchst, gibt es schon: ein Gym voller Geräte, eine KI, die deinen Plan schreibt, Herstelleranleitungen für jede Übung und ein Handy in der Tasche. Gym Rutina verbindet alles miteinander. Die App kennt die Geräte deines Clubs, macht aus dem KI-Plan ein klares Training und erfasst jeden Satz, jedes Gewicht und jede Einheit. Offline, ohne Konto, nichts Neues zu kaufen.

### RU

- **Process:** ИИ пишет. Зал выполняет.
- **Pun:** Возьми свою рутину под контроль.
- **One-liner:** Gym Rutina — мета-фитнес-приложение: оно не заменяет твои инструменты, а связывает их.
- **Short description (≤ 80):** Зал, ИИ и телефон у тебя уже есть. Gym Rutina собирает их в одну систему.
- **Paragraph:**
  > Gym Rutina — мета-фитнес-приложение. Всё для тренировок уже существует: зал с тренажёрами, ИИ, который напишет программу, инструкции производителя к каждому упражнению и телефон в кармане. Gym Rutina связывает это вместе. Приложение знает оборудование твоего клуба, превращает план от ИИ в понятную тренировку и записывает каждый подход, вес и занятие. Работает офлайн, без регистрации и без лишних покупок.

## Store and brand cautions

- **"Meta".** Many readers will take it as a reference to Meta, the company. Keep it out of titles and subtitles and use it only in body copy, where the context makes the meaning clear.
- **"Basic-Fit".** It's a third-party trademark. Don't put it in the app name, subtitle, icon or screenshots. If you need to say it at all, phrase it neutrally in body copy (for example, "works with equipment found in popular gym chains"); otherwise stores may reject the listing.
- **Store limits:** App Store subtitle ≤ 30 characters; Google Play short description ≤ 80 characters. Check the length of translated lines before you submit.
