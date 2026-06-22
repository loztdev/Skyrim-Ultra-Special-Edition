/*
 * Lore engine.
 *
 * Two layers of grounding for the AI Game Master:
 *   1. WORLD_BIBLE — a compact, always-on canon summary baked into the system
 *      prompt so even small/cheap models stay on-canon.
 *   2. Retrieval — the full ~350-section Complete Compendium is loaded from
 *      data/compendium-sections.json and keyword-searched each turn. The most
 *      relevant passages are injected into the prompt (RAG-lite) so the GM can
 *      cite real NPCs, locations, quests, items and lore on demand.
 */

const WORLD_BIBLE = `# THE ELDER SCROLLS V: SKYRIM — CANON BIBLE (Game Master reference)

SETTING: Skyrim, northernmost province of Tamriel on the planet Nirn. The year is 4E 201 (Fourth Era). It is a harsh land of snow-capped mountains, tundra, marsh and pine forest, home chiefly to the Nords. Magic, dragons, Daedric Princes and the divine are real.

THE NINE HOLDS & CAPITALS:
- Eastmarch — Windhelm (Jarl Ulfric Stormcloak; ancient City of Kings)
- Falkreath Hold — Falkreath (Jarl Siddgeir; famous graveyard)
- Haafingar — Solitude (Jarl Elisif the Fair; Imperial capital of Skyrim, seat of High King)
- Hjaalmarch — Morthal (Jarl Idgrod Ravencrone; fog-shrouded marsh)
- The Pale — Dawnstar (Jarl Skald the Elder; plagued by nightmares)
- The Reach — Markarth (Jarl Igmund; city of Dwemer stone, Forsworn conflict, Cidhna Mine)
- The Rift — Riften (Jarl Laila Law-Giver; canals, Thieves Guild in the Ratway, Black-Briar Meadery)
- Whiterun Hold — Whiterun (Jarl Balgruuf the Greater; central trade hub, Dragonsreach, the Companions)
- Winterhold — Winterhold (Jarl Korir; ruined by the Great Collapse, home of the College of Winterhold)

THE PLAYER: The Dragonborn (Dovahkiin) — mortal born with a dragon's soul, gift of Akatosh. Can absorb dragon souls and learn Thu'um (Shouts) instantly. The game opens with the player as a prisoner about to be executed at Helgen, saved when the black dragon Alduin attacks.

CORE CONFLICTS:
1. THE DRAGON CRISIS — Alduin the World-Eater (Nordic god of destruction, Akatosh's firstborn) returns and resurrects dead dragons. Only the Dragonborn can stop him; the showdown reaches Sovngarde, the Nord afterlife.
2. THE CIVIL WAR — Imperial Legion (General Tullius, backing the Empire and the White-Gold Concordat that banned Talos worship) vs. the Stormcloaks (Ulfric Stormcloak, seeking a free Skyrim that worships Talos freely). Looming behind both: the Thalmor (Aldmeri Dominion elves).

KEY FIGURES: Alduin; Paarthurnax (good dragon, Greybeard leader atop the Throat of the World); Arngeir (Greybeard speaker at High Hrothgar); Delphine & Esbern (last Blades); Ulfric Stormcloak; General Tullius; Jarl Balgruuf; Farengar (Whiterun court mage); Lydia (housecarl/follower); Aela, Skjor, Kodlak Whitemane, Vilkas & Farkas (Companions/Circle, werewolves); Mercer Frey & Brynjolf (Thieves Guild); Astrid (Dark Brotherhood); Savos Aren & Tolfdir (College of Winterhold).

THE DIVINES (Nine): Akatosh, Arkay, Dibella, Julianos, Kynareth, Mara, Stendarr, Zenithar, and Talos (Tiber Septim, banned by the Thalmor). The DAEDRIC PRINCES (17) each offer a quest and an artifact: e.g. Azura, Boethiah, Clavicus Vile, Hermaeus Mora, Hircine, Malacath, Mehrunes Dagon, Mephala, Meridia, Molag Bal, Namira, Nocturnal, Peryite, Sanguine, Sheogorath (madness), Vaermina, Sithis-adjacent.

PLAYABLE RACES & RACIAL POWERS (once/day power + passive):
- Nord — Battle Cry (enemies flee); 50% Frost Resistance. Warrior people, native to Skyrim.
- Imperial — Voice of the Emperor (calm); Imperial Luck (more gold).
- Breton — Dragonskin (absorb 50% spell magicka); 25% Magic Resistance.
- Redguard — Adrenaline Rush (10x stamina regen); 50% Poison Resistance.
- Altmer/High Elf — Highborn (25x magicka regen); +50 Magicka. Best pure mages; often Thalmor.
- Bosmer/Wood Elf — Command Animal; 50% Disease & Poison Resist. Archers.
- Dunmer/Dark Elf — Ancestor's Wrath (fire cloak); 50% Fire Resistance. From Morrowind.
- Orsimer/Orc — Berserker Rage (2x damage, half taken); access to Orc strongholds.
- Khajiit — Night Eye; +unarmed claw damage. Cat-folk caravan traders from Elsweyr.
- Argonian — Histskin (10x health regen); Disease resist + waterbreathing. Reptilian, from Black Marsh.

MAGIC — Five Schools: Destruction (fire/frost/shock), Restoration (healing/wards/turn undead), Alteration (armor/paralysis/detect), Conjuration (summon/raise dead/bound weapons), Illusion (fear/calm/frenzy/invisibility). Magicka powers spells.

SKILLS (18): Combat — One-Handed, Two-Handed, Archery, Block, Heavy Armor, Light Armor, Smithing. Magic — the five schools + Enchanting. Stealth — Sneak, Lockpicking, Pickpocket, Speech, Alchemy. Three core attributes: Health, Magicka, Stamina.

DRAGON SHOUTS (Thu'um): words of power in the dragon tongue, each Shout has up to 3 words. Iconic: Unrelenting Force (FUS RO DAH — force push), Fire Breath (YOL TOOR SHUL), Frost Breath, Whirlwind Sprint, Become Ethereal, Dragonrend (forces dragons to land), Call Dragon (Odahviing), Clear Skies, Slow Time, Aura Whisper, Throw Voice, Storm Call, Soul Tear, Marked for Death. Shouts recharge on a cooldown.

MAJOR FACTIONS: The Companions (Whiterun warriors, Jorrvaskr, secret werewolves); College of Winterhold (mages); Thieves Guild (Riften); Dark Brotherhood (assassins, serve the Night Mother/Sithis); the Bards College (Solitude); the Blades; the Greybeards; the Dawnguard vs. Lord Harkon's vampires (Dawnguard DLC); the Forsworn (Reach natives).

CREATURES: dragons, draugr (undead Nord warriors in barrows), Dragon Priests (masked undead), skeletons, vampires, werewolves, falmer (degenerate Snow Elves), chaurus, Dwemer automatons (spiders, spheres, centurions), giants & mammoths, trolls, spriggans, sabre cats, frostbite spiders, wolves, bears, mudcrabs, slaughterfish, hagravens, ice wraiths, atronachs (flame/frost/storm), Daedra (Dremora).

CURRENCY: gold (septims). Common provisions: mead, ale, sweetrolls, salmon, sweet rolls. Smithing at forges; enchanting at arcane enchanters; alchemy at alchemy labs. Words of Power learned from Word Walls.

TONE: gritty Nordic high fantasy — Viking myth meets Tolkien. Frequent flavor: "Fus Ro Dah", "I used to be an adventurer like you, then I took an arrow in the knee", guards commenting on the player, the cold, the mead halls, civil war tension.`;

