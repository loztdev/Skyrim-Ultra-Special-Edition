/* Skyrim Ultra Special Edition — UI controller and game loop. */
(function () {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const CONN_KEY = 'suse.conn';
  const SAVE_KEY = 'suse.save';
  const HISTORY_CAP = 24; // messages of conversation kept in-context per request

  let conn = { providerId: 'openrouter', baseUrl: '', apiKey: '', model: '', maxTokens: '', temperature: '' };
  let char = null;
  let history = [];      // [{role:'user'|'assistant', content}]
  let busy = false;
  let abortCtl = null;

  // ---------------------------------------------------------------- screens
  function show(screenId) {
    document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
    $(screenId).classList.add('active');
  }

  // ---------------------------------------------------------------- setup screen
  function initProviders() {
    const sel = $('provider');
    sel.innerHTML = '';
    Object.values(PROVIDERS).forEach(p => {
      const o = document.createElement('option');
      o.value = p.id; o.textContent = p.label; sel.appendChild(o);
    });
    sel.value = conn.providerId;
    sel.addEventListener('change', () => { conn.providerId = sel.value; applyProviderDefaults(true); });
  }

  function applyProviderDefaults(reset) {
    const p = PROVIDERS[conn.providerId];
    $('baseUrlHint').textContent = p.defaultBaseUrl ? `Default: ${p.defaultBaseUrl}` : 'Enter the full base URL of any OpenAI-compatible API.';
    if (reset || !conn.baseUrl) { conn.baseUrl = p.defaultBaseUrl; $('baseUrl').value = p.defaultBaseUrl; }
    if (reset || !conn.model) { conn.model = p.defaultModel; $('model').value = p.defaultModel; }
    $('apiKey').placeholder = p.keyPrefixHint || 'paste your key';
    $('keyLink').innerHTML = p.keyUrl ? `<a href="${p.keyUrl}" target="_blank" rel="noopener">get a key ↗</a>` : '';
    // curated fallback into the dropdown immediately
    fillModelList(p.fallbackModels);
    $('modelStatus').textContent = 'Tip: click “Load live models” to pull the provider’s current model list.';
  }

  // Populate the model dropdown. Keeps the current selection if still present,
  // and always offers a "custom" escape hatch that reveals the text box.
  function fillModelList(models) {
    const sel = $('modelSelect');
    const current = (conn.model || $('model').value || '').trim();
    sel.innerHTML = '';
    const list = [...(models || [])];
    if (current && !list.includes(current)) list.unshift(current);
    list.forEach(m => { const o = document.createElement('option'); o.value = m; o.textContent = m; sel.appendChild(o); });
    const custom = document.createElement('option');
    custom.value = '__custom__'; custom.textContent = '✎ Custom model id…';
    sel.appendChild(custom);
    if (current && list.includes(current)) { sel.value = current; $('model').value = current; }
    else if (list.length) { sel.value = list[0]; conn.model = list[0]; $('model').value = list[0]; }
  }

  // Selecting from the dropdown updates the text box (the source of truth).
  function onModelSelect() {
    const v = $('modelSelect').value;
    if (v === '__custom__') { $('model').focus(); $('model').select && $('model').select(); return; }
    $('model').value = v;
    conn.model = v;
  }

  // Point the dropdown at whatever is in the text box (or "Custom" if unknown).
  function syncModelSelect() {
    const sel = $('modelSelect');
    const v = ($('model').value || '').trim();
    let found = false;
    for (const o of sel.options) { if (o.value === v) { sel.value = v; found = true; break; } }
    if (!found) sel.value = '__custom__';
  }

  function readConnFromForm() {
    conn.providerId = $('provider').value;
    conn.baseUrl = $('baseUrl').value.trim();
    conn.apiKey = $('apiKey').value.trim();
    conn.model = $('model').value.trim();
    conn.maxTokens = $('maxTokens').value.trim();
    conn.temperature = $('temperature').value.trim();
  }

  function persistConn() {
    const remember = $('rememberKey').checked;
    const toSave = { ...conn };
    if (!remember) toSave.apiKey = '';
    try { localStorage.setItem(CONN_KEY, JSON.stringify({ ...toSave, remember })); } catch {}
  }

  function loadConn() {
    try {
      const raw = localStorage.getItem(CONN_KEY);
      if (!raw) return;
      const c = JSON.parse(raw);
      conn = { providerId: c.providerId || 'openrouter', baseUrl: c.baseUrl || '', apiKey: c.apiKey || '',
               model: c.model || '', maxTokens: c.maxTokens || '', temperature: c.temperature || '' };
      $('rememberKey').checked = c.remember !== false;
    } catch {}
  }

  function fillSetupForm() {
    $('provider').value = conn.providerId;
    $('baseUrl').value = conn.baseUrl;
    $('apiKey').value = conn.apiKey;
    $('model').value = conn.model;
    $('maxTokens').value = conn.maxTokens;
    $('temperature').value = conn.temperature;
    syncModelSelect();
  }

  async function onLoadModels() {
    readConnFromForm();
    const p = PROVIDERS[conn.providerId];
    if (!conn.baseUrl) return setMsg('modelStatus', 'Enter a base URL first.', 'err');
    if (!conn.apiKey && conn.providerId !== 'custom') return setMsg('modelStatus', 'Enter your API key to list models.', 'err');
    setMsg('modelStatus', 'Fetching live model list…', 'info');
    $('loadModels').disabled = true;
    try {
      const models = await fetchModels(p, conn.baseUrl, conn.apiKey);
      if (!models.length) throw new Error('No models returned.');
      if (!conn.model || !models.includes(conn.model)) conn.model = (p.defaultModel && models.includes(p.defaultModel)) ? p.defaultModel : models[0];
      $('model').value = conn.model;
      fillModelList(models);
      setMsg('modelStatus', `✓ ${models.length} models available — choose one from the dropdown.`, 'ok');
    } catch (e) {
      fillModelList(p.fallbackModels);
      setMsg('modelStatus', 'Could not fetch live list (' + e.message + '). Using a built-in fallback list — you can also type any model id.', 'err');
    } finally {
      $('loadModels').disabled = false;
    }
  }

  async function onTest() {
    readConnFromForm();
    if (!conn.model) return setMsg('setupMsg', 'Choose a model first.', 'err');
    if (!conn.apiKey && conn.providerId !== 'custom') return setMsg('setupMsg', 'Enter your API key first.', 'err');
    setMsg('setupMsg', 'Pinging the model…', 'info');
    $('testBtn').disabled = true;
    let got = '';
    await streamChat(conn, [
      { role: 'system', content: 'You are a test. Reply with exactly: CONNECTION OK' },
      { role: 'user', content: 'ping' },
    ], {
      onToken: (_, full) => { got = full; },
      onDone: () => { setMsg('setupMsg', '✓ Connection works! Model replied. You’re ready to play.', 'ok'); $('testBtn').disabled = false; },
      onError: (e) => { setMsg('setupMsg', '✗ ' + e.message, 'err'); $('testBtn').disabled = false; },
    });
  }

  function setMsg(id, text, cls) {
    const el = $(id);
    el.textContent = text;
    el.className = 'msg ' + (cls || '');
    if (id === 'modelStatus' || el.classList.contains('hint')) el.className = 'hint ' + (cls || '');
  }

  function toCreate() {
    readConnFromForm();
    if (!conn.baseUrl) return setMsg('setupMsg', 'Enter a base URL.', 'err');
    if (!conn.model) return setMsg('setupMsg', 'Choose or type a model id.', 'err');
    if (!conn.apiKey && conn.providerId !== 'custom') return setMsg('setupMsg', 'Enter your API key.', 'err');
    persistConn();
    show('screen-create');
  }

  // ---------------------------------------------------------------- character create
  function initCreate() {
    const fillSel = (id, obj, render) => {
      const sel = $(id); sel.innerHTML = '';
      Object.keys(obj).forEach(k => { const o = document.createElement('option'); o.value = k; o.textContent = render ? render(k, obj[k]) : k; sel.appendChild(o); });
    };
    fillSel('charRace', GAME.RACES);
    fillSel('charArchetype', GAME.ARCHETYPES);
    fillSel('charStone', GAME.STONES);
    fillSel('charDifficulty', GAME.DIFFICULTIES);
    fillSel('charScenario', GAME.START_SCENARIOS, (k, v) => v.label);

    const updRace = () => { const r = GAME.RACES[$('charRace').value]; $('raceInfo').textContent = `${r.archetype}. Power: ${r.power}. Passive: ${r.passive}.`; };
    const updArch = () => { $('archInfo').textContent = GAME.ARCHETYPES[$('charArchetype').value]; };
    const updStone = () => { $('stoneInfo').textContent = GAME.STONES[$('charStone').value]; };
    const updDiff = () => { $('diffInfo').textContent = GAME.DIFFICULTIES[$('charDifficulty').value]; };
    const updScen = () => {
      const k = $('charScenario').value;
      $('scenInfo').textContent = GAME.START_SCENARIOS[k].desc;
      $('customStart').classList.toggle('hidden', k !== 'custom');
    };
    ['charRace','charArchetype','charStone','charDifficulty','charScenario'].forEach(id => $(id).addEventListener('change', { charRace: updRace, charArchetype: updArch, charStone: updStone, charDifficulty: updDiff, charScenario: updScen }[id]));
    $('charDifficulty').value = 'Expert';
    updRace(); updArch(); updStone(); updDiff(); updScen();
  }

  function beginGame() {
    char = GAME.newCharacter({
      name: $('charName').value.trim(),
      gender: $('charGender').value,
      race: $('charRace').value,
      archetype: $('charArchetype').value,
      stone: $('charStone').value,
      difficulty: $('charDifficulty').value,
      scenario: $('charScenario').value,
      customStart: $('customStart').value.trim(),
    });
    history = [];
    show('screen-game');
    $('story').innerHTML = '';
    renderHud();
    renderSidebar();
    addSystemLine(`The tale of ${char.name} the ${char.race} begins…`);
    // Kick off the opening narration.
    takeTurn('(Begin the game with the chosen opening.)', true);
  }

  // ---------------------------------------------------------------- game loop
  function buildMessages(actionText, isOpening) {
    const lore = LORE.buildContext((actionText || '') + ' ' + char.location + ' ' + (char.quests || []).join(' '));
    const sys = GAME.buildSystemPrompt(char, lore, isOpening);
    const trimmed = history.slice(-HISTORY_CAP);
    return [{ role: 'system', content: sys }, ...trimmed, { role: 'user', content: actionText }];
  }

  async function takeTurn(actionText, isOpening) {
    if (busy) return;
    if (!char.alive) { addSystemLine('Your story has ended. Start a new game from the menu.'); return; }
    busy = true;
    setInputEnabled(false);

    if (!isOpening) addPlayerLine(actionText);
    history.push({ role: 'user', content: actionText });

    const entry = addNarrationEntry();
    let raw = '';
    abortCtl = new AbortController();

    await streamChat(conn, buildMessages(actionText, isOpening), {
      signal: abortCtl.signal,
      onToken: (_, full) => { raw = full; entry.textContent = stripTrailingState(full); scrollStory(); },
      onDone: (full) => {
        const { narrative, state } = GAME.parseReply(full);
        entry.innerHTML = format(narrative || full);
        entry.classList.remove('cursor');
        history.push({ role: 'assistant', content: narrative || full });
        if (state) { GAME.applyState(char, state); renderHud(); renderSidebar(); }
        if (!char.alive) addSystemLine('☠ You have fallen. Your saga ends here.');
        saveGame(true);
        finishTurn();
      },
      onError: (e) => {
        entry.classList.remove('cursor');
        entry.classList.add('err');
        entry.textContent = '⚠ ' + e.message;
        // roll back the user turn we optimistically pushed so retry is clean
        history.pop();
        finishTurn();
      },
    });
  }

  function finishTurn() {
    busy = false;
    abortCtl = null;
    setInputEnabled(true);
    $('actionInput').focus();
  }

  function setInputEnabled(on) {
    $('actionInput').disabled = !on;
    $('sendBtn').classList.toggle('hidden', !on);
    $('stopBtn').classList.toggle('hidden', on);
  }

  // ---------------------------------------------------------------- story rendering
  function format(text) {
    let h = (text || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
    h = h.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    h = h.replace(/\*([^*\n]+)\*/g, '<em>$1</em>');
    h = h.replace(/_([^_\n]+)_/g, '<em>$1</em>');
    return h;
  }
  // While streaming, hide any (possibly unclosed) trailing ```state … block.
  function stripTrailingState(text) {
    const i = text.search(/```(?:state|json)?/i);
    if (i >= 0) return text.slice(0, i).trimEnd();
    return text;
  }
  function addNarrationEntry() {
    const d = document.createElement('div');
    d.className = 'entry narration cursor';
    $('story').appendChild(d); scrollStory();
    return d;
  }
  function addPlayerLine(t) { const d = document.createElement('div'); d.className = 'player'; d.textContent = t; $('story').appendChild(d); scrollStory(); }
  function addSystemLine(t) { const d = document.createElement('div'); d.className = 'system'; d.textContent = t; $('story').appendChild(d); scrollStory(); }
  function scrollStory() { const s = $('story'); s.scrollTop = s.scrollHeight; }

  // ---------------------------------------------------------------- HUD / sidebar
  function pct(v, m) { return Math.max(0, Math.min(100, m ? (v / m) * 100 : 0)); }
  function renderHud() {
    $('hudName').textContent = `${char.name}`;
    $('hudMeta').textContent = `${char.race} · ${char.archetype} · Lvl ${char.level}`;
    $('barHp').style.width = pct(char.hp, char.maxHp) + '%';
    $('barMag').style.width = pct(char.magicka, char.maxMagicka) + '%';
    $('barSta').style.width = pct(char.stamina, char.maxStamina) + '%';
    $('lblHp').textContent = `HP ${char.hp}/${char.maxHp}`;
    $('lblMag').textContent = `Magicka ${char.magicka}/${char.maxMagicka}`;
    $('lblSta').textContent = `Stamina ${char.stamina}/${char.maxStamina}`;
    $('hudGold').textContent = `⬤ ${char.gold}`;
  }
  function listInto(id, arr, empty) {
    const el = $(id); el.innerHTML = '';
    if (!arr || !arr.length) { const li = document.createElement('li'); li.className = 'muted'; li.textContent = empty; el.appendChild(li); return; }
    arr.forEach(x => { const li = document.createElement('li'); li.textContent = x; el.appendChild(li); });
  }
  function renderSidebar() {
    $('sideLocation').textContent = char.location || '—';
    listInto('sideInventory', char.inventory, 'empty');
    listInto('sideQuests', char.quests, 'none');
    const fx = [...(char.effects || []), ...(char.shouts || []).map(s => '🗣 ' + s)];
    listInto('sideEffects', fx, 'none');
  }

  // ---------------------------------------------------------------- quick actions
  const QUICK = ['Look around', 'Check my inventory', 'Rest a while', 'Attack!', 'Sneak forward', 'Talk to them', 'Cast a spell', 'Flee'];
  function initQuick() {
    const box = $('quickActions'); box.innerHTML = '';
    QUICK.forEach(q => { const b = document.createElement('span'); b.className = 'qa'; b.textContent = q; b.addEventListener('click', () => { if (!busy) takeTurn(q, false); }); box.appendChild(b); });
  }

  // ---------------------------------------------------------------- save / load
  function saveGame(silent) {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify({ char, history, savedAt: new Date().toISOString() }));
      if (!silent) setMsg('menuMsg', '✓ Game saved.', 'ok');
    } catch (e) { if (!silent) setMsg('menuMsg', 'Save failed: ' + e.message, 'err'); }
  }
  function hasSave() { return !!localStorage.getItem(SAVE_KEY); }
  function resumeGame() {
    try {
      const data = JSON.parse(localStorage.getItem(SAVE_KEY));
      if (!data || !data.char) return false;
      char = data.char; history = data.history || [];
      show('screen-game');
      $('story').innerHTML = '';
      renderHud(); renderSidebar();
      // replay transcript
      history.forEach(m => { if (m.role === 'user') { if (!/^\(Begin the game/.test(m.content)) addPlayerLine(m.content); } else { const d = document.createElement('div'); d.className = 'entry narration'; d.innerHTML = format(m.content); $('story').appendChild(d); } });
      addSystemLine('— saved tale resumed —');
      scrollStory();
      return true;
    } catch (e) { return false; }
  }
  function exportSave() {
    const blob = new Blob([JSON.stringify({ char, history }, null, 2)], { type: 'application/json' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `skyrim-${(char && char.name || 'save').replace(/\s+/g, '_')}.json`;
    a.click(); URL.revokeObjectURL(a.href);
    setMsg('menuMsg', '✓ Save exported.', 'ok');
  }
  function importSave(file) {
    const r = new FileReader();
    r.onload = () => {
      try {
        const data = JSON.parse(r.result);
        if (!data.char) throw new Error('Not a valid save file.');
        char = data.char; history = data.history || [];
        localStorage.setItem(SAVE_KEY, JSON.stringify({ char, history }));
        closeModal();
        resumeGame();
      } catch (e) { setMsg('menuMsg', 'Import failed: ' + e.message, 'err'); }
    };
    r.readAsText(file);
  }

  // ---------------------------------------------------------------- modal
  function openModal() { $('menuMsg').textContent = ''; $('modal').classList.remove('hidden'); }
  function closeModal() { $('modal').classList.add('hidden'); }

  // ---------------------------------------------------------------- wire up
  function wire() {
    $('loadModels').addEventListener('click', onLoadModels);
    $('testBtn').addEventListener('click', onTest);
    $('toCreateBtn').addEventListener('click', toCreate);
    $('backToSetup').addEventListener('click', () => show('screen-setup'));
    $('beginBtn').addEventListener('click', beginGame);
    $('provider').addEventListener('change', () => { readConnFromForm(); });
    $('modelSelect').addEventListener('change', onModelSelect);
    $('model').addEventListener('input', () => { conn.model = $('model').value.trim(); syncModelSelect(); });

    $('inputBar').addEventListener('submit', (e) => {
      e.preventDefault();
      const v = $('actionInput').value.trim();
      if (!v || busy) return;
      $('actionInput').value = '';
      takeTurn(v, false);
    });
    $('stopBtn').addEventListener('click', () => { if (abortCtl) abortCtl.abort(); finishTurn(); });

    $('menuBtn').addEventListener('click', openModal);
    $('mResume').addEventListener('click', closeModal);
    $('mSave').addEventListener('click', () => saveGame(false));
    $('mExport').addEventListener('click', exportSave);
    $('mImport').addEventListener('click', () => $('importFile').click());
    $('importFile').addEventListener('change', (e) => { if (e.target.files[0]) importSave(e.target.files[0]); });
    $('mSettings').addEventListener('click', () => { closeModal(); fillSetupForm(); show('screen-setup'); });
    $('mNew').addEventListener('click', () => { closeModal(); show('screen-create'); });

    if (hasSave()) {
      $('resumeBox').classList.remove('hidden');
      $('resumeBtn').addEventListener('click', resumeGame);
    }
  }

  // ---------------------------------------------------------------- boot
  function boot() {
    loadConn();
    initProviders();
    applyProviderDefaults(false);
    fillSetupForm();
    initCreate();
    initQuick();
    wire();
    LORE.load(); // async; ready before first turn in practice
    show('screen-setup');
  }

  document.addEventListener('DOMContentLoaded', boot);
})();
