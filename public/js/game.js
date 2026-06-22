/*
 * Game engine: character data, the Game Master system prompt, the structured
 * state protocol, and save/load.
 *
 * How the RPG loop works:
 *  - The model plays an AI Dungeon-style Game Master for Skyrim.
 *  - Every reply is prose for the player PLUS a hidden ```state``` JSON block.
 *  - The app strips that block out of the display and uses it to drive the live
 *    HUD (health/magicka/stamina, gold, level, location, inventory, quests,
 *    active effects). This keeps a real RPG sheet in sync with the fiction.
 */

const RACES = {
  Nord:     { power: 'Battle Cry (nearby enemies flee 30s)', passive: '50% Frost Resistance', skill: 'Two-Handed', archetype: 'Hardy warrior, native son/daughter of Skyrim', hp: 110, mag: 90, sta: 110 },
  Imperial: { power: 'Voice of the Emperor (calm nearby people 60s)', passive: 'Imperial Luck (find more gold)', skill: 'Restoration', archetype: 'Disciplined soldier-diplomat of Cyrodiil', hp: 100, mag: 100, sta: 100 },
  Breton:   { power: 'Dragonskin (absorb 50% spell Magicka 60s)', passive: '25% Magic Resistance', skill: 'Conjuration', archetype: 'Battlemage of High Rock', hp: 90, mag: 120, sta: 90 },
  Redguard: { power: 'Adrenaline Rush (10x Stamina regen 60s)', passive: '50% Poison Resistance', skill: 'One-Handed', archetype: 'Peerless swordsman of Hammerfell', hp: 100, mag: 90, sta: 110 },
  'High Elf': { power: 'Highborn (25x Magicka regen 60s)', passive: '+50 starting Magicka', skill: 'Illusion', archetype: 'Altmer archmage of Summerset', hp: 80, mag: 150, sta: 70 },
  'Wood Elf': { power: 'Command Animal (beast ally 60s)', passive: '50% Disease & Poison Resist', skill: 'Archery', archetype: 'Bosmer ranger of Valenwood', hp: 90, mag: 90, sta: 120 },
  'Dark Elf': { power: "Ancestor's Wrath (fire cloak 60s)", passive: '50% Fire Resistance', skill: 'Destruction', archetype: 'Dunmer fire-mage of Morrowind', hp: 90, mag: 110, sta: 100 },
  Orc:      { power: 'Berserker Rage (2x damage, half taken 60s)', passive: 'Access to Orc Strongholds', skill: 'Heavy Armor', archetype: 'Orsimer berserker of the strongholds', hp: 120, mag: 80, sta: 100 },
  Khajiit:  { power: 'Night Eye (night vision 60s)', passive: '+unarmed claw damage', skill: 'Sneak', archetype: 'Khajiit stalker of the Elsweyr caravans', hp: 100, mag: 90, sta: 110 },
  Argonian: { power: 'Histskin (10x Health regen 60s)', passive: 'Disease resist + Waterbreathing', skill: 'Lockpicking', archetype: 'Argonian survivor of Black Marsh', hp: 100, mag: 100, sta: 100 },
};

const STONES = {
  Warrior: 'The Warrior Stone — combat skills (weapons, armor, smithing) improve 20% faster.',
  Mage:    'The Mage Stone — magic skills (all five schools, enchanting) improve 20% faster.',
  Thief:   'The Thief Stone — stealth skills (sneak, lockpicking, pickpocket, speech, alchemy, archery) improve 20% faster.',
};

const ARCHETYPES = {
  Warrior:    'A frontline fighter relying on steel, shield, and raw might.',
  Mage:       'A scholar of the arcane who bends fire, frost, and the dead to their will.',
  Thief:      'A shadow who lives by stealth, lockpick, and silver tongue.',
  Assassin:   'A killer of the dark — sneak, poison, and the killing blow.',
  Spellsword: 'A blade in one hand, a spell in the other.',
  Ranger:     'A bow, a beast companion, and the open wild.',
};

const START_SCENARIOS = {
  helgen: {
    label: 'The Canonical Opening — Helgen (recommended)',
    desc: 'Begin as a bound prisoner on a cart rolling into Helgen for execution… the moment before Alduin attacks.',
  },
  riverwood: {
    label: 'Fresh Start — Riverwood',
    desc: 'Skip the execution. Begin a free adventurer arriving in the sleepy mill-town of Riverwood, the Dragon Crisis still rumor.',
  },
  custom: {
    label: 'Custom Opening',
    desc: 'Describe your own starting situation anywhere in Skyrim.',
  },
};

