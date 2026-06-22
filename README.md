# ⚔ Skyrim — Ultra Special Edition

An **infinite Skyrim text-adventure RPG** powered by the AI of *your* choice.
Plug in an API key from **any** major provider — OpenAI, Anthropic (Claude),
Google (Gemini), xAI (Grok), Groq, OpenRouter, NanoGPT, or *any*
OpenAI-compatible endpoint — pick **any model they offer**, and play through
The Elder Scrolls V: Skyrim as a living, reactive text adventure with a full
RPG character sheet, dragons, Shouts, the Civil War, and the Dragon Crisis.

The AI acts as your Game Master. It is grounded in a **350-section Complete
Compendium** of Skyrim canon (locations, NPCs, quests, factions, creatures,
items, magic, lore) that ships with the game, so even small models stay
on-canon — real holds, real characters, real quests.

---

## ✨ Features

- **Bring any API key, use any model.** Eight providers built in, plus a
  "Custom" option for any OpenAI-compatible base URL.
- **Always-current model lists.** Click **Load live models** and the app
  fetches the provider's `/models` endpoint, so you always see *today's*
  models — not a hard-coded list that goes stale. (Curated fallbacks are
  included for offline use.)
- **A real RPG, not just chat.** Character creation (10 canon races with their
  racial powers, backgrounds, Standing Stones, difficulty), a live HUD
  (Health / Magicka / Stamina bars, gold, level), and side panels for
  inventory, quests, active effects, and known Shouts — all kept in sync by a
  structured state protocol the GM emits each turn.
- **Lore-grounded GM (RAG-lite).** Every turn, the most relevant passages from
  the bundled compendium are retrieved and fed to the model for accuracy.
- **Canonical or custom openings.** Start bound for the chopping block at
  Helgen, as a free adventurer in Riverwood, or write your own beginning.
- **Streaming narration**, quick-action buttons, save/load, and
  export/import save files.
- **Your key stays yours.** It lives only in your browser (optional) and is
  relayed through a tiny local proxy on *your* machine — never stored on any
  server. The proxy only solves browser CORS so you can reach providers
  directly.

---

## 🚀 Quick start

You need **[Node.js](https://nodejs.org) v18 or newer** (v22 recommended).
There are **zero dependencies** — nothing to `npm install`.

```bash
git clone https://github.com/loztdev/skyrim-ultra-special-edition.git
cd skyrim-ultra-special-edition
npm start          # or: node server.js
```

Then open **http://localhost:8787** in your browser.

1. **Connect** — pick your provider, paste your API key, and either click
   *Load live models* (recommended) or type a model id. Hit *Test connection*.
2. **Forge your legend** — name, race, background, Standing Stone, difficulty,
   and opening scene.
3. **Play.** Type what you do. The world responds. Become the Dragonborn.

> Change the port with `PORT=9000 node server.js`.

---

## 🔌 Where to get an API key

| Provider | Get a key | Notes |
|---|---|---|
| **OpenAI** | platform.openai.com/api-keys | GPT-5.x family |
| **Anthropic (Claude)** | console.anthropic.com | Claude Opus / Sonnet / Haiku / Fable |
| **Google (Gemini)** | aistudio.google.com/apikey | Gemini 3.x; often a generous free tier |
| **xAI (Grok)** | console.x.ai | Grok 4.x |
| **Groq** | console.groq.com/keys | Very fast; free tier available |
| **OpenRouter** | openrouter.ai/keys | One key → 400+ models from every lab |
| **NanoGPT** | nano-gpt.com/api | 500+ models, pay-as-you-go |
| **Custom** | — | Any OpenAI-compatible `/chat/completions` endpoint |

**Easiest if you're new:** OpenRouter or Groq — one key, lots of models, and a
free tier to try it out.

The model list shown in-app is always pulled live from the provider, so use
*Load live models* to see exactly what your key can run right now.

---

## 🎲 How it plays

The AI is your Game Master. It narrates in second person, plays every NPC and
monster, and runs fair tabletop-style skill checks modified by your race,
background, level, gear, and the situation. Wounds, spent magicka/stamina,
gold, loot, time of day, reputation, and quest progress all persist. Health can
hit zero — on **Legendary** difficulty, death is permanent.

Each turn the GM secretly emits a small JSON `state` block; the app reads it to
update your HUD and panels, and hides it from the story. Your transcript and
character are auto-saved to your browser after every turn, and you can export a
save file to back it up or move it to another machine.

---

## 🛠 How it's built

- **`server.js`** — a dependency-free Node server (Node 18+). Serves the static
  UI from `public/` and exposes `/api/proxy`, a thin, allow-listed pass-through
  to LLM providers that solves browser CORS and streams Server-Sent-Events back
  to the page. Your key passes through but is never written to disk.
- **`public/js/providers.js`** — the provider catalog + live `/models` fetch.
- **`public/js/llm.js`** — streaming transport for both the OpenAI
  Chat Completions and Anthropic Messages dialects.
- **`public/js/lore.js`** — the always-on canon "world bible" plus keyword
  retrieval over the bundled compendium.
- **`public/js/game.js`** — character data, the Game Master system prompt, and
  the structured state protocol.
- **`public/js/app.js`** — the UI, game loop, HUD, and save system.
- **`public/data/compendium-sections.json`** — the Complete Compendium,
  parsed into ~350 searchable sections.

### Security notes
The proxy restricts outbound requests to a known allow-list of provider hosts
(see `ALLOWED_HOSTS` in `server.js`). To use a provider that isn't listed
(e.g. with the **Custom** option), add its host:

```bash
SUSE_EXTRA_HOSTS=my-provider.example.com node server.js
```

It binds to `localhost` and is intended for single-user local play.

---

## ❓ Troubleshooting

- **"Could not fetch live list"** — some keys lack permission to list models,
  or the provider has no `/models` endpoint. Just type the model id manually;
  built-in fallback suggestions are provided.
- **Empty / errored responses** — check your key, that you have credits, and
  that the model id is valid for your account. Try *Test connection*.
- **A model rejects `temperature` or `max_tokens`** — leave those Advanced
  fields blank (the default). Newer reasoning models often reject extra params.
- **CORS / network errors** — make sure you're loading the game from
  `http://localhost:8787` (served by `server.js`), not by opening
  `index.html` as a file.

---

*Not affiliated with or endorsed by Bethesda. The Elder Scrolls and Skyrim are
trademarks of ZeniMax Media. This is a fan-made tool for personal play.*
