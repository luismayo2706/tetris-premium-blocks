(() => {
  'use strict';

  // --- Config ---
  const COLS = 10;
  const ROWS = 20;
  const BLOCK = 30; // canvas px per cell (canvas is 300x600)
  const COLORS = {
    I: '#5ee6ff',
    O: '#ffd86a',
    T: '#c08bff',
    S: '#7cf4a5',
    Z: '#ff7f9a',
    J: '#7aa7ff',
    L: '#ffb36b',
    ghost: 'rgba(255,255,255,0.18)',
    grid: 'rgba(255,255,255,0.05)'
  };
  const SHAPES = {
    I: [[0,0,0,0],[1,1,1,1],[0,0,0,0],[0,0,0,0]],
    O: [[1,1],[1,1]],
    T: [[0,1,0],[1,1,1],[0,0,0]],
    S: [[0,1,1],[1,1,0],[0,0,0]],
    Z: [[1,1,0],[0,1,1],[0,0,0]],
    J: [[1,0,0],[1,1,1],[0,0,0]],
    L: [[0,0,1],[1,1,1],[0,0,0]]
  };
  const SCORE_LINES = [0, 100, 300, 500, 800];
  const MODES = {
    easy:   { name: 'Fácil',      startInterval: 900, minInterval: 140, step: 35,  mult: 1,   linesPerLevel: 10 },
    medium: { name: 'Intermedio', startInterval: 700, minInterval: 90,  step: 55,  mult: 1.5, linesPerLevel: 10 },
    hard:   { name: 'Difícil',    startInterval: 480, minInterval: 60,  step: 70,  mult: 2,   linesPerLevel: 8  }
  };

  // --- DOM ---
  const canvas = document.getElementById('gameCanvas');
  const ctx = canvas.getContext('2d');
  const nextCanvas = document.getElementById('nextCanvas');
  const nextCtx = nextCanvas.getContext('2d');
  const holdCanvas = document.getElementById('holdCanvas');
  const holdCtx = holdCanvas.getContext('2d');
  const scoreEl = document.getElementById('score');
  const levelEl = document.getElementById('level');
  const linesEl = document.getElementById('lines');
  const highScoreEl = document.getElementById('highScore');
  const modeLabel = document.getElementById('modeLabel');
  const modePicker = document.getElementById('modePicker');
  const comboEl = document.getElementById('combo');
  const playerNameInput = document.getElementById('playerNameInput');
  const btnSaveName = document.getElementById('btnSaveName');
  const playerNameLabel = document.getElementById('playerNameLabel');
  const playerAvatar = document.getElementById('playerAvatar');
  const playerModeHint = document.getElementById('playerModeHint');
  const leaderboardEl = document.getElementById('leaderboard');
  const leaderMode = document.getElementById('leaderMode');
  const btnSound = document.getElementById('btnSound');
  const statusText = document.getElementById('statusText');
  const overlay = document.getElementById('overlay');
  const overlayEyebrow = document.getElementById('overlayEyebrow');
  const overlayTitle = document.getElementById('overlayTitle');
  const overlayText = document.getElementById('overlayText');
  const btnPause = document.getElementById('btnPause');
  const btnRestart = document.getElementById('btnRestart');
  const btnResume = document.getElementById('btnResume');
  const btnOverlayRestart = document.getElementById('btnOverlayRestart');

  // --- State ---
  let board, current, nextQueue, hold, canHold;
  let score, level, lines, highScore;
  let dropCounter, dropInterval, lastTime;
  let paused, gameOver, started;
  let particles = [];
  let flashRows = [];
  let currentMode = localStorage.getItem('tetris_premium_mode') || 'medium';
  if (!MODES[currentMode]) currentMode = 'medium';
  let playerName = (localStorage.getItem('tetris_premium_name') || 'Jugador').slice(0, 18);
  let combo = 0;
  let backToBack = false;
  let soundOn = localStorage.getItem('tetris_premium_sound') !== 'off';
  let audioCtx = null;

  function createBoard() {
    return Array.from({ length: ROWS }, () => Array(COLS).fill(null));
  }

  function cloneMatrix(m) { return m.map(r => r.slice()); }

  function createPiece(type) {
    return {
      type,
      matrix: cloneMatrix(SHAPES[type]),
      x: Math.floor((COLS - SHAPES[type][0].length) / 2),
      y: type === 'I' ? -1 : 0
    };
  }

  function shuffle(arr) {
    for (let i = arr.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [arr[i], arr[j]] = [arr[j], arr[i]];
    }
    return arr;
  }

  function refillBag() {
    const bag = shuffle(['I','O','T','S','Z','J','L']);
    nextQueue.push(...bag);
  }

  function nextPiece() {
    while (nextQueue.length < 7) refillBag();
    const type = nextQueue.shift();
    current = createPiece(type);
    canHold = true;
    if (collide(board, current)) {
      endGame();
    }
  }

  function collide(b, p) {
    const m = p.matrix;
    for (let y = 0; y < m.length; y++) {
      for (let x = 0; x < m[y].length; x++) {
        if (!m[y][x]) continue;
        const bx = p.x + x;
        const by = p.y + y;
        if (bx < 0 || bx >= COLS || by >= ROWS) return true;
        if (by >= 0 && b[by][bx]) return true;
      }
    }
    return false;
  }

  function merge(b, p) {
    p.matrix.forEach((row, y) => {
      row.forEach((v, x) => {
        if (v && p.y + y >= 0) b[p.y + y][p.x + x] = p.type;
      });
    });
  }

  function rotate(matrix, dir) {
    const m = cloneMatrix(matrix);
    for (let y = 0; y < m.length; y++) {
      for (let x = 0; x < y; x++) [m[x][y], m[y][x]] = [m[y][x], m[x][y]];
    }
    if (dir > 0) m.forEach(row => row.reverse());
    else m.reverse();
    return m;
  }

  function tryRotate(dir) {
    const prev = current.matrix;
    const prevX = current.x;
    current.matrix = rotate(current.matrix, dir);
    const kicks = [0, 1, -1, 2, -2];
    for (const k of kicks) {
      current.x = prevX + k;
      if (!collide(board, current)) { sfx('rotate'); return; }
    }
    current.matrix = prev;
    current.x = prevX;
  }

  function clearLines() {
    const full = [];
    for (let y = ROWS - 1; y >= 0; y--) {
      if (board[y].every(c => c)) full.push(y);
    }
    if (!full.length) { combo = 0; updateHUD(); return; }
    flashRows = full.slice();
    // particles
    full.forEach(y => {
      for (let x = 0; x < COLS; x++) {
        const color = COLORS[board[y][x]] || '#fff';
        for (let i = 0; i < 3; i++) {
          particles.push({
            x: x * BLOCK + BLOCK / 2,
            y: y * BLOCK + BLOCK / 2,
            vx: (Math.random() - 0.5) * 6,
            vy: (Math.random() - 1) * 5,
            life: 1,
            color
          });
        }
      }
    });
    // remove rows
    const remaining = board.filter((_, i) => !full.includes(i));
    const cleared = ROWS - remaining.length;
    for (let i = 0; i < cleared; i++) remaining.unshift(Array(COLS).fill(null));
    board = remaining;

    lines += cleared;
    combo += 1;
    const mode = MODES[currentMode];
    let gained = Math.floor((SCORE_LINES[cleared] || 0) * level * mode.mult);
    // back-to-back tetris bonus
    if (cleared === 4) {
      if (backToBack) gained = Math.floor(gained * 1.5);
      backToBack = true;
    } else {
      backToBack = false;
    }
    // combo bonus
    if (combo > 1) gained += Math.floor(50 * (combo - 1) * level * mode.mult);
    score += gained;
    const newLevel = Math.floor(lines / mode.linesPerLevel) + 1;
    if (newLevel > level) {
      level = newLevel;
      dropInterval = Math.max(mode.minInterval, mode.startInterval - (level - 1) * mode.step);
      setStatus('Nivel ' + level + ' — más rápido');
      sfx('level');
    } else {
      setStatus(cleared === 4 ? (backToBack ? '¡TETRIS B2B! +' + gained : '¡TETRIS! +' + gained) : `Líneas +${cleared} ${combo>1?('· Combo x'+combo):''} (+${gained})`);
      sfx(cleared === 4 ? 'tetris' : 'clear');
    }
    updateHUD();
  }

  function hardDrop() {
    if (paused || gameOver) return;
    let dist = 0;
    while (!collide(board, current)) { current.y++; dist++; }
    current.y--;
    dist = Math.max(0, dist - 1);
    score += Math.floor(dist * 2 * MODES[currentMode].mult);
    sfx('drop');
    lockPiece();
  }

  function softDrop() {
    if (paused || gameOver) return;
    current.y++;
    if (collide(board, current)) {
      current.y--;
      lockPiece();
    } else {
      score += Math.max(1, Math.floor(1 * MODES[currentMode].mult));
      updateHUD();
    }
    dropCounter = 0;
  }

  function move(dir) {
    if (paused || gameOver) return;
    current.x += dir;
    if (collide(board, current)) current.x -= dir;
    else sfx('move');
  }

  function lockPiece() {
    merge(board, current);
    sfx('lock');
    clearLines();
    nextPiece();
    dropCounter = 0;
    updateHUD();
    saveHighScore();
  }

  function holdPiece() {
    if (paused || gameOver || !canHold) return;
    const type = current.type;
    if (hold) {
      current = createPiece(hold);
      hold = type;
      if (collide(board, current)) { endGame(); return; }
    } else {
      hold = type;
      nextPiece();
    }
    canHold = false;
    setStatus('Pieza guardada');
    sfx('hold');
  }

  function ghostY() {
    let y = current.y;
    while (!collide(board, { ...current, y: y + 1 })) y++;
    return y;
  }

  // --- Drawing ---
  function roundRect(ctx2, x, y, w, h, r) {
    ctx2.beginPath();
    ctx2.moveTo(x+r, y);
    ctx2.arcTo(x+w, y, x+w, y+h, r);
    ctx2.arcTo(x+w, y+h, x, y+h, r);
    ctx2.arcTo(x, y+h, x, y, r);
    ctx2.arcTo(x, y, x+w, y, r);
    ctx2.closePath();
  }

  function drawCell(ctx2, x, y, color, size = BLOCK, alpha = 1) {
    const px = x * size;
    const py = y * size;
    const pad = 2;
    ctx2.save();
    ctx2.globalAlpha = alpha;
    // base
    const g = ctx2.createLinearGradient(px, py, px+size, py+size);
    g.addColorStop(0, lighten(color, 0.25));
    g.addColorStop(1, color);
    ctx2.fillStyle = g;
    roundRect(ctx2, px+pad, py+pad, size-pad*2, size-pad*2, 6);
    ctx2.fill();
    // inner shine
    ctx2.strokeStyle = 'rgba(255,255,255,0.35)';
    ctx2.lineWidth = 1;
    ctx2.stroke();
    ctx2.fillStyle = 'rgba(255,255,255,0.18)';
    roundRect(ctx2, px+5, py+5, size-14, (size-14)/2.2, 4);
    ctx2.fill();
    ctx2.restore();
  }

  function lighten(hex, amt) {
    // hex like #rrggbb
    if (!hex || hex.startsWith('rgb')) return hex;
    const num = parseInt(hex.slice(1), 16);
    let r = (num >> 16) + Math.round(255 * amt);
    let g = ((num >> 8) & 0xff) + Math.round(255 * amt);
    let b = (num & 0xff) + Math.round(255 * amt);
    r = Math.min(255, r); g = Math.min(255, g); b = Math.min(255, b);
    return `rgb(${r},${g},${b})`;
  }

  function drawBoard() {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    // background grid
    ctx.fillStyle = '#0b1220';
    ctx.fillRect(0,0,canvas.width,canvas.height);
    ctx.strokeStyle = COLORS.grid;
    ctx.lineWidth = 1;
    for (let x = 0; x <= COLS; x++) {
      ctx.beginPath(); ctx.moveTo(x*BLOCK + .5, 0); ctx.lineTo(x*BLOCK + .5, ROWS*BLOCK); ctx.stroke();
    }
    for (let y = 0; y <= ROWS; y++) {
      ctx.beginPath(); ctx.moveTo(0, y*BLOCK + .5); ctx.lineTo(COLS*BLOCK, y*BLOCK + .5); ctx.stroke();
    }
    // placed blocks
    for (let y = 0; y < ROWS; y++) {
      for (let x = 0; x < COLS; x++) {
        const t = board[y][x];
        if (t) drawCell(ctx, x, y, COLORS[t]);
      }
    }
    // flash cleared rows
    if (flashRows.length) {
      ctx.save();
      ctx.fillStyle = 'rgba(255,255,255,0.25)';
      flashRows.forEach(y => ctx.fillRect(0, y*BLOCK, COLS*BLOCK, BLOCK));
      ctx.restore();
      flashRows = [];
    }
    // ghost
    if (current && !gameOver) {
      const gy = ghostY();
      current.matrix.forEach((row, y) => row.forEach((v, x) => {
        if (v && gy + y >= 0) {
          const px = (current.x + x) * BLOCK;
          const py = (gy + y) * BLOCK;
          ctx.save();
          ctx.strokeStyle = 'rgba(255,255,255,0.28)';
          ctx.lineWidth = 2;
          roundRect(ctx, px+3, py+3, BLOCK-6, BLOCK-6, 6);
          ctx.stroke();
          ctx.restore();
        }
      }));
      // current piece
      current.matrix.forEach((row, y) => row.forEach((v, x) => {
        if (v && current.y + y >= 0) drawCell(ctx, current.x + x, current.y + y, COLORS[current.type]);
      }));
    }
    // particles
    particles.forEach(p => {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x, p.y, 4, 4);
      ctx.restore();
    });
  }

  function drawMini(ctx2, canvas2, type, offsetY = 0, cell = 24) {
    ctx2.clearRect(0,0,canvas2.width, canvas2.height);
    if (!type) return;
    const m = SHAPES[type];
    const w = m[0].length * cell;
    const h = m.length * cell;
    const ox = Math.floor((canvas2.width - w) / 2);
    const oy = Math.floor((canvas2.height - h) / 2) + offsetY;
    m.forEach((row, y) => row.forEach((v, x) => {
      if (!v) return;
      const px = ox + x * cell;
      const py = oy + y * cell;
      const pad = 2;
      const g = ctx2.createLinearGradient(px, py, px+cell, py+cell);
      g.addColorStop(0, lighten(COLORS[type], 0.25));
      g.addColorStop(1, COLORS[type]);
      ctx2.fillStyle = g;
      roundRect(ctx2, px+pad, py+pad, cell-pad*2, cell-pad*2, 5);
      ctx2.fill();
      ctx2.strokeStyle = 'rgba(255,255,255,0.3)';
      ctx2.stroke();
    }));
  }

  function drawNext() {
    nextCtx.clearRect(0,0,nextCanvas.width,nextCanvas.height);
    const list = nextQueue.slice(0, 5);
    list.forEach((type, i) => {
      const temp = { width: nextCanvas.width, height: 72 };
      // draw manually at slot
      const m = SHAPES[type];
      const cell = 22;
      const w = m[0].length * cell;
      const h = m.length * cell;
      const ox = Math.floor((nextCanvas.width - w) / 2);
      const oy = 18 + i * 68 + Math.floor((56 - h) / 2);
      m.forEach((row, y) => row.forEach((v, x) => {
        if (!v) return;
        const px = ox + x * cell;
        const py = oy + y * cell;
        const pad = 2;
        const g = nextCtx.createLinearGradient(px, py, px+cell, py+cell);
        g.addColorStop(0, lighten(COLORS[type], 0.25));
        g.addColorStop(1, COLORS[type]);
        nextCtx.fillStyle = g;
        roundRect(nextCtx, px+pad, py+pad, cell-pad*2, cell-pad*2, 5);
        nextCtx.fill();
        nextCtx.strokeStyle = 'rgba(255,255,255,0.28)';
        nextCtx.stroke();
      }));
    });
  }

  function drawHold() {
    drawMini(holdCtx, holdCanvas, hold, 0, 24);
    if (!canHold && hold) {
      holdCtx.save();
      holdCtx.fillStyle = 'rgba(9,13,22,0.35)';
      holdCtx.fillRect(0,0,holdCanvas.width,holdCanvas.height);
      holdCtx.restore();
    }
  }

  // --- HUD / state ---
  function highScoreKey() { return 'tetris_premium_highscore_' + currentMode; }

  function loadHighScore() {
    highScore = parseInt(localStorage.getItem(highScoreKey()) || '0', 10) || 0;
  }

  function updateHUD() {
    scoreEl.textContent = String(score);
    levelEl.textContent = String(level);
    linesEl.textContent = String(lines);
    highScoreEl.textContent = String(highScore);
    modeLabel.textContent = MODES[currentMode].name;
    comboEl.textContent = 'x' + Math.max(1, combo);
    const p = ((lines % MODES[currentMode].linesPerLevel) / MODES[currentMode].linesPerLevel) * 100;
    const bar = document.getElementById('levelProgress');
    if (bar) bar.style.width = p + '%';
    refreshPlayerUI();
    renderLeaders();
  }

  function setStatus(msg) { statusText.textContent = msg; }

  function ensureAudio() {
    if (!soundOn) return;
    if (!audioCtx) {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (Ctx) {
        try { audioCtx = new Ctx(); } catch { audioCtx = null; }
      }
    }
    if (audioCtx && audioCtx.state === 'suspended') {
      audioCtx.resume().catch(() => {});
    }
  }

  function unlockAudio() {
    ensureAudio();
    if (!audioCtx) return;
    try {
      // beep silencioso para desbloquear en iOS/Android
      const buffer = audioCtx.createBuffer(1, 1, 22050);
      const source = audioCtx.createBufferSource();
      source.buffer = buffer;
      source.connect(audioCtx.destination);
      source.start(0);
    } catch {}
  }

  function beep(freq = 440, dur = 0.06, type = 'sine', vol = 0.035) {
    if (!soundOn) return;
    ensureAudio();
    if (!audioCtx) return;
    if (audioCtx.state === 'suspended') {
      // intentar reanudar; el primer sonido puede perderse en mobile pero los siguientes funcionarán
      audioCtx.resume().catch(() => {});
      return;
    }
    const o = audioCtx.createOscillator();
    const g = audioCtx.createGain();
    o.type = type; o.frequency.value = freq;
    const now = audioCtx.currentTime;
    g.gain.setValueAtTime(0.0001, now);
    g.gain.exponentialRampToValueAtTime(vol, now + 0.01);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    o.connect(g); g.connect(audioCtx.destination);
    o.start(now);
    o.stop(now + dur + 0.02);
  }

  function sfx(name) {
    if (!soundOn) return;
    if (name === 'move') beep(220, 0.03, 'square', 0.015);
    else if (name === 'rotate') beep(520, 0.05, 'triangle', 0.03);
    else if (name === 'drop') beep(140, 0.08, 'sawtooth', 0.025);
    else if (name === 'lock') beep(180, 0.05, 'square', 0.02);
    else if (name === 'clear') { beep(660, 0.08, 'triangle', 0.04); setTimeout(()=>beep(880,0.1,'triangle',0.04), 60); }
    else if (name === 'tetris') { [523,659,784,1046].forEach((f,i)=>setTimeout(()=>beep(f,0.09,'triangle',0.04), i*70)); }
    else if (name === 'level') { [440,660,880].forEach((f,i)=>setTimeout(()=>beep(f,0.08,'sine',0.04), i*80)); }
    else if (name === 'hold') beep(300, 0.06, 'sine', 0.03);
    else if (name === 'over') { [300,220,160].forEach((f,i)=>setTimeout(()=>beep(f,0.12,'sawtooth',0.03), i*100)); }
    else if (name === 'start') { [392,523,659].forEach((f,i)=>setTimeout(()=>beep(f,0.08,'sine',0.035), i*90)); }
  }

  function leaderKey() { return 'tetris_premium_leader_' + currentMode; }
  function getLeaders() {
    try { return JSON.parse(localStorage.getItem(leaderKey()) || '[]'); } catch { return []; }
  }
  function saveLeader() {
    const list = getLeaders();
    list.push({ name: playerName || 'Jugador', score, level, lines, date: new Date().toLocaleDateString('es-MX') });
    list.sort((a,b) => b.score - a.score || b.level - a.level);
    localStorage.setItem(leaderKey(), JSON.stringify(list.slice(0,5)));
  }
  function renderLeaders() {
    const list = getLeaders();
    leaderMode.textContent = MODES[currentMode].name;
    leaderboardEl.innerHTML = '';
    if (!list.length) {
      const li = document.createElement('li');
      li.className = 'empty';
      li.textContent = 'Sin récords aún. ¡Sé el primero!';
      leaderboardEl.appendChild(li);
      return;
    }
    list.forEach((r) => {
      const li = document.createElement('li');
      const row = document.createElement('div'); row.className = 'lb-row';
      const n = document.createElement('span'); n.className = 'lb-name'; n.textContent = r.name;
      const s = document.createElement('span'); s.className = 'lb-score'; s.textContent = String(r.score);
      row.appendChild(n); row.appendChild(s); li.appendChild(row); leaderboardEl.appendChild(li);
    });
  }

  function refreshPlayerUI() {
    playerNameLabel.textContent = playerName || 'Jugador';
    playerAvatar.textContent = (playerName || 'J').trim().charAt(0).toUpperCase() || 'J';
    playerNameInput.value = playerName;
    playerModeHint.textContent = `Modo ${MODES[currentMode].name}`;
    btnSound.textContent = soundOn ? 'Sonido: ON' : 'Sonido: OFF';
  }

  function saveHighScore() {
    if (score > highScore) {
      highScore = score;
      localStorage.setItem(highScoreKey(), String(highScore));
      updateHUD();
    }
  }

  function showOverlay(eyebrow, title, text, showResume) {
    overlayEyebrow.textContent = eyebrow;
    overlayTitle.textContent = title;
    overlayText.textContent = text;
    overlay.classList.remove('hidden');
    btnResume.style.display = showResume ? 'inline-flex' : 'none';
  }
  function hideOverlay() { overlay.classList.add('hidden'); }

  function endGame() {
    gameOver = true;
    paused = false;
    saveHighScore();
    saveLeader();
    renderLeaders();
    modePicker.style.display = 'block';
    btnResume.style.display = 'inline-flex';
    btnResume.textContent = 'Jugar de nuevo';
    showOverlay('GAME OVER', `Buen juego, ${playerName}`, `Puntuación: ${score} · Nivel ${level} · Líneas ${lines} · Modo ${MODES[currentMode].name}.`, false);
    setStatus('Game over');
    sfx('over');
  }

  function togglePause() {
    if (gameOver || !started) return;
    const wasStart = paused && score === 0 && lines === 0 && board.flat().every(c => !c);
    paused = !paused;
    if (paused) {
      modePicker.style.display = 'block';
      btnResume.textContent = 'Continuar';
      showOverlay('PAUSA', 'Juego en pausa', `Modo ${MODES[currentMode].name}. Ajusta estrategia y continúa.`, true);
      btnPause.textContent = 'Reanudar';
      setStatus('Pausado');
    } else {
      hideOverlay();
      btnPause.textContent = 'Pausa';
      setStatus('En juego · ' + MODES[currentMode].name);
      if (wasStart) sfx('start');
    }
  }

  function syncModeUI() {
    document.querySelectorAll('.mode-btn').forEach(b => b.classList.toggle('active', b.dataset.mode === currentMode));
    document.querySelectorAll('.mode-chip').forEach(b => b.classList.toggle('active', b.dataset.mode === currentMode));
  }

  function setMode(mode, restart = true) {
    if (!MODES[mode]) return;
    currentMode = mode;
    localStorage.setItem('tetris_premium_mode', currentMode);
    syncModeUI();
    loadHighScore();
    updateHUD();
    if (restart) reset(true);
  }

  function reset(showStart = false) {
    board = createBoard();
    nextQueue = [];
    hold = null;
    canHold = true;
    score = 0; level = 1; lines = 0; combo = 0; backToBack = false;
    dropCounter = 0;
    dropInterval = MODES[currentMode].startInterval;
    lastTime = 0;
    paused = false; gameOver = false; started = true;
    particles = []; flashRows = [];
    refillBag();
    nextPiece();
    loadHighScore();
    updateHUD();
    btnPause.textContent = 'Pausa';
    if (showStart) {
      paused = true;
      showOverlay('NUEVA PARTIDA', `Hola, ${playerName}`, `Modo ${MODES[currentMode].name}: elige dificultad y presiona Jugar.`, true);
      btnResume.textContent = 'Jugar';
      modePicker.style.display = 'block';
      setStatus('Selecciona modo');
    } else {
      hideOverlay();
      modePicker.style.display = 'block';
      btnResume.textContent = 'Continuar';
      setStatus('En juego · ' + MODES[currentMode].name);
      sfx('start');
    }
    draw();
  }

  // --- Loop ---
  function update(time = 0) {
    const delta = time - lastTime;
    lastTime = time;
    if (!paused && !gameOver && started) {
      dropCounter += delta;
      if (dropCounter > dropInterval) {
        current.y++;
        if (collide(board, current)) {
          current.y--;
          lockPiece();
        }
        dropCounter = 0;
      }
      // particles
      particles.forEach(p => { p.x += p.vx; p.y += p.vy; p.vy += 0.12; p.life -= 0.02; });
      particles = particles.filter(p => p.life > 0);
    }
    draw();
    requestAnimationFrame(update);
  }

  function draw() {
    drawBoard();
    drawNext();
    drawHold();
  }

  function isActive(){ return (window.__arcadeActive || 'tetris') === 'tetris'; }

  // --- Input ---
  document.addEventListener('keydown', (e) => {
    const tag = (document.activeElement && document.activeElement.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (!isActive()) return;
    if (['ArrowLeft','ArrowRight','ArrowDown','ArrowUp',' '].includes(e.key)) e.preventDefault();
    if (e.key === 'p' || e.key === 'P') { togglePause(); return; }
    if (e.key === 'Enter' && gameOver) { reset(false); return; }
    if (paused || gameOver) return;
    switch (e.key) {
      case 'ArrowLeft': move(-1); break;
      case 'ArrowRight': move(1); break;
      case 'ArrowDown': softDrop(); break;
      case 'ArrowUp': tryRotate(1); break;
      case ' ': hardDrop(); break;
      case 'c': case 'C': case 'Shift': holdPiece(); break;
    }
    draw();
  });

  // Buttons
  btnPause.addEventListener('click', () => { if(isActive()) togglePause(); });
  btnRestart.addEventListener('click', () => { if(isActive()) reset(true); });
  btnResume.addEventListener('click', () => {
    if (!isActive()) return;
    if (gameOver) { reset(false); return; }
    togglePause();
  });
  btnOverlayRestart.addEventListener('click', () => { if(isActive()) reset(false); });

  function onModeSelected(mode) {
    if (!MODES[mode]) return;
    currentMode = mode;
    localStorage.setItem('tetris_premium_mode', currentMode);
    syncModeUI();
    loadHighScore();
    updateHUD();
    window.dispatchEvent(new CustomEvent('arcade:modechange', { detail: { mode: currentMode } }));
    if (!isActive()) return;
    reset(true);
    paused = true;
    showOverlay('NUEVA PARTIDA', 'Tetris Premium', `Modo ${MODES[currentMode].name}: elige dificultad y presiona Jugar.`, true);
    btnResume.style.display = 'inline-flex';
    btnResume.textContent = 'Jugar';
    setStatus('Selecciona modo');
  }

  // Mode picker
  document.querySelectorAll('.mode-btn').forEach(btn => {
    btn.addEventListener('click', () => onModeSelected(btn.dataset.mode));
  });
  document.querySelectorAll('.mode-chip').forEach(btn => {
    btn.addEventListener('click', () => onModeSelected(btn.dataset.mode));
  });

  btnSaveName.addEventListener('click', () => {
    const v = (playerNameInput.value || '').trim().slice(0,18);
    playerName = v || 'Jugador';
    localStorage.setItem('tetris_premium_name', playerName);
    refreshPlayerUI();
    if (paused && !gameOver && score === 0 && lines === 0) {
      overlayTitle.textContent = `Hola, ${playerName}`;
    }
    setStatus('Nombre guardado: ' + playerName);
  });
  playerNameInput.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') { e.preventDefault(); btnSaveName.click(); playerNameInput.blur(); }
  });

  btnSound.addEventListener('click', () => {
    soundOn = !soundOn;
    localStorage.setItem('tetris_premium_sound', soundOn ? 'on' : 'off');
    btnSound.textContent = soundOn ? 'Sonido: ON' : 'Sonido: OFF';
    if (soundOn) { unlockAudio(); sfx('move'); }
  });

  // Desbloqueo de audio para móvil (requiere gesto del usuario)
  ['pointerdown','touchstart','keydown','click'].forEach(evt => {
    window.addEventListener(evt, unlockAudio, { passive: true });
  });

  // Mobile controls
  function handleAction(action) {
    if (gameOver) { reset(); return; }
    if (paused && action !== 'pause') return;
    switch (action) {
      case 'left': move(-1); break;
      case 'right': move(1); break;
      case 'down': softDrop(); break;
      case 'rotate': tryRotate(1); break;
      case 'drop': hardDrop(); break;
    }
    draw();
  }
  document.querySelectorAll('[data-action]').forEach(btn => {
    const action = btn.getAttribute('data-action');
    const fire = (ev) => { ev.preventDefault(); handleAction(action); };
    btn.addEventListener('click', fire);
    btn.addEventListener('touchstart', fire, { passive: false });
  });

  window.addEventListener('arcade:gamechange', (e) => {
    const g = e.detail && e.detail.game;
    if (g !== 'tetris' && !paused && !gameOver && started) {
      paused = true;
      hideOverlay();
      btnPause.textContent = 'Pausa';
      setStatus('Pausado (cambiaste de juego)');
    }
  });

  // --- Init ---
  refreshPlayerUI();
  syncModeUI();
  loadHighScore();
  updateHUD();
  reset(true);
  requestAnimationFrame(update);
})();

