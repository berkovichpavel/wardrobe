<div align="center">

# Wardrobe

**A personal fitting room that runs on your own computer.**<br>
Photograph yourself and your clothes once, then change outfits instantly, as in a game.

**English** · [Русский](README.ru.md)

[![Bun](https://img.shields.io/badge/Bun-1.4-14151a?logo=bun)](https://bun.sh)
[![TypeScript](https://img.shields.io/badge/TypeScript-7-3178c6?logo=typescript&logoColor=white)](https://www.typescriptlang.org)
![macOS, Windows, Linux](https://img.shields.io/badge/macOS_%7C_Windows_%7C_Linux-555)
![No API keys](https://img.shields.io/badge/API_keys-none-1c7a4d)
[![MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)

<img src="docs/fitting.webp" width="900" alt="Changing sweaters and jackets on the figure, turning it, laying the outfit out flat">

[**▶ Watch the 48-second tour**](docs/tour.mp4) · [Try the demo](#try-the-demo) · [Features](#features) · [Set up your own](#set-up-your-own) · [How it works](#how-it-works)

</div>

---

Pictures and advice come from ChatGPT through **your own subscription**, using Codex. If you like, Claude can be a second adviser, through a Claude subscription. There are no API keys and no separate bill. A garment is drawn once, in a minute or two; after that changing clothes happens in the browser and uses nothing.

## Try the demo

A ready wardrobe of a made-up person. Nothing to photograph, nothing to generate, no ChatGPT needed:

```bash
bun install
bun run demo
```

Open http://localhost:4601, pick a language and play: change clothes, turn the figure, open a packed trip, read advice on a leather jacket. The demo works on a copy in `demo/`, so you cannot break it. Delete that folder to start afresh.

## Features

| | |
| --- | --- |
| 👕 [Fitting room](#-fitting-room) | Any combination on your own figure, from four sides |
| 🌦 [What to wear today](#-what-to-wear-today) | Up to three outfits for the weather and the occasion |
| 🛍 [Shopping](#-shopping) | Finds in shops, tried on you before you buy |
| 🧳 [Packing](#-packing) | An outfit for every day of a trip and a checklist |
| 💈 [Haircuts](#-haircuts) | New hair and beard on your own face |
| 📸 [Photo and 360°](#-photo-and-360) | A finished picture of an outfit, and a full turn |
| 🌍 [Languages and themes](#-languages-and-themes) | English, Russian, Polish; light, grey, dark |

### 👕 Fitting room

The app makes a figure of you with four views and cuts every garment out to fit it. The browser then puts the layers together: a T-shirt shows in the neck of a sweater and below its hem, a jacket opens on what is under it, trousers fall on the shoes.

- **On me** shows the outfit worn, **Outfit** lays the same things out flat.
- Press a garment beside the figure to take it off for a moment and see what is under it.
- Tuck a T-shirt in, tuck it loosely or leave it out. The app remembers it for each garment.
- Clothes hang in a closet with shelves. What is in the wash stays out of new outfits until you take it back.

### 🌦 What to wear today

<img src="docs/today.webp" width="900" alt="Asking for an outfit for a gallery and dinner, then trying on three suggestions">

Type or dictate the occasion. The stylist chooses from your own closet by written descriptions of the clothes, then looks at the outfits on your figure and mends what does not work. Mark what you wore, and it will not repeat itself for a week.

### 🛍 Shopping

<img src="docs/shopping.webp" width="900" alt="Shorts and jeans found in shops, shown on the figure with the clothes already owned">

It looks through your favourite shops, or beyond them, for up to six things that go with what you have. The best two are tried on you at once, each with three to five outfits from your own clothes and an honest verdict: worth buying, worth a thought, better not.

- Prices are checked against the shop's page when the shop allows it.
- ♡ teaches it your taste. What you remove does not come back.
- With your measurements it tells you which size to take, if the shop has a size table.
- Saw something yourself? **Check before buying** does the same for any picture.

<details>
<summary>Measurements: every field is optional</summary>
<br>
<img src="docs/measurements.webp" width="380" alt="A form with height, weight, chest, waist and other measurements">
</details>

### 🧳 Packing

<img src="docs/packing.webp" width="900" alt="A trip to Gdańsk: outfits for each day by the weather, then a checklist with ticks">

Say where, when and why you are going. You get an outfit for every day by the forecast, and one list for the bag: how many socks and T-shirts, documents, electronics, first aid for trips abroad, and what is worth buying before you leave. After the trip write what was missing or unnecessary, and the next list takes it into account.

### 💈 Haircuts

<img src="docs/haircuts.webp" width="300" align="right" alt="Four haircuts and beards tried on the same face">

Four haircuts with beards on your own face, with a word on what each one does for it and which one it would pick.

The one you try on is drawn from all sides. Then you can put it on and take it off with any clothes.

Had a real haircut? **Update the face** redraws only the head. Your clothes stay fitted.

<br clear="right">

### 📸 Photo and 360°

<img src="docs/turn.webp" width="200" align="right" alt="A full turn of the figure in a down jacket">

**Make a photo** turns an outfit you like into one finished picture with real folds, shadows and seams. **Make a 360°** adds twelve frames around it, and you can spin the figure with the mouse.

The Outfits tab shows each finished look layer by layer: complete, without the jacket, without the sweater.

<br clear="right">

<details>
<summary>The Outfits tab</summary>
<br>
<img src="docs/outfits.webp" width="900" alt="One look shown in three layers">
</details>

### 🌍 Languages and themes

<img src="docs/languages.webp" width="900" alt="Switching to the dark theme and to Russian">

The app asks for a language on the first visit and generates names and advice only in that one. When you switch, a **Translate** button does the rest once: text only, no pictures are redrawn. After that switching is instant. The theme can follow the time of day or the weather outside.

## Set up your own

You need a ChatGPT plan that includes Codex, and a computer: Mac, Windows or Linux. A Mac can run it directly, as below. Windows, Linux and a server run it [in Docker](#in-docker-windows-linux-a-server).

For a Mac without Docker:

- the ChatGPT app, signed in to a plan that includes Codex
- [Bun](https://bun.sh) and [ffmpeg](https://ffmpeg.org)

```bash
bun install
bun start
```

Open http://localhost:4600 and add photos of yourself, then of your clothes. The page http://localhost:4600/guide shows how to take them, with examples.

| Photo of | How |
| --- | --- |
| **You** | Full length, camera at chest height, arms slightly away, close-fitting clothes, even light. One from behind helps. |
| **A garment** | Alone on a plain light background, spread flat, shot from straight above. |
| **A garment on you** | Optional, but it shows the real length and width. |

Sides that no photo shows are guessed.

### In Docker: Windows, Linux, a server

One image for Intel and ARM, with everything inside. You need [Docker](https://docs.docker.com/get-started/get-docker/).

**1. Start it.** Take `compose.yaml` and `.env.example` from here, copy the second to `.env` and write a password of at least 12 characters in it. Then:

```bash
docker compose up -d
```

**2. Allow sign-in by code in ChatGPT.** It is off by default. Open [ChatGPT → Settings → Security](https://chatgpt.com/settings/security) and turn on device code sign-in for Codex, at the bottom of the page. In a workspace of a company its admin may have to allow it.

**3. Connect ChatGPT**, once:

```bash
docker compose exec app codex login --device-auth
```

It shows a link and a one-time code. Open the link in any browser, choose your account and enter the code within 15 minutes. If the page says that device code sign-in is off, go back to step 2 and run the command again. Give the code to nobody. After signing in you can turn the setting off again.

**4. Open** http://localhost:4600 and enter your password.

**Tokens.** Everything secret is in `.env`, which git ignores; `.env.example` has only empty lines. Both services work through the plans you already pay for, within their limits. Paid API keys are not needed, and the app does not pass them on.

| | What to do | Plans |
| --- | --- | --- |
| **ChatGPT** draws and advises | the `codex login` command above | Plus, Pro and others with Codex |
| | or `CODEX_ACCESS_TOKEN` in `.env` | only Business and Enterprise |
| **Claude** advises, optional | `claude setup-token` on a computer with a browser, then `CLAUDE_CODE_OAUTH_TOKEN` in `.env` | Pro, Max, Team, Enterprise |

**Who advises.** With a Claude token a choice "Advice by: ChatGPT / Claude" appears at outfits for today, packing and shopping; it covers the verdict before buying too. Pictures, descriptions of garments and translations always come from ChatGPT.

After an edit of `.env` run `docker compose up -d` again. With a Claude token the app downloads Claude Code from Anthropic at the first start, about 300 MB.

**On a server** point a domain at it, write it as `DOMAIN` in `.env`, open ports 80 and 443 and start it with HTTPS:

```bash
docker compose --profile site up -d
```

- **Moving in:** save everything with the button at the bottom of the closet, then restore that archive at the new place.
- **Updating:** `docker compose pull`, then the same `up` command. The wardrobe is in the volume `data` and stays.
- **The demo:** `docker compose run --rm -e PORT=4601 -p 127.0.0.1:4601:4601 app bun src/demo.ts`
- Sign in to ChatGPT separately on every machine, do not copy `auth.json` between them. The sign-in is kept in the volume: whoever controls the server can use it.
- It is for one person. Do not share your ChatGPT with others through it.

<details>
<summary><b>What uses your ChatGPT limits</b></summary>
<br>

| Action | Cost |
| --- | --- |
| Changing clothes, turning, tucking in, layers, switching between translated languages | nothing |
| Your figure | 1 picture |
| A garment | about 2 pictures |
| A finished photo | 1 picture |
| A full turn | 3 pictures |
| Four haircuts / trying one on | 1 picture / 1 picture |
| Up to four garments on hangers | 1 picture |
| Outfits for today, packing, a verdict, translation | text only |
| A search in shops | one web search and 4 pictures for the two best finds |

</details>

<details>
<summary><b>Settings, habits and rules</b></summary>
<br>

Nothing personal lives in the code, and all of this is optional. Without settings the app assumes you live in Poland.

```bash
mkdir -p data && cp settings.example.json data/settings.json
```

| Field | Meaning |
| --- | --- |
| `city` | City for the weather until you type another one on the page |
| `country`, `code`, `currency`, `language` | Where to look for clothes, which currency to check prices in, which country counts as home |
| `about` | Who the clothes are for, in a few words |
| `packing` | Checklist rows that not everybody needs: `residence` (residence card), `lenses` (contact lenses for sport) |

**Habits.** Write `data/packer.md` in your own words: what you sleep in, what you always take, what you never need.

**Rules.** Plain text that goes into the prompts. To change a file, copy it to `data/rules/` and edit it there, in any language: your version is used at once and stays out of git. The language of the answers does not depend on it.

- `src/stylist.md`: how to combine clothes
- `src/adviser.md`: how many layers the weather asks for
- `src/packer.md`: how to pack

</details>

## Privacy

The server answers only on your computer, unless you put it on a site of your own, behind a password. Photos, pictures and the database stay in `data/`, which git ignores. This is what leaves it:

- photos and descriptions go to ChatGPT when something is generated or advised, and to Claude when you choose it as the adviser;
- the city goes to [Open-Meteo](https://open-meteo.com) for the weather;
- dictation, if you use it in Chrome, goes to Google;
- shop pages are opened to check prices and photos, and your browser loads the logos of your shops.

A button at the bottom of the closet saves everything as one archive.

## How it works

🟣 **ChatGPT**, through your subscription · 🟢 **your computer**

```mermaid
%%{init: {"flowchart": {"wrappingWidth": 420}}}%%
flowchart TD
    A["<b>Your photos</b><br>you and every garment"] --> B["<b>ChatGPT draws</b><br>your figure and each garment, from four sides"]
    A --> C["<b>ChatGPT describes each garment</b><br>colour, cut, texture, style"]
    B --> D["<b>Your computer cuts them out</b><br>and fits them to one body"]
    D --> E[("<b>Your closet on disk</b><br>finished pictures and descriptions")]
    C --> E
    E --> F["<b>Your browser dresses the figure</b><br>layer by layer, instantly"]
    E --> H["<b>ChatGPT or Claude advises</b><br>outfits, shopping, packing"]
    H --> F
    classDef gpt fill:#ece9fd,stroke:#6a5fd0,color:#2b2560
    classDef pc fill:#dff5ec,stroke:#12805c,color:#06382b
    classDef you fill:#f1f1f1,stroke:#777777,color:#222222
    class A you
    class B,C,H gpt
    class D,E,F pc
```

So ChatGPT draws and describes a garment only once, when you add it. When you change clothes, nothing is generated: the browser lays finished pictures over each other, like paper clothes on a doll. ChatGPT is needed again only for something new, such as a garment, advice, a haircut, a finished photo or a full turn.

The prompts are the smaller part. Every picture is generated separately, and the model draws the body a little differently each time. Most of the code makes them fit together: it removes the backdrop, lines clothes up by the hands and feet, decides what covers what and trims what sticks out.

<details>
<summary><b>Map of the code</b></summary>
<br>

| Files | What is there |
| --- | --- |
| `src/layers.ts`, `src/body.ts` | Cutting out, alignment, order and trimming of layers |
| `src/heads.ts`, `src/closeup.ts` | Haircuts, and the figure seen from near |
| `src/prompts.ts`, `src/chatgpt.ts`, `src/queue.ts` | Texts for generation, the call to Codex, a queue of up to three at once |
| `src/consult.ts`, `src/claude.ts` | Who advises, the call to Claude Code |
| `src/access.ts`, `Dockerfile`, `compose.yaml` | The password, and running on other computers |
| `src/stylist.ts`, `src/advice.ts`, `src/eyes.ts` | Descriptions of clothes, outfits, a look at the result |
| `src/ideas.ts`, `src/shops.ts`, `src/catalog.ts` | Search for clothes, favourite shops, popular shops of Poland |
| `src/adviser.ts`, `src/packing.ts`, `src/weather.ts` | Layers by the weather, the checklist, the forecast |
| `src/i18n.ts`, `src/lang/`, `src/translate.ts` | Languages of the site and of generated texts |
| `src/server.ts`, `src/db.ts`, `web/` | API, database, interface without a framework |

</details>

<details>
<summary><b>Development</b></summary>
<br>

```bash
bun run dev        # restarts on every edit and cuts off whatever was being generated
bun test
bun run typecheck
```

Texts in the code are Russian and go through `tr()`; the other languages are in `src/lang/`. A test fails when a text has no translation. Tests work in a temporary folder and never touch `data/`.

</details>

## Good to know

- It is used every day on macOS. The Docker image is newer: drawing and advice were tried in it on a Mac, not yet on Windows.
- The sets of popular shops are for Poland. Shops in other countries can be added by name or link.
- Seams between layers can show in unusual combinations. A finished photo removes them.

## License

[MIT](LICENSE). The person in the pictures here is the author; the demo wardrobe and its owner are made up. Brands belong to their owners.