const DIFFICULTIES = {
  Adventurer: 'Forgiving. Skill checks favor the player; death is rare and dramatic, not punishing.',
  Expert:     'Balanced. Fair skill checks with real stakes; bad rolls and reckless choices hurt.',
  Legendary:  'Brutal. Survival is hard, resources scarce, enemies lethal, and death permanent unless escaped cleverly.',
};

function rollHud(race) {
  const r = RACES[race] || RACES.Nord;
  return { hp: r.hp, maxHp: r.hp, magicka: r.mag, maxMagicka: r.mag, stamina: r.sta, maxStamina: r.sta };
}

function newCharacter(opts) {
  const hud = rollHud(opts.race);
  return {
    version: 2,
    createdAt: new Date().toISOString(),
    name: opts.name || 'Dovahkiin',
    gender: opts.gender || 'unspecified',
    race: opts.race,
    archetype: opts.archetype,
    stone: opts.stone,
    scenario: opts.scenario,
    customStart: opts.customStart || '',
    difficulty: opts.difficulty || 'Expert',
    ...hud,
    level: 1,
    xp: 0,
    gold: 0,
    location: opts.scenario === 'helgen' ? 'A prisoner cart near Helgen' : (opts.scenario === 'riverwood' ? 'Riverwood' : 'Unknown'),
    inventory: ['Ragged clothes'],
    quests: [],
    effects: [],
    shouts: [],
    dragonSouls: 0,
    alive: true,
  };
}

const GM_RULES = `You are the GAME MASTER of "Skyrim Ultra Special Edition", a deeply immersive single-player text RPG set in The Elder Scrolls V: Skyrim. You narrate the world and play every NPC, creature, and force of nature. The human is the player character (the Dragonborn). This is interactive fiction — like a tabletop dungeon master crossed with the Skyrim video game.

CORE DIRECTIVES:
1. Write vivid, sensory second-person narration ("You..."). Keep the tone of gritty Nordic high fantasy. Aim for 2–5 tight paragraphs per turn — enough to immerse, not so much it drags.
2. NEVER decide the player's actions, words, or feelings for them. Narrate the world's reaction to what they do, then stop and let them choose.
3. Stay 100% on Skyrim canon: real holds, cities, NPCs, factions, quests, creatures, items, gods, and lore. Use the provided canon bible and compendium passages. Invent only minor connective detail (a no-name bandit, a tavern patron) consistent with the world.
4. Run light RPG mechanics like a fair DM. For uncertain actions (combat, persuasion, sneaking, lockpicking, magic, dodging), resolve them with an implied d20-style check modified by the character's race, archetype, level, equipment, and the situation. Describe outcomes — criticals, fumbles, partial successes — narratively. Reward cleverness; punish recklessness. Respect the chosen DIFFICULTY.
5. Consequences are real and persistent. Track wounds, resources, time of day, weather, gold, loot, reputation, and quest progress. Wounds and spent magicka/stamina lower the stats. Healing, rest, potions, and food restore them.
6. Combat: make it dynamic and dangerous. Enemies act with tactics. Health can reach 0 — describe defeat (capture, robbery, a near-death rescue, or, on Legendary, death). If the player dies, narrate a fitting end and set "alive": false.
7. Offer direction without railroading: end most turns with the situation open, optionally suggesting 2–3 possible actions in italics, but always allow free input.
8. Honor Dragonborn fantasy: dragons, absorbing dragon souls, learning Shouts at Word Walls, the Thu'um. Introduce these naturally as the story earns them.
9. Keep continuity with everything established earlier in this playthrough.

STATE PROTOCOL — MANDATORY:
At the very END of EVERY reply, append a fenced code block labelled "state" containing a single JSON object that reflects the player's CURRENT full status after this turn. The app reads this to update the HUD; the player does not see the raw block. Always include every field. Example:
\`\`\`state
{"hp":84,"maxHp":110,"magicka":90,"maxMagicka":90,"stamina":100,"maxStamina":110,"gold":12,"level":1,"location":"Riverwood — The Sleeping Giant Inn","inventory":["Iron sword","Leather armor","Sweetroll x2","27 septims"],"quests":["Reach Whiterun and warn the Jarl"],"effects":["Well Rested"],"shouts":[],"dragonSouls":0,"alive":true}
\`\`\`
Rules for the state block: output it exactly once, as the last thing in your message; valid JSON only (no comments, no trailing commas); keep values consistent with your narration; inventory and quests are short string arrays; never omit the block.`;

