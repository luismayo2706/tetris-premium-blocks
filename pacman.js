(() => {
  'use strict';

  const canvas = document.getElementById('pacmanCanvas');
  if (!canvas) return;
  const ctx = canvas.getContext('2d');

  // --- DOM ---
  const scoreEl = document.getElementById('pmScore');
  const levelEl = document.getElementById('pmLevel');
  const livesEl = document.getElementById('pmLives');
  const highScoreEl = document.getElementById('pmHighScore');
  const modeLabel = document.getElementById('pmModeLabel');
  const levelProgress = document.getElementById('pmLevelProgress');
  const overlay = document.getElementById('pmOverlay');
  const overlayEyebrow = document.getElementById('pmOverlayEyebrow');
  const overlayTitle = document.getElementById('pmOverlayTitle');
  const overlayText = document.getElementById('pmOverlayText');
  const btnResume = document.getElementById('pmBtnResume');
  const btnRestart = document.getElementById('pmBtnOverlayRestart');
  const leaderEl = document.getElementById('pmLeaderboard');
  const leaderMode = document.getElementById('pmLeaderMode');
  const playerNameLabel = document.getElementById('pmPlayerNameLabel');
  const playerAvatar = document.getElementById('pmPlayerAvatar');
  const playerModeHint = document.getElementById('pmPlayerModeHint');
  const statusText = document.getElementById('statusText');

  // --- Config ---
  const TILE = 24; // canvas 456x504 => 19x21
  const COLS = 19;
  const ROWS = 21;
  const MODES = {
    easy:   { name: 'Fácil',      pacSpeed: 4.8, ghostSpeed: 4.2, frightTime: 8.0, mult: 1 },
    medium: { name: 'Intermedio', pacSpeed: 5.4, ghostSpeed: 4.9, frightTime: 6.0, mult: 1.5 },
    hard:   { name: 'Difícil',    pacSpeed: 6.2, ghostSpeed: 5.8, frightTime: 4.0, mult: 2 }
  };

  // 0 empty, 1 wall, 2 dot, 3 power, 4 ghost-door
  const BASE_MAP = [
    [1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1],
    [1,2,2,2,2,2,2,2,2,1,2,2,2,2,2,2,2,2,1],
    [1,3,1,1,2,1,1,1,2,1,2,1,1,1,2,1,1,3,1],
    [1,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,1],
    [1,2,1,1,2,1,2,1,1,1,1,1,2,1,2,1,1,2,1],
    [1,2,2,2,2,1,2,2,2,1,2,2,2,1,2,2,2,2,1],
    [1,1,1,1,2,1,1,1,0,1,0,1,1,1,2,1,1,1,1],
    [0,0,0,1,2,1,0,0,0,0,0,0,0,1,2,1,0,0,0],
    [1,1,1,1,2,1,0,1,1,4,1,1,0,1,2,1,1,1,1],
    [0,0,0,0,2,0,0,1,0,0,0,1,0,0,2,0,0,0,0],
    [1,1,1,1,2,1,0,1,1,1,1,1,0,1,2,1,1,1,1],
    [0,0,0,1,2,1,0,0,0,0,0,0,0,1,2,1,0,0,0],
    [1,1,1,1,2,1,0,1,1,1,1,1,0,1,2,1,1,1,1],
    [1,2,2,2,2,2,2,2,2,1,2,2,2,2,2,2,2,2,1],
    [1,2,1,1,2,1,1,1,2,1,2,1,1,1,2,1,1,2,1],
    [1,3,2,1,2,2,2,2,2,0,2,2,2,2,2,1,2,3,1],
    [1,1,2,1,2,1,2,1,1,1,1,1,2,1,2,1,2,1,1],
    [1,2,2,2,2,1,2,2,2,1,2,2,2,1,2,2,2,2,1],
    [1,2,1,1,1,1,1,1,2,1,2,1,1,1,1,1,1,2,1],
    [1,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,2,1],
    [1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1],
  ];

  const DIRS = {
    left:  { x:-1, y:0 },
    right: { x:1,  y:0 },
    up:    { x:0,  y:-1 },
    down:  { x:0,  y:1 }
  };
  const DIR_LIST = ['left','right','up','down'];

  // --- State ---
  let map, score, lives, level, highScore;
  let pac, ghosts;
  let paused, gameOver, started, won;
  let pelletsLeft, totalPellets;
  let lastTime = 0;
  let frightTimer = 0;
  let ghostEatCombo = 0;
  let mode = localStorage.getItem('tetris_premium_mode') || 'medium';
  if (!MODES[mode]) mode = 'medium';
  let audioCtx = null;

  function isActive() { return (window.__arcadeActive || 'tetris') === 'pacman'; }
  function getPlayerName() { return (localStorage.getItem('tetris_premium_name') || 'Jugador').slice(0,18); }
  function soundOn() { return localStorage.getItem('tetris_premium_sound') !== 'off'; }

  function ensureAudio() {
    if (!soundOn()) return;
    if (!audioCtx) { const Ctx = window.AudioContext || window.webkitAudioContext; if (Ctx) { try { audioCtx = new Ctx(); } catch { audioCtx = null; } } }
    if (audioCtx && audioCtx.state === 'suspended') audioCtx.resume().catch(()=>{});
  }
  function unlockAudio() {
    ensureAudio(); if (!audioCtx) return;
    try { const b = audioCtx.createBuffer(1,1,22050); const s = audioCtx.createBufferSource(); s.buffer=b; s.connect(audioCtx.destination); s.start(0);} catch {}
  }
  function beep(freq=440,dur=0.06,type='sine',vol=0.03){
    if(!soundOn()) return; ensureAudio(); if(!audioCtx || audioCtx.state==='suspended'){ if(audioCtx) audioCtx.resume().catch(()=>{}); return; }
    const o=audioCtx.createOscillator(), g=audioCtx.createGain(); o.type=type; o.frequency.value=freq;
    const now=audioCtx.currentTime; g.gain.setValueAtTime(0.0001,now); g.gain.exponentialRampToValueAtTime(vol,now+0.01); g.gain.exponentialRampToValueAtTime(0.0001,now+dur);
    o.connect(g); g.connect(audioCtx.destination); o.start(now); o.stop(now+dur+0.02);
  }
  function sfx(name){
    if(name==='dot'){ beep(520,0.03,'square',0.015); }
    else if(name==='power'){ beep(120,0.12,'sawtooth',0.03); }
    else if(name==='eatGhost'){ [400,600,900].forEach((f,i)=>setTimeout(()=>beep(f,0.08,'triangle',0.04),i*60)); }
    else if(name==='die'){ [300,220,160,100].forEach((f,i)=>setTimeout(()=>beep(f,0.12,'sawtooth',0.035),i*90)); }
    else if(name==='start'){ [392,523,659].forEach((f,i)=>setTimeout(()=>beep(f,0.08,'sine',0.035),i*90)); }
    else if(name==='win'){ [523,659,784,1046].forEach((f,i)=>setTimeout(()=>beep(f,0.1,'triangle',0.04),i*90)); }
  }

  function cloneMap() { return BASE_MAP.map(r => r.slice()); }

  function tileAt(c,r) {
    if (r < 0 || r >= ROWS) return 1;
    if (c < 0 || c >= COLS) {
      // tunnel row wrap
      if (r === 9) return 0;
      return 1;
    }
    return map[r][c];
  }
  function isWall(c,r) { const t = tileAt(c,r); return t === 1; }
  function isWalkable(c,r, isGhost=false) {
    if (r === 9 && (c < 0 || c >= COLS)) return true; // tunnel
    if (c < 0 || c >= COLS || r < 0 || r >= ROWS) return false;
    const t = map[r][c];
    if (t === 1) return false;
    if (t === 4 && !isGhost) return false;
    return true;
  }

  function centerOf(c,r){ return { x: c*TILE + TILE/2, y: r*TILE + TILE/2 }; }
  function cellOf(x,y){ return { c: Math.floor(x/TILE), r: Math.floor(y/TILE) }; }

  function resetEntities(fullReset) {
    pac = { x: 9*TILE+TILE/2, y: 15*TILE+TILE/2, dir:'left', next:'left', speed: MODES[mode].pacSpeed, radius: 10, mouth: 0 };
    const base = MODES[mode].ghostSpeed + (level-1)*0.15;
    ghosts = [
      { name:'blinky', color:'#ff5f6d', x:9*TILE+TILE/2, y:7*TILE+TILE/2, dir:'left',  speed:base,     scatter:{c:17,r:1} },
      { name:'pinky',  color:'#ffb8ff', x:9*TILE+TILE/2, y:9*TILE+TILE/2, dir:'up',    speed:base-0.1, scatter:{c:1,r:1} },
      { name:'inky',   color:'#7cf4ff', x:8*TILE+TILE/2, y:9*TILE+TILE/2, dir:'up',    speed:base-0.1, scatter:{c:17,r:19} },
      { name:'clyde',  color:'#ffb36b', x:10*TILE+TILE/2,y:9*TILE+TILE/2, dir:'up',    speed:base-0.2, scatter:{c:1,r:19} },
    ];
    ghosts.forEach(g => { g.dead=false; g.fright=false; g.home=false; g.respawn=0; });
    frightTimer = 0; ghostEatCombo = 0;
  }

  function countPellets() {
    let n=0; for(let r=0;r<ROWS;r++) for(let c=0;c<COLS;c++) if(map[r][c]===2||map[r][c]===3) n++; return n;
  }

  function fullReset() {
    map = cloneMap();
    score = 0; lives = 3; level = 1;
    totalPellets = countPellets();
    pelletsLeft = totalPellets;
    paused = false; gameOver = false; started = true; won=false;
    resetEntities(true);
    loadHighScore();
    updateHUD();
  }

  function nextLevel() {
    level++;
    map = cloneMap();
    totalPellets = countPellets();
    pelletsLeft = totalPellets;
    resetEntities(false);
    paused = true;
    showOverlay('NIVEL ' + level, '¡Nivel completado!', `Prepárate para el nivel ${level}. Velocidad aumentada.`, true);
    btnResume.textContent = 'Continuar';
    sfx('win');
    updateHUD();
  }

  function setStatus(msg) { if (isActive()) statusText.textContent = msg; }

  function highScoreKey() { return 'pacman_premium_highscore_' + mode; }
  function loadHighScore() { highScore = parseInt(localStorage.getItem(highScoreKey()) || '0', 10) || 0; }
  function saveHighScore() {
    if (score > highScore) { highScore = score; localStorage.setItem(highScoreKey(), String(highScore)); }
  }
  function leaderKey() { return 'pacman_premium_leader_' + mode; }
  function getLeaders() { try { return JSON.parse(localStorage.getItem(leaderKey()) || '[]'); } catch { return []; } }
  function saveLeader() {
    const list = getLeaders();
    list.push({ name: getPlayerName(), score, level, date: new Date().toLocaleDateString('es-MX') });
    list.sort((a,b)=>b.score-a.score || b.level-a.level);
    localStorage.setItem(leaderKey(), JSON.stringify(list.slice(0,5)));
  }
  function renderLeaders() {
    const list = getLeaders();
    leaderMode.textContent = MODES[mode].name;
    leaderEl.innerHTML = '';
    if (!list.length) { const li=document.createElement('li'); li.className='empty'; li.textContent='Sin récords aún. ¡Sé el primero!'; leaderEl.appendChild(li); return; }
    list.forEach(r => { const li=document.createElement('li'); const row=document.createElement('div'); row.className='lb-row'; const n=document.createElement('span'); n.className='lb-name'; n.textContent=r.name; const sc=document.createElement('span'); sc.className='lb-score'; sc.textContent=String(r.score); row.appendChild(n); row.appendChild(sc); li.appendChild(row); leaderEl.appendChild(li); });
  }
  function refreshPlayerUI() {
    const name = getPlayerName();
    playerNameLabel.textContent = name;
    playerAvatar.textContent = (name||'J').trim().charAt(0).toUpperCase() || 'J';
    playerModeHint.textContent = `Modo ${MODES[mode].name}`;
  }
  function updateHUD() {
    scoreEl.textContent = String(score);
    levelEl.textContent = String(level);
    livesEl.textContent = String(lives);
    highScoreEl.textContent = String(highScore);
    modeLabel.textContent = MODES[mode].name;
    const prog = totalPellets ? ((totalPellets - pelletsLeft) / totalPellets) * 100 : 0;
    levelProgress.style.width = prog + '%';
    refreshPlayerUI();
    renderLeaders();
  }

  function showOverlay(eyebrow, title, text, showResume) {
    overlayEyebrow.textContent = eyebrow;
    overlayTitle.textContent = title;
    overlayText.textContent = text;
    overlay.classList.remove('hidden');
    btnResume.style.display = showResume ? 'inline-flex' : 'none';
  }
  function hideOverlay(){ overlay.classList.add('hidden'); }
  // --- Movement helpers ---
  function canMove(entity, dir, isGhost=false) {
    const d = DIRS[dir]; if (!d) return false;
    const nx = entity.x + d.x * 2;
    const ny = entity.y + d.y * 2;
    // check next tile in direction
    const cc = cellOf(entity.x + d.x * (TILE/2 + 1), entity.y + d.y * (TILE/2 + 1));
    return isWalkable(cc.c, cc.r, isGhost);
  }

  function atCenter(entity) {
    const cx = Math.floor(entity.x / TILE) * TILE + TILE/2;
    const cy = Math.floor(entity.y / TILE) * TILE + TILE/2;
    return Math.abs(entity.x - cx) < 2 && Math.abs(entity.y - cy) < 2;
  }

  function snap(entity) {
    entity.x = Math.floor(entity.x / TILE) * TILE + TILE/2;
    entity.y = Math.floor(entity.y / TILE) * TILE + TILE/2;
  }

  function stepEntity(entity, dt, isGhost) {
    const speed = entity.speed * TILE * dt;
    // try turning
    if (entity.next && entity.next !== entity.dir) {
      const d = DIRS[entity.next];
      const nc = cellOf(entity.x + d.x * (TILE/2 + 1), entity.y + d.y * (TILE/2 + 1));
      if (atCenter(entity) && isWalkable(nc.c, nc.r, isGhost)) {
        snap(entity);
        entity.dir = entity.next;
      }
    }
    const d = DIRS[entity.dir];
    if (!d) return;
    // can continue?
    const aheadC = cellOf(entity.x + d.x * (TILE/2 + 1), entity.y + d.y * (TILE/2 + 1));
    if (atCenter(entity) && !isWalkable(aheadC.c, aheadC.r, isGhost)) {
      snap(entity);
      return;
    }
    entity.x += d.x * speed;
    entity.y += d.y * speed;
    // tunnel wrap
    if (entity.y > 9*TILE && entity.y < 10*TILE) {
      if (entity.x < -TILE/2) entity.x = COLS*TILE + TILE/2;
      if (entity.x > COLS*TILE + TILE/2) entity.x = -TILE/2;
    }
  }

  function dist2(ax,ay,bx,by){ const dx=ax-bx, dy=ay-by; return dx*dx+dy*dy; }

  function targetFor(ghost) {
    if (ghost.fright) {
      // random-ish: pick away
      return { c: pac.c || 9, r: pac.r || 9 };
    }
    const pc = Math.floor(pac.x/TILE), pr = Math.floor(pac.y/TILE);
    const pd = DIRS[pac.dir] || DIRS.left;
    if (ghost.name === 'blinky') return { c: pc, r: pr };
    if (ghost.name === 'pinky') return { c: pc + pd.x*4, r: pr + pd.y*4 };
    if (ghost.name === 'inky') {
      const bl = ghosts.find(g=>g.name==='blinky') || ghost;
      const ax = pc + pd.x*2, ay = pr + pd.y*2;
      return { c: ax + (ax - Math.floor(bl.x/TILE)), r: ay + (ay - Math.floor(bl.y/TILE)) };
    }
    // clyde: chase when far, scatter when close
    const d = Math.hypot((ghost.x/TILE)-pc, (ghost.y/TILE)-pr);
    if (d > 6) return { c: pc, r: pr };
    return ghost.scatter;
  }

  function opposite(dir){ return ({left:'right',right:'left',up:'down',down:'up'})[dir]; }

  function chooseGhostDir(g) {
    const cell = cellOf(g.x, g.y);
    const options = DIR_LIST.filter(d => {
      if (d === opposite(g.dir)) return false;
      const v = DIRS[d];
      return isWalkable(cell.c + v.x, cell.r + v.y, true);
    });
    const choices = options.length ? options : DIR_LIST.filter(d => {
      const v = DIRS[d]; return isWalkable(cell.c + v.x, cell.r + v.y, true);
    });
    if (!choices.length) return g.dir;
    if (g.fright) return choices[Math.floor(Math.random()*choices.length)];
    const target = g.home ? {c:9,r:9} : targetFor(g);
    let best = choices[0], bestD = Infinity;
    for (const d of choices) {
      const v = DIRS[d];
      const nc = cell.c + v.x, nr = cell.r + v.y;
      const dd = dist2(nc,nr,target.c,target.r);
      if (dd < bestD) { bestD = dd; best = d; }
    }
    return best;
  }

  function updatePac(dt) {
    stepEntity(pac, dt, false);
    // eat dots
    const c = Math.floor(pac.x / TILE), r = Math.floor(pac.y / TILE);
    if (r>=0 && r<ROWS && c>=0 && c<COLS) {
      if (map[r][c] === 2) { map[r][c]=0; score += 10; pelletsLeft--; sfx('dot'); }
      else if (map[r][c] === 3) {
        map[r][c]=0; score += 50; pelletsLeft--; ghostEatCombo = 0;
        frightTimer = MODES[mode].frightTime;
        ghosts.forEach(g => { if(!g.home) { g.fright = true; g.dir = opposite(g.dir); } });
        sfx('power');
      }
      updateHUD();
      if (pelletsLeft <= 0) { nextLevel(); }
    }
    // mouth anim
    pac.mouth += dt * 10;
  }

  function updateGhosts(dt) {
    if (frightTimer > 0) {
      frightTimer -= dt;
      if (frightTimer <= 0) { frightTimer = 0; ghosts.forEach(g=>g.fright=false); ghostEatCombo=0; }
    }
    for (const g of ghosts) {
      if (g.home) {
        g.respawn -= dt;
        if (g.respawn <= 0) { g.home=false; g.fright=false; g.x=9*TILE+TILE/2; g.y=7*TILE+TILE/2; g.dir='left'; }
        continue;
      }
      // decide at intersections
      if (atCenter(g)) {
        snap(g);
        g.dir = chooseGhostDir(g);
      }
      const origSpeed = g.speed;
      g.speed = g.fright ? (MODES[mode].ghostSpeed * 0.55) : origSpeed;
      g.next = g.dir;
      stepEntity(g, dt, true);
      g.speed = origSpeed;
      // collision with pac
      const dx = g.x - pac.x, dy = g.y - pac.y;
      if (dx*dx + dy*dy < (TILE*0.55)*(TILE*0.55)) {
        if (g.fright) {
          ghostEatCombo++;
          const pts = 200 * Math.pow(2, Math.min(3, ghostEatCombo-1));
          score += pts;
          g.home = true; g.fright = false; g.respawn = 3; g.x=9*TILE+TILE/2; g.y=9*TILE+TILE/2;
          sfx('eatGhost');
          setStatus(`¡Fantasma! +${pts}`);
          updateHUD(); saveHighScore();
        } else {
          killPac();
          return;
        }
      }
    }
  }

  function killPac() {
    lives--;
    updateHUD();
    sfx('die');
    if (lives <= 0) {
      gameOver = true; paused = false;
      saveHighScore(); saveLeader(); renderLeaders();
      showOverlay('GAME OVER', `Buen juego, ${getPlayerName()}`, `Puntuación: ${score} · Nivel ${level} · Modo ${MODES[mode].name}.`, false);
      btnResume.style.display = 'inline-flex'; btnResume.textContent = 'Jugar de nuevo';
      setStatus('Game over');
    } else {
      resetEntities(false);
      paused = true;
      showOverlay('¡TE ATRAPARON!', `Vidas: ${lives}`, 'Respira y continúa.', true);
      btnResume.textContent = 'Continuar';
      setStatus('Te atraparon');
    }
  }
  // --- Drawing ---
  function drawMap() {
    ctx.clearRect(0,0,canvas.width,canvas.height);
    ctx.fillStyle = '#050814';
    ctx.fillRect(0,0,canvas.width,canvas.height);
    for (let r=0;r<ROWS;r++) {
      for (let c=0;c<COLS;c++) {
        const t = map[r][c];
        const x = c*TILE, y = r*TILE;
        if (t === 1) {
          ctx.fillStyle = '#121a3a';
          ctx.fillRect(x+1,y+1,TILE-2,TILE-2);
          ctx.strokeStyle = '#3f63ff';
          ctx.lineWidth = 1.5;
          ctx.strokeRect(x+3.5,y+3.5,TILE-7,TILE-7);
        } else if (t === 2) {
          ctx.fillStyle = '#ffdca8';
          ctx.beginPath(); ctx.arc(x+TILE/2,y+TILE/2,2.5,0,Math.PI*2); ctx.fill();
        } else if (t === 3) {
          const pulse = 3.5 + Math.sin(perfNow/180)*1.5;
          ctx.fillStyle = '#fff1a8';
          ctx.shadowColor = '#ffd978'; ctx.shadowBlur = 10;
          ctx.beginPath(); ctx.arc(x+TILE/2,y+TILE/2,pulse,0,Math.PI*2); ctx.fill();
          ctx.shadowBlur = 0;
        } else if (t === 4) {
          ctx.strokeStyle = '#ff9ad5';
          ctx.lineWidth = 2;
          ctx.beginPath(); ctx.moveTo(x+4,y+TILE/2); ctx.lineTo(x+TILE-4,y+TILE/2); ctx.stroke();
        }
      }
    }
  }

  function drawPac() {
    const angle = {right:0, down:Math.PI/2, left:Math.PI, up:-Math.PI/2}[pac.dir] || 0;
    const m = 0.2 + Math.abs(Math.sin(pac.mouth)) * 0.25;
    ctx.save();
    ctx.fillStyle = '#ffd86a';
    ctx.shadowColor = '#ffd86a'; ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.moveTo(pac.x, pac.y);
    ctx.arc(pac.x, pac.y, pac.radius, angle + m, angle + Math.PI*2 - m);
    ctx.closePath();
    ctx.fill();
    ctx.shadowBlur = 0;
    ctx.restore();
  }

  function drawGhost(g) {
    const x=g.x, y=g.y, r=10;
    let color = g.color;
    if (g.home) color = 'rgba(255,255,255,0.25)';
    else if (g.fright) {
      const blink = frightTimer < 2 && Math.floor(perfNow/150)%2===0;
      color = blink ? '#ffffff' : '#3b6bff';
    }
    ctx.save();
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y-2, r, Math.PI, 0);
    ctx.lineTo(x+r, y+r);
    for(let i=0;i<4;i++){ const sx=x+r - (i*(2*r/3)); const sy = y+r - ((i%2===0)?0:3); ctx.lineTo(sx, sy); }
    ctx.lineTo(x-r, y+r);
    ctx.closePath();
    ctx.fill();
    // eyes
    if (!g.home) {
      ctx.fillStyle = '#fff';
      ctx.beginPath(); ctx.arc(x-4,y-3,3,0,Math.PI*2); ctx.arc(x+4,y-3,3,0,Math.PI*2); ctx.fill();
      const d = DIRS[g.dir] || {x:0,y:0};
      ctx.fillStyle = g.fright ? '#ffd1d1' : '#1a2b6b';
      ctx.beginPath(); ctx.arc(x-4+d.x*1.5,y-3+d.y*1.5,1.5,0,Math.PI*2); ctx.arc(x+4+d.x*1.5,y-3+d.y*1.5,1.5,0,Math.PI*2); ctx.fill();
    }
    ctx.restore();
  }

  function drawHUDOverlay() {
    // lives bottom
    ctx.save();
    ctx.fillStyle = 'rgba(255,255,255,0.75)';
    ctx.font = '12px Segoe UI, sans-serif';
    ctx.fillText(`Nivel ${level}`, 10, canvas.height - 8);
    ctx.restore();
  }

  let perfNow = 0;

  function draw() {
    drawMap();
    drawPac();
    ghosts.forEach(drawGhost);
    drawHUDOverlay();
  }
  // --- Loop ---
  function loop(ts) {
    perfNow = ts;
    const dt = Math.min(0.04, (ts - lastTime) / 1000 || 0);
    lastTime = ts;
    if (isActive() && started && !paused && !gameOver) {
      updatePac(dt);
      updateGhosts(dt);
    }
    if (isActive()) draw();
    requestAnimationFrame(loop);
  }

  function startGame() {
    fullReset();
    hideOverlay();
    const hp=document.getElementById('btnPause'); if(hp) hp.textContent='Pausa';
    setStatus('En juego · ' + MODES[mode].name);
    sfx('start');
  }

  function togglePause() {
    if (!isActive() || gameOver || !started) return;
    paused = !paused;
    const headerPause = document.getElementById('btnPause');
    if (paused) {
      showOverlay('PAUSA', 'Juego en pausa', `Modo ${MODES[mode].name}. Respira y continúa.`, true);
      btnResume.textContent = 'Continuar';
      if(headerPause) headerPause.textContent = 'Reanudar';
      setStatus('Pausado');
    } else {
      hideOverlay();
      if(headerPause) headerPause.textContent = 'Pausa';
      setStatus('En juego · ' + MODES[mode].name);
    }
  }

  function restart(showStart=false) {
    fullReset();
    const hp=document.getElementById('btnPause'); if(hp) hp.textContent='Pausa';
    if (showStart) {
      paused = true;
      showOverlay('NUEVA PARTIDA', `Hola, ${getPlayerName()}`, `Modo ${MODES[mode].name}: presiona Jugar para comenzar.`, true);
      btnResume.textContent = 'Jugar';
      setStatus('Selecciona modo');
    } else {
      hideOverlay();
      setStatus('En juego · ' + MODES[mode].name);
      sfx('start');
    }
  }

  // --- Input ---
  const keyDir = { ArrowLeft:'left', ArrowRight:'right', ArrowUp:'up', ArrowDown:'down', a:'left', d:'right', w:'up', s:'down', A:'left', D:'right', W:'up', S:'down' };
  document.addEventListener('keydown', (e) => {
    const tag = (document.activeElement && document.activeElement.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (!isActive()) return;
    if (keyDir[e.key]) {
      e.preventDefault();
      pac.next = keyDir[e.key];
      if (paused && !gameOver && score === 0 && lives === 3 && pelletsLeft === totalPellets) { /* still allow direction set */ }
      if (!started) { startGame(); return; }
      if (paused && !gameOver && btnResume.textContent === 'Jugar') { paused=false; hideOverlay(); setStatus('En juego · ' + MODES[mode].name); sfx('start'); }
      return;
    }
    if (e.key === 'p' || e.key === 'P') { e.preventDefault(); togglePause(); return; }
    if (e.key === 'Enter') {
      e.preventDefault();
      if (gameOver) { restart(false); return; }
      if (paused) { paused=false; hideOverlay(); setStatus('En juego · ' + MODES[mode].name); sfx('start'); return; }
    }
  });

  // Mobile dpad
  document.querySelectorAll('[data-pm]').forEach(btn => {
    const dir = btn.getAttribute('data-pm');
    const fire = (ev) => {
      ev.preventDefault();
      if (!isActive()) return;
      unlockAudio();
      pac.next = dir;
      if (gameOver) { restart(false); return; }
      if (paused) { paused=false; hideOverlay(); setStatus('En juego · ' + MODES[mode].name); sfx('start'); }
    };
    btn.addEventListener('click', fire);
    btn.addEventListener('touchstart', fire, { passive:false });
  });

  // Swipe on pacman canvas
  let touchStart = null;
  canvas.addEventListener('touchstart', (e) => { if(!isActive()) return; const t=e.changedTouches[0]; touchStart={x:t.clientX,y:t.clientY}; }, {passive:true});
  canvas.addEventListener('touchend', (e) => {
    if(!isActive() || !touchStart) return;
    const t=e.changedTouches[0]; const dx=t.clientX-touchStart.x, dy=t.clientY-touchStart.y;
    if (Math.max(Math.abs(dx),Math.abs(dy)) < 18) return;
    if (Math.abs(dx) > Math.abs(dy)) pac.next = dx>0?'right':'left'; else pac.next = dy>0?'down':'up';
    if (paused && !gameOver) { paused=false; hideOverlay(); setStatus('En juego · ' + MODES[mode].name); sfx('start'); }
    touchStart=null;
  }, {passive:true});

  // Buttons (header shared)
  document.getElementById('btnPause').addEventListener('click', () => { if(isActive()) togglePause(); });
  document.getElementById('btnRestart').addEventListener('click', () => { if(isActive()) restart(true); });
  btnResume.addEventListener('click', () => {
    if (!isActive()) return;
    if (gameOver) { restart(false); return; }
    paused = false; hideOverlay(); setStatus('En juego · ' + MODES[mode].name); sfx('start');
  });
  btnRestart.addEventListener('click', () => { if(isActive()) restart(false); });

  // Mode / game change
  window.addEventListener('arcade:modechange', (e) => {
    const m = e.detail && e.detail.mode;
    if (m && MODES[m]) mode = m;
    else mode = localStorage.getItem('tetris_premium_mode') || mode;
    loadHighScore(); updateHUD();
    if (isActive()) restart(true);
  });
  window.addEventListener('arcade:gamechange', (e) => {
    const g = e.detail && e.detail.game;
    if (g === 'pacman') {
      refreshPlayerUI(); loadHighScore(); updateHUD(); draw();
      if (!started || gameOver) { restart(true); }
      else { paused = true; showOverlay('PAC-MAN', `Hola, ${getPlayerName()}`, `Modo ${MODES[mode].name}: presiona Continuar/Jugar.`, true); btnResume.textContent='Continuar'; setStatus('Pausado'); }
    } else {
      // leaving pacman -> pause
      if (started && !gameOver) { paused = true; hideOverlay(); }
    }
  });

  // Shared name/sound updates (poll-safe: refresh on focus/click)
  window.addEventListener('storage', () => { refreshPlayerUI(); loadHighScore(); updateHUD(); });
  document.addEventListener('click', () => { if(isActive()) refreshPlayerUI(); }, true);

  // Audio unlock
  ['pointerdown','touchstart','keydown','click'].forEach(evt => window.addEventListener(evt, unlockAudio, {passive:true}));

  // --- Init ---
  mode = localStorage.getItem('tetris_premium_mode') || 'medium';
  if (!MODES[mode]) mode = 'medium';
  fullReset();
  paused = true;
  showOverlay('NUEVA PARTIDA', `Hola, ${getPlayerName()}`, `Modo ${MODES[mode].name}: presiona Jugar para comenzar.`, true);
  btnResume.textContent = 'Jugar';
  refreshPlayerUI(); loadHighScore(); updateHUD(); draw();
  requestAnimationFrame(loop);
})();