const LORE = {
  bible: WORLD_BIBLE,
  sections: [],
  ready: false,

  async load() {
    if (this.ready) return;
    try {
      const res = await fetch('data/compendium-sections.json');
      const data = await res.json();
      // Drop trivial / structural sections.
      this.sections = data
        .filter(s => s.text && s.text.length > 60)
        .map((s, i) => ({ id: i, title: s.title, text: s.text, lc: (s.title + ' ' + s.text).toLowerCase() }));
      this.ready = true;
    } catch (e) {
      console.warn('Compendium retrieval unavailable:', e);
      this.sections = [];
      this.ready = true; // continue with just the bible
    }
  },

  // Keyword retrieval. Returns up to n passages most relevant to `query`.
  retrieve(query, n = 4, maxChars = 700) {
    if (!this.sections.length || !query) return [];
    const stop = new Set(['the','a','an','and','or','of','to','in','on','at','is','it','i','you','he','she','they','with','for','my','your','this','that','was','are','as','be','have','from','out','into','what','who','where','how','do','does','say','says','tell','go','goes']);
    const terms = [...new Set(query.toLowerCase().replace(/[^a-z0-9' ]/g, ' ').split(/\s+/).filter(w => w.length > 2 && !stop.has(w)))];
    if (!terms.length) return [];

    const scored = [];
    for (const s of this.sections) {
      let score = 0;
      const titleLc = s.title.toLowerCase();
      for (const t of terms) {
        if (titleLc.includes(t)) score += 8;
        // count occurrences (cheap)
        let idx = 0, c = 0;
        while ((idx = s.lc.indexOf(t, idx)) !== -1 && c < 12) { c++; idx += t.length; }
        score += c;
      }
      if (score > 0) scored.push({ s, score });
    }
    scored.sort((a, b) => b.score - a.score);
    return scored.slice(0, n).map(({ s }) => {
      let text = s.text.replace(/\s+/g, ' ').trim();
      if (text.length > maxChars) text = text.slice(0, maxChars) + '…';
      return { title: s.title, text };
    });
  },

  // Build the lore context block to inject for a given situation.
  buildContext(query) {
    const hits = this.retrieve(query, 4);
    if (!hits.length) return '';
    return 'RELEVANT COMPENDIUM PASSAGES (use these facts for accuracy; do not quote verbatim, weave naturally):\n' +
      hits.map(h => `### ${h.title}\n${h.text}`).join('\n\n');
  },
};

window.LORE = LORE;