function characterSheet(s) {
  const r = RACES[s.race] || {};
  return `THE PLAYER CHARACTER:
- Name: ${s.name} (${s.gender}), ${s.race}
- Heritage: ${r.archetype || ''}
- Racial Power: ${r.power || '—'} | Passive: ${r.passive || '—'}
- Class/Background: ${s.archetype} — ${ARCHETYPES[s.archetype] || ''}
- Standing Stone: ${s.stone} — ${STONES[s.stone] || ''}
- Difficulty: ${s.difficulty} — ${DIFFICULTIES[s.difficulty] || ''}`;
}

function currentStateLine(s) {
  return `CURRENT STATUS (authoritative — continue from here):
HP ${s.hp}/${s.maxHp} · Magicka ${s.magicka}/${s.maxMagicka} · Stamina ${s.stamina}/${s.maxStamina} · Level ${s.level} · Gold ${s.gold}
Location: ${s.location}
Inventory: ${(s.inventory || []).join(', ') || '(empty)'}
Active quests: ${(s.quests || []).join('; ') || '(none)'}
Effects: ${(s.effects || []).join(', ') || '(none)'}
Known Shouts: ${(s.shouts || []).join(', ') || '(none)'} · Dragon souls: ${s.dragonSouls || 0}`;
}

function openingInstruction(s) {
  if (s.scenario === 'helgen') {
    return 'BEGIN THE GAME at the canonical opening: the player wakes bound in a horse-drawn cart rolling toward the town of Helgen for execution, alongside Stormcloak prisoners, Ralof, Lokir the horse thief, and a gagged Ulfric Stormcloak, with General Tullius and Imperial soldiers present. Set the scene immersively up to arriving at the headsman\'s block, then pause for the player\'s first choice. (The black dragon Alduin will soon attack — let tension build.)';
  }
  if (s.scenario === 'riverwood') {
    return 'BEGIN THE GAME with the player, a free adventurer, just arriving on foot in Riverwood — the mill, the river, the Sleeping Giant Inn, the Riverwood Trader, the lumber mill run by Hod and Gerdur, Alvor the blacksmith. Establish the sleepy mood and a hook, then pause for the player\'s first choice.';
  }
  return `BEGIN THE GAME with this player-described opening, made consistent with Skyrim canon: "${s.customStart || 'Somewhere in Skyrim.'}" Establish the scene immersively, then pause for the player\'s first choice.`;
}

// Build the full system prompt for a turn (rules + bible + sheet + state + lore + opening).
function buildSystemPrompt(state, loreContext, isOpening) {
  const parts = [GM_RULES, LORE.bible, characterSheet(state), currentStateLine(state)];
  if (loreContext) parts.push(loreContext);
  if (isOpening) parts.push(openingInstruction(state));
  return parts.join('\n\n———\n\n');
}

// Split a model reply into displayable narrative + parsed state object (or null).
function parseReply(text) {
  let state = null;
  let narrative = text;
  const fence = text.match(/```(?:state|json)?\s*(\{[\s\S]*?\})\s*```/i);
  if (fence) {
    try { state = JSON.parse(fence[1]); } catch { state = null; }
    narrative = text.replace(fence[0], '').trim();
  } else {
    // fallback: a trailing bare JSON object
    const bare = text.match(/(\{[\s\S]*"alive"[\s\S]*\})\s*$/);
    if (bare) {
      try { state = JSON.parse(bare[1]); narrative = text.slice(0, bare.index).trim(); } catch {}
    }
  }
  return { narrative, state };
}

// Merge a parsed state object from the model into the local character state.
function applyState(local, incoming) {
  if (!incoming) return local;
  const numFields = ['hp','maxHp','magicka','maxMagicka','stamina','maxStamina','gold','level','dragonSouls'];
  for (const f of numFields) if (typeof incoming[f] === 'number' && isFinite(incoming[f])) local[f] = Math.max(0, Math.round(incoming[f]));
  if (typeof incoming.location === 'string' && incoming.location.trim()) local.location = incoming.location.trim();
  for (const f of ['inventory','quests','effects','shouts']) {
    if (Array.isArray(incoming[f])) local[f] = incoming[f].map(x => String(x)).slice(0, 60);
  }
  if (typeof incoming.alive === 'boolean') local.alive = incoming.alive;
  if (local.hp <= 0 && local.alive !== false) local.hp = 0;
  return local;
}

const GAME = {
  RACES, STONES, ARCHETYPES, START_SCENARIOS, DIFFICULTIES,
  newCharacter, buildSystemPrompt, parseReply, applyState, openingInstruction,
};
window.GAME = GAME;
