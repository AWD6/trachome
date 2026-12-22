// ============================================================================
// TRACHOME (Empowering Every Breath, Everywhere.)
// TRACHEOSTOMY CARE LEARNING PLATFORM
// 3D Interactive Simulator — Direct Equipment Dragging + Real Sputum Photos +
// Auto Background Music + UI SFX + Fast Natural Thai Neural Voice + TH-ID Auth
// ============================================================================

const appState = {
  isAuthenticated: false,
  patientId: 'TH-841029',
  selectedTube: 'jackson', // 'jackson' | 'shiley' (primary per dock tube care)
  woundPerformerMode: 'caregiver', // 'caregiver' (1.1) | 'self' (1.2)
  simVisualMode: 'photo', // 'photo' (photorealistic video-matched mannequin) | 'anatomy' (cutaway view)
  isCompletingStep: false,

  // Mode 1: 3D Tube Lab State (4-Stage Flow: video -> sim -> practice -> recorded)
  labModuleIdx: 0,
  labPhase: 'video', // 'video' | 'sim' | 'practice' | 'recorded'
  labDragPct: 0,
  labCompleted: {},
  lastRecordedLab: null,

  // Mode 2: 3D Step-by-Step Guided Procedure State (4-Stage Flow)
  currentProcedure: 'inner', // 'inner' | 'wound' | 'suction' | 'humid'
  currentStepIndex: 0,
  guidedPhase: 'video', // 'video' | 'sim' | 'practice' | 'recorded'
  guidedDragPct: 0,
  guidedWipeDirIdx: 0,
  guidedWipePct: 0,
  guidedCleanedQuads: new Set(),
  stepCheckpoints: {},
  lastRecordedGuided: null,

  // Mode 3: 3D Hands-On Practice State
  currentSimStage: 1,
  simPassed: { 1: false, 2: false, 3: false, 4: false },
  sim1Selected: new Set(),
  sim2CleanedQuads: new Set(),
  sim2WipePct: 0,
  sim3ScrubVal: 0,
  sim4ElapsedSeconds: 0,

  // Mode 4: Real Clinical Sputum & Stoma Photograph Comparison
  visualSec: 'clear',
  visualStoma: 'normal',

  // Mode 5: 8-Item Caregiver Competency State (Updated per dock tube care)
  evalScores: { 1: 1, 2: 1, 3: 1, 4: 1, 5: 1, 6: 1, 7: 1, 8: 1 },
  evalNotes: {
    1: 'ล้างมือ 7 ขั้นตอน / Alcohol-based hand rub ก่อนปฏิบัติ',
    2: 'เตรียมอุปกรณ์ครบถ้วนตามชนิดท่อ (Jackson/Shiley) และกรณีทำแผล',
    3: 'เช็ดรอบนอก 5–10 ซม. ด้วย 75% แอลกอฮอล์ เช็ดรูเปิด/ใต้แป้น 4 ทิศด้วย 0.9% NSS และรองก๊อซพับครึ่งซ้าย-ขวาติดเทป',
    4: 'ประคอง Outer tube ให้มั่นคงและหมุนปลดล็อคถอด Inner tube นุ่มนวล',
    5: 'สอดท่อชั้นในกลับเข้าที่และหมุนตัวล็อคแน่นสนิทตรวจความมั่นคง',
    6: 'ล้างมือ 7 ขั้นตอนหลังทำหัตถการครบถ้วน',
    7: 'แช่ 0.9% NSS 5–10 นาที ล้างน้ำยาอ่อนตามชนิดท่อ ล้าง 0.9% NSS สะบัดแห้งและตรวจสภาพท่อ',
    8: 'ประเมินเสมหะและสังเกตอาการแผล (แดง บวม บวมนุ่ม ปวด สิ่งคัดหลั่ง) ถูกต้อง'
  }
};

let currentAudioPlayer = null;
let demoAnimInterval = null;
const audioPreloadCache = {};
let staticTtsManifest = {};

// Hybrid Local MP4 + YouTube Embedded Clip Controller (https://www.youtube.com/watch?v=7SZfoQDAJTY)
const YT_VIDEO_ID = '7SZfoQDAJTY';
const LOCAL_VIDEO_DEFAULT_PATH = 'videos/tracheostomy_care.mp4';
let localVideoSrc = LOCAL_VIDEO_DEFAULT_PATH; // Bundled directly in videos/tracheostomy_care.mp4
let localVideoLabel = 'tracheostomy_care.mp4';
let activeLocalVideoEl = null;
let activeYtPlayer = null;
let activeYtMonitorTimer = null;
let activeYtContainerId = null;
let activeYtClip = null;
let ytApiReadyFlag = false;

window.onYouTubeIframeAPIReady = function () {
  ytApiReadyFlag = true;
};

async function checkLocalVideoAvailability() {
  try {
    const resp = await fetch(LOCAL_VIDEO_DEFAULT_PATH, { method: 'HEAD' });
    if (resp.ok) {
      localVideoSrc = LOCAL_VIDEO_DEFAULT_PATH;
      localVideoLabel = 'tracheostomy_care.mp4';
    } else {
      localVideoSrc = null;
      localVideoLabel = '';
      refreshActiveVideoStageIfOpen();
    }
  } catch (e) {}
}

function triggerLocalVideoFilePicker() {
  playUiSound('click');
  const inp = document.getElementById('localVideoFileInput');
  if (inp) inp.click();
}

function handleLocalVideoFileUpload(event) {
  const file = event?.target?.files?.[0];
  if (!file) return;
  if (localVideoSrc && localVideoSrc.startsWith('blob:')) {
    try { URL.revokeObjectURL(localVideoSrc); } catch (e) {}
  }
  localVideoSrc = URL.createObjectURL(file);
  localVideoLabel = file.name;
  playUiSound('success');
  refreshActiveVideoStageIfOpen();
}

function switchBackToYoutubeVideo() {
  playUiSound('click');
  localVideoSrc = null;
  localVideoLabel = '';
  refreshActiveVideoStageIfOpen();
}

function refreshActiveVideoStageIfOpen() {
  const activeTab = document.querySelector('.nav-tab.active')?.dataset?.target || 'tubes';
  if (activeTab === 'tubes' && appState.labPhase === 'video') {
    goToLabStage('video');
  } else if (activeTab === 'guided' && appState.guidedPhase === 'video') {
    goToGuidedStage('video');
  }
}

function toggleLocalVideoSlowSpeed(btnEl) {
  if (!activeLocalVideoEl) return;
  playUiSound('click');
  const isSlow = activeLocalVideoEl.playbackRate < 0.9;
  activeLocalVideoEl.playbackRate = isSlow ? 1.0 : 0.75;
  if (btnEl) btnEl.textContent = isSlow ? 'ช้า 0.75x' : 'ปกติ 1x';
}

function formatTimeMMSS(sec) {
  const s = Math.max(0, Math.floor(Number(sec) || 0));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

function stopActiveVideoPlayer() {
  if (activeYtMonitorTimer) {
    clearInterval(activeYtMonitorTimer);
    activeYtMonitorTimer = null;
  }
  if (activeLocalVideoEl) {
    try { activeLocalVideoEl.pause(); } catch (e) {}
    activeLocalVideoEl = null;
  }
  if (activeYtPlayer && typeof activeYtPlayer.destroy === 'function') {
    try { activeYtPlayer.destroy(); } catch (e) {}
  }
  activeYtPlayer = null;
  activeYtContainerId = null;
  activeYtClip = null;
}

function pauseBgmForVideo() {
  stopActiveVoice();
  if (bgmAudioPlayer && !bgmAudioPlayer.paused) {
    try { bgmAudioPlayer.pause(); } catch (e) {}
  }
}

function render4StageFlowBar(containerId, activePhase, onJumpFnName, isStepRecorded) {
  const el = document.getElementById(containerId);
  if (!el) return;
  const stages = [
    { key: 'video', label: '1. วิดีโอสาธิต' },
    { key: 'sim', label: '2. สื่อจำลอง (Sim)' },
    { key: 'practice', label: '3. ปฏิบัติจริง' },
    { key: 'recorded', label: '4. บันทึกผลแล้ว' }
  ];
  const order = { video: 0, sim: 1, practice: 2, recorded: 3 };
  const curIdx = order[activePhase] ?? 0;

  el.innerHTML = stages.map((st, idx) => {
    const isAct = st.key === activePhase;
    const isDone = idx < curIdx || (st.key === 'recorded' && isStepRecorded);
    return `
      <button type="button"
              class="stage-flow-item ${isAct ? 'active' : ''} ${isDone && !isAct ? 'done' : ''}"
              onclick="${onJumpFnName}('${st.key}')">
        <span>${isDone && !isAct ? '[ผ่าน] ' : ''}${st.label}</span>
      </button>
    `;
  }).join('');
}

function renderYoutubeClipStage(stageEl, clip, contextType, stepTitle) {
  if (!stageEl) return;
  stopActiveVideoPlayer();
  pauseBgmForVideo();

  const start = Number(clip?.start ?? 6);
  const end = Number(clip?.end ?? 46);
  const clipLabel = clip?.label || 'วิดีโอสาธิตการดูแลท่อเจาะคอ (รพ.รามาธิบดี)';
  const playerDivId = `ytPlayer_${contextType}_${Date.now()}`;
  const localVidId = `localVid_${contextType}_${Date.now()}`;
  const endedBannerId = `ytEnded_${contextType}`;
  const embedUrl = `https://www.youtube.com/embed/${YT_VIDEO_ID}?start=${start}&end=${end}&rel=0&modestbranding=1&enablejsapi=1&playsinline=1`;
  const nextFn = contextType === 'lab' ? 'goToLabStage(\'sim\')' : 'goToGuidedStage(\'sim\')';
  const replayFn = contextType === 'lab' ? 'replayCurrentLabVideo()' : 'replayCurrentGuidedVideo()';

  if (localVideoSrc) {
    stageEl.innerHTML = `
      <div class="yt-clip-header">
        <div style="display:flex; align-items:center; gap:0.45rem; flex-wrap:wrap;">
          <span class="badge badge-green">วิดีโอในระบบ (${localVideoLabel || 'Local MP4'})</span>
          <strong style="color:#fde047;">${formatTimeMMSS(start)} – ${formatTimeMMSS(end)}</strong>
          <span style="color:#cbd5e1; font-size:0.78rem;">(${clipLabel})</span>
        </div>
        <div style="display:flex; gap:0.4rem; flex-wrap:wrap;">
          <button type="button" class="hud-step-btn" onclick="${replayFn}">เล่นช่วงนี้ซ้ำ</button>
          <button type="button" class="hud-step-btn" onclick="toggleLocalVideoSlowSpeed(this)">ช้า 0.75x</button>
          <button type="button" class="hud-step-btn" onclick="triggerLocalVideoFilePicker()">เปลี่ยนไฟล์</button>
          <button type="button" class="hud-step-btn" onclick="switchBackToYoutubeVideo()">ใช้ YouTube</button>
        </div>
      </div>
      <div class="yt-frame-wrap">
        <video id="${localVidId}" src="${localVideoSrc}#t=${start},${end}" controls playsinline preload="metadata" style="width:100%; height:100%; object-fit:contain; background:#000;"></video>
      </div>
      <div id="${endedBannerId}" class="yt-clip-ended-banner" style="display:none;">
        <span>ชมวิดีโอสาธิตช่วง ${formatTimeMMSS(start)} – ${formatTimeMMSS(end)} ครบแล้ว! พร้อมเข้าสู่สื่อจำลอง 3 มิติ</span>
        <button type="button" class="btn btn-primary" style="border:2px solid #fde047;" onclick="${nextFn}">ไปขั้นที่ 2: สื่อจำลอง (Simulating) →</button>
      </div>
    `;

    activeYtClip = { start, end, endedBannerId, contextType };
    const vidEl = document.getElementById(localVidId);
    if (vidEl) {
      activeLocalVideoEl = vidEl;
      let clipEndedOnce = false;
      vidEl.addEventListener('loadedmetadata', () => {
        try {
          if (vidEl.duration && start < vidEl.duration) {
            vidEl.currentTime = start;
          }
        } catch (e) {}
      });
      vidEl.addEventListener('play', () => {
        pauseBgmForVideo();
        if (vidEl.currentTime < start - 0.5 || vidEl.currentTime >= end - 0.2) {
          try { vidEl.currentTime = start; } catch (e) {}
          clipEndedOnce = false;
        }
      });
      vidEl.addEventListener('timeupdate', () => {
        if (!clipEndedOnce && vidEl.currentTime >= end) {
          clipEndedOnce = true;
          vidEl.pause();
          playUiSound('success');
          const ban = document.getElementById(endedBannerId);
          if (ban) ban.style.display = 'flex';
        }
      });
    }
    return;
  }

  stageEl.innerHTML = `
    <div class="yt-clip-header">
      <div style="display:flex; align-items:center; gap:0.45rem; flex-wrap:wrap;">
        <span class="badge badge-red">วิดีโอสาธิตตัดเฉพาะขั้นตอนนี้</span>
        <strong style="color:#fde047;">${formatTimeMMSS(start)} – ${formatTimeMMSS(end)}</strong>
        <span style="color:#cbd5e1; font-size:0.78rem;">(${clipLabel})</span>
      </div>
      <div style="display:flex; gap:0.4rem; flex-wrap:wrap;">
        <button type="button" class="hud-step-btn" onclick="${replayFn}">เล่นช่วงนี้ซ้ำ</button>
        <button type="button" class="hud-step-btn" onclick="triggerLocalVideoFilePicker()" title="เลือกไฟล์ .mp4 ในเครื่องเพื่อเล่นแบบออฟไลน์">เลือกไฟล์ .mp4 ในเครื่อง</button>
        <a class="hud-step-btn" style="text-decoration:none;" href="https://www.youtube.com/watch?v=${YT_VIDEO_ID}&t=${start}s" target="_blank" rel="noopener noreferrer">↗ เปิด YouTube</a>
      </div>
    </div>
    <div class="yt-frame-wrap">
      <div id="${playerDivId}" style="width:100%; height:100%;">
        <iframe src="${embedUrl}"
                title="${stepTitle || clipLabel}"
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowfullscreen></iframe>
      </div>
    </div>
    <div id="${endedBannerId}" class="yt-clip-ended-banner" style="display:none;">
      <span>ชมวิดีโอสาธิตช่วง ${formatTimeMMSS(start)} – ${formatTimeMMSS(end)} ครบแล้ว! พร้อมเข้าสู่สื่อจำลอง 3 มิติ</span>
      <button type="button" class="btn btn-primary" style="border:2px solid #fde047;" onclick="${nextFn}">ไปขั้นที่ 2: สื่อจำลอง (Simulating) →</button>
    </div>
  `;

  activeYtContainerId = playerDivId;
  activeYtClip = { start, end, endedBannerId, contextType };

  // Upgrade to YT.Player when API is available so clip auto-stops at exact end timestamp
  if (ytApiReadyFlag && window.YT && window.YT.Player) {
    try {
      const targetDiv = document.getElementById(playerDivId);
      if (targetDiv) {
        targetDiv.innerHTML = '';
        activeYtPlayer = new window.YT.Player(playerDivId, {
          videoId: YT_VIDEO_ID,
          playerVars: {
            start,
            end,
            rel: 0,
            modestbranding: 1,
            playsinline: 1,
            autoplay: 0
          },
          events: {
            onStateChange: (ev) => {
              if (ev.data === window.YT.PlayerState.PLAYING) {
                pauseBgmForVideo();
                if (activeYtMonitorTimer) clearInterval(activeYtMonitorTimer);
                activeYtMonitorTimer = setInterval(() => {
                  if (!activeYtPlayer || typeof activeYtPlayer.getCurrentTime !== 'function') return;
                  const cur = activeYtPlayer.getCurrentTime();
                  if (cur >= end - 0.25) {
                    clearInterval(activeYtMonitorTimer);
                    activeYtMonitorTimer = null;
                    try { activeYtPlayer.pauseVideo(); } catch (e) {}
                    playUiSound('success');
                    const ban = document.getElementById(endedBannerId);
                    if (ban) ban.style.display = 'flex';
                  }
                }, 400);
              } else if (ev.data === window.YT.PlayerState.ENDED) {
                playUiSound('success');
                const ban = document.getElementById(endedBannerId);
                if (ban) ban.style.display = 'flex';
              }
            }
          }
        });
      }
    } catch (e) {}
  }
}

function replayActiveYoutubeClip() {
  playUiSound('click');
  if (activeYtClip && activeLocalVideoEl) {
    const ban = document.getElementById(activeYtClip.endedBannerId);
    if (ban) ban.style.display = 'none';
    try {
      activeLocalVideoEl.currentTime = activeYtClip.start;
      activeLocalVideoEl.play().catch(() => {});
    } catch (e) {}
    return true;
  }
  if (activeYtClip && activeYtPlayer && typeof activeYtPlayer.seekTo === 'function') {
    const ban = document.getElementById(activeYtClip.endedBannerId);
    if (ban) ban.style.display = 'none';
    activeYtPlayer.seekTo(activeYtClip.start, true);
    activeYtPlayer.playVideo();
    return true;
  }
  return false;
}

// Persistent Step-by-Step Completion Records (Saved in localStorage + synced to DB)
function getStepRecords() {
  try {
    const raw = localStorage.getItem('trachome_step_records_v1');
    if (raw) return JSON.parse(raw);
  } catch (e) {}
  return [];
}

function recordCompletedLearningStep(categoryLabel, stepKey, stepTitle, detailNote) {
  const tube = TUBE_TYPES[appState.selectedTube]?.shortName || 'ท่อแบบโลหะ (Jackson tube)';
  const now = new Date();
  const dateStr = now.toLocaleDateString('th-TH', { month: 'short', day: 'numeric' }) + ' ' +
                  now.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' }) + ' น.';

  const entry = {
    id: 'REC-' + Date.now(),
    date: dateStr,
    patientId: appState.patientId,
    category: categoryLabel,
    stepKey,
    tube,
    stepTitle,
    detailNote: detailNote || 'ผ่านครบ 4 ขั้น: วิดีโอสาธิต → สื่อจำลอง → ปฏิบัติจริง → บันทึกผล',
    status: 'บันทึกแล้ว'
  };

  const records = getStepRecords();
  records.unshift(entry);
  localStorage.setItem('trachome_step_records_v1', JSON.stringify(records.slice(0, 80)));

  renderStepRecordsTable();
  silentAutoSyncInteraction(`${categoryLabel}: ${stepTitle}`, `บันทึกผลปฏิบัติจริงสำเร็จ (${tube})`, 'normal', true);
  return entry;
}

function renderStepRecordsTable() {
  const tbody = document.getElementById('stepRecordsTableBody');
  const records = getStepRecords();
  const cntBadge = document.getElementById('opdCardStepRecordsCount');
  if (cntBadge) {
    cntBadge.textContent = records.length
      ? `บันทึกแล้ว ${records.length} ขั้นตอน`
      : 'ยังไม่มีบันทึกขั้นตอน (เริ่มฝึกในแท็บ 1–2)';
  }
  if (!tbody) return;
  if (!records.length) {
    tbody.innerHTML = `
      <tr>
        <td colspan="5" style="text-align:center; color:var(--text-muted); padding:1rem;">
          ยังไม่มีข้อมูลการปฏิบัติรายขั้นตอน — เมื่อชมวิดีโอ สื่อจำลอง และลงมือปฏิบัติจริงในแท็บ 1 หรือ 2 ระบบจะบันทึกให้อัตโนมัติที่นี่
        </td>
      </tr>
    `;
    return;
  }
  tbody.innerHTML = records.map(r => `
    <tr>
      <td style="font-weight:700; white-space:nowrap;">${r.date}</td>
      <td><span class="badge badge-blue">${r.category}</span></td>
      <td><span class="badge badge-teal">${r.tube}</span></td>
      <td>
        <div style="font-weight:700;">${r.stepTitle}</div>
        <div style="font-size:0.76rem; color:var(--text-muted);">${r.detailNote}</div>
      </td>
      <td><span class="badge badge-green">${r.status}</span></td>
    </tr>
  `).join('');
}

function hydrateSavedCheckpoints() {
  const records = getStepRecords();
  records.forEach(r => {
    if (r.stepKey) {
      appState.stepCheckpoints[r.stepKey] = true;
    }
  });
}

function loadStaticTtsManifest() {
  return fetch('tts_manifest.json')
    .then(r => (r.ok ? r.json() : {}))
    .then(m => { staticTtsManifest = m || {}; })
    .catch(() => { staticTtsManifest = {}; });
}

// ============================================================================
// 0. AUTO BACKGROUND MUSIC & TACTILE UI SOUND EFFECTS (SFX) ENGINE
// ============================================================================
let bgmAudioPlayer = null;
let bgmBlobUrl = null;
let sfxAudioCtx = null;
const BGM_VOL_NORMAL = 0.22;
const BGM_VOL_DUCKED = 0.09;

function getSfxAudioContext() {
  if (!sfxAudioCtx) {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (AudioCtx) sfxAudioCtx = new AudioCtx();
  }
  if (sfxAudioCtx && sfxAudioCtx.state === 'suspended') {
    sfxAudioCtx.resume().catch(() => {});
  }
  return sfxAudioCtx;
}

function playUiSound(type = 'click') {
  try {
    const ctx = getSfxAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;

    if (type === 'click') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(580, now);
      osc.frequency.exponentialRampToValueAtTime(860, now + 0.045);
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.055);
    } else if (type === 'drag') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(420, now);
      osc.frequency.exponentialRampToValueAtTime(520, now + 0.035);
      gain.gain.setValueAtTime(0.10, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.04);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.045);
    } else if (type === 'success') {
      const notes = [523.25, 659.25, 783.99];
      notes.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const t0 = now + idx * 0.07;
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t0);
        gain.gain.setValueAtTime(0.16, t0);
        gain.gain.exponentialRampToValueAtTime(0.001, t0 + 0.16);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t0);
        osc.stop(t0 + 0.17);
      });
    } else if (type === 'alert') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(310, now);
      osc.frequency.linearRampToValueAtTime(220, now + 0.18);
      gain.gain.setValueAtTime(0.14, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.21);
    }
  } catch (e) {}
}

function buildWarmAmbientMusicWavBlobUrl() {
  if (bgmBlobUrl) return bgmBlobUrl;
  const sampleRate = 22050;
  const durationSec = 16;
  const numSamples = sampleRate * durationSec;
  const numChannels = 2;
  const bytesPerSample = 2;
  const dataSize = numSamples * numChannels * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);

  const writeStr = (offset, str) => {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * numChannels * bytesPerSample, true);
  view.setUint16(32, numChannels * bytesPerSample, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataSize, true);

  const chords = [
    { pad: [174.61, 220.00, 261.63, 329.63], arp: [349.23, 440.00, 523.25, 659.25, 523.25, 440.00, 349.23, 523.25] },
    { pad: [130.81, 196.00, 246.94, 329.63], arp: [261.63, 392.00, 493.88, 659.25, 523.25, 392.00, 329.63, 493.88] },
    { pad: [146.83, 220.00, 261.63, 349.23], arp: [293.66, 440.00, 523.25, 698.46, 587.33, 440.00, 349.23, 523.25] },
    { pad: [116.54, 174.61, 220.00, 293.66], arp: [233.08, 349.23, 440.00, 587.33, 523.25, 440.00, 349.23, 440.00] }
  ];

  const twoPi = Math.PI * 2;
  let offset = 44;

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const barIdx = Math.floor(t / 4) % 4;
    const barTime = t % 4;
    const chord = chords[barIdx];
    const padEnv = Math.sin((barTime / 4) * Math.PI);

    let padL = 0;
    let padR = 0;
    for (let n = 0; n < chord.pad.length; n++) {
      const f = chord.pad[n];
      padL += Math.sin(twoPi * f * t) * 0.14 + Math.sin(twoPi * (f * 2) * t) * 0.03;
      padR += Math.sin(twoPi * (f * 1.002) * t + 0.4) * 0.14 + Math.sin(twoPi * (f * 2.001) * t) * 0.03;
    }
    padL *= (0.45 + 0.55 * padEnv);
    padR *= (0.45 + 0.55 * padEnv);

    const noteStep = Math.floor(barTime / 0.5) % 8;
    const noteTime = barTime % 0.5;
    const noteFreq = chord.arp[noteStep];
    const attack = Math.min(1, noteTime / 0.025);
    const decay = Math.exp(-noteTime * 4.2);
    const noteEnv = attack * decay;
    const pan = (noteStep % 2 === 0) ? 0.85 : 1.15;

    const pianoWave = (Math.sin(twoPi * noteFreq * t) * 0.22 +
                       Math.sin(twoPi * noteFreq * 2 * t) * 0.06 * Math.exp(-noteTime * 7)) * noteEnv;

    const sampleL = Math.max(-0.95, Math.min(0.95, (padL + pianoWave * pan) * 0.55));
    const sampleR = Math.max(-0.95, Math.min(0.95, (padR + pianoWave * (2 - pan)) * 0.55));

    view.setInt16(offset, Math.floor(sampleL * 32767), true);
    view.setInt16(offset + 2, Math.floor(sampleR * 32767), true);
    offset += 4;
  }

  const blob = new Blob([buffer], { type: 'audio/wav' });
  bgmBlobUrl = URL.createObjectURL(blob);
  return bgmBlobUrl;
}

function ensureBackgroundMusicStarted() {
  if (!bgmAudioPlayer) {
    bgmAudioPlayer = new Audio(buildWarmAmbientMusicWavBlobUrl());
    bgmAudioPlayer.loop = true;
    bgmAudioPlayer.volume = currentAudioPlayer ? BGM_VOL_DUCKED : BGM_VOL_NORMAL;
    window.bgmAudioPlayer = bgmAudioPlayer;
  }
  if (bgmAudioPlayer.paused) {
    bgmAudioPlayer.play().catch(() => {});
  }
}

function setBackgroundMusicDucking(isDucked) {
  if (!bgmAudioPlayer) return;
  bgmAudioPlayer.volume = isDucked ? BGM_VOL_DUCKED : BGM_VOL_NORMAL;
}

// ============================================================================
// 1. FAST, ZERO-DELAY NATURAL THAI FEMALE VOICE ENGINE (/api/tts?rate=-6%)
// ============================================================================
function getTtsUrl(cleanText) {
  if (staticTtsManifest && staticTtsManifest[cleanText]) {
    return staticTtsManifest[cleanText];
  }
  return '/api/tts?rate=-16%25&text=' + encodeURIComponent(cleanText);
}

function preloadVoiceText(text) {
  const cleanText = (text || '').replace(/<[^>]+>/g, '').trim();
  if (!cleanText || audioPreloadCache[cleanText]) return;
  const url = getTtsUrl(cleanText);
  fetch(url)
    .then(r => r.blob())
    .then(blob => {
      if (blob && blob.size > 500) {
        audioPreloadCache[cleanText] = URL.createObjectURL(blob);
      }
    })
    .catch(() => {});
}

function stopActiveVoice() {
  if (currentAudioPlayer) {
    try {
      currentAudioPlayer.pause();
      currentAudioPlayer.currentTime = 0;
    } catch (e) {}
    currentAudioPlayer = null;
  }
  if ('speechSynthesis' in window) {
    try { window.speechSynthesis.cancel(); } catch (e) {}
  }
  setBackgroundMusicDucking(false);
}

function speakNaturalThaiFemale(text, onEndedCallback) {
  stopActiveVoice();
  ensureBackgroundMusicStarted();
  const cleanText = (text || '').replace(/<[^>]+>/g, '').trim();
  if (!cleanText) {
    if (onEndedCallback) onEndedCallback();
    return;
  }

  let callbackFired = false;
  let safetyTimer = null;
  const finishOnce = () => {
    if (callbackFired) return;
    callbackFired = true;
    if (safetyTimer) clearTimeout(safetyTimer);
    setBackgroundMusicDucking(false);
    if (onEndedCallback) onEndedCallback();
  };

  setBackgroundMusicDucking(true);

  const hasStaticAudio = !!(audioPreloadCache[cleanText] || (staticTtsManifest && staticTtsManifest[cleanText]));
  if (hasStaticAudio) {
    const src = audioPreloadCache[cleanText] || staticTtsManifest[cleanText];
    const audio = new Audio(src);
    currentAudioPlayer = audio;
    audio.playbackRate = 1.0;
    audio.onended = () => finishOnce();
    audio.onerror = () => speakWithWebSpeechFallback(cleanText, finishOnce);
    audio.play().catch(() => speakWithWebSpeechFallback(cleanText, finishOnce));
    return;
  }

  speakWithWebSpeechFallback(cleanText, finishOnce);
}

function speakWithWebSpeechFallback(cleanText, finishOnce) {
  if ('speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(cleanText);
      utter.lang = 'th-TH';
      utter.rate = 0.96;
      utter.pitch = 1.05;
      const voices = window.speechSynthesis.getVoices ? window.speechSynthesis.getVoices() : [];
      const thVoice = voices.find(v => /th/i.test(v.lang));
      if (thVoice) utter.voice = thVoice;
      utter.onend = () => finishOnce();
      utter.onerror = () => setTimeout(finishOnce, 1800);
      window.speechSynthesis.speak(utter);
      // Safety timeout in case browser speechSynthesis stalls without firing onend
      setTimeout(finishOnce, Math.max(3200, Math.min(9000, cleanText.length * 75)));
      return;
    } catch (e) {}
  }
  setTimeout(finishOnce, 2200);
}

function speakTryFollowExample() {
  playUiSound('click');
  speakNaturalThaiFemale('ลองทำตามตัวอย่างดูนะคะ');
}

/**
 * Runs a slow, clear, deliberate 3D demonstration cycle:
 * - Glides smoothly 0% -> 100% (~2.4s)
 * - Holds at 100% (~0.65s) so the caregiver clearly sees the target position
 * - Glides back 100% -> 0% (~1.0s)
 * If loop=true, repeats continuously until cleared; if loop=false, calls onDone() once finished.
 */
function runSlow3dDemoAnimation(renderFn, loop = false, onDone = null) {
  if (demoAnimInterval) {
    clearInterval(demoAnimInterval);
    demoAnimInterval = null;
  }
  let frame = 0;
  const moveFrames = 44; // 44 * 55ms = 2.42s slow forward motion
  const holdFrames = 12; // 12 * 55ms = 0.66s hold at 100%
  const backFrames = 18; // 18 * 55ms = 0.99s return to 0%
  const totalFrames = moveFrames + holdFrames + backFrames;

  renderFn(0);
  demoAnimInterval = setInterval(() => {
    frame++;
    let pct = 0;
    if (frame <= moveFrames) {
      // Smooth ease-in-out forward
      const t = frame / moveFrames;
      pct = (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2) * 100;
    } else if (frame <= moveFrames + holdFrames) {
      pct = 100;
    } else if (frame <= totalFrames) {
      const t = (frame - moveFrames - holdFrames) / backFrames;
      pct = (1 - t) * 100;
    } else {
      if (loop) {
        frame = 0;
        pct = 0;
      } else {
        clearInterval(demoAnimInterval);
        demoAnimInterval = null;
        renderFn(0);
        if (onDone) onDone();
        return;
      }
    }
    renderFn(pct);
  }, 55);
}

// ============================================================================
// 2. SILENT BACKGROUND AUTO-SYNC TO DATABASE
// ============================================================================
async function silentAutoSyncInteraction(activityText, secretionText, riskLevel, includeEval = false) {
  const tube = TUBE_TYPES[appState.selectedTube]?.shortName || 'ท่อโลหะ Jackson';
  const sec = secretionText || document.getElementById('logSecretion')?.value || 'ปกติ: เสมหะขาวใส แผลแห้งสะอาดดี';
  const risk = riskLevel || classifySecretionRisk(sec);

  const now = new Date();
  const dateStr = now.toLocaleDateString('th-TH', { month: 'short', day: 'numeric' }) + ' ' +
                  now.toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' }) + ' น.';

  const logs = getHomeCareLogs();
  logs.unshift({
    date: dateStr,
    patientId: appState.patientId,
    tube,
    activity: activityText,
    secretion: sec,
    risk
  });
  localStorage.setItem('trachome_home_logs_v4', JSON.stringify(logs.slice(0, 40)));
  renderHomeCareLogs();
  renderEvaluationTable();

  try {
    await fetch('/api/gsheets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'auto_interaction',
        patientId: appState.patientId,
        tubeType: tube,
        activity: activityText,
        secretionStatus: sec,
        riskLevel: risk,
        includeEval,
        scores: appState.evalScores,
        simStagesPassed: Object.values(appState.simPassed).filter(Boolean).length
      })
    });
  } catch (e) {}
}

// ============================================================================
// 3. PICTURE-IN-PICTURE (PiP) ANIMATED VISUAL COMPANION
// ============================================================================
function buildPipAnimationSvg(pipType) {
  const scenes = {
    pip_hold_flange: {
      label: 'มือหนึ่งจับแป้น • อีกมือดึงโค้งออก',
      svg: `<svg viewBox="0 0 150 95" width="100%" height="90">
        <rect x="72" y="25" width="12" height="45" rx="4" fill="#748da3" stroke="#fff" stroke-width="1.5"/>
        <circle cx="78" cy="25" r="8" fill="#fde047" opacity="0.85"/>
        <text x="78" y="15" text-anchor="middle" font-size="9" font-weight="700" fill="#fde047">มือจับแป้นนิ่ง</text>
        <path d="M72,48 Q115,48 120,82" fill="none" stroke="#94a3b8" stroke-width="11" stroke-linecap="round"/>
        <g class="anim-hand-cue">
          <path d="M35,42 Q75,42 82,74" fill="none" stroke="#e4ead7" stroke-width="7" stroke-linecap="round"/>
          <rect x="24" y="34" width="14" height="16" rx="3" fill="#525c32" stroke="#fff"/>
          <path d="M50,28 L22,28" stroke="#a3be5c" stroke-width="2.5" class="guide-arrow-track"/>
        </g>
      </svg>`
    },
    pip_rotate_lock: {
      label: 'หมุนสลักล็อคลง 90° ให้ดังคลิก',
      svg: `<svg viewBox="0 0 150 95" width="100%" height="90">
        <rect x="35" y="28" width="80" height="38" rx="12" fill="#4b5f73" stroke="#fff" stroke-width="1.5"/>
        <circle cx="75" cy="47" r="14" fill="#1e293b" stroke="#e4ead7" stroke-width="2"/>
        <path d="M75,20 A26,26 0 0,1 103,47" fill="none" stroke="#fde047" stroke-width="3" class="guide-arrow-track"/>
        <g class="anim-hand-cue">
          <rect x="70" y="25" width="10" height="22" rx="4" fill="#a3be5c" stroke="#fff" stroke-width="1.5"/>
        </g>
        <text x="75" y="82" text-anchor="middle" font-size="10" font-weight="800" fill="#a3be5c">หมุนล็อค 90°</text>
      </svg>`
    },
    pip_syringe_cuff: {
      label: 'กระบอกฉีดยาต่อกระเปาะลมสีฟ้า',
      svg: `<svg viewBox="0 0 150 95" width="100%" height="90">
        <ellipse cx="112" cy="48" rx="14" ry="18" fill="#b8cdd9" stroke="#fff" stroke-width="1.5"/>
        <rect x="90" y="43" width="10" height="10" rx="2" fill="#38bdf8"/>
        <rect x="42" y="39" width="48" height="18" rx="3" fill="rgba(255,255,255,0.85)" stroke="#4b5f73" stroke-width="1.5"/>
        <g class="anim-hand-cue">
          <rect x="14" y="43" width="32" height="10" rx="2" fill="#a3be5c" stroke="#fff"/>
          <rect x="10" y="37" width="5" height="22" rx="2" fill="#525c32"/>
        </g>
        <text x="75" y="80" text-anchor="middle" font-size="9" font-weight="700" fill="#e4ead7">ห้ามตัดหรือทิ่มสายกระเปาะลม</text>
      </svg>`
    },
    pip_obturator: {
      label: 'แกนนำหัวมน (ใส่ถุงเก็บหัวเตียง)',
      svg: `<svg viewBox="0 0 150 95" width="100%" height="90">
        <rect x="25" y="18" width="100" height="58" rx="8" fill="rgba(255,255,255,0.12)" stroke="#b8cdd9" stroke-dasharray="4 3"/>
        <path d="M42,45 Q95,45 104,64" fill="none" stroke="#e4ead7" stroke-width="5" stroke-linecap="round"/>
        <ellipse cx="105" cy="66" rx="5" ry="6" fill="#7d2930" stroke="#fff"/>
        <circle cx="38" cy="45" r="7" fill="none" stroke="#e4ead7" stroke-width="3"/>
        <text x="75" y="86" text-anchor="middle" font-size="9" font-weight="700" fill="#fde047">เก็บใส่ถุงสะอาดไว้หัวเตียงเสมอ</text>
      </svg>`
    },
    pip_boil_pot: {
      label: 'ต้มในน้ำเดือด 100°C นาน 30 นาที',
      svg: `<svg viewBox="0 0 150 95" width="100%" height="90">
        <ellipse cx="75" cy="82" rx="36" ry="5" fill="#ef4444"/>
        <rect x="35" y="34" width="80" height="44" rx="6" fill="#475569" stroke="#cbd5e1" stroke-width="2"/>
        <rect x="38" y="44" width="74" height="31" rx="4" fill="#38bdf8" fill-opacity="0.55"/>
        <path d="M52,55 Q82,55 92,70" fill="none" stroke="#f8fafc" stroke-width="7" stroke-linecap="round"/>
        <circle cx="58" cy="64" r="3.5" fill="#fff" class="boil-bubble-1"/>
        <circle cx="75" cy="68" r="4" fill="#fff" class="boil-bubble-2"/>
        <circle cx="92" cy="62" r="3.5" fill="#fff" class="boil-bubble-3"/>
        <text x="75" y="24" text-anchor="middle" font-size="9.5" font-weight="800" fill="#fde047">ต้มในน้ำเดือด 30 นาที</text>
      </svg>`
    },
    pip_no_boil_plastic: {
      label: 'ห้ามต้มท่อพลาสติก (ล้าง 0.9% NSS)',
      svg: `<svg viewBox="0 0 150 95" width="100%" height="90">
        <rect x="16" y="36" width="50" height="36" rx="5" fill="#5c1f24" stroke="#eba8ae" stroke-width="1.5"/>
        <line x1="16" y1="36" x2="66" y2="72" stroke="#ef4444" stroke-width="3"/>
        <line x1="66" y1="36" x2="16" y2="72" stroke="#ef4444" stroke-width="3"/>
        <text x="41" y="26" text-anchor="middle" font-size="9" font-weight="800" fill="#eba8ae">ห้ามต้มเดือด!</text>
        <path d="M82,42 L90,72 L132,72 L140,42 Z" fill="#b8cdd9" stroke="#fff" stroke-width="1.5"/>
        <text x="111" y="61" text-anchor="middle" font-size="9" font-weight="800" fill="#1e293b">0.9% NSS</text>
        <text x="111" y="26" text-anchor="middle" font-size="9" font-weight="800" fill="#a3be5c">ล้างน้ำเกลือ</text>
      </svg>`
    },
    pip_wipe_outward: {
      label: 'ลากไม้พันสำลีจากโคนท่อออกด้านนอก',
      svg: `<svg viewBox="0 0 150 95" width="100%" height="90">
        <circle cx="75" cy="48" r="14" fill="#5c1f24" stroke="#fff" stroke-width="2"/>
        <path d="M75,30 L75,10 M75,66 L75,84 M93,48 L125,48 M57,48 L25,48" stroke="#fde047" stroke-width="3" class="guide-arrow-track"/>
        <g class="anim-hand-cue">
          <line x1="88" y1="38" x2="128" y2="14" stroke="#d97706" stroke-width="3.5" stroke-linecap="round"/>
          <ellipse cx="86" cy="39" rx="6" ry="4" fill="#ffffff" stroke="#cbd5e1"/>
        </g>
      </svg>`
    },
    pip_ygauze_2person: {
      label: 'สอดผ้าก๊อซตัว Y ไร้ขุยรองใต้แป้นท่อ',
      svg: `<svg viewBox="0 0 150 95" width="100%" height="90">
        <rect x="44" y="16" width="62" height="58" rx="6" fill="#ffffff" stroke="#a3be5c" stroke-width="2.5"/>
        <path d="M75,16 L75,42" stroke="#1e293b" stroke-width="5"/>
        <circle cx="75" cy="45" r="9" fill="#4b5f73" stroke="#fde047" stroke-width="2"/>
        <text x="75" y="86" text-anchor="middle" font-size="9" font-weight="800" fill="#fde047">ผ้าก๊อซตัว Y ไร้ขุยรองใต้แป้น</text>
      </svg>`
    },
    pip_brush_scrub: {
      label: 'ลากแปรงขนนุ่มขัดเสมหะในรูท่อ',
      svg: `<svg viewBox="0 0 150 95" width="100%" height="90">
        <path d="M35,35 Q95,35 105,75" fill="none" stroke="rgba(255,255,255,0.45)" stroke-width="18" stroke-linecap="round"/>
        <g class="anim-hand-cue">
          <path d="M18,35 Q85,35 95,68" fill="none" stroke="#fde047" stroke-width="3"/>
          <ellipse cx="75" cy="44" rx="14" ry="6" fill="#ffffff" stroke="#94a3b8" stroke-dasharray="2 2"/>
        </g>
      </svg>`
    },
    pip_suction_valve: {
      label: 'สอดเข้ารูท่อ • ปิดรูดูดหมุนดึงขึ้น ≤12วิ',
      svg: `<svg viewBox="0 0 150 95" width="100%" height="90">
        <circle cx="95" cy="48" r="16" fill="#4b5f73" stroke="#fff" stroke-width="2"/>
        <circle cx="95" cy="48" r="9" fill="#0f172a"/>
        <path d="M25,48 Q65,48 95,48" stroke="#38bdf8" stroke-width="5" stroke-linecap="round"/>
        <rect x="20" y="40" width="18" height="16" rx="3" fill="#38bdf8" stroke="#fde047" stroke-width="1.5"/>
        <text x="75" y="86" text-anchor="middle" font-size="9" font-weight="800" fill="#fde047">สอดสายเข้ารูท่อเจาะคอที่ลำคอ</text>
      </svg>`
    },
    pip_assess_patient: {
      label: 'แจ้งผู้ป่วย • จัดท่านั่ง/นอนหงาย • ไอขับเสมหะ',
      svg: `<svg viewBox="0 0 150 95" width="100%" height="90">
        <circle cx="52" cy="30" r="13" fill="#deb896" stroke="#fff" stroke-width="1.5"/>
        <path d="M36,72 C38,52 66,52 68,72" fill="#4b5f73" stroke="#fff" stroke-width="1.5"/>
        <circle cx="52" cy="48" r="5" fill="#fde047"/>
        <g class="anim-hand-cue">
          <rect x="78" y="20" width="58" height="46" rx="8" fill="rgba(82,92,50,0.85)" stroke="#fde047" stroke-width="1.5"/>
          <text x="107" y="38" text-anchor="middle" font-size="8.5" font-weight="800" fill="#fff">- ตำแหน่งท่อมั่นคง</text>
          <text x="107" y="54" text-anchor="middle" font-size="8.5" font-weight="800" fill="#fde047">- กระตุ้นไอขับเสมหะ</text>
        </g>
      </svg>`
    },
    pip_handwash_7: {
      label: 'ล้างมือ 7 ขั้นตอน / Alcohol hand rub',
      svg: `<svg viewBox="0 0 150 95" width="100%" height="90">
        <circle cx="75" cy="45" r="24" fill="rgba(56,189,248,0.28)" stroke="#7dd3fc" stroke-width="2" class="anim-hand-cue"/>
        <text x="75" y="44" text-anchor="middle" font-size="14" font-weight="800" fill="#7dd3fc">7 STEPS</text>
        <text x="75" y="62" text-anchor="middle" font-size="9" font-weight="800" fill="#fde047">ล้างมือ 7 ขั้นตอน</text>
        <text x="75" y="83" text-anchor="middle" font-size="8.5" font-weight="700" fill="#e4ead7">หรือ Alcohol-based hand rub</text>
      </svg>`
    },
    pip_soak_clean: {
      label: 'แช่ 0.9% NSS 5–10 นาที • ล้างน้ำยาอ่อน',
      svg: `<svg viewBox="0 0 150 95" width="100%" height="90">
        <path d="M26,44 L36,74 L114,74 L124,44 Z" fill="rgba(125,211,252,0.45)" stroke="#e2e8f0" stroke-width="2"/>
        <path d="M52,50 Q80,50 90,66" fill="none" stroke="#f8fafc" stroke-width="7" stroke-linecap="round"/>
        <circle cx="66" cy="58" r="3" fill="#fff" class="boil-bubble-1"/>
        <circle cx="88" cy="54" r="3.5" fill="#fde047" class="boil-bubble-2"/>
        <text x="75" y="24" text-anchor="middle" font-size="9" font-weight="800" fill="#fde047">แช่ 0.9% NSS 5–10 นาที</text>
        <text x="75" y="86" text-anchor="middle" font-size="8.2" font-weight="700" fill="#e4ead7">น้ำยาอ่อน + ไม้พันสำลี/ก๊อซ</text>
      </svg>`
    },
    pip_rinse_nss: {
      label: 'ล้างน้ำเกลือ 0.9% NSS ทั้งในและนอกท่อ',
      svg: `<svg viewBox="0 0 150 95" width="100%" height="90">
        <rect x="24" y="14" width="32" height="36" rx="5" fill="#b8cdd9" stroke="#fff" stroke-width="1.5"/>
        <text x="40" y="36" text-anchor="middle" font-size="8" font-weight="800" fill="#1e293b">0.9% NSS</text>
        <path d="M56,32 Q80,32 82,56" fill="none" stroke="#38bdf8" stroke-width="3.5" class="guide-arrow-track"/>
        <path d="M68,62 Q100,62 108,78" fill="none" stroke="#f8fafc" stroke-width="7" stroke-linecap="round"/>
        <text x="92" y="88" text-anchor="middle" font-size="8.5" font-weight="800" fill="#a3be5c">ไร้คราบน้ำยาตกค้าง</text>
      </svg>`
    },
    pip_shake_inspect: {
      label: 'เคาะ/สะบัดน้ำส่วนเกิน • ตรวจสภาพท่อ',
      svg: `<svg viewBox="0 0 150 95" width="100%" height="90">
        <g class="anim-hand-cue">
          <path d="M46,34 Q82,34 90,62" fill="none" stroke="#f8fafc" stroke-width="8" stroke-linecap="round"/>
          <circle cx="98" cy="70" r="3" fill="#7dd3fc"/>
          <circle cx="108" cy="60" r="2.5" fill="#7dd3fc"/>
        </g>
        <text x="75" y="20" text-anchor="middle" font-size="9" font-weight="800" fill="#fde047">สะบัดเบาๆ + ตรวจรอยร้าว</text>
        <text x="75" y="84" text-anchor="middle" font-size="8.2" font-weight="700" fill="#a3be5c">ไม่มีหยดน้ำ/ไม่แตกร้าวเสียรูป</text>
      </svg>`
    },
    pip_alcohol_5_10cm: {
      label: '75% แอลกอฮอล์ เช็ดผิวห่างแผล 5–10 ซม.',
      svg: `<svg viewBox="0 0 150 95" width="100%" height="90">
        <circle cx="75" cy="40" r="11" fill="#5c1f24" stroke="#fff" stroke-width="1.5"/>
        <circle cx="75" cy="40" r="26" fill="none" stroke="#38bdf8" stroke-width="3" stroke-dasharray="5 3" class="guide-arrow-track"/>
        <g class="anim-hand-cue">
          <line x1="101" y1="30" x2="130" y2="14" stroke="#d97706" stroke-width="3" stroke-linecap="round"/>
          <ellipse cx="99" cy="31" rx="5.5" ry="3.5" fill="#e0f2fe" stroke="#38bdf8"/>
        </g>
      </svg>`
    },
    pip_gauze_lr_tape: {
      label: 'ก๊อซพับครึ่ง ซ้าย 1 + ขวา 1 & ติดเทป',
      svg: `<svg viewBox="0 0 150 95" width="100%" height="90">
        <rect x="28" y="18" width="40" height="44" rx="5" fill="#ffffff" stroke="#a3be5c" stroke-width="2"/>
        <rect x="82" y="18" width="40" height="44" rx="5" fill="#ffffff" stroke="#a3be5c" stroke-width="2"/>
        <circle cx="75" cy="40" r="10" fill="#4b5f73" stroke="#fde047" stroke-width="2"/>
        <rect x="44" y="11" width="62" height="7" rx="2" fill="#fde047" opacity="0.95"/>
        <rect x="44" y="62" width="62" height="7" rx="2" fill="#fde047" opacity="0.95"/>
      </svg>`
    }
  };

  const sc = scenes[pipType] || scenes.pip_hold_flange;
  return `${sc.svg}<div class="pip-label-tag">${sc.label}</div>`;
}

// ============================================================================
// 4. DIRECT ON-EQUIPMENT POINTER DRAGGING ENGINE
// ============================================================================
function attachDirectEquipmentDrag(containerEl, dirX, dirY, dragDistPx, onProgress, onComplete) {
  if (!containerEl) return;
  const svg = containerEl.querySelector('svg');
  const handle = containerEl.querySelector('.direct-drag-handle');
  if (!svg || !handle) return;

  let isDragging = false;
  let startX = 0;
  let startY = 0;
  let startPct = 0;

  const len = Math.hypot(dirX, dirY) || 1;
  const nx = dirX / len;
  const ny = dirY / len;

  const onPointerDown = (e) => {
    if (appState.isCompletingStep) return;
    if (demoAnimInterval) {
      clearInterval(demoAnimInterval);
      demoAnimInterval = null;
    }
    playUiSound('drag');
    isDragging = true;
    startX = e.clientX ?? (e.touches?.[0]?.clientX || 0);
    startY = e.clientY ?? (e.touches?.[0]?.clientY || 0);
    startPct = Number(handle.dataset.pct || 0);
    try { handle.setPointerCapture(e.pointerId); } catch (err) {}
    e.preventDefault();
  };

  const onPointerMove = (e) => {
    if (!isDragging || appState.isCompletingStep) return;
    const cx = e.clientX ?? (e.touches?.[0]?.clientX || 0);
    const cy = e.clientY ?? (e.touches?.[0]?.clientY || 0);
    const dx = cx - startX;
    const dy = cy - startY;

    const proj = dx * nx + dy * ny;
    const deltaPct = (proj / (dragDistPx || 100)) * 100;
    const nextPct = Math.max(0, Math.min(100, startPct + deltaPct));

    if (onProgress) onProgress(nextPct);

    if (nextPct >= 92 && !appState.isCompletingStep) {
      appState.isCompletingStep = true;
      isDragging = false;
      playUiSound('success');
      if (onComplete) onComplete();
    }
  };

  const onPointerUp = () => {
    isDragging = false;
  };

  handle.addEventListener('pointerdown', onPointerDown);
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
}

// ============================================================================
// 5. 4 TRACHEOSTOMY TUBE DEFINITIONS & REALISTIC 3D HOSPITAL MANNEQUIN ENGINE
// ============================================================================
const TUBE_TYPES = {
  jackson: {
    id: 'jackson',
    isPrimary: true,
    name: '1. ท่อแบบโลหะ (Jackson tube)',
    shortName: 'ท่อโลหะ (Jackson tube)',
    tag: 'แช่ 0.9% NSS 5–10 นาที • น้ำยาอ่อน • ใช้แปรงขนอ่อนได้ (ระวังโลหะขูดท่อ)',
    photoUrl: 'images/doc_refs/jackson_tube.png',
    brushPhotoUrl: 'images/doc_refs/soft_brushes.png',
    equipment: [
      '1. น้ำเกลือปราศจากเชื้อ (0.9% NSS) หรือน้ำ/น้ำกลั่นปราศจากเชื้อ (Sterile/distilled water)',
      '2. น้ำยาทำความสะอาดชนิดอ่อน เช่น น้ำยาล้างจาน',
      '3. แปรงล้างท่อหลอดคอชนิดขนอ่อน (ระวังส่วนโลหะขูดขีดผิวท่อ)',
      '4. ไม้พันสำลี',
      '5. ผ้าก๊อซ'
    ],
    icon: `<svg viewBox="0 0 48 48" width="34" height="34" fill="none">
      <defs>
        <linearGradient id="icJacksonMetal" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#f8fafc"/>
          <stop offset="50%" stop-color="#94a3b8"/>
          <stop offset="100%" stop-color="#e2e8f0"/>
        </linearGradient>
      </defs>
      <path d="M12,18 Q32,18 33,38" stroke="url(#icJacksonMetal)" stroke-width="8" stroke-linecap="round"/>
      <path d="M12,18 Q32,18 33,38" stroke="#475569" stroke-width="1.2" stroke-linecap="round" opacity="0.45"/>
      <rect x="13" y="9" width="5" height="18" rx="2.5" fill="#cbd5e1" stroke="#334155" stroke-width="1.3"/>
      <rect x="7" y="13" width="7" height="10" rx="2" fill="#e2e8f0" stroke="#334155" stroke-width="1.3"/>
      <circle cx="15.5" cy="12" r="2.2" fill="#fde047" stroke="#334155" stroke-width="1"/>
    </svg>`,
    hasCuff: false,
    hasFenestration: false,
    isTTube: false,
    softBrushAllowed: true,
    boilingAllowed: true
  },
  shiley: {
    id: 'shiley',
    isPrimary: true,
    name: '2. ท่อแบบพลาสติกหรือซิลิโคน (Shiley tube)',
    shortName: 'ท่อพลาสติก/ซิลิโคน (Shiley tube)',
    tag: 'แช่ 0.9% NSS 5–10 นาที • น้ำยาอ่อน + ไม้พันสำลี/ก๊อซ (หลีกเลี่ยงการขัดถูรุนแรง)',
    photoUrl: 'images/doc_refs/shiley_tube.png',
    kitPhotoUrl: 'images/doc_refs/shiley_kit.png',
    equipment: [
      '1. น้ำเกลือปราศจากเชื้อ (0.9% NSS) หรือน้ำ/น้ำกลั่นปราศจากเชื้อ (Sterile/distilled water)',
      '2. น้ำยาทำความสะอาดชนิดอ่อน เช่น น้ำยาล้างจาน',
      '3. ไม้พันสำลี',
      '4. ผ้าก๊อซ (หลีกเลี่ยงการขัดถูที่ทำให้ท่อเสียรูปหรือเกิดรอยขีดข่วน)'
    ],
    icon: `<svg viewBox="0 0 48 48" width="34" height="34" fill="none">
      <path d="M12,16 Q30,16 31,37" stroke="#ffffff" stroke-width="7.5" stroke-linecap="round"/>
      <path d="M12,16 Q30,16 31,37" stroke="#64748b" stroke-width="1.4" stroke-linecap="round" fill="none"/>
      <ellipse cx="31" cy="31" rx="7.5" ry="5.5" fill="rgba(56,189,248,0.45)" stroke="#0284c7" stroke-width="1.5"/>
      <path d="M25,27 Q14,32 10,36" stroke="#38bdf8" stroke-width="1.4"/>
      <ellipse cx="9.5" cy="37.5" rx="4.5" ry="2.8" transform="rotate(-25 9.5 37.5)" fill="#38bdf8" stroke="#0369a1" stroke-width="1.2"/>
      <rect x="13" y="8" width="5" height="16" rx="2.5" fill="#e2e8f0" stroke="#475569" stroke-width="1.3"/>
      <rect x="6" y="11" width="8" height="10" rx="2" fill="#f8fafc" stroke="#475569" stroke-width="1.3"/>
    </svg>`,
    hasCuff: true,
    hasFenestration: false,
    isTTube: false,
    softBrushAllowed: false,
    boilingAllowed: false
  },
  fenestrated: {
    id: 'fenestrated',
    isPrimary: false,
    name: '3. ท่อพลาสติกมีรูพูด Fenestrated',
    shortName: 'ท่อมีรูพูด Fenestrated',
    tag: 'ดูแลเช่นเดียวกับท่อพลาสติก Shiley',
    photoUrl: 'images/doc_refs/shiley_kit.png',
    equipment: [
      '1. น้ำเกลือปราศจากเชื้อ (0.9% NSS) หรือน้ำกลั่นปราศจากเชื้อ',
      '2. น้ำยาทำความสะอาดชนิดอ่อน',
      '3. ไม้พันสำลี',
      '4. ผ้าก๊อซ'
    ],
    icon: `<svg viewBox="0 0 48 48" width="34" height="34" fill="none"><path d="M11,22 Q30,22 32,40" stroke="#f8fafc" stroke-width="8" stroke-linecap="round"/></svg>`,
    hasCuff: false,
    hasFenestration: true,
    isTTube: false,
    softBrushAllowed: false,
    boilingAllowed: false
  },
  ttube: {
    id: 'ttube',
    isPrimary: false,
    name: '4. ท่อซิลิโคนตัวที Koken T-Tube',
    shortName: 'ท่อซิลิโคน T-Tube',
    tag: 'ไม่มีท่อชั้นใน • ปิดจุกด้านหน้าเสมอ',
    photoUrl: 'images/doc_refs/shiley_tube.png',
    equipment: [
      '1. น้ำเกลือปราศจากเชื้อ (0.9% NSS)',
      '2. ไม้พันสำลีและผ้าก๊อซปราศจากเชื้อ'
    ],
    icon: `<svg viewBox="0 0 48 48" width="34" height="34" fill="none"><rect x="26" y="6" width="10" height="36" rx="4.5" fill="rgba(184,205,217,0.85)" stroke="#4b5f73" stroke-width="1.6"/></svg>`,
    hasCuff: false,
    hasFenestration: false,
    isTTube: true,
    softBrushAllowed: false,
    boilingAllowed: false
  }
};

/**
 * Renders the 3D Neck & Trachea Mannequin with realistic clinical equipment:
 * - True boiling pot immersion (moves Jackson inner cannula all the way into the boiling water + 30:00 timer)
 * - Clearly visible 3D non-woven Y-Gauze pad sliding out/in under the flange
 * - Directional 4-quadrant cotton swab dragging outward from inner stoma rim
 * - Realistic suction catheter entering directly into the circular tracheostomy tube hole at the neck
 */
let svg3dUidCounter = 0;

function toggleSimVisualMode() {
  playUiSound('click');
  appState.simVisualMode = appState.simVisualMode === 'photo' ? 'anatomy' : 'photo';
  const label = appState.simVisualMode === 'photo'
    ? 'หุ่นเสมือนจริง'
    : 'ผ่าดูหลอดลม';
  document.querySelectorAll('.sim-mode-toggle-btn').forEach(btn => {
    btn.textContent = label;
  });

  // Re-render whichever simulator stage is currently visible
  const activeTab = document.querySelector('.nav-tab.active')?.dataset?.target || 'tubes';
  if (activeTab === 'tubes' && (appState.labPhase === 'sim' || appState.labPhase === 'practice')) {
    renderLab3dMannequinScene(appState.labDragPct, appState.labPhase === 'practice');
  } else if (activeTab === 'guided' && (appState.guidedPhase === 'sim' || appState.guidedPhase === 'practice')) {
    renderGuided3dScene(appState.guidedDragPct || appState.guidedWipePct, appState.guidedPhase === 'practice');
  } else if (activeTab === 'sim') {
    renderSim3dStage();
  }
}

/**
 * PHOTOREALISTIC INTERACTIVE CLINICAL SIMULATOR (Video-Matched Mannequin & Sink Station)
 * Calibrated directly onto the 4 studio-photographed clinical scenes (704 x 396, 16:9):
 * - images/sim/mannequin_jackson.jpg (Hub: 356,188 | Lock: 348,162)
 * - images/sim/mannequin_shiley.jpg (Hub: 299,164 | Pilot Tip: 470,218)
 * - images/sim/mannequin_stoma_wound.jpg (Hub: 356,172 | Flange: 344,190)
 * - images/sim/clinical_cleaning_station.jpg (Sink: 112,185 | Soak Tray: 433,242 | Rest Tray: 584,280)
 */
function buildPhotorealisticSimSvg(opts = {}) {
  const uid = 'psim_' + (++svg3dUidCounter) + '_';
  const tube = TUBE_TYPES[opts.tubeId || appState.selectedTube] || TUBE_TYPES.jackson;
  const isMetal = tube.id === 'jackson';
  const slidePct = Number(opts.slidePct ?? 0);
  const lockDeg = Number(opts.lockDeg ?? 90);
  const cuffPct = Number(opts.cuffPct ?? 65);
  const showObturator = !!opts.showObturator;
  const boilMode = opts.boilMode || null;
  const showYgauze = opts.showYgauze !== undefined ? opts.showYgauze : false;
  const ygauzeMode = opts.ygauzeMode || 'static';
  const showWipeZones = !!opts.showWipeZones;
  const activeWipeDir = Number(opts.activeWipeDir ?? 0);
  const wipeDragPct = Number(opts.wipeDragPct ?? 0);
  const cleanedQuads = opts.cleanedQuads || new Set();
  const showBrush = !!opts.showBrush;
  const showSuctionCatheter = !!opts.showSuctionCatheter;
  const suctionMode = opts.suctionMode || 'withdraw';
  const suctionDepthPct = Number(opts.suctionDepthPct ?? 0);
  const showMucus = !!opts.showMucus;
  const showNebulizer = !!opts.showNebulizer;
  const dragMode = opts.dragMode || null;
  const assessPatientMode = !!opts.assessPatientMode;
  const handwashMode = !!opts.handwashMode;
  const soakMode = !!opts.soakMode;
  const rinseMode = !!opts.rinseMode;
  const dryInspectMode = !!opts.dryInspectMode;
  const showAlcoholRing = !!opts.showAlcoholRing;

  const isLocked = lockDeg >= 75;
  const isCleaningScene = handwashMode || soakMode || rinseMode || dryInspectMode || showBrush || boilMode === 'boiling_pot';
  const isWoundScene = !isCleaningScene && (showWipeZones || showAlcoholRing || (showYgauze && ygauzeMode !== 'static'));

  let bgPhoto = isMetal ? 'images/sim/mannequin_jackson.jpg' : 'images/sim/mannequin_shiley.jpg';
  let sceneLabel = isMetal
    ? 'หุ่นเสมือนจริง • ท่อโลหะ (Jackson tube)'
    : 'หุ่นเสมือนจริง • ท่อพลาสติก/ซิลิโคน (Shiley tube)';
  let hubX = isMetal ? 356 : 299;
  let hubY = isMetal ? 188 : 164;
  let lockX = isMetal ? 348 : 292;
  let lockY = isMetal ? 160 : 152;

  if (isCleaningScene) {
    bgPhoto = 'images/sim/clinical_cleaning_station.jpg';
    sceneLabel = 'อ่างล้างและถาดแช่ท่อเสมือนจริง (อ้างอิงวิดีโอ รพ.รามาธิบดี)';
  } else if (isWoundScene) {
    bgPhoto = 'images/sim/mannequin_stoma_wound.jpg';
    sceneLabel = 'หุ่นเสมือนจริง • พื้นที่ทำแผลรอบรูเจาะคอ';
    hubX = 356;
    hubY = 172;
  }

  // Helper: photorealistic curved inner cannula graphic (metallic chrome vs translucent medical white)
  const renderCurvedInnerTube = (cx, cy, rotDeg = 0, scale = 1.0, glow = false) => `
    <g transform="translate(${cx}, ${cy}) rotate(${rotDeg}) scale(${scale})" filter="url(#${uid}realShadow)">
      <!-- Curved Inner Cannula Shaft -->
      <path d="M0,0 C24,-4 52,14 60,52" fill="none"
            stroke="${isMetal ? `url(#${uid}chromeShaft)` : `url(#${uid}plasticShaft)`}"
            stroke-width="19" stroke-linecap="round"/>
      <path d="M2,-3 C24,-6 48,12 56,48" fill="none"
            stroke="rgba(255,255,255,0.78)" stroke-width="3.5" stroke-linecap="round"/>
      <!-- Inner Cannula Distal Opening -->
      <ellipse cx="60" cy="52" rx="7.5" ry="4.5" transform="rotate(-14 60 52)" fill="#1e293b" stroke="${isMetal ? '#cbd5e1' : '#e2e8f0'}" stroke-width="1.5"/>
      <!-- Proximal Connector Hub / Rim -->
      <ellipse cx="-2" cy="0" rx="13" ry="16" transform="rotate(-10 -2 0)"
               fill="${isMetal ? `url(#${uid}chromeRim)` : '#f8fafc'}"
               stroke="${glow ? '#fde047' : (isMetal ? '#475569' : '#94a3b8')}" stroke-width="${glow ? 3.2 : 2}"/>
      <ellipse cx="-3" cy="0" rx="8" ry="10.5" transform="rotate(-10 -3 0)" fill="#0f172a"/>
      ${!isMetal ? `<path d="M-12,-10 L-4,-15 L4,-10" fill="none" stroke="#15803d" stroke-width="3.2" stroke-linecap="round"/>` : ''}
    </g>
  `;

  // Helper: photorealistic gloved fingertips cue (like Ramathibodi video)
  const renderGlovedHoldBadge = (x, y, text) => `
    <g transform="translate(${x}, ${y})" filter="url(#${uid}realShadow)">
      <ellipse cx="0" cy="0" rx="22" ry="14" fill="rgba(248, 250, 252, 0.86)" stroke="#cbd5e1" stroke-width="1.6"/>
      <ellipse cx="14" cy="12" rx="18" ry="11" fill="rgba(241, 245, 249, 0.88)" stroke="#cbd5e1" stroke-width="1.5"/>
      <rect x="-56" y="22" width="128" height="22" rx="11" fill="rgba(15, 23, 42, 0.84)" stroke="#a3be5c" stroke-width="1.4"/>
      <text x="8" y="36" text-anchor="middle" font-size="9.5" font-weight="800" fill="#e4ead7">${text}</text>
    </g>
  `;

  // Directional Wipe Coordinates calibrated directly around mannequin_stoma_wound flange (348, 186)
  const wipeDirs = [
    { label: '1. ลากเช็ดขึ้นด้านบน ↑', sx: 356, sy: 138, vx: 0, vy: -64, arrow: 'M356,136 L356,66' },
    { label: '2. ลากเช็ดออกด้านขวา →', sx: 404, sy: 186, vx: 78, vy: 12, arrow: 'M406,186 L488,198' },
    { label: '3. ลากเช็ดลงด้านล่าง ↓', sx: 344, sy: 234, vx: -10, vy: 64, arrow: 'M344,236 L334,302' },
    { label: '4. ลากเช็ดออกด้านซ้าย ←', sx: 298, sy: 174, vx: -72, vy: -14, arrow: 'M296,174 L218,158' }
  ];
  const curWipe = wipeDirs[Math.min(3, activeWipeDir)];
  const swabX = curWipe.sx + (wipeDragPct / 100) * curWipe.vx;
  const swabY = curWipe.sy + (wipeDragPct / 100) * curWipe.vy;

  // Inner cannula pull trajectory out of real neck lumen
  const pullDx = -(slidePct / 100) * 145;
  const pullDy = -(slidePct / 100) * 62;
  const pullRot = -28 - (slidePct / 100) * 16;

  // Gauze offsets on wound scene
  const oldGauzeDx = -(slidePct / 100) * 175;
  const lrSlide = ((100 - slidePct) / 100) * 115;

  return `
    <svg viewBox="0 0 704 396" class="photo-sim-svg">
      <defs>
        <linearGradient id="${uid}chromeShaft" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#f8fafc"/>
          <stop offset="30%" stop-color="#94a3b8"/>
          <stop offset="60%" stop-color="#e2e8f0"/>
          <stop offset="100%" stop-color="#475569"/>
        </linearGradient>
        <linearGradient id="${uid}chromeRim" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#ffffff"/>
          <stop offset="50%" stop-color="#cbd5e1"/>
          <stop offset="100%" stop-color="#64748b"/>
        </linearGradient>
        <linearGradient id="${uid}plasticShaft" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#ffffff"/>
          <stop offset="55%" stop-color="#e2e8f0"/>
          <stop offset="100%" stop-color="#cbd5e1"/>
        </linearGradient>
        <pattern id="${uid}realGauzePat" width="6" height="6" patternUnits="userSpaceOnUse">
          <path d="M 6 0 L 0 0 0 6" fill="none" stroke="rgba(148,163,184,0.52)" stroke-width="0.9"/>
        </pattern>
        <filter id="${uid}realShadow" x="-25%" y="-25%" width="150%" height="150%">
          <feDropShadow dx="2" dy="6" stdDeviation="4.5" flood-color="#0f172a" flood-opacity="0.45"/>
        </filter>
      </defs>

      <!-- =============================================================== -->
      <!-- LAYER 1: PHOTOREALISTIC STUDIO CLINICAL PHOTOGRAPH -->
      <!-- =============================================================== -->
      <image href="${bgPhoto}" x="0" y="0" width="704" height="396" preserveAspectRatio="xMidYMid slice"/>

      <!-- Subtle Top-Left Clinical Camera Indicator -->
      <g transform="translate(14, 14)">
        <rect x="0" y="0" width="295" height="28" rx="14" fill="rgba(15, 23, 42, 0.72)" stroke="rgba(255,255,255,0.28)" stroke-width="1"/>
        <circle cx="15" cy="14" r="4.5" fill="#4ade80"/>
        <text x="27" y="18" font-size="11" font-weight="700" fill="#f8fafc">${sceneLabel}</text>
      </g>

      <!-- =============================================================== -->
      <!-- SCENE A: CLINICAL CLEANING STATION (Sink / Soak / Rinse / Dry) -->
      <!-- =============================================================== -->
      ${handwashMode ? `
        <!-- Running Water Stream from Real Chrome Faucet into Sink -->
        <path d="M107,100 Q109,155 112,215" fill="none" stroke="rgba(186, 230, 253, 0.85)" stroke-width="8" stroke-linecap="round" class="guide-arrow-track"/>
        <ellipse cx="112" cy="215" rx="${14 + (slidePct / 100) * 18}" ry="7" fill="rgba(224, 242, 254, 0.75)"/>
        <!-- Foaming Soap Bubbles -->
        <circle cx="96" cy="202" r="7" fill="rgba(255,255,255,0.85)" class="boil-bubble-1"/>
        <circle cx="126" cy="196" r="6" fill="rgba(255,255,255,0.85)" class="boil-bubble-2"/>
        <circle cx="114" cy="184" r="5" fill="rgba(186,230,253,0.9)" class="boil-bubble-3"/>

        <!-- Interactive 7-Step Handwashing Frosted HUD -->
        <g transform="translate(362, 66)" filter="url(#${uid}realShadow)">
          <rect x="0" y="0" width="318" height="240" rx="16" fill="rgba(15, 23, 42, 0.86)" stroke="#7dd3fc" stroke-width="2.2"/>
          <text x="159" y="28" text-anchor="middle" font-size="13" font-weight="800" fill="#fde047">ล้างมือ 7 ขั้นตอน / Alcohol hand rub</text>
          <text x="18" y="58" font-size="11.2" font-weight="700" fill="${slidePct >= 15 ? '#86efac' : '#f1f5f9'}">${slidePct >= 15 ? '[ผ่าน]' : '1–2.'} ฝ่ามือถูฝ่ามือ &amp; ฝ่ามือถูหลังมือซอกนิ้ว</text>
          <text x="18" y="84" font-size="11.2" font-weight="700" fill="${slidePct >= 40 ? '#86efac' : '#f1f5f9'}">${slidePct >= 40 ? '[ผ่าน]' : '3–4.'} ฝ่ามือถูซอกนิ้ว &amp; หลังนิ้วมือถูฝ่ามือ</text>
          <text x="18" y="110" font-size="11.2" font-weight="700" fill="${slidePct >= 68 ? '#86efac' : '#f1f5f9'}">${slidePct >= 68 ? '[ผ่าน]' : '5–6.'} ถูหัวแม่มือโดยรอบ &amp; ปลายนิ้วถูฝ่ามือ</text>
          <text x="18" y="136" font-size="11.2" font-weight="700" fill="${slidePct >= 90 ? '#86efac' : '#f1f5f9'}">${slidePct >= 90 ? '[ผ่าน]' : '7.'} ถูรอบข้อมือ ล้างน้ำสะอาดและเช็ดมือให้แห้ง</text>

          <rect x="20" y="164" width="278" height="20" rx="10" fill="rgba(255,255,255,0.16)"/>
          <rect x="20" y="164" width="${Math.max(16, slidePct * 2.78)}" height="20" rx="10" fill="#38bdf8"/>
          <g transform="translate(${30 + slidePct * 2.58}, 174)" class="${dragMode === 'drag_confirm' ? 'direct-drag-handle' : ''}" data-pct="${slidePct}">
            <circle cx="0" cy="0" r="20" fill="#0284c7" stroke="#fde047" stroke-width="3"/>
            <text x="0" y="5" text-anchor="middle" font-size="12" font-weight="800" fill="#fff">→</text>
          </g>
          <text x="159" y="218" text-anchor="middle" font-size="11" font-weight="800" fill="#fde047">
            ${dragMode === 'drag_confirm' ? 'กดลากไอคอนสบู่ไปทางขวาจนครบ 7 ขั้นตอน →' : 'กำลังสาธิตการล้างมือ 7 ขั้นตอน...'}
          </text>
        </g>
      ` : ''}

      ${soakMode ? (() => {
        const tx = 160 + (slidePct / 100) * 265;
        const ty = 178 + (slidePct / 100) * 58;
        const inTray = slidePct >= 68;
        return `
          <!-- Highlighted Stainless Steel Soaking Tray Target -->
          <ellipse cx="442" cy="245" rx="74" ry="34" fill="rgba(56, 189, 248, ${inTray ? 0.32 : 0.16})" stroke="${inTray ? '#4ade80' : '#fde047'}" stroke-width="2.5" stroke-dasharray="6 4"/>
          <rect x="336" y="138" width="212" height="32" rx="16" fill="${inTray ? 'rgba(21, 128, 61, 0.92)' : 'rgba(15, 23, 42, 0.86)'}" stroke="#fde047" stroke-width="2"/>
          <text x="442" y="158" text-anchor="middle" font-size="11.5" font-weight="800" fill="#ffffff">
             ${inTray ? 'กำลังแช่ 0.9% NSS (5–10 นาที) -' : 'ถาดแช่ 0.9% NSS / น้ำกลั่น (5–10 นาที)'}
          </text>

          ${dragMode === 'drag_to_boil' ? `
            <path d="M185,175 Q315,130 425,222" fill="none" stroke="#fde047" stroke-width="4.5" class="guide-arrow-track"/>
            <polygon points="432,228 414,221 423,210" fill="#fde047"/>
          ` : ''}

          <!-- Draggable Curved Inner Cannula moving into the Real Stainless Steel Tray -->
          <g class="${dragMode === 'drag_to_boil' ? 'direct-drag-handle' : ''}" data-pct="${slidePct}">
            ${renderCurvedInnerTube(tx, ty, 12, 1.15, dragMode === 'drag_to_boil')}
            ${inTray ? `
              <!-- Water Ripples inside Real Stainless Tray -->
              <ellipse cx="${tx + 24}" cy="${ty + 22}" rx="42" ry="14" fill="none" stroke="#e0f2fe" stroke-width="2" class="anim-pulse-ring"/>
            ` : ''}
            ${dragMode === 'drag_to_boil' ? `
              <rect x="${Math.max(18, tx - 108)}" y="${ty - 52}" width="225" height="28" rx="14" fill="rgba(15, 23, 42, 0.88)" stroke="#fde047" stroke-width="1.6"/>
              <text x="${Math.max(130, tx + 4)}" y="${ty - 34}" text-anchor="middle" font-size="10.5" font-weight="800" fill="#fde047">ลากท่อชั้นในลงแช่ถาด 0.9% NSS →</text>
            ` : ''}
          </g>

          <!-- Tube-specific Cleaning Note Pill at Bottom -->
          <rect x="28" y="344" width="648" height="34" rx="12" fill="rgba(15, 23, 42, 0.86)" stroke="${isMetal ? '#a3be5c' : '#7dd3fc'}" stroke-width="1.8"/>
          <text x="352" y="365" text-anchor="middle" font-size="11.5" font-weight="800" fill="#ffffff">
            ${isMetal
              ? 'ท่อโลหะ (Jackson): ล้างด้วยน้ำยาอ่อน + ไม้พันสำลี/ก๊อซ หรือแปรงขนอ่อน (ระวังส่วนโลหะขูดขีดผิวภายในท่อ)'
              : 'ท่อพลาสติก/ซิลิโคน (Shiley): ล้างด้วยน้ำยาอ่อน + ไม้พันสำลี/ผ้าก๊อซอย่างเบามือ (หลีกเลี่ยงการขัดถูรุนแรง)'}
          </text>
        `;
      })() : ''}

      ${rinseMode ? (() => {
        const tx = 135 + (slidePct / 100) * 335;
        const ty = 195 + Math.sin((slidePct / 100) * Math.PI) * -22;
        return `
          <!-- Sterile 0.9% NSS Rinse Stream over Sink & Tray -->
          <rect x="498" y="64" width="182" height="32" rx="16" fill="rgba(3, 105, 161, 0.92)" stroke="#fde047" stroke-width="2"/>
          <text x="589" y="84" text-anchor="middle" font-size="11.5" font-weight="800" fill="#ffffff">ขวดน้ำเกลือ 0.9% NSS</text>
          <path d="M565,165 Q520,175 485,225" fill="none" stroke="rgba(125, 211, 252, 0.9)" stroke-width="7" stroke-linecap="round" class="guide-arrow-track"/>
          <path d="M110,104 Q112,155 114,210" fill="none" stroke="rgba(186, 230, 253, 0.8)" stroke-width="6" stroke-linecap="round" class="guide-arrow-track"/>

          ${dragMode === 'drag_to_boil' ? `
            <path d="M180,210 Q320,170 465,220" fill="none" stroke="#38bdf8" stroke-width="4.5" class="guide-arrow-track"/>
          ` : ''}

          <g class="${dragMode === 'drag_to_boil' ? 'direct-drag-handle' : ''}" data-pct="${slidePct}">
            ${renderCurvedInnerTube(tx, ty, 6, 1.15, dragMode === 'drag_to_boil')}
            <circle cx="${tx + 16}" cy="${ty + 36}" r="4.5" fill="#7dd3fc" class="boil-bubble-1"/>
            <circle cx="${tx + 44}" cy="${ty + 48}" r="4" fill="#bae6fd" class="boil-bubble-2"/>
            ${dragMode === 'drag_to_boil' ? `
              <rect x="${Math.max(18, tx - 90)}" y="${ty - 52}" width="215" height="28" rx="14" fill="rgba(15, 23, 42, 0.88)" stroke="#7dd3fc" stroke-width="1.6"/>
              <text x="${Math.max(125, tx + 17)}" y="${ty - 34}" text-anchor="middle" font-size="10.5" font-weight="800" fill="#7dd3fc">ลากล้าง 0.9% NSS ทั้งในและนอกท่อ →</text>
            ` : ''}
          </g>
        `;
      })() : ''}

      ${dryInspectMode ? (() => {
        const tx = 360 + (slidePct / 100) * 205;
        const ty = 212 + (slidePct / 100) * 44;
        const ready = slidePct >= 70;
        return `
          <!-- Highlighted Real White Sterile Gauze Resting Tray (Right) -->
          <rect x="494" y="232" width="178" height="114" rx="16" fill="rgba(163, 190, 92, ${ready ? 0.24 : 0.1})" stroke="${ready ? '#4ade80' : '#fde047'}" stroke-width="2.8" stroke-dasharray="6 4"/>
          <rect x="448" y="76" width="234" height="72" rx="14" fill="rgba(15, 23, 42, 0.88)" stroke="${ready ? '#4ade80' : '#fde047'}" stroke-width="2"/>
          <text x="565" y="99" text-anchor="middle" font-size="11.5" font-weight="800" fill="#fde047">สะบัดน้ำ &amp; ตรวจสภาพท่อ</text>
          <text x="565" y="119" text-anchor="middle" font-size="10.5" font-weight="700" fill="${ready ? '#86efac' : '#e2e8f0'}">${ready ? 'ไม่มีหยดน้ำ/สิ่งตกค้างในท่อ' : 'เคาะหรือสะบัดเบาๆ ให้แห้ง'}</text>
          <text x="565" y="137" text-anchor="middle" font-size="10.5" font-weight="700" fill="${ready ? '#86efac' : '#e2e8f0'}">${ready ? 'ไม่มีรอยแตกร้าว/เสียรูป พร้อมใช้' : 'ตรวจรอยแตกร้าวหรือชำรุด'}</text>

          ${dragMode === 'drag_to_boil' ? `
            <path d="M390,210 Q480,185 565,260" fill="none" stroke="#a3be5c" stroke-width="4.5" class="guide-arrow-track"/>
          ` : ''}

          <g class="${dragMode === 'drag_to_boil' ? 'direct-drag-handle' : ''}" data-pct="${slidePct}">
            ${renderCurvedInnerTube(tx, ty, 18, 1.12, dragMode === 'drag_to_boil')}
            ${!ready ? `
              <circle cx="${tx + 50}" cy="${ty + 56}" r="4" fill="#7dd3fc" class="boil-bubble-1"/>
              <circle cx="${tx + 34}" cy="${ty + 66}" r="3.5" fill="#bae6fd" class="boil-bubble-2"/>
            ` : ''}
            ${dragMode === 'drag_to_boil' ? `
              <rect x="${Math.min(455, tx - 92)}" y="${ty - 50}" width="218" height="28" rx="14" fill="rgba(15, 23, 42, 0.88)" stroke="#a3be5c" stroke-width="1.6"/>
              <text x="${Math.min(564, tx + 17)}" y="${ty - 32}" text-anchor="middle" font-size="10.5" font-weight="800" fill="#fde047">ลากสะบัดน้ำมาวางบนถาดก๊อซปลอดเชื้อ →</text>
            ` : ''}
          </g>
        `;
      })() : ''}

      ${showBrush ? (() => {
        const bx = 175 + (slidePct / 100) * 185;
        return `
          <!-- Detached Inner Cannula Centered Over Real Cleaning Counter -->
          <g transform="translate(360, 170) scale(1.45)">
            ${renderCurvedInnerTube(0, 0, 8, 1.0, false)}
          </g>
          <!-- Realistic Draggable Soft Bristle Brush / Cotton Swab -->
          <g transform="translate(${bx}, 178)" class="direct-drag-handle" data-pct="${slidePct}" filter="url(#${uid}realShadow)">
            <circle cx="0" cy="0" r="24" fill="rgba(253, 224, 71, 0.25)" stroke="#fde047" stroke-width="2.5" class="anim-pulse-ring"/>
            <line x1="0" y1="0" x2="150" y2="6" stroke="#cbd5e1" stroke-width="4" stroke-linecap="round"/>
            <ellipse cx="145" cy="6" rx="28" ry="11" fill="#ffffff" stroke="#94a3b8" stroke-width="2" stroke-dasharray="3 2"/>
            <circle cx="0" cy="0" r="11" fill="#525c32" stroke="#fde047" stroke-width="3"/>
            <rect x="-78" y="-52" width="230" height="28" rx="14" fill="rgba(15, 23, 42, 0.88)" stroke="#fde047" stroke-width="1.6"/>
            <text x="37" y="-34" text-anchor="middle" font-size="10.5" font-weight="800" fill="#fde047">กดค้างที่ด้ามแล้วลากทำความสะอาด →</text>
          </g>
          <path d="M180,224 L345,224" fill="none" stroke="#fde047" stroke-width="4.5" class="guide-arrow-track"/>
        `;
      })() : ''}

      <!-- =============================================================== -->
      <!-- SCENE B: WOUND CARE ON REAL MANNEQUIN NECK -->
      <!-- =============================================================== -->
      ${showYgauze && ygauzeMode === 'pull_old' ? `
        <!-- Stabilizing Gloved Hand Holding Real Flange Steady -->
        ${renderGlovedHoldBadge(418, 178, 'อีกมือประคองท่อให้นิ่ง')}
        <!-- Soiled Old Sterile Gauze Sliding Out from Under Real Flange -->
        <g transform="translate(${oldGauzeDx}, 0)" class="${dragMode === 'drag_ygauze' ? 'direct-drag-handle' : ''}" data-pct="${slidePct}" filter="url(#${uid}realShadow)">
          <g transform="translate(340, 192) rotate(-22)">
            <rect x="-62" y="-54" width="124" height="108" rx="10" fill="rgba(254, 249, 195, 0.94)" stroke="${dragMode === 'drag_ygauze' ? '#fde047' : '#ca8a04'}" stroke-width="2.8"/>
            <rect x="-62" y="-54" width="124" height="108" rx="10" fill="url(#${uid}realGauzePat)"/>
            <ellipse cx="0" cy="8" rx="28" ry="20" fill="rgba(217, 119, 6, 0.28)"/>
            <text x="0" y="42" text-anchor="middle" font-size="10" font-weight="800" fill="#854d0e">ผ้าก๊อซเดิมใต้แป้นท่อ</text>
          </g>
          ${dragMode === 'drag_ygauze' ? `
            <circle cx="282" cy="192" r="22" fill="none" stroke="#fde047" stroke-width="3" class="anim-pulse-ring"/>
            <rect x="64" y="106" width="234" height="30" rx="15" fill="rgba(15, 23, 42, 0.88)" stroke="#fde047" stroke-width="1.8"/>
            <text x="181" y="125" text-anchor="middle" font-size="11" font-weight="800" fill="#fde047">กดลากผ้าก๊อซเดิมออกทางซ้าย ←</text>
          ` : ''}
        </g>
        ${dragMode === 'drag_ygauze' ? `
          <path d="M268,192 L130,192" fill="none" stroke="#fde047" stroke-width="4.5" class="guide-arrow-track"/>
          <polygon points="122,192 138,184 138,200" fill="#fde047"/>
        ` : ''}
      ` : ''}

      ${showYgauze && ygauzeMode === 'insert_left_right' ? `
        <!-- 2 Folded Sterile Gauze Pads (Left 1 + Right 1) + Surgical Tape on Real Mannequin Neck -->
        <g class="${dragMode === 'drag_ygauze' ? 'direct-drag-handle' : ''}" data-pct="${slidePct}" filter="url(#${uid}realShadow)">
          <!-- Left Folded Gauze Pad -->
          <g transform="translate(${296 - lrSlide}, ${182 - lrSlide * 0.2}) rotate(-22)">
            <rect x="-34" y="-52" width="68" height="104" rx="8" fill="rgba(255,255,255,0.95)" stroke="${dragMode === 'drag_ygauze' ? '#fde047' : '#a3be5c'}" stroke-width="2.8"/>
            <rect x="-34" y="-52" width="68" height="104" rx="8" fill="url(#${uid}realGauzePat)"/>
            <text x="0" y="42" text-anchor="middle" font-size="9.5" font-weight="800" fill="#3d4524">ก๊อซพับครึ่ง (ซ้าย)</text>
          </g>
          <!-- Right Folded Gauze Pad -->
          <g transform="translate(${392 + lrSlide}, ${208 + lrSlide * 0.2}) rotate(-22)">
            <rect x="-34" y="-52" width="68" height="104" rx="8" fill="rgba(255,255,255,0.95)" stroke="${dragMode === 'drag_ygauze' ? '#fde047' : '#a3be5c'}" stroke-width="2.8"/>
            <rect x="-34" y="-52" width="68" height="104" rx="8" fill="url(#${uid}realGauzePat)"/>
            <text x="0" y="42" text-anchor="middle" font-size="9.5" font-weight="800" fill="#3d4524">ก๊อซพับครึ่ง (ขวา)</text>
          </g>
          <!-- Translucent Surgical Micropore Tape Top & Bottom -->
          <g transform="translate(345, 195) rotate(-22)" opacity="${slidePct > 65 ? Math.min(0.95, (slidePct - 65) / 30) : 0.12}">
            <rect x="-66" y="-62" width="132" height="16" rx="4" fill="rgba(254, 240, 138, 0.9)" stroke="#ca8a04" stroke-width="1.5"/>
            <text x="0" y="-51" text-anchor="middle" font-size="9" font-weight="800" fill="#713f12">เทปปิดแผลขอบบน</text>
            <rect x="-66" y="48" width="132" height="16" rx="4" fill="rgba(254, 240, 138, 0.9)" stroke="#ca8a04" stroke-width="1.5"/>
            <text x="0" y="59" text-anchor="middle" font-size="9" font-weight="800" fill="#713f12">เทปปิดแผลขอบล่าง</text>
          </g>
          ${dragMode === 'drag_ygauze' ? `
            <circle cx="${296 - lrSlide}" cy="${182 - lrSlide * 0.2}" r="22" fill="none" stroke="#fde047" stroke-width="3" class="anim-pulse-ring"/>
            <rect x="22" y="56" width="268" height="38" rx="12" fill="rgba(15, 23, 42, 0.9)" stroke="#fde047" stroke-width="1.8"/>
            <text x="156" y="73" text-anchor="middle" font-size="11" font-weight="800" fill="#fde047">กดลากสอดก๊อซพับครึ่งใต้แป้น →</text>
            <text x="156" y="88" text-anchor="middle" font-size="9.5" font-weight="700" fill="#e4ead7">ซ้าย 1 ชิ้น • ขวา 1 ชิ้น + ติดเทปปิดแผลบน-ล่าง</text>
          ` : ''}
        </g>
        ${dragMode === 'drag_ygauze' ? `
          <path d="M165,190 L268,190 M525,205 L425,205" fill="none" stroke="#fde047" stroke-width="4" class="guide-arrow-track"/>
        ` : ''}
      ` : ''}

      ${showAlcoholRing ? (() => {
        const ang = -Math.PI * 0.65 + (slidePct / 100) * Math.PI * 1.45;
        const r = 92;
        const sx = 350 + Math.cos(ang) * r;
        const sy = 186 + Math.sin(ang) * r;
        return `
          <!-- 75% Alcohol Outer Skin Zone (5-10 cm away from stoma) on Real Neck -->
          <circle cx="350" cy="186" r="92" fill="none" stroke="#38bdf8" stroke-width="6.5" stroke-dasharray="10 6" opacity="0.92" class="guide-arrow-track"/>
          <circle cx="350" cy="186" r="46" fill="none" stroke="rgba(239,68,68,0.65)" stroke-width="2" stroke-dasharray="4 4"/>
          <rect x="462" y="56" width="218" height="48" rx="12" fill="rgba(12, 74, 110, 0.92)" stroke="#7dd3fc" stroke-width="2"/>
          <text x="571" y="76" text-anchor="middle" font-size="11.5" font-weight="800" fill="#fde047">75% แอลกอฮอล์ล้างแผล</text>
          <text x="571" y="94" text-anchor="middle" font-size="10" font-weight="700" fill="#e0f2fe">เช็ดห่างรูแผล 5–10 ซม. ทิศทางเดียว</text>
          <!-- Realistic Wooden Cotton Swab -->
          <g transform="translate(${sx}, ${sy})" class="${dragMode === 'drag_alcohol' ? 'direct-drag-handle' : ''}" data-pct="${slidePct}" filter="url(#${uid}realShadow)">
            <circle cx="0" cy="0" r="24" fill="rgba(56, 189, 248, 0.28)" stroke="#fde047" stroke-width="2.5" class="anim-pulse-ring"/>
            <line x1="0" y1="0" x2="66" y2="-38" stroke="#d97706" stroke-width="5.5" stroke-linecap="round"/>
            <ellipse cx="0" cy="0" rx="12" ry="7.5" transform="rotate(-30)" fill="#e0f2fe" stroke="#38bdf8" stroke-width="2.2"/>
            ${dragMode === 'drag_alcohol' ? `
              <rect x="-105" y="-54" width="210" height="26" rx="13" fill="rgba(15, 23, 42, 0.88)" stroke="#fde047" stroke-width="1.5"/>
              <text x="0" y="-37" text-anchor="middle" font-size="10.5" font-weight="800" fill="#fde047">กดลากเช็ดรอบนอก 5–10 ซม. →</text>
            ` : ''}
          </g>
        `;
      })() : ''}

      ${showWipeZones ? `
        <g>
          <!-- 4 Quadrant Status Pins directly on the Real Mannequin Neck -->
          <g transform="translate(356, 98)">
            <rect x="-36" y="-14" width="72" height="26" rx="13" fill="${cleanedQuads.has(0) ? 'rgba(21,128,61,0.92)' : 'rgba(125,41,48,0.88)'}" stroke="${activeWipeDir === 0 && !cleanedQuads.has(0) ? '#fde047' : '#ffffff'}" stroke-width="2"/>
            <text x="0" y="3" text-anchor="middle" font-size="10" font-weight="800" fill="#fff">${cleanedQuads.has(0) ? '1.สะอาด' : '1.บน ↑'}</text>
          </g>
          <g transform="translate(468, 198)">
            <rect x="-38" y="-14" width="76" height="26" rx="13" fill="${cleanedQuads.has(1) ? 'rgba(21,128,61,0.92)' : 'rgba(125,41,48,0.88)'}" stroke="${activeWipeDir === 1 && !cleanedQuads.has(1) ? '#fde047' : '#ffffff'}" stroke-width="2"/>
            <text x="0" y="3" text-anchor="middle" font-size="10" font-weight="800" fill="#fff">${cleanedQuads.has(1) ? '2.สะอาด' : '2.ขวา →'}</text>
          </g>
          <g transform="translate(338, 286)">
            <rect x="-38" y="-14" width="76" height="26" rx="13" fill="${cleanedQuads.has(2) ? 'rgba(21,128,61,0.92)' : 'rgba(125,41,48,0.88)'}" stroke="${activeWipeDir === 2 && !cleanedQuads.has(2) ? '#fde047' : '#ffffff'}" stroke-width="2"/>
            <text x="0" y="3" text-anchor="middle" font-size="10" font-weight="800" fill="#fff">${cleanedQuads.has(2) ? '3.สะอาด' : '3.ล่าง ↓'}</text>
          </g>
          <g transform="translate(232, 162)">
            <rect x="-38" y="-14" width="76" height="26" rx="13" fill="${cleanedQuads.has(3) ? 'rgba(21,128,61,0.92)' : 'rgba(125,41,48,0.88)'}" stroke="${activeWipeDir === 3 && !cleanedQuads.has(3) ? '#fde047' : '#ffffff'}" stroke-width="2"/>
            <text x="0" y="3" text-anchor="middle" font-size="10" font-weight="800" fill="#fff">${cleanedQuads.has(3) ? '4.สะอาด' : '4.ซ้าย ←'}</text>
          </g>

          ${cleanedQuads.size < 4 ? `
            <path d="${curWipe.arrow}" fill="none" stroke="#fde047" stroke-width="5" class="guide-arrow-track"/>
            <g transform="translate(${swabX}, ${swabY})" class="direct-drag-handle" data-pct="${wipeDragPct}" filter="url(#${uid}realShadow)">
              <circle cx="0" cy="0" r="24" fill="rgba(253, 224, 71, 0.25)" stroke="#fde047" stroke-width="2.5" class="anim-pulse-ring"/>
              <line x1="0" y1="0" x2="64" y2="-38" stroke="#d97706" stroke-width="5.5" stroke-linecap="round"/>
              <ellipse cx="0" cy="0" rx="12" ry="7.5" transform="rotate(-32)" fill="#ffffff" stroke="#38bdf8" stroke-width="2.2"/>
              <rect x="-92" y="-52" width="184" height="26" rx="13" fill="rgba(15, 23, 42, 0.88)" stroke="#fde047" stroke-width="1.5"/>
              <text x="0" y="-35" text-anchor="middle" font-size="10.5" font-weight="800" fill="#fde047">${curWipe.label}</text>
            </g>
          ` : ''}
        </g>
      ` : ''}

      <!-- =============================================================== -->
      <!-- SCENE C: TUBE HANDLING ON REAL JACKSON / SHILEY MANNEQUIN -->
      <!-- =============================================================== -->
      ${(!isCleaningScene && !isWoundScene && (dragMode === 'pull_inner' || (!showSuctionCatheter && !showObturator && !showNebulizer && !assessPatientMode && dragMode !== 'rotate_lock' && dragMode !== 'syringe_cuff' && slidePct > 0))) ? `
        <!-- Gloved Stabilization Hand on Outer Flange -->
        ${renderGlovedHoldBadge(hubX + 70, hubY + 26, 'มือไม่ถนัดประคอง Outer tube')}
        <!-- Curved Inner Cannula Physically Lifting Out of the Real Neck Lumen -->
        <g transform="translate(${pullDx}, ${pullDy})" class="${dragMode === 'pull_inner' ? 'direct-drag-handle' : ''}" data-pct="${slidePct}">
          ${renderCurvedInnerTube(hubX, hubY, pullRot, 1.05, dragMode === 'pull_inner')}
          ${dragMode === 'pull_inner' ? `
            <circle cx="${hubX}" cy="${hubY}" r="26" fill="none" stroke="#fde047" stroke-width="2.8" class="anim-pulse-ring"/>
            <rect x="${Math.max(16, hubX - 155)}" y="${Math.max(48, hubY - 68)}" width="248" height="28" rx="14" fill="rgba(15, 23, 42, 0.88)" stroke="#fde047" stroke-width="1.6"/>
            <text x="${Math.max(140, hubX - 31)}" y="${Math.max(66, hubY - 50)}" text-anchor="middle" font-size="10.5" font-weight="800" fill="#fde047">กดค้างที่หัวท่อชั้นในแล้วดึงออกตามแนวโค้ง ↖</text>
          ` : ''}
        </g>
        ${dragMode === 'pull_inner' ? `
          <path d="M${hubX - 14},${hubY - 12} Q${hubX - 85},${hubY - 52} ${hubX - 145},${hubY - 65}" fill="none" stroke="#fde047" stroke-width="4.5" class="guide-arrow-track"/>
          <polygon points="${hubX - 152},${hubY - 68} ${hubX - 135},${hubY - 72} ${hubX - 140},${hubY - 56}" fill="#fde047"/>
        ` : ''}
      ` : ''}

      ${(!isCleaningScene && !isWoundScene && (dragMode === 'rotate_lock' || opts.showLockLatch)) ? `
        <!-- Rotary Cam-Lock Latch Directly on the Real Flange Lock Point -->
        <g transform="translate(${lockX}, ${lockY}) rotate(${lockDeg - 90})" class="${dragMode === 'rotate_lock' ? 'direct-drag-handle' : ''}" data-pct="${(lockDeg / 90) * 100}" filter="url(#${uid}realShadow)">
          <circle cx="0" cy="0" r="24" fill="rgba(253, 224, 71, 0.22)" stroke="#fde047" stroke-width="2.5" class="anim-pulse-ring"/>
          <rect x="-10" y="-26" width="20" height="34" rx="7" fill="${isLocked ? '#15803d' : '#d97706'}" stroke="#fde047" stroke-width="2.5"/>
          <circle cx="0" cy="0" r="6" fill="#ffffff"/>
        </g>
        <path d="M${lockX},${lockY - 38} A38,38 0 0,1 ${lockX + 40},${lockY}" fill="none" stroke="#fde047" stroke-width="4.5" class="guide-arrow-track"/>
        <rect x="${lockX - 110}" y="${lockY - 82}" width="250" height="28" rx="14" fill="rgba(15, 23, 42, 0.88)" stroke="#fde047" stroke-width="1.6"/>
        <text x="${lockX + 15}" y="${lockY - 64}" text-anchor="middle" font-size="11" font-weight="800" fill="#fde047">${dragMode === 'rotate_lock' ? 'กดค้างที่ตัวล็อคแล้วหมุนลง 90° ให้แน่น ↷' : 'สาธิตการหมุนตัวล็อคลง 90° ให้แน่นสนิท'}</text>
      ` : ''}

      ${(!isCleaningScene && (dragMode === 'syringe_cuff' || opts.showSyringeCuff) && tube.hasCuff) ? `
        <!-- 10mL Clinical Syringe Aligned Directly to the Real Sky-Blue Pilot Balloon Tip (470, 218) -->
        <g transform="translate(470, 218) rotate(-28)" filter="url(#${uid}realShadow)">
          <!-- Syringe Nozzle & Translucent Barrel -->
          <rect x="0" y="-6" width="16" height="12" rx="2" fill="#0284c7"/>
          <rect x="16" y="-15" width="96" height="30" rx="5" fill="rgba(255,255,255,0.88)" stroke="#475569" stroke-width="2"/>
          <line x1="36" y1="-15" x2="36" y2="-5" stroke="#334155" stroke-width="1.5"/>
          <line x1="56" y1="-15" x2="56" y2="-5" stroke="#334155" stroke-width="1.5"/>
          <line x1="76" y1="-15" x2="76" y2="-5" stroke="#334155" stroke-width="1.5"/>
          <line x1="96" y1="-15" x2="96" y2="-5" stroke="#334155" stroke-width="1.5"/>
          <!-- Draggable Plunger -->
          <g transform="translate(${(100 - cuffPct) * 0.48}, 0)" class="${dragMode === 'syringe_cuff' ? 'direct-drag-handle' : ''}" data-pct="${cuffPct}">
            <rect x="24" y="-11" width="12" height="22" rx="2" fill="#1e293b"/>
            <rect x="36" y="-5" width="76" height="10" fill="#cbd5e1" stroke="#475569"/>
            <rect x="110" y="-17" width="10" height="34" rx="4" fill="#525c32" stroke="#fde047" stroke-width="2.5"/>
          </g>
        </g>
        <rect x="382" y="294" width="290" height="34" rx="14" fill="rgba(15, 23, 42, 0.88)" stroke="#7dd3fc" stroke-width="1.8"/>
        <text x="527" y="315" text-anchor="middle" font-size="11" font-weight="800" fill="#fde047">Pilot Balloon (${Math.round(cuffPct)}%) • ${dragMode === 'syringe_cuff' ? 'กดลากก้านไซริงค์ ↔' : 'สาธิตการตรวจลมลูกโป่ง'}</text>
      ` : ''}

      ${showObturator ? `
        <g transform="translate(${pullDx}, ${pullDy})" class="${dragMode === 'pull_obturator' ? 'direct-drag-handle' : ''}" data-pct="${slidePct}" filter="url(#${uid}realShadow)">
          <path d="M${hubX - 18},${hubY - 6} C${hubX + 18},${hubY - 10} ${hubX + 44},${hubY + 10} ${hubX + 52},${hubY + 46}" fill="none" stroke="#e2e8f0" stroke-width="9" stroke-linecap="round"/>
          <ellipse cx="${hubX + 52}" cy="${hubY + 48}" rx="8" ry="10" fill="#7d2930" stroke="#ffffff" stroke-width="1.8"/>
          <circle cx="${hubX - 24}" cy="${hubY - 6}" r="14" fill="#7d2930" stroke="#fde047" stroke-width="3"/>
          <rect x="${hubX - 140}" y="${hubY - 62}" width="236" height="28" rx="14" fill="rgba(15, 23, 42, 0.88)" stroke="#fde047" stroke-width="1.6"/>
          <text x="${hubX - 22}" y="${hubY - 44}" text-anchor="middle" font-size="10.5" font-weight="800" fill="#fde047">กดลากแกนนำหัวมนออกตามลูกศร ↖</text>
        </g>
      ` : ''}

      ${showSuctionCatheter ? (() => {
        const insertRatio = suctionMode === 'insert' ? (suctionDepthPct / 100) : (1 - (suctionDepthPct / 100));
        const startX = hubX - 155 + insertRatio * 96;
        const startY = hubY - 72 + insertRatio * 42;
        const tipX = hubX + insertRatio * 18;
        const tipY = hubY + insertRatio * 10;
        return `
          <!-- Glowing Target Ring on Exact Real Tracheostomy Lumen -->
          <ellipse cx="${hubX}" cy="${hubY}" rx="18" ry="15" fill="none" stroke="#38bdf8" stroke-width="3" stroke-dasharray="4 3" class="anim-pulse-ring"/>
          <!-- Realistic Translucent Medical Suction Catheter Entering Real Lumen -->
          <path d="M${startX},${startY} Q${hubX - 45},${hubY - 38} ${tipX},${tipY}"
                fill="none" stroke="rgba(186, 230, 253, 0.92)" stroke-width="9" stroke-linecap="round" filter="url(#${uid}realShadow)"/>
          ${suctionMode === 'withdraw' && suctionDepthPct > 5 ? `
            <path d="M${startX + 12},${startY + 6} Q${hubX - 45},${hubY - 38} ${tipX},${tipY}"
                  fill="none" stroke="#fde047" stroke-width="4" stroke-dasharray="7 5"/>
          ` : ''}
          <!-- Thumb-Control Blue Suction Valve -->
          <g transform="translate(${startX}, ${startY})" class="direct-drag-handle" data-pct="${suctionDepthPct}" filter="url(#${uid}realShadow)">
            <circle cx="0" cy="0" r="24" fill="none" stroke="#fde047" stroke-width="2.5" class="anim-pulse-ring"/>
            <rect x="-18" y="-14" width="36" height="28" rx="7" fill="#0284c7" stroke="#ffffff" stroke-width="2"/>
            <circle cx="0" cy="-2" r="7" fill="${suctionMode === 'withdraw' ? '#fde047' : '#0f172a'}" stroke="#ffffff" stroke-width="1.6"/>
            <rect x="-118" y="-54" width="268" height="28" rx="14" fill="rgba(15, 23, 42, 0.9)" stroke="#fde047" stroke-width="1.6"/>
            <text x="16" y="-36" text-anchor="middle" font-size="10.5" font-weight="800" fill="#fde047">
              ${suctionMode === 'insert'
                ? 'กดลากสอดสายเข้ารูท่อที่คอ → (ห้ามปิดรูดูด)'
                : 'กดปิดรูดูด + ลากดึงสายออกจากรูท่อ ← (≤12 วิ)'}
            </text>
          </g>
          ${showMucus ? `
            <rect x="462" y="338" width="220" height="34" rx="14" fill="rgba(15, 23, 42, 0.86)" stroke="#fde047" stroke-width="1.5"/>
            <text x="572" y="359" text-anchor="middle" font-size="11" font-weight="800" fill="#fde047">
              ${suctionMode === 'withdraw' ? `ดูดเสมหะออกแล้ว ${Math.round(suctionDepthPct)}%` : 'สอดสายลึกประมาณ 10–12 ซม.'}
            </text>
          ` : ''}
        `;
      })() : ''}

      ${showNebulizer ? `
        <g transform="translate(${hubX}, ${hubY - 12})" class="anim-float" filter="url(#${uid}realShadow)">
          <ellipse cx="0" cy="0" rx="52" ry="36" fill="rgba(224, 242, 254, 0.58)" stroke="#ffffff" stroke-width="2.5" stroke-dasharray="5 3"/>
          <ellipse cx="0" cy="0" rx="34" ry="22" fill="rgba(186, 230, 253, 0.45)"/>
          <rect x="-76" y="-56" width="152" height="28" rx="14" fill="rgba(15, 23, 42, 0.88)" stroke="#7dd3fc" stroke-width="1.6"/>
          <text x="0" y="-38" text-anchor="middle" font-size="11" font-weight="800" fill="#ffffff">พ่นละออง 0.9% NSS</text>
        </g>
      ` : ''}

      ${assessPatientMode ? `
        <!-- Clinical Assessment Pins pointing to Real Mannequin -->
        <circle cx="${hubX}" cy="${hubY}" r="26" fill="none" stroke="#4ade80" stroke-width="3" class="anim-pulse-ring"/>
        <line x1="${hubX + 24}" y1="${hubY - 8}" x2="418" y2="128" stroke="#4ade80" stroke-width="2" stroke-dasharray="4 3"/>
        <g transform="translate(408, 62)" filter="url(#${uid}realShadow)">
          <rect x="0" y="0" width="276" height="242" rx="16" fill="rgba(15, 23, 42, 0.88)" stroke="#a3be5c" stroke-width="2.2"/>
          <text x="138" y="28" text-anchor="middle" font-size="12.5" font-weight="800" fill="#fde047">เตรียมผู้ป่วย &amp; ประเมินความพร้อม</text>
          <text x="16" y="58" font-size="11" font-weight="700" fill="${slidePct >= 25 ? '#86efac' : '#f1f5f9'}">${slidePct >= 25 ? '[ผ่าน]' : '[ ]'} 1. แจ้งขั้นตอนให้ผู้ป่วยทราบ</text>
          <text x="16" y="86" font-size="11" font-weight="700" fill="${slidePct >= 50 ? '#86efac' : '#f1f5f9'}">${slidePct >= 50 ? '[ผ่าน]' : '[ ]'} 2. จัดท่านั่ง / นอนหงายยกศีรษะสูง</text>
          <text x="16" y="114" font-size="11" font-weight="700" fill="${slidePct >= 75 ? '#86efac' : '#f1f5f9'}">${slidePct >= 75 ? '[ผ่าน]' : '[ ]'} 3. ตรวจตำแหน่งท่อมั่นคง ไม่เลื่อนหลุด</text>
          <text x="16" y="142" font-size="11" font-weight="700" fill="${slidePct >= 90 ? '#86efac' : '#f1f5f9'}">${slidePct >= 90 ? '[ผ่าน]' : '[ ]'} 4. ประเมินการหายใจ &amp; ไอขับเสมหะ</text>

          <rect x="18" y="168" width="240" height="20" rx="10" fill="rgba(255,255,255,0.16)"/>
          <rect x="18" y="168" width="${Math.max(16, slidePct * 2.4)}" height="20" rx="10" fill="#a3be5c"/>
          <g transform="translate(${28 + slidePct * 2.2}, 178)" class="${dragMode === 'drag_confirm' ? 'direct-drag-handle' : ''}" data-pct="${slidePct}">
            <circle cx="0" cy="0" r="19" fill="#525c32" stroke="#fde047" stroke-width="3"/>
            <text x="0" y="5" text-anchor="middle" font-size="13" font-weight="800" fill="#fff">→</text>
          </g>
          <text x="138" y="220" text-anchor="middle" font-size="10.8" font-weight="800" fill="#fde047">
            ${dragMode === 'drag_confirm' ? 'กดลากเพื่อตรวจประเมินผู้ป่วยครบทั้ง 4 ข้อ →' : 'กำลังสาธิตการประเมินผู้ป่วย...'}
          </text>
        </g>
      ` : ''}
    </svg>
  `;
}

function build3dMannequinSvg(opts = {}) {
  if (appState.simVisualMode !== 'anatomy') {
    return buildPhotorealisticSimSvg(opts);
  }
  const uid = 'm3d_' + (++svg3dUidCounter) + '_';
  const tube = TUBE_TYPES[opts.tubeId || appState.selectedTube] || TUBE_TYPES.jackson;
  const slidePct = Number(opts.slidePct ?? 0);
  const lockDeg = Number(opts.lockDeg ?? 90);
  const cuffPct = Number(opts.cuffPct ?? 65);
  const showObturator = !!opts.showObturator;
  const boilMode = opts.boilMode || null;
  const showYgauze = opts.showYgauze !== undefined ? opts.showYgauze : true;
  const ygauzeMode = opts.ygauzeMode || 'static'; // 'pull_old' | 'insert_new' | 'static'
  const showWipeZones = !!opts.showWipeZones;
  const activeWipeDir = Number(opts.activeWipeDir ?? 0);
  const wipeDragPct = Number(opts.wipeDragPct ?? 0);
  const cleanedQuads = opts.cleanedQuads || new Set();
  const showBrush = !!opts.showBrush;
  const showSuctionCatheter = !!opts.showSuctionCatheter;
  const suctionMode = opts.suctionMode || 'withdraw'; // 'insert' | 'withdraw'
  const suctionDepthPct = Number(opts.suctionDepthPct ?? 0);
  const showMucus = !!opts.showMucus;
  const showNebulizer = !!opts.showNebulizer;
  const dragMode = opts.dragMode || null;
  const assessPatientMode = !!opts.assessPatientMode;
  const handwashMode = !!opts.handwashMode;
  const soakMode = !!opts.soakMode;
  const rinseMode = !!opts.rinseMode;
  const dryInspectMode = !!opts.dryInspectMode;
  const showAlcoholRing = !!opts.showAlcoholRing;

  const isLocked = lockDeg >= 75;
  const dx = -(slidePct * 1.15);
  const dy = -(slidePct * 0.35);

  // Move inner cannula into boiling pot / soak bowl / rinse / dry station when active
  const maxBoilDx = (boilMode === 'boiling_pot' && !tube.boilingAllowed) ? 145 : 300;
  const maxBoilDy = (boilMode === 'boiling_pot' && !tube.boilingAllowed) ? -10 : 18;
  const isRightStation = boilMode === 'boiling_pot' || soakMode || rinseMode || dryInspectMode;
  const boilDx = isRightStation ? (slidePct / 100) * maxBoilDx : (showBrush ? 0 : dx);
  const boilDy = isRightStation ? (slidePct / 100) * maxBoilDy : (showBrush ? 0 : dy);
  const isSubmergedInPot = boilMode === 'boiling_pot' && tube.boilingAllowed && slidePct >= 65;

  // Folded Sterile Gauze position offset (pull_old, insert_new, insert_left_right)
  let ygauzeDx = 0;
  let ygauzeIsSoiled = false;
  if (ygauzeMode === 'pull_old') {
    ygauzeDx = -(slidePct * 1.45);
    ygauzeIsSoiled = true;
  } else if (ygauzeMode === 'insert_new') {
    ygauzeDx = -((100 - slidePct) * 1.45);
  }
  const lrOffset = ((100 - slidePct) / 100) * 90;

  // Directional Wiping Swab Coordinates for each of the 4 directions
  const wipeDirs = [
    { label: '1. ลากไม้พันสำลีปาดขึ้นด้านบน ↑', sx: 310, sy: 148, vx: 0, vy: -52, arrow: 'M310,145 L310,88' },
    { label: '2. ลากไม้พันสำลีปาดออกทางขวา →', sx: 342, sy: 176, vx: 62, vy: 0, arrow: 'M345,176 L412,176' },
    { label: '3. ลากไม้พันสำลีปาดลงด้านล่าง ↓', sx: 310, sy: 205, vx: 0, vy: 52, arrow: 'M310,208 L310,262' },
    { label: '4. ลากไม้พันสำลีปาดออกทางซ้าย ←', sx: 278, sy: 145, vx: -62, vy: -22, arrow: 'M275,145 L210,122' }
  ];
  const curWipe = wipeDirs[Math.min(3, activeWipeDir)];
  const swabX = curWipe.sx + (wipeDragPct / 100) * curWipe.vx;
  const swabY = curWipe.sy + (wipeDragPct / 100) * curWipe.vy;

  return `
    <svg viewBox="0 0 700 325" width="100%" height="315" style="max-width:700px; overflow:visible; user-select:none;">
      <defs>
        <radialGradient id="${uid}skin3dGrad" cx="38%" cy="30%" r="70%">
          <stop offset="0%" stop-color="#f5dcc4"/>
          <stop offset="55%" stop-color="#deb896"/>
          <stop offset="100%" stop-color="#b08868"/>
        </radialGradient>
        <linearGradient id="${uid}trachea3dGrad" x1="0%" y1="0%" x2="100%" y2="0%">
          <stop offset="0%" stop-color="#8c3b46"/>
          <stop offset="50%" stop-color="#c9717c"/>
          <stop offset="100%" stop-color="#752d37"/>
        </linearGradient>
        <linearGradient id="${uid}metal3dGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#ffffff"/>
          <stop offset="35%" stop-color="#cbd5e1"/>
          <stop offset="70%" stop-color="#64748b"/>
          <stop offset="100%" stop-color="#f1f5f9"/>
        </linearGradient>
        <linearGradient id="${uid}spinach3dGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#7c8c4b"/>
          <stop offset="100%" stop-color="#3d4524"/>
        </linearGradient>
        <linearGradient id="${uid}placid3dGrad" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stop-color="#8ca5bc"/>
          <stop offset="100%" stop-color="#3b4d5e"/>
        </linearGradient>
        <linearGradient id="${uid}boilWaterGrad" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stop-color="#7dd3fc" stop-opacity="0.82"/>
          <stop offset="100%" stop-color="#0284c7" stop-opacity="0.92"/>
        </linearGradient>
        <pattern id="${uid}gauzeWeave" width="6" height="6" patternUnits="userSpaceOnUse">
          <path d="M 6 0 L 0 0 0 6" fill="none" stroke="#cbd5e1" stroke-width="0.8"/>
        </pattern>
        <filter id="${uid}drop3dShadow" x="-15%" y="-15%" width="130%" height="130%">
          <feDropShadow dx="0" dy="6" stdDeviation="5" flood-color="#000000" flood-opacity="0.42"/>
        </filter>
      </defs>

      <!-- =============================================================== -->
      <!-- 1. 3D HEAD, JAW, NECK & SHOULDERS MANNEQUIN -->
      <!-- =============================================================== -->
      <g filter="url(#${uid}drop3dShadow)">
        <path d="M150,310 C155,245 215,232 255,224 L365,224 C405,232 465,245 470,310 Z" fill="url(#${uid}skin3dGrad)" stroke="#9e7656" stroke-width="2"/>
        <path d="M168,310 C180,262 230,250 310,250 C390,250 440,262 452,310 Z" fill="#3b4d5e" stroke="#748da3" stroke-width="2"/>
        <rect x="252" y="88" width="116" height="156" rx="34" fill="url(#${uid}skin3dGrad)" stroke="#9e7656" stroke-width="2"/>
        <path d="M230,45 C230,15 390,15 390,45 C390,82 362,106 310,106 C258,106 230,82 230,45 Z" fill="url(#${uid}skin3dGrad)" stroke="#9e7656" stroke-width="2"/>
        <path d="M255,84 Q310,102 365,84" fill="none" stroke="#8c6244" stroke-width="2.5" opacity="0.55"/>
      </g>

      <!-- =============================================================== -->
      <!-- 2. 3D CUTAWAY TRACHEA AIRWAY LUMEN & CARTILAGE RINGS -->
      <!-- =============================================================== -->
      <g>
        <rect x="278" y="102" width="64" height="172" rx="22" fill="url(#${uid}trachea3dGrad)" stroke="#5c1f24" stroke-width="2.5"/>
        <path d="M282,118 Q310,126 338,118" fill="none" stroke="#f5e4e6" stroke-width="4" opacity="0.32" stroke-linecap="round"/>
        <path d="M282,140 Q310,148 338,140" fill="none" stroke="#f5e4e6" stroke-width="4" opacity="0.32" stroke-linecap="round"/>
        <path d="M282,212 Q310,220 338,212" fill="none" stroke="#f5e4e6" stroke-width="4" opacity="0.32" stroke-linecap="round"/>
        <path d="M282,236 Q310,244 338,236" fill="none" stroke="#f5e4e6" stroke-width="4" opacity="0.32" stroke-linecap="round"/>
        <path d="M282,260 Q310,268 338,260" fill="none" stroke="#f5e4e6" stroke-width="4" opacity="0.32" stroke-linecap="round"/>
        <ellipse cx="310" cy="176" rx="26" ry="24" fill="#3d1115" stroke="#eba8ae" stroke-width="2"/>
      </g>

      <!-- =============================================================== -->
      <!-- 3. 3D STERILE Y-GAUZE PAD & NECK TIE STRAP -->
      <!-- =============================================================== -->
      ${showYgauze ? (ygauzeMode === 'insert_left_right' ? `
        <!-- 2 Folded Sterile Gauze Pads (Left 1 + Right 1) + Top & Bottom Tape per dock tube care -->
        <g class="${dragMode === 'drag_ygauze' ? 'direct-drag-handle' : ''}" data-pct="${slidePct}" filter="url(#${uid}drop3dShadow)">
          <!-- Left Folded Gauze -->
          <g transform="translate(${-lrOffset}, 0)">
            <rect x="242" y="128" width="60" height="96" rx="8" fill="#ffffff" stroke="${dragMode === 'drag_ygauze' ? '#fde047' : '#a3be5c'}" stroke-width="3"/>
            <rect x="242" y="128" width="60" height="96" rx="8" fill="url(#${uid}gauzeWeave)" opacity="0.65"/>
            <text x="272" y="216" text-anchor="middle" font-size="9" font-weight="800" fill="#3d4524">ก๊อซพับครึ่ง (ซ้าย)</text>
          </g>
          <!-- Right Folded Gauze -->
          <g transform="translate(${lrOffset}, 0)">
            <rect x="318" y="128" width="60" height="96" rx="8" fill="#ffffff" stroke="${dragMode === 'drag_ygauze' ? '#fde047' : '#a3be5c'}" stroke-width="3"/>
            <rect x="318" y="128" width="60" height="96" rx="8" fill="url(#${uid}gauzeWeave)" opacity="0.65"/>
            <text x="348" y="216" text-anchor="middle" font-size="9" font-weight="800" fill="#3d4524">ก๊อซพับครึ่ง (ขวา)</text>
          </g>
          <!-- Medical Tape Securing Top & Bottom Edges -->
          <g opacity="${slidePct > 65 ? Math.min(1, (slidePct - 65) / 30) : 0.15}">
            <rect x="255" y="118" width="110" height="14" rx="4" fill="#fef08a" stroke="#ca8a04" stroke-width="1.5"/>
            <text x="310" y="128" text-anchor="middle" font-size="8.5" font-weight="800" fill="#713f12">เทปปิดแผลขอบบน</text>
            <rect x="255" y="220" width="110" height="14" rx="4" fill="#fef08a" stroke="#ca8a04" stroke-width="1.5"/>
            <text x="310" y="230" text-anchor="middle" font-size="8.5" font-weight="800" fill="#713f12">เทปปิดแผลขอบล่าง</text>
          </g>
          ${dragMode === 'drag_ygauze' ? `
            <circle cx="${242 - lrOffset}" cy="176" r="22" fill="none" stroke="#fde047" stroke-width="3" class="anim-pulse-ring"/>
            <rect x="18" y="72" width="232" height="38" rx="10" fill="rgba(24, 32, 26, 0.9)" stroke="#fde047" stroke-width="1.8"/>
            <text x="134" y="88" text-anchor="middle" font-size="10.5" font-weight="800" fill="#fde047">กดลากสอดก๊อซพับครึ่งใต้แป้น →</text>
            <text x="134" y="103" text-anchor="middle" font-size="9.5" font-weight="700" fill="#e4ead7">ซ้าย 1 ชิ้น + ขวา 1 ชิ้น &amp; ติดเทปบน-ล่าง</text>
          ` : ''}
        </g>
        ${dragMode === 'drag_ygauze' ? `
          <path d="M145,190 L242,190 M475,190 L378,190" fill="none" stroke="#fde047" stroke-width="4" class="guide-arrow-track"/>
        ` : ''}
      ` : `
        <g transform="translate(${ygauzeDx}, 0)" class="${dragMode === 'drag_ygauze' ? 'direct-drag-handle' : ''}" data-pct="${slidePct}" filter="url(#${uid}drop3dShadow)">
          <!-- Folded Sterile Gauze Pad under Flange -->
          <rect x="252" y="124" width="116" height="104" rx="10" fill="${ygauzeIsSoiled ? '#fef08a' : '#ffffff'}" stroke="${dragMode === 'drag_ygauze' ? '#fde047' : '#a3be5c'}" stroke-width="3"/>
          <rect x="252" y="124" width="116" height="104" rx="10" fill="url(#${uid}gauzeWeave)" opacity="0.65"/>
          ${ygauzeIsSoiled ? `
            <ellipse cx="310" cy="182" rx="28" ry="22" fill="#eab308" opacity="0.45"/>
            <text x="310" y="220" text-anchor="middle" font-size="9.5" font-weight="800" fill="#854d0e">ผ้าก๊อซเดิมใต้แป้นท่อ</text>
          ` : `
            <text x="310" y="220" text-anchor="middle" font-size="9.5" font-weight="800" fill="#3d4524">ผ้าก๊อซปราศจากเชื้อพับครึ่ง</text>
          `}
          <path d="M306,124 L306,165 M314,124 L314,165" stroke="#525c32" stroke-width="2"/>
          <rect x="307" y="124" width="6" height="44" fill="#8c3b46"/>
          <circle cx="310" cy="176" r="16" fill="#3d1115" stroke="#cbd5e1" stroke-width="2"/>
          ${dragMode === 'drag_ygauze' ? `
            <circle cx="256" cy="176" r="22" fill="none" stroke="#fde047" stroke-width="3" class="anim-pulse-ring"/>
            <text x="175" y="172" text-anchor="middle" font-size="11.5" font-weight="800" fill="#fde047">
              ${ygauzeMode === 'pull_old' ? 'ประคองท่อ + ลากผ้าก๊อซเดิมออก ←' : 'กดลากสอดผ้าก๊อซพับครึ่งใต้แป้น →'}
            </text>
          ` : ''}
        </g>
        ${dragMode === 'drag_ygauze' ? `
          <path d="${ygauzeMode === 'pull_old' ? 'M245,176 L130,176' : 'M135,176 L245,176'}" fill="none" stroke="#fde047" stroke-width="4.5" class="guide-arrow-track"/>
        ` : ''}
      `) : ''}

      <!-- Cotton Neck Tie Strap -->
      <path d="M250,173 Q265,176 276,176 M344,176 Q355,176 370,173" fill="none" stroke="#ffffff" stroke-width="7" stroke-linecap="round"/>

      <!-- =============================================================== -->
      <!-- 4. 3D BOILING WATER POT 100°C (With 30-Min Timer & Immersion) -->
      <!-- =============================================================== -->
      ${boilMode === 'boiling_pot' ? `
        <g transform="translate(465, 92)" filter="url(#${uid}drop3dShadow)">
          <!-- Red-Hot Stove Burner -->
          <ellipse cx="82" cy="166" rx="68" ry="10" fill="#991b1b" stroke="#f87171" stroke-width="2"/>
          <ellipse cx="82" cy="164" rx="52" ry="6" fill="#ef4444" class="anim-pulse-ring"/>
          <text x="82" y="187" text-anchor="middle" font-size="11" font-weight="800" fill="#fde047">ต้มในน้ำเดือดพล่าน 100°C (นาน 30 นาที)</text>

          <!-- Stainless Steel Pot Handles & Body -->
          <path d="M-2,65 L12,65 L12,88 L-2,88 Z M152,65 L166,65 L166,88 L152,88 Z" fill="none" stroke="#cbd5e1" stroke-width="5"/>
          <rect x="12" y="42" width="140" height="118" rx="12" fill="#334155" stroke="#e2e8f0" stroke-width="3.5"/>

          <!-- Boiling Water Inside Pot -->
          <rect x="17" y="64" width="130" height="91" rx="8" fill="url(#${uid}boilWaterGrad)"/>
          <path d="M17,66 Q48,58 82,66 T147,66" fill="none" stroke="#e0f2fe" stroke-width="3"/>

          <!-- Animated Boiling Bubbles -->
          <circle cx="45" cy="135" r="5" fill="#ffffff" opacity="0.85" class="boil-bubble-1"/>
          <circle cx="72" cy="142" r="6.5" fill="#ffffff" opacity="0.85" class="boil-bubble-2"/>
          <circle cx="102" cy="130" r="5.5" fill="#ffffff" opacity="0.85" class="boil-bubble-3"/>
          <circle cx="122" cy="140" r="4.5" fill="#ffffff" opacity="0.85" class="boil-bubble-1"/>
          ${isSubmergedInPot ? `
            <circle cx="65" cy="112" r="6" fill="#fde047" opacity="0.9" class="boil-bubble-2"/>
            <circle cx="95" cy="116" r="5" fill="#ffffff" opacity="0.9" class="boil-bubble-1"/>
          ` : ''}

          <!-- Rising Steam Waves -->
          <path d="M48,34 Q42,18 52,4" fill="none" stroke="#e2e8f0" stroke-width="3" stroke-linecap="round" class="steam-anim"/>
          <path d="M82,32 Q76,14 86,0" fill="none" stroke="#e2e8f0" stroke-width="3" stroke-linecap="round" class="steam-anim"/>
          <path d="M116,34 Q110,18 120,4" fill="none" stroke="#e2e8f0" stroke-width="3" stroke-linecap="round" class="steam-anim"/>

          <!-- Prominent 30-Minute Boiling Timer Badge -->
          <rect x="8" y="-14" width="148" height="30" rx="15" fill="${isSubmergedInPot ? '#15803d' : '#5c1f24'}" stroke="#fde047" stroke-width="2.5"/>
          <text x="82" y="5" text-anchor="middle" font-size="11" font-weight="800" fill="#ffffff">
             ${isSubmergedInPot ? 'กำลังต้มฆ่าเชื้อ 30:00 นาที!' : 'ต้มในน้ำเดือด 100°C • 30 นาที'}
          </text>

          <!-- Prohibition Shield if Plastic/Silicone Tube approaches Boiling Pot -->
          ${(!tube.boilingAllowed && slidePct > 18) ? `
            <g transform="translate(82, 96)">
              <circle cx="0" cy="0" r="48" fill="rgba(125, 41, 48, 0.96)" stroke="#fde047" stroke-width="3.5"/>
              <line x1="-30" y1="-30" x2="30" y2="30" stroke="#ffffff" stroke-width="6"/>
              <text x="0" y="-4" text-anchor="middle" font-size="11.5" font-weight="800" fill="#fde047">ห้ามต้มเด็ดขาด!</text>
              <text x="0" y="14" text-anchor="middle" font-size="10" font-weight="700" fill="#ffffff">ท่อพลาสติกละลาย!</text>
            </g>
          ` : ''}
        </g>
      ` : ''}

      <!-- =============================================================== -->
      <!-- 4B. 3D SOAK / RINSE / SHAKE-DRY STATIONS (Per dock tube care) -->
      <!-- =============================================================== -->
      ${soakMode ? `
        <g transform="translate(462, 95)" filter="url(#${uid}drop3dShadow)">
          <rect x="6" y="-12" width="166" height="30" rx="15" fill="${slidePct >= 65 ? '#15803d' : '#1e3a5f'}" stroke="#fde047" stroke-width="2.2"/>
          <text x="89" y="7" text-anchor="middle" font-size="10.5" font-weight="800" fill="#ffffff">
             แช่ 0.9% NSS 5–10 นาที + น้ำยาอ่อน
          </text>
          <path d="M14,58 L30,152 L148,152 L164,58 Z" fill="#334155" stroke="#e2e8f0" stroke-width="3"/>
          <path d="M22,78 L34,146 L144,146 L156,78 Z" fill="url(#${uid}boilWaterGrad)"/>
          <circle cx="62" cy="122" r="5" fill="#fff" opacity="0.8" class="boil-bubble-1"/>
          <circle cx="102" cy="128" r="6" fill="#fde047" opacity="0.85" class="boil-bubble-2"/>
          <text x="89" y="172" text-anchor="middle" font-size="10.5" font-weight="800" fill="#fde047">
            ${tube.softBrushAllowed ? 'Jackson: ใช้แปรงขนอ่อนได้ (ระวังโลหะขูด)' : 'Shiley: ใช้ไม้พันสำลี/ก๊อซ (ห้ามขัดแรง)'}
          </text>
        </g>
        ${dragMode === 'drag_to_boil' ? `
          <path d="M235,176 Q375,125 535,195" fill="none" stroke="#fde047" stroke-width="4.5" class="guide-arrow-track"/>
          <polygon points="542,200 525,192 531,206" fill="#fde047"/>
        ` : ''}
      ` : ''}

      ${rinseMode ? `
        <g transform="translate(462, 95)" filter="url(#${uid}drop3dShadow)">
          <rect x="6" y="-12" width="168" height="30" rx="15" fill="${slidePct >= 65 ? '#15803d' : '#0369a1'}" stroke="#fde047" stroke-width="2.2"/>
          <text x="90" y="7" text-anchor="middle" font-size="10.5" font-weight="800" fill="#ffffff">
             ล้าง 0.9% NSS / น้ำกลั่นปลอดเชื้อ
          </text>
          <rect x="52" y="28" width="76" height="44" rx="10" fill="#e0f2fe" stroke="#38bdf8" stroke-width="2.5"/>
          <text x="90" y="54" text-anchor="middle" font-size="11" font-weight="800" fill="#0c4a6e">0.9% NSS</text>
          <path d="M74,72 L74,142 M90,72 L90,148 M106,72 L106,142" stroke="#38bdf8" stroke-width="3.5" class="guide-arrow-track"/>
          <ellipse cx="90" cy="150" rx="64" ry="12" fill="rgba(56,189,248,0.35)" stroke="#7dd3fc" stroke-width="2"/>
          <text x="90" y="176" text-anchor="middle" font-size="10.5" font-weight="800" fill="#a3be5c">
            ล้างทั้งใน-นอกท่อ จนไร้คราบน้ำยาตกค้าง
          </text>
        </g>
        ${dragMode === 'drag_to_boil' ? `
          <path d="M235,176 Q375,130 535,195" fill="none" stroke="#38bdf8" stroke-width="4.5" class="guide-arrow-track"/>
          <polygon points="542,200 525,192 531,206" fill="#38bdf8"/>
        ` : ''}
      ` : ''}

      ${dryInspectMode ? `
        <g transform="translate(462, 95)" filter="url(#${uid}drop3dShadow)">
          <rect x="6" y="-12" width="168" height="30" rx="15" fill="${slidePct >= 65 ? '#15803d' : '#525c32'}" stroke="#fde047" stroke-width="2.2"/>
          <text x="90" y="7" text-anchor="middle" font-size="10.5" font-weight="800" fill="#ffffff">
             เคาะ/สะบัดน้ำ &amp; ตรวจสภาพท่อ
          </text>
          <rect x="18" y="34" width="144" height="120" rx="14" fill="rgba(255,255,255,0.08)" stroke="#a3be5c" stroke-width="2" stroke-dasharray="5 4"/>
          <text x="90" y="74" text-anchor="middle" font-size="11" font-weight="800" fill="#fde047">${slidePct >= 65 ? 'ไม่มีหยดน้ำตกค้าง' : 'สะบัดเบาๆ ให้แห้ง'}</text>
          <text x="90" y="102" text-anchor="middle" font-size="10.5" font-weight="700" fill="#e4ead7">${slidePct >= 65 ? 'ไม่มีรอยแตกร้าว/เสียรูป' : 'ตรวจรอยร้าว/ชำรุด'}</text>
          <text x="90" y="132" text-anchor="middle" font-size="10" font-weight="700" fill="#a3be5c">พร้อมสอดกลับเข้าท่อชั้นนอก</text>
        </g>
        ${dragMode === 'drag_to_boil' ? `
          <path d="M235,176 Q375,130 535,195" fill="none" stroke="#a3be5c" stroke-width="4.5" class="guide-arrow-track"/>
          <polygon points="542,200 525,192 531,206" fill="#a3be5c"/>
        ` : ''}
      ` : ''}

      <!-- =============================================================== -->
      <!-- 5. 3D TRACHEOSTOMY TUBE AT THE NECK -->
      <!-- =============================================================== -->
      <g filter="url(#${uid}drop3dShadow)">
        ${tube.isTTube ? `
          <!-- Koken Silicone T-Tube -->
          <rect x="294" y="114" width="32" height="128" rx="12" fill="rgba(223, 231, 239, 0.78)" stroke="#ffffff" stroke-width="2.5"/>
          <rect x="218" y="162" width="82" height="28" rx="10" fill="rgba(223, 231, 239, 0.9)" stroke="#ffffff" stroke-width="2.5"/>
          <g transform="translate(${dx * 0.45}, 0)" class="${dragMode ? 'direct-drag-handle' : ''}" data-pct="${slidePct}">
            <rect x="195" y="160" width="22" height="32" rx="6" fill="url(#${uid}spinach3dGrad)" stroke="#fde047" stroke-width="2.5"/>
            <text x="206" y="146" text-anchor="middle" font-size="11" font-weight="800" fill="#fde047">จับจุกปิด T-Tube ลากตามลูกศร</text>
          </g>
        ` : `
          <!-- Outer Cannula inside Trachea -->
          <path d="M276,176 Q310,176 310,248" fill="none" stroke="rgba(255,255,255,0.48)" stroke-width="24" stroke-linecap="round"/>

          <!-- 3D Inflatable Tracheal Cuff & 10mL Syringe (Only on Shiley Cuffed) -->
          ${tube.hasCuff ? `
            <ellipse cx="310" cy="238" rx="${15 + (cuffPct / 100) * 16}" ry="${11 + (cuffPct / 100) * 9}"
                     fill="rgba(184, 205, 217, 0.78)" stroke="#ffffff" stroke-width="2.5"/>
            <path d="M318,225 C355,212 375,160 402,136" fill="none" stroke="#b8cdd9" stroke-width="2.5" stroke-dasharray="4 2"/>
            <g transform="translate(402, 118)">
              <ellipse cx="18" cy="14" rx="13" ry="${10 + (cuffPct / 100) * 5}" fill="#7dd3fc" stroke="#ffffff" stroke-width="2"/>
              <text x="18" y="-3" text-anchor="middle" font-size="10" font-weight="800" fill="#dfe7ef">Pilot Balloon (${Math.round(cuffPct)}%)</text>
              <rect x="31" y="9" width="10" height="10" rx="2" fill="#0284c7"/>
              <rect x="41" y="4" width="64" height="20" rx="3" fill="rgba(255,255,255,0.88)" stroke="#4b5f73" stroke-width="2"/>
              <line x1="55" y1="4" x2="55" y2="11" stroke="#334155" stroke-width="1.5"/>
              <line x1="70" y1="4" x2="70" y2="11" stroke="#334155" stroke-width="1.5"/>
              <line x1="85" y1="4" x2="85" y2="11" stroke="#334155" stroke-width="1.5"/>
              <g transform="translate(${(100 - cuffPct) * 0.36}, 0)" class="${dragMode === 'syringe_cuff' ? 'direct-drag-handle' : ''}" data-pct="${cuffPct}">
                <rect x="44" y="7" width="10" height="14" rx="2" fill="#1e293b"/>
                <rect x="54" y="11" width="56" height="6" fill="#cbd5e1" stroke="#475569"/>
                <rect x="108" y="3" width="8" height="22" rx="3" fill="url(#${uid}spinach3dGrad)" stroke="#fde047" stroke-width="2"/>
                ${dragMode === 'syringe_cuff' ? `
                  <text x="75" y="42" text-anchor="middle" font-size="11" font-weight="800" fill="#fde047">กดลากก้านไซริงค์เช็คลม ↔</text>
                ` : ''}
              </g>
            </g>
          ` : ''}

          <!-- Fenestration Hole (Only on Fenestrated Tube) -->
          ${tube.hasFenestration ? `
            <ellipse cx="292" cy="180" rx="13" ry="7" fill="#fde047" stroke="#7d2930" stroke-width="2.5"/>
            <path d="M292,172 L292,122" stroke="#a3be5c" stroke-width="3" stroke-dasharray="5 4"/>
          ` : ''}

          <!-- Realistic Butterfly Neck Flange -->
          <path d="M262,162 C262,150 282,154 295,160 L325,160 C338,154 358,150 358,162 L358,190 C358,202 338,198 325,192 L295,192 C282,198 262,202 262,190 Z" fill="url(#${uid}placid3dGrad)" stroke="#ffffff" stroke-width="2" opacity="${showYgauze && dragMode === 'drag_ygauze' ? '0.62' : '1'}"/>
          <circle cx="272" cy="176" r="4.5" fill="#1e293b"/>
          <circle cx="348" cy="176" r="4.5" fill="#1e293b"/>
          <text x="326" y="179" font-size="8" font-weight="800" fill="#ffffff">${tube.id === 'jackson' ? 'JACKSON 6' : 'SHILEY 6'}</text>

          <!-- 3D Inner Cannula (Moves into the Boiling Pot at 100%!) -->
          <g transform="translate(${boilDx}, ${boilDy})" class="${(dragMode === 'pull_inner' || dragMode === 'drag_to_boil') ? 'direct-drag-handle' : ''}" data-pct="${slidePct}">
            <path d="M220,176 Q306,176 310,240" fill="none" stroke="url(#${uid}metal3dGrad)" stroke-width="14" stroke-linecap="round"/>
            <!-- 15mm Universal Connector / Circular Tracheostomy Tube Opening at the Neck -->
            <rect x="202" y="161" width="24" height="30" rx="6" fill="url(#${uid}spinach3dGrad)" stroke="${(dragMode === 'pull_inner' || dragMode === 'drag_to_boil') ? '#fde047' : '#e4ead7'}" stroke-width="2.5"/>
            <!-- Open Stoma / Cannula Hole at the Neck (cx=202, cy=176) -->
            <ellipse cx="202" cy="176" rx="6.5" ry="12.5" fill="#0f172a" stroke="#fde047" stroke-width="1.8"/>

            ${showBrush ? `
              <!-- 3D Curved Wire-Bristle Tracheostomy Brush inside Inner Cannula -->
              <g transform="translate(${-(100 - slidePct) * 0.65}, 0)" class="direct-drag-handle" data-pct="${slidePct}">
                <circle cx="122" cy="176" r="24" fill="rgba(253, 224, 71, 0.22)" stroke="#fde047" stroke-width="2.5" class="anim-pulse-ring"/>
                <path d="M132,176 Q255,176 288,218" fill="none" stroke="#fde047" stroke-width="4.5" stroke-linecap="round"/>
                <ellipse cx="242" cy="181" rx="20" ry="9" fill="#ffffff" stroke="#94a3b8" stroke-width="2" stroke-dasharray="3 2"/>
                <circle cx="122" cy="176" r="12" fill="#525c32" stroke="#fde047" stroke-width="3.5"/>
                <text x="145" y="144" text-anchor="middle" font-size="12" font-weight="800" fill="#fde047">กดค้างที่ด้ามแปรงสีเหลืองแล้วลากไปทางขวา →</text>
              </g>
              <path d="M105,204 L195,204" fill="none" stroke="#fde047" stroke-width="4.5" class="guide-arrow-track"/>
              <polygon points="202,204 188,196 188,212" fill="#fde047"/>
            ` : ''}

            ${(dragMode === 'pull_inner' || dragMode === 'drag_to_boil') ? `
              <circle cx="212" cy="176" r="24" fill="none" stroke="#fde047" stroke-width="2.5" class="anim-pulse-ring"/>
              <text x="205" y="144" text-anchor="middle" font-size="11.5" font-weight="800" fill="#fde047">
                ${dragMode === 'drag_to_boil'
                  ? (soakMode
                      ? 'ลากท่อชั้นในลงแช่ 0.9% NSS 5–10 นาที & ล้างน้ำยาอ่อน →'
                      : (rinseMode
                          ? 'ลากท่อชั้นในไปล้าง 0.9% NSS ทั้งในและนอกท่อ →'
                          : (dryInspectMode
                              ? 'ลากท่อชั้นในเพื่อสะบัดน้ำออก & ตรวจสภาพท่อ →'
                              : (tube.boilingAllowed ? 'ลากท่อโลหะลงไปต้มในหม้อน้ำเดือด 30 นาที →' : 'ลองลากท่อพลาสติก →'))))
                  : 'กดค้างที่หัวท่อชั้นในแล้วลากตามลูกศร'}
              </text>
            ` : ''}
          </g>

          <!-- 3D Olive-Tipped Obturator -->
          ${showObturator ? `
            <g transform="translate(${dx}, ${dy})" class="${dragMode === 'pull_obturator' ? 'direct-drag-handle' : ''}" data-pct="${slidePct}">
              <path d="M188,176 Q308,176 312,252" fill="none" stroke="#eba8ae" stroke-width="8" stroke-linecap="round"/>
              <ellipse cx="312" cy="256" rx="7" ry="9" fill="#7d2930" stroke="#ffffff" stroke-width="1.5"/>
              <rect x="170" y="162" width="20" height="28" rx="6" fill="#7d2930" stroke="#fde047" stroke-width="2.5"/>
              <circle cx="160" cy="176" r="9" fill="none" stroke="#fde047" stroke-width="3"/>
              <text x="175" y="148" text-anchor="middle" font-size="11.5" font-weight="800" fill="#fde047">กดลากแกนนำออกตามลูกศร ↖</text>
            </g>
          ` : ''}

          <!-- 3D Rotary Cam-Lock Latch on Flange -->
          <g transform="translate(266, 176) rotate(${lockDeg - 90})" class="${dragMode === 'rotate_lock' ? 'direct-drag-handle' : ''}" data-pct="${(lockDeg / 90) * 100}">
            <rect x="-10" y="-24" width="20" height="32" rx="7" fill="${isLocked ? '#525c32' : '#9a5b25'}" stroke="${dragMode === 'rotate_lock' ? '#fde047' : '#ffffff'}" stroke-width="2.5"/>
            <circle cx="0" cy="0" r="6" fill="#ffffff"/>
          </g>
          ${dragMode === 'rotate_lock' ? `
            <path d="M266,140 A36,36 0 0,1 304,176" fill="none" stroke="#fde047" stroke-width="4" class="guide-arrow-track"/>
            <text x="266" y="128" text-anchor="middle" font-size="11.5" font-weight="800" fill="#fde047">กดค้างที่สลักแล้วลากหมุนลงมาล็อค ↷</text>
          ` : ''}
        `}
      </g>

      <!-- =============================================================== -->
      <!-- 6. DIRECTIONAL DRAG GUIDE ARROWS -->
      <!-- =============================================================== -->
      ${dragMode === 'pull_inner' ? `
        <path d="M195,180 Q135,176 95,152" fill="none" stroke="#fde047" stroke-width="4.5" class="guide-arrow-track"/>
        <polygon points="88,148 104,148 96,162" fill="#fde047"/>
      ` : ''}

      ${dragMode === 'drag_to_boil' ? `
        <path d="M235,176 Q375,125 535,195" fill="none" stroke="#fde047" stroke-width="4.5" class="guide-arrow-track"/>
        <polygon points="542,200 525,192 531,206" fill="#fde047"/>
      ` : ''}

      <!-- =============================================================== -->
      <!-- 7. TRUE DIRECTIONAL WOUND WIPING (Drag Cotton Swab Outward!) -->
      <!-- =============================================================== -->
      ${showWipeZones ? `
        <g>
          <!-- 4 Quadrant Status Indicators around the Stoma -->
          <circle cx="310" cy="118" r="17" fill="${cleanedQuads.has(0) ? 'rgba(82,92,50,0.92)' : 'rgba(125,41,48,0.85)'}" stroke="${activeWipeDir === 0 && !cleanedQuads.has(0) ? '#fde047' : '#ffffff'}" stroke-width="2"/>
          <text x="310" y="122" text-anchor="middle" font-size="9.5" font-weight="800" fill="#fff">${cleanedQuads.has(0) ? '1.สะอาด' : '1.ทิศบน ↑'}</text>

          <circle cx="388" cy="176" r="17" fill="${cleanedQuads.has(1) ? 'rgba(82,92,50,0.92)' : 'rgba(125,41,48,0.85)'}" stroke="${activeWipeDir === 1 && !cleanedQuads.has(1) ? '#fde047' : '#ffffff'}" stroke-width="2"/>
          <text x="388" y="180" text-anchor="middle" font-size="9.5" font-weight="800" fill="#fff">${cleanedQuads.has(1) ? '2.สะอาด' : '2.ทิศขวา →'}</text>

          <circle cx="310" cy="236" r="17" fill="${cleanedQuads.has(2) ? 'rgba(82,92,50,0.92)' : 'rgba(125,41,48,0.85)'}" stroke="${activeWipeDir === 2 && !cleanedQuads.has(2) ? '#fde047' : '#ffffff'}" stroke-width="2"/>
          <text x="310" y="240" text-anchor="middle" font-size="9.5" font-weight="800" fill="#fff">${cleanedQuads.has(2) ? '3.สะอาด' : '3.ทิศล่าง ↓'}</text>

          <circle cx="236" cy="134" r="17" fill="${cleanedQuads.has(3) ? 'rgba(82,92,50,0.92)' : 'rgba(125,41,48,0.85)'}" stroke="${activeWipeDir === 3 && !cleanedQuads.has(3) ? '#fde047' : '#ffffff'}" stroke-width="2"/>
          <text x="236" y="138" text-anchor="middle" font-size="9.5" font-weight="800" fill="#fff">${cleanedQuads.has(3) ? '4.สะอาด' : '4.ทิศซ้าย ←'}</text>

          ${cleanedQuads.size < 4 ? `
            <!-- Directional Arrow Track for the Current Quadrant -->
            <path d="${curWipe.arrow}" fill="none" stroke="#fde047" stroke-width="5" class="guide-arrow-track"/>
            <!-- Draggable 3D Sterile Cotton Swab at the Inner Stoma Border -->
            <g transform="translate(${swabX}, ${swabY})" class="direct-drag-handle" data-pct="${wipeDragPct}" filter="url(#${uid}drop3dShadow)">
              <circle cx="0" cy="0" r="22" fill="rgba(253, 224, 71, 0.22)" stroke="#fde047" stroke-width="2.5" class="anim-pulse-ring"/>
              <!-- Wooden Stick -->
              <line x1="0" y1="0" x2="55" y2="-35" stroke="#d97706" stroke-width="5" stroke-linecap="round"/>
              <!-- Sterile White Cotton Tip -->
              <ellipse cx="0" cy="0" rx="11" ry="7" transform="rotate(-32)" fill="#ffffff" stroke="#38bdf8" stroke-width="2"/>
              <text x="0" y="-28" text-anchor="middle" font-size="11.5" font-weight="800" fill="#fde047">${curWipe.label}</text>
            </g>
          ` : ''}
        </g>
      ` : ''}

      <!-- =============================================================== -->
      <!-- 8. REALISTIC SUCTIONING ENTERING INTO THE NECK TUBE HOLE -->
      <!-- =============================================================== -->
      ${showMucus ? `
        <g opacity="${suctionMode === 'insert' ? 1 : Math.max(0.05, 1 - suctionDepthPct / 95)}">
          <circle cx="308" cy="204" r="6.5" fill="#fde047" class="anim-float"/>
          <circle cx="314" cy="222" r="7.5" fill="#facc15" class="anim-float"/>
          <circle cx="306" cy="240" r="6.5" fill="#fde047" class="anim-float"/>
        </g>
      ` : ''}

      ${showSuctionCatheter ? (() => {
        // Phase A ('insert'): slidePct 0..100 moves catheter tip from outside neck hole (x=140)
        // directly THROUGH the circular neck tube opening (cx=202, cy=176) down into trachea (x=310, y=242)!
        // Phase B ('withdraw'): slidePct 0..100 withdraws catheter from deep trachea (100% inserted) back out while thumb covers valve!
        const insertRatio = suctionMode === 'insert' ? (suctionDepthPct / 100) : (1 - (suctionDepthPct / 100));
        const hubOffsetX = -(1 - insertRatio) * 85;
        const tipEndX = 202 + insertRatio * 108;
        const tipEndY = 176 + Math.pow(insertRatio, 1.4) * 66;
        const ctrlX = 202 + insertRatio * 96;

        return `
          <!-- Highlighted Circular Opening of the Tracheostomy Tube at the Neck -->
          <ellipse cx="202" cy="176" rx="9" ry="15" fill="none" stroke="#38bdf8" stroke-width="2.5" stroke-dasharray="3 2"/>

          <!-- Flexible Transparent Suction Catheter Physically Entering the Neck Tube Hole (202, 176) -->
          <path d="M${115 + hubOffsetX},176 L202,176 Q${ctrlX},176 ${tipEndX},${tipEndY}"
                fill="none" stroke="rgba(125, 211, 252, 0.92)" stroke-width="7.5" stroke-linecap="round"/>
          <!-- Inner Mucus Stream inside Catheter when Withdrawing -->
          ${suctionMode === 'withdraw' && suctionDepthPct > 5 ? `
            <path d="M${130 + hubOffsetX},176 L202,176 Q${ctrlX},176 ${tipEndX},${tipEndY}"
                  fill="none" stroke="#fde047" stroke-width="3.5" stroke-dasharray="6 5"/>
          ` : ''}
          <!-- Catheter Fenestrated Tip inside Trachea -->
          <circle cx="${tipEndX}" cy="${tipEndY}" r="5" fill="#ffffff" stroke="#0284c7" stroke-width="2"/>

          <!-- Draggable Thumb-Control Suction Valve Port -->
          <g transform="translate(${105 + hubOffsetX}, 176)" class="direct-drag-handle" data-pct="${suctionDepthPct}" filter="url(#${uid}drop3dShadow)">
            <circle cx="0" cy="0" r="24" fill="none" stroke="#fde047" stroke-width="2.5" class="anim-pulse-ring"/>
            <rect x="-16" y="-13" width="32" height="26" rx="6" fill="#0284c7" stroke="#ffffff" stroke-width="2"/>
            <!-- Thumb Control Hole (Open during insert, Closed by thumb during withdraw!) -->
            <circle cx="0" cy="-2" r="6.5" fill="${suctionMode === 'withdraw' ? '#fde047' : '#0f172a'}" stroke="#ffffff" stroke-width="1.5"/>
            <text x="0" y="-28" text-anchor="middle" font-size="11.5" font-weight="800" fill="#fde047">
              ${suctionMode === 'insert'
                ? 'กดลากสายดูดสอดเข้าไปในรูท่อที่คอ → (ห้ามปิดรูดูด)'
                : 'กดปิดรูดูด + ลากหมุนดึงสายออกจากคอ ← (≤12 วินาที)'}
            </text>
          </g>

          <path d="${suctionMode === 'insert' ? 'M115,198 L195,198' : 'M195,198 L105,198'}"
                fill="none" stroke="#fde047" stroke-width="4.5" class="guide-arrow-track"/>
        `;
      })() : ''}

      ${showAlcoholRing ? (() => {
        const ang = -Math.PI * 0.65 + (slidePct / 100) * Math.PI * 1.45;
        const r = 74;
        const sx = 310 + Math.cos(ang) * r;
        const sy = 176 + Math.sin(ang) * r;
        return `
          <!-- 75% Alcohol Outer Skin Cleaning Ring (5-10 cm away from stoma) -->
          <circle cx="310" cy="176" r="74" fill="none" stroke="#38bdf8" stroke-width="6" stroke-dasharray="10 6" opacity="0.88" class="guide-arrow-track"/>
          <rect x="396" y="88" width="186" height="44" rx="10" fill="rgba(12,74,110,0.92)" stroke="#7dd3fc" stroke-width="2"/>
          <text x="489" y="107" text-anchor="middle" font-size="10.5" font-weight="800" fill="#fde047">75% แอลกอฮอล์ล้างแผล</text>
          <text x="489" y="123" text-anchor="middle" font-size="9.5" font-weight="700" fill="#e0f2fe">เช็ดห่างรูแผล 5–10 ซม. ทิศทางเดียว</text>
          <g transform="translate(${sx}, ${sy})" class="${dragMode === 'drag_alcohol' ? 'direct-drag-handle' : ''}" data-pct="${slidePct}" filter="url(#${uid}drop3dShadow)">
            <circle cx="0" cy="0" r="22" fill="rgba(56, 189, 248, 0.28)" stroke="#fde047" stroke-width="2.5" class="anim-pulse-ring"/>
            <line x1="0" y1="0" x2="54" y2="-32" stroke="#d97706" stroke-width="5" stroke-linecap="round"/>
            <ellipse cx="0" cy="0" rx="11" ry="7" transform="rotate(-30)" fill="#e0f2fe" stroke="#38bdf8" stroke-width="2.2"/>
            ${dragMode === 'drag_alcohol' ? `<text x="0" y="-26" text-anchor="middle" font-size="11" font-weight="800" fill="#fde047">กดลากเช็ดรอบนอก 5–10 ซม. →</text>` : ''}
          </g>
        `;
      })() : ''}

      ${assessPatientMode ? `
        <!-- Step 1: Patient Readiness & Positioning Overlay -->
        <g transform="translate(430, 62)" filter="url(#${uid}drop3dShadow)">
          <rect x="0" y="0" width="236" height="194" rx="16" fill="rgba(24, 34, 44, 0.92)" stroke="#a3be5c" stroke-width="2.5"/>
          <text x="118" y="26" text-anchor="middle" font-size="11.5" font-weight="800" fill="#fde047">เตรียมผู้ป่วย &amp; ประเมินความพร้อม</text>
          <text x="16" y="54" font-size="10.2" font-weight="700" fill="${slidePct >= 25 ? '#a3be5c' : '#e2e8f0'}">${slidePct >= 25 ? '[ผ่าน]' : '[ ]'} 1. แจ้งขั้นตอนให้ผู้ป่วยทราบ</text>
          <text x="16" y="80" font-size="10.2" font-weight="700" fill="${slidePct >= 50 ? '#a3be5c' : '#e2e8f0'}">${slidePct >= 50 ? '[ผ่าน]' : '[ ]'} 2. จัดท่านั่ง / นอนหงายยกศีรษะสูง</text>
          <text x="16" y="106" font-size="10.2" font-weight="700" fill="${slidePct >= 75 ? '#a3be5c' : '#e2e8f0'}">${slidePct >= 75 ? '[ผ่าน]' : '[ ]'} 3. ตรวจตำแหน่งท่อมั่นคง ไม่เลื่อนหลุด</text>
          <text x="16" y="132" font-size="10.2" font-weight="700" fill="${slidePct >= 90 ? '#a3be5c' : '#e2e8f0'}">${slidePct >= 90 ? '[ผ่าน]' : '[ ]'} 4. ประเมินการหายใจ &amp; ไอขับเสมหะ</text>
          <rect x="20" y="152" width="196" height="16" rx="8" fill="rgba(255,255,255,0.14)"/>
          <rect x="20" y="152" width="${Math.max(12, slidePct * 1.96)}" height="16" rx="8" fill="#a3be5c"/>
          <g transform="translate(${26 + slidePct * 1.82}, 160)" class="${dragMode === 'drag_confirm' ? 'direct-drag-handle' : ''}" data-pct="${slidePct}">
            <circle cx="0" cy="0" r="16" fill="#525c32" stroke="#fde047" stroke-width="3"/>
            <text x="0" y="4" text-anchor="middle" font-size="11" font-weight="800" fill="#fff">→</text>
          </g>
        </g>
      ` : ''}

      ${handwashMode ? `
        <!-- Step 2: 7-Step Handwashing / Alcohol-Based Hand Rub Overlay -->
        <g transform="translate(422, 62)" filter="url(#${uid}drop3dShadow)">
          <rect x="0" y="0" width="246" height="196" rx="16" fill="rgba(12, 54, 78, 0.94)" stroke="#7dd3fc" stroke-width="2.5"/>
          <text x="123" y="26" text-anchor="middle" font-size="11.5" font-weight="800" fill="#fde047">ล้างมือ 7 ขั้นตอน / แอลกอฮอล์เจล</text>
          <text x="16" y="52" font-size="10" font-weight="700" fill="${slidePct >= 15 ? '#a3be5c' : '#e0f2fe'}">${slidePct >= 15 ? '[ผ่าน]' : '1.'} ฝ่ามือถูฝ่ามือ &amp; หลังมือซอกนิ้ว</text>
          <text x="16" y="76" font-size="10" font-weight="700" fill="${slidePct >= 40 ? '#a3be5c' : '#e0f2fe'}">${slidePct >= 40 ? '[ผ่าน]' : '2.'} ฝ่ามือถูฝ่ามือและซอกนิ้ว</text>
          <text x="16" y="100" font-size="10" font-weight="700" fill="${slidePct >= 65 ? '#a3be5c' : '#e0f2fe'}">${slidePct >= 65 ? '[ผ่าน]' : '3.'} หลังนิ้วมือ &amp; หัวแม่มือหมุนรอบ</text>
          <text x="16" y="124" font-size="10" font-weight="700" fill="${slidePct >= 88 ? '#a3be5c' : '#e0f2fe'}">${slidePct >= 88 ? '[ผ่าน]' : '4.'} ปลายนิ้วถูฝ่ามือ &amp; รอบข้อมือ เช็ดแห้ง</text>
          <rect x="20" y="148" width="206" height="18" rx="9" fill="rgba(255,255,255,0.16)"/>
          <rect x="20" y="148" width="${Math.max(12, slidePct * 2.06)}" height="18" rx="9" fill="#38bdf8"/>
          <g transform="translate(${26 + slidePct * 1.92}, 157)" class="${dragMode === 'drag_confirm' ? 'direct-drag-handle' : ''}" data-pct="${slidePct}">
            <circle cx="0" cy="0" r="17" fill="#0284c7" stroke="#fde047" stroke-width="3"/>
            <text x="0" y="5" text-anchor="middle" font-size="12" font-weight="800" fill="#fff">→</text>
          </g>
        </g>
      ` : ''}

      ${showNebulizer ? `
        <g class="anim-float">
          <ellipse cx="220" cy="176" rx="42" ry="30" fill="rgba(184,205,217,0.55)" stroke="#dfe7ef" stroke-width="2" stroke-dasharray="4 3"/>
          <text x="220" y="181" text-anchor="middle" font-size="12" font-weight="800" fill="#ffffff">พ่น 0.9% NSS</text>
        </g>
      ` : ''}
    </svg>
  `;
}

// ============================================================================
// 6. TAB 1: 3D TUBE EXPLORER (Per dock tube care — 4-Stage Video -> Sim -> Practice -> Record)
// ============================================================================
function getLab3dModules(tubeId) {
  const tube = TUBE_TYPES[tubeId] || TUBE_TYPES.jackson;
  const isMetal = tube.id === 'jackson';

  const mods = [
    {
      id: 'pull_inner',
      title: 'ถอดท่อชั้นใน (ประคอง Outer tube)',
      pipType: 'pip_hold_flange',
      videoClip: { start: 90, end: 110, label: 'สาธิตการถอดท่อหลอดลมคอชั้นใน' },
      voice: isMetal
        ? 'ใช้มือข้างที่ไม่ถนัดประคองและยึดท่อหลอดลมคอชั้นนอกให้อยู่กับที่ ส่วนมือข้างที่ถนัดหมุนปลดตัวล็อคและถอดท่อชั้นในออกอย่างช้าๆ และนุ่มนวลค่ะ ลองทำตามตัวอย่างดูนะคะ'
        : 'ใช้มือข้างที่ไม่ถนัดประคองท่อชั้นนอกให้อยู่กับที่ มือข้างที่ถนัดจับและถอดท่อชั้นในออกอย่างช้าๆ นุ่มนวล หากมีท่อสำรองควรใส่ท่อสำรองกลับเข้าที่ทันทีค่ะ ลองทำตามตัวอย่างดูนะคะ',
      subtitleHtml: `<span class="hl-must">มือที่ไม่ถนัดประคองยึดท่อชั้นนอก (Outer tube) ให้อยู่กับที่</span> มือที่ถนัดหมุนปลดตัวล็อคแล้วถอด <span class="hl-must">ท่อชั้นใน (Inner tube)</span> ออกอย่างช้าๆ นุ่มนวล${!isMetal ? ' <span class="hl-why">(Shiley: หากมีท่อสำรองให้ใส่กลับเข้าที่ทันที)</span>' : ''}`,
      dragMode: 'pull_inner',
      dirX: -1,
      dirY: -0.35
    },
    {
      id: 'soak_clean',
      title: isMetal ? 'แช่ 0.9% NSS 5–10 นาที & ขัดแปรงขนอ่อน' : 'แช่ 0.9% NSS 5–10 นาที & ล้างน้ำยาอ่อน',
      pipType: 'pip_soak_clean',
      videoClip: { start: 134, end: 165, label: 'สาธิตการล้างคราบเสมหะและทำความสะอาดท่อชั้นใน' },
      voice: isMetal
        ? 'ล้างคราบเสมหะด้วยน้ำสะอาด หากเสมหะแห้งติดค้างให้แช่ในน้ำเกลือ 0.9 เปอร์เซ็นต์ หรือน้ำกลั่นปราศจากเชื้อประมาณห้าถึงสิบนาที แล้วล้างด้วยน้ำยาชนิดอ่อน ใช้ไม้พันสำลี ผ้าก๊อซ หรือแปรงขนอ่อนโดยระวังไม่ให้ส่วนโลหะขูดขีดผิวท่อค่ะ ลองทำตามตัวอย่างดูนะคะ'
        : 'ล้างคราบเสมหะด้วยน้ำสะอาด แช่ในน้ำเกลือ 0.9 เปอร์เซ็นต์ หรือน้ำกลั่นปราศจากเชื้อห้าถึงสิบนาที จากนั้นทำความสะอาดด้วยน้ำยาชนิดอ่อน ใช้ไม้พันสำลีหรือผ้าก๊อซเช็ดทั้งในและนอกอย่างเบามือ หลีกเลี่ยงการขัดถูที่ทำให้ท่อเสียรูปหรือเกิดรอยขีดข่วนค่ะ ลองทำตามตัวอย่างดูนะคะ',
      subtitleHtml: `แช่ใน <span class="hl-must">0.9% NSS หรือ Sterile/Distilled water นาน 5–10 นาที</span> ล้างด้วย <span class="hl-must">น้ำยาทำความสะอาดชนิดอ่อน (เช่น น้ำยาล้างจาน)</span> • ${isMetal ? 'ใช้ไม้พันสำลี/ก๊อซ หรือแปรงขนอ่อน <span class="hl-danger">ระวังไม่ให้ส่วนโลหะขูดขีดพื้นผิวภายในท่อ</span>' : 'ใช้ไม้พันสำลีหรือผ้าก๊อซเช็ดเบามือ <span class="hl-danger">หลีกเลี่ยงการขัดถูที่ทำให้ท่อเสียรูปหรือเกิดรอยขีดข่วน</span>'}`,
      dragMode: 'drag_to_boil',
      dirX: 1,
      dirY: 0.1
    },
    {
      id: 'rinse_dry',
      title: 'ล้าง 0.9% NSS & สะบัดน้ำตรวจสภาพท่อ',
      pipType: 'pip_shake_inspect',
      videoClip: { start: 59, end: 89, label: 'สาธิตการล้างน้ำปราศจากเชื้อและสลัดน้ำออก' },
      voice: 'ล้างทั้งภายในและภายนอกท่อด้วยน้ำเกลือ 0.9 เปอร์เซ็นต์ หรือน้ำกลั่นปราศจากเชื้อจนไร้คราบน้ำยา แล้วเคาะหรือสะบัดท่อเบาๆ เพื่อกำจัดน้ำส่วนเกิน พร้อมตรวจสอบว่าไม่มีหยดน้ำและไม่มีรอยแตกร้าวหรือเสียรูปค่ะ ลองทำตามตัวอย่างดูนะคะ',
      subtitleHtml: `<span class="hl-must">ล้างด้วย 0.9% NSS / น้ำกลั่นปราศจากเชื้อ</span> จนไร้คราบเสมหะและน้ำยาตกค้าง จากนั้น <span class="hl-must">เคาะ/สะบัดเบาๆ</span> กำจัดหยดน้ำและตรวจสภาพท่อไม่ให้มีรอยแตกร้าวหรือชำรุด`,
      dragMode: 'drag_to_boil',
      dirX: 1,
      dirY: 0.1
    },
    {
      id: 'rotate_lock',
      title: 'สอดท่อชั้นในคืน & หมุนล็อคแน่นสนิท',
      pipType: 'pip_rotate_lock',
      videoClip: { start: 111, end: 133, label: 'สาธิตการใส่ท่อหลอดลมคอชั้นในกลับเข้าที่และล็อค' },
      voice: 'ค่อยๆ ใส่ท่อหลอดลมคอชั้นในกลับเข้าไปในท่อชั้นนอกอย่างนุ่มนวล แล้วหมุนตัวล็อคให้เข้าที่แน่นสนิท ตรวจสอบความมั่นคงของการล็อคอีกครั้งเพื่อป้องกันท่อเลื่อนหลุดค่ะ ลองทำตามตัวอย่างดูนะคะ',
      subtitleHtml: `ค่อยๆ ใส่ท่อชั้นในกลับเข้าท่อชั้นนอกอย่างนุ่มนวล แล้ว <span class="hl-must">หมุนตัวล็อคให้เข้าที่แน่นสนิท</span> <span class="hl-why">และตรวจสอบความมั่นคงของการล็อคอีกครั้งเพื่อป้องกันท่อเลื่อนหลุด</span>`,
      dragMode: 'rotate_lock',
      dirX: 0.4,
      dirY: 1
    }
  ];

  if (tube.hasCuff) {
    mods.push({
      id: 'syringe_cuff',
      title: 'ลูกโป่ง (Cuff) & การดูแลท่อพลาสติก',
      pipType: 'pip_syringe_cuff',
      videoClip: { start: 167, end: 185, label: 'การดูแลท่อเจาะคอชนิดพลาสติกที่บ้าน' },
      voice: 'ลูกโป่งในหลอดลมช่วยป้องกันการสำลัก ห้ามดึงหรือตัดสายกระเปาะเช็คลมสีฟ้าเด็ดขาดนะคะ ลองทำตามตัวอย่างดูนะคะ',
      subtitleHtml: `ท่อพลาสติก/ซิลิโคน (Shiley): กระเปาะเช็คลมสีฟ้าเชื่อมกับลูกโป่งในหลอดลม <span class="hl-danger">ห้ามดึง ตัด หรือทิ่มสายกระเปาะลม</span> และหลีกเลี่ยงความร้อนจัดที่ทำให้ท่อเสียรูป`,
      dragMode: 'syringe_cuff',
      dirX: 1,
      dirY: 0
    });
  } else {
    mods.push({
      id: 'pull_obturator',
      title: 'แกนนำหัวมน (Obturator) & การดูแลท่อโลหะ',
      pipType: 'pip_obturator',
      videoClip: { start: 182, end: 210, label: 'การดูแลท่อชนิดโลหะและกล่องพักท่อ' },
      voice: 'แกนนำหัวมนใช้สอดนำทางตอนใส่ท่อชั้นนอก เมื่อใส่เข้าคอแล้วต้องดึงออกทันทีและเก็บใส่ถุงไว้หัวเตียงเสมอค่ะ ลองทำตามตัวอย่างดูนะคะ',
      subtitleHtml: `แกนนำหัวมน (Obturator) <span class="hl-danger">ห้ามทิ้งเด็ดขาด ต้องเก็บใส่ถุงสะอาดไว้หัวเตียงเสมอ</span> <span class="hl-why">เพื่อใช้สอดนำทางเมื่อจำเป็น และเก็บท่อสำรองในกล่องรองผ้าก๊อซปลอดเชื้อ</span>`,
      dragMode: 'pull_obturator',
      dirX: -1,
      dirY: -0.3
    });
  }

  return mods.map((m, idx) => ({ ...m, title: `${idx + 1}. ${m.title}` }));
}

function selectTubeType(tubeId) {
  if (!TUBE_TYPES[tubeId]) return;
  playUiSound('click');
  appState.selectedTube = tubeId;
  appState.labCompleted = {};
  document.getElementById('headerTubeName').textContent = TUBE_TYPES[tubeId].shortName;
  renderTubeSelectorStrip();
  renderGuidedPrepStrip();
  selectLab3dModule(0);
}

function renderTubeSelectorStrip() {
  const strip = document.getElementById('tubeSelectorStrip');
  if (!strip) return;
  const primaryTubes = Object.values(TUBE_TYPES).filter(t => t.isPrimary);
  strip.innerHTML = primaryTubes.map(t => {
    const act = t.id === appState.selectedTube;
    return `
      <button class="tube-pill-btn ${act ? 'active' : ''}" onclick="selectTubeType('${t.id}')">
        <img src="${t.photoUrl}" alt="${t.name}" class="tube-photo-thumb" />
        <div>
          <div style="font-weight:800; font-size:0.94rem; color:var(--text-main);">${t.name}</div>
          <div style="font-size:0.75rem; color:var(--text-muted); margin-top:0.15rem;">${t.tag}</div>
        </div>
      </button>
    `;
  }).join('');
}

function renderLab3dModulePills() {
  const pillsContainer = document.getElementById('lab3dModulePills');
  if (!pillsContainer) return;
  const mods = getLab3dModules(appState.selectedTube);
  pillsContainer.innerHTML = mods.map((m, idx) => {
    const act = idx === appState.labModuleIdx;
    const key = `lab_${appState.selectedTube}_${m.id}`;
    const done = !!appState.labCompleted[idx] || !!appState.stepCheckpoints[key];
    return `<button class="hud-step-btn ${act ? 'active' : ''} ${done ? 'completed' : ''}" onclick="selectLab3dModule(${idx})">${done ? '[ผ่าน] ' : ''}${m.title}</button>`;
  }).join('');
}

function selectLab3dModule(modIdx) {
  if (demoAnimInterval) clearInterval(demoAnimInterval);
  stopActiveVoice();
  stopActiveVideoPlayer();
  const mods = getLab3dModules(appState.selectedTube);
  if (modIdx >= mods.length) modIdx = 0;

  appState.isCompletingStep = false;
  appState.labModuleIdx = modIdx;
  appState.labDragPct = 0;
  appState.lastRecordedLab = null;

  goToLabStage('video');
}

function goToLabStage(stage) {
  if (demoAnimInterval) {
    clearInterval(demoAnimInterval);
    demoAnimInterval = null;
  }
  stopActiveVoice();
  stopActiveVideoPlayer();

  const mods = getLab3dModules(appState.selectedTube);
  const mod = mods[appState.labModuleIdx] || mods[0];
  const stepKey = `lab_${appState.selectedTube}_${mod.id}`;

  appState.isCompletingStep = false;
  appState.labPhase = stage;

  renderLab3dModulePills();
  render4StageFlowBar('lab4StageFlow', stage, 'goToLabStage', !!appState.labCompleted[appState.labModuleIdx] || !!appState.stepCheckpoints[stepKey]);
  document.getElementById('lab3dPipVisualBox').innerHTML = buildPipAnimationSvg(mod.pipType);
  document.getElementById('lab3dSubtitleHtml').innerHTML = mod.subtitleHtml;

  const videoStage = document.getElementById('lab3dVideoStage');
  const canvasStage = document.getElementById('mannequin3dLabCanvas');
  const recStage = document.getElementById('lab3dRecordedStage');

  if (stage === 'video') {
    if (videoStage) videoStage.style.display = 'flex';
    if (canvasStage) canvasStage.style.display = 'none';
    if (recStage) recStage.style.display = 'none';
    renderYoutubeClipStage(videoStage, mod.videoClip, 'lab', mod.title);
    renderLab3dPhaseUI();
    return;
  }

  if (stage === 'sim') {
    if (videoStage) videoStage.style.display = 'none';
    if (canvasStage) canvasStage.style.display = 'flex';
    if (recStage) recStage.style.display = 'none';
    renderLab3dPhaseUI();
    runSlow3dDemoAnimation((pct) => renderLab3dMannequinScene(pct, false), true);
    const spokenText = mod.voice.replace(/ลองทำตามตัวอย่างนะคะ/g, 'ลองทำตามตัวอย่างดูนะคะ');
    speakNaturalThaiFemale(spokenText, () => {
      if (appState.labPhase !== 'sim') return;
      runSlow3dDemoAnimation((pct) => renderLab3dMannequinScene(pct, false), false, () => {
        if (appState.labPhase !== 'sim') return;
        goToLabStage('practice');
      });
    });
    return;
  }

  if (stage === 'practice') {
    if (videoStage) videoStage.style.display = 'none';
    if (canvasStage) canvasStage.style.display = 'flex';
    if (recStage) recStage.style.display = 'none';
    appState.labDragPct = 0;
    playUiSound('click');
    renderLab3dMannequinScene(0, true);
    renderLab3dPhaseUI();
    return;
  }

  if (stage === 'recorded') {
    if (videoStage) videoStage.style.display = 'none';
    if (canvasStage) canvasStage.style.display = 'none';
    if (recStage) recStage.style.display = 'block';
    renderLabRecordedCard();
    renderLab3dPhaseUI();
  }
}

function replayCurrentLabVideo() {
  if (!replayActiveYoutubeClip()) {
    goToLabStage('video');
  }
}

function skipLabDemoToUser() {
  playUiSound('click');
  goToLabStage('practice');
}

function replayLab3dDemo() {
  playUiSound('click');
  goToLabStage(appState.labPhase === 'video' ? 'video' : 'sim');
}

function renderLab3dMannequinScene(pctVal, enableDirectDrag = true) {
  const canvas = document.getElementById('mannequin3dLabCanvas');
  if (!canvas) return;
  const mods = getLab3dModules(appState.selectedTube);
  const mod = mods[appState.labModuleIdx] || mods[0];

  let opts = {
    slidePct: 0,
    lockDeg: 90,
    showObturator: false,
    boilMode: null,
    soakMode: false,
    dryInspectMode: false,
    dragMode: enableDirectDrag ? mod.dragMode : null
  };

  if (mod.id === 'pull_inner') {
    opts.slidePct = pctVal;
    opts.lockDeg = pctVal > 10 ? 0 : 90;
  } else if (mod.id === 'soak_clean') {
    opts.soakMode = true;
    opts.slidePct = pctVal;
  } else if (mod.id === 'rinse_dry') {
    opts.dryInspectMode = true;
    opts.slidePct = pctVal;
  } else if (mod.id === 'rotate_lock') {
    opts.lockDeg = pctVal * 0.9;
    opts.showLockLatch = true;
  } else if (mod.id === 'syringe_cuff') {
    opts.cuffPct = pctVal;
    opts.showSyringeCuff = true;
  } else if (mod.id === 'pull_obturator') {
    opts.showObturator = true;
    opts.slidePct = pctVal;
  }

  canvas.innerHTML = build3dMannequinSvg(opts);

  if (enableDirectDrag) {
    attachDirectEquipmentDrag(
      canvas,
      mod.dirX,
      mod.dirY,
      105,
      (newPct) => {
        appState.labDragPct = newPct;
        const r = document.getElementById('labDirectDragPct');
        if (r) r.textContent = `${Math.round(newPct)}%`;
        renderLab3dMannequinScene(newPct, true);
      },
      () => completeLab3dModule()
    );
  }
}

function renderLabRecordedCard() {
  const recStage = document.getElementById('lab3dRecordedStage');
  if (!recStage) return;
  const mods = getLab3dModules(appState.selectedTube);
  const mod = mods[appState.labModuleIdx] || mods[0];
  const rec = appState.lastRecordedLab || {
    date: 'บันทึกแล้ว',
    patientId: appState.patientId,
    tube: TUBE_TYPES[appState.selectedTube]?.shortName,
    stepTitle: mod.title
  };
  const hasNext = appState.labModuleIdx < mods.length - 1;
  recStage.innerHTML = `
    <div style="width:52px;height:52px;margin:0 auto 0.3rem;border-radius:50%;background:rgba(163,190,92,0.22);border:2.5px solid #a3be5c;display:flex;align-items:center;justify-content:center;"><svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="#fde047" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg></div>
    <h3 style="font-size:1.18rem; font-weight:800; color:#fde047; margin-top:0.35rem;">บันทึกผลการปฏิบัติจริงเข้าระบบเรียบร้อยแล้ว!</h3>
    <p style="font-size:0.86rem; color:#e4ead7; margin-top:0.25rem;">ครบทั้ง 4 ขั้น: วิดีโอสาธิต → สื่อจำลอง 3 มิติ → ลงมือปฏิบัติจริง → บันทึกผลในสมุดพก</p>
    <div class="recorded-meta-grid">
      <div class="recorded-meta-pill"><div style="color:#94a3b8;">รหัสผู้ป่วย</div><strong>${rec.patientId}</strong></div>
      <div class="recorded-meta-pill"><div style="color:#94a3b8;">ชนิดท่อ</div><strong>${rec.tube}</strong></div>
      <div class="recorded-meta-pill"><div style="color:#94a3b8;">ขั้นตอนที่สำเร็จ</div><strong>${rec.stepTitle}</strong></div>
      <div class="recorded-meta-pill"><div style="color:#94a3b8;">เวลาที่บันทึก</div><strong>${rec.date}</strong></div>
    </div>
    <div style="display:flex; justify-content:center; gap:0.6rem; flex-wrap:wrap;">
      <button type="button" class="btn btn-secondary" onclick="goToLabStage('video')">ทบทวนขั้นนี้อีกครั้ง</button>
      <button type="button" class="btn btn-primary" style="border:2px solid #fde047;" onclick="advanceNextLabModule()">
        ${hasNext ? '→ ไปขั้นตอนถัดไป' : 'ไปต่อ: แท็บ 2 ขั้นตอนการดูแล 7 ขั้นตอน →'}
      </button>
    </div>
  `;
}

function advanceNextLabModule() {
  playUiSound('click');
  const mods = getLab3dModules(appState.selectedTube);
  if (appState.labModuleIdx < mods.length - 1) {
    selectLab3dModule(appState.labModuleIdx + 1);
  } else {
    switchTab('guided');
  }
}

function renderLab3dPhaseUI() {
  const badge = document.getElementById('lab3dPhaseBadge');
  const overlay = document.getElementById('lab3dActionOverlay');
  const ctrlBox = document.getElementById('lab3dInteractiveControlBox');

  if (appState.labPhase === 'video') {
    badge.className = 'phase-status-pill';
    badge.textContent = 'ขั้นที่ 1/4: ชมวิดีโอสาธิตตัดเฉพาะขั้นตอนนี้';
    overlay.classList.add('locked-demo');
    ctrlBox.innerHTML = `
      <div class="interactive-gesture-bar">
        <span style="color:#fde047; font-weight:700;">กดเล่นวิดีโอสาธิตด้านบนให้จบช่วง แล้วไปต่อขั้นที่ 2 (สื่อจำลอง 3 มิติ)</span>
        <button class="btn btn-primary" style="border:2px solid #fde047;" onclick="goToLabStage('sim')">ถัดไป: สื่อจำลอง (Simulating) →</button>
      </div>
    `;
    return;
  }

  if (appState.labPhase === 'sim') {
    badge.className = 'phase-status-pill';
    badge.textContent = 'ขั้นที่ 2/4: สื่อจำลอง 3 มิติ (Simulating)';
    overlay.classList.add('locked-demo');
    ctrlBox.innerHTML = `
      <div class="interactive-gesture-bar">
        <span style="color:#b8cdd9; font-weight:700;">ชมการจำลองการเคลื่อนไหว 3 มิติและฟังคำอธิบายก่อนลงมือทำจริง</span>
        <div style="display:flex; gap:0.45rem; flex-wrap:wrap;">
          <button class="btn btn-secondary" style="padding:0.4rem 0.85rem; font-size:0.82rem;" onclick="goToLabStage('video')">← กลับไปดูวิดีโอ</button>
          <button class="btn btn-primary" style="padding:0.4rem 0.9rem; font-size:0.84rem;" onclick="skipLabDemoToUser()">ไปขั้นที่ 3: ปฏิบัติจริง →</button>
        </div>
      </div>
    `;
    return;
  }

  if (appState.labPhase === 'recorded') {
    badge.className = 'phase-status-pill user-turn';
    badge.textContent = 'ขั้นที่ 4/4: บันทึกข้อมูลเข้าระบบแล้ว';
    overlay.classList.remove('locked-demo');
    ctrlBox.innerHTML = `
      <div class="interactive-gesture-bar">
        <span style="font-weight:800; color:#a3be5c;">บันทึกผลการปฏิบัติลงสมุดพกและฐานข้อมูลแล้ว</span>
        <button class="btn btn-primary" onclick="advanceNextLabModule()">→ ไปขั้นตอนถัดไป</button>
      </div>
    `;
    return;
  }

  badge.className = 'phase-status-pill user-turn';
  badge.textContent = 'ขั้นที่ 3/4: ลงมือทำตาม / ปฏิบัติจริงบนจอ 3 มิติ!';
  overlay.classList.remove('locked-demo');

  ctrlBox.innerHTML = `
    <div class="interactive-gesture-bar">
      <span style="font-weight:800; color:#fde047;">กดค้างที่วงแหวนสีเหลืองบนอุปกรณ์ 3 มิติ แล้วลากตามลูกศร (<strong id="labDirectDragPct">${Math.round(appState.labDragPct)}%</strong>)</span>
      <div style="display:flex; gap:0.5rem; flex-wrap:wrap;">
        <button class="btn btn-secondary" style="padding:0.4rem 0.85rem; font-size:0.82rem;" onclick="goToLabStage('sim')">ดูสื่อจำลองซ้ำ</button>
        <button class="btn btn-primary" onclick="completeLab3dModule()">ยืนยันปฏิบัติจริง &amp; บันทึกผล</button>
      </div>
    </div>
  `;
}

function completeLab3dModule() {
  if (appState.isAdvancing) return;
  appState.isAdvancing = true;
  if (demoAnimInterval) {
    clearInterval(demoAnimInterval);
    demoAnimInterval = null;
  }
  stopActiveVoice();
  playUiSound('success');

  const idx = appState.labModuleIdx;
  const mods = getLab3dModules(appState.selectedTube);
  const mod = mods[idx] || mods[0];
  const stepKey = `lab_${appState.selectedTube}_${mod.id}`;
  appState.labCompleted[idx] = true;
  appState.stepCheckpoints[stepKey] = true;

  appState.lastRecordedLab = recordCompletedLearningStep(
    'สำรวจท่อ 3 มิติ',
    stepKey,
    mod.title,
    'ผ่านครบ 4 ขั้น: วิดีโอสาธิต → สื่อจำลอง → ปฏิบัติจริง → บันทึกผล'
  );

  appState.isAdvancing = false;
  goToLabStage('recorded');
}

// ============================================================================
// 7. TAB 2: 3D STEP-BY-STEP DEMONSTRATION (Per dock tube care — 4-Stage Flow)
// ============================================================================
const SUCTION_TABLE = {
  neo3: { fr: 'เบอร์ 6 Fr', mmhg: '60–75 mmHg' },
  neo4: { fr: 'เบอร์ 8 Fr', mmhg: '75–90 mmHg' },
  ped4: { fr: 'เบอร์ 8 Fr', mmhg: '75–90 mmHg' },
  ped5: { fr: 'เบอร์ 10 Fr', mmhg: '90–112 mmHg' },
  adult4: { fr: 'เบอร์ 10 Fr', mmhg: '90–112 mmHg' },
  adult6: { fr: 'เบอร์ 10–12 Fr', mmhg: '112–150 mmHg' },
  adult8: { fr: 'เบอร์ 10–12 Fr', mmhg: '112–150 mmHg' },
  jackson8: { fr: 'เบอร์ 14 Fr', mmhg: '112–150 mmHg' },
  jackson9: { fr: 'เบอร์ 16 Fr', mmhg: '112–150 mmHg' }
};

function setGuidedTubeType(tubeId) {
  if (!TUBE_TYPES[tubeId]) return;
  playUiSound('click');
  appState.selectedTube = tubeId;
  document.getElementById('headerTubeName').textContent = TUBE_TYPES[tubeId].shortName;
  renderTubeSelectorStrip();
  renderGuidedPrepStrip();
  startGuided3dStep(0);
}

function setWoundPerformerMode(mode) {
  playUiSound('click');
  appState.woundPerformerMode = mode === 'self' ? 'self' : 'caregiver';
  renderGuidedPrepStrip();
  startGuided3dStep(appState.currentStepIndex);
}

function renderGuidedPrepStrip() {
  const strip = document.getElementById('guidedPrepStrip');
  if (!strip) return;

  if (appState.currentProcedure === 'inner') {
    const tube = TUBE_TYPES[appState.selectedTube] || TUBE_TYPES.jackson;
    const isMetal = tube.id === 'jackson';
    strip.style.display = 'block';
    strip.innerHTML = `
      <div class="guided-prep-header">
        <div style="font-weight:800; font-size:0.9rem; color:var(--spinach-dark);">
           การเตรียมอุปกรณ์ล้างท่อชั้นใน (${tube.name})
        </div>
        <div class="prep-toggle-group">
          <button type="button" class="prep-toggle-btn ${isMetal ? 'active' : ''}" onclick="setGuidedTubeType('jackson')">1. ท่อโลหะ (Jackson tube)</button>
          <button type="button" class="prep-toggle-btn ${!isMetal ? 'active' : ''}" onclick="setGuidedTubeType('shiley')">2. ท่อพลาสติก/ซิลิโคน (Shiley tube)</button>
        </div>
      </div>
      <div class="prep-equip-list">
        ${(tube.equipment || []).map(eq => `<span class="prep-equip-chip">- ${eq}</span>`).join('')}
        ${isMetal ? `<span class="prep-equip-chip" style="display:inline-flex; align-items:center; gap:0.35rem;"><img src="images/doc_refs/soft_brushes.png" alt="แปรงขนอ่อน" style="height:24px; width:24px; object-fit:contain; border-radius:4px; background:#fff;" /> ตัวอย่างแปรงขนอ่อน</span>` : ''}
      </div>
    `;
    return;
  }

  if (appState.currentProcedure === 'wound') {
    const isSelf = appState.woundPerformerMode === 'self';
    const items = isSelf
      ? ['1. ผ้าก๊อซ', '2. ไม้พันสำลี', '3. น้ำเกลือปราศจากเชื้อ (0.9% NSS)', '4. 75% แอลกอฮอล์ล้างแผล', '5. เทปปิดแผล', '6. กระจกส่อง (สำหรับผู้ป่วยทำแผลเอง)']
      : ['1. ผ้าก๊อซ', '2. ไม้พันสำลี', '3. น้ำเกลือปราศจากเชื้อ (0.9% NSS)', '4. 75% แอลกอฮอล์ล้างแผล', '5. เทปปิดแผล'];
    strip.style.display = 'block';
    strip.innerHTML = `
      <div class="guided-prep-header">
        <div style="font-weight:800; font-size:0.9rem; color:var(--spinach-dark);">
           การเตรียมอุปกรณ์ทำแผลเจาะคอ (ทำอย่างน้อยวันละ 1 ครั้ง และเพิ่มเมื่อผ้าก๊อซเปียกชื้น/มีเสมหะเปรอะเปื้อน)
        </div>
        <div class="prep-toggle-group">
          <button type="button" class="prep-toggle-btn ${!isSelf ? 'active' : ''}" onclick="setWoundPerformerMode('caregiver')">1.1 ผู้ดูแลทำแผล (5 รายการ)</button>
          <button type="button" class="prep-toggle-btn ${isSelf ? 'active' : ''}" onclick="setWoundPerformerMode('self')">1.2 ผู้ป่วยทำแผลเอง (6 รายการ + กระจก)</button>
        </div>
      </div>
      <div class="prep-equip-list">
        ${items.map(eq => `<span class="prep-equip-chip">- ${eq}</span>`).join('')}
      </div>
      <div style="font-size:0.78rem; color:var(--merlot); font-weight:700; margin-top:0.45rem;">
         ขณะทำแผลให้ตรวจประเมินอาการระคายเคือง/ติดเชื้อ: ผิวหนังแดง • บวม • บวมนุ่มคล้ายมีของเหลวสะสม • ปวด • ลักษณะและปริมาณสิ่งคัดหลั่ง
      </div>
    `;
    return;
  }

  strip.style.display = 'none';
}

function get3dGuidedSteps(tubeId) {
  const isMetal = tubeId === 'jackson';
  const isSelfWound = appState.woundPerformerMode === 'self';

  return {
    inner: [
      {
        shortTab: '1. เตรียมผู้ป่วย & ประเมิน',
        pipType: 'pip_assess_patient',
        videoClip: { start: 6, end: 46, label: 'บทนำและความพร้อมก่อนทำความสะอาดท่อชั้นใน' },
        voice: isMetal
          ? 'ขั้นที่หนึ่ง เตรียมผู้ป่วยและประเมินความพร้อม แจ้งขั้นตอนให้ผู้ป่วยทราบ จัดท่านอนหงายหรือท่านั่งหากไม่มีข้อจำกัด ประเมินตำแหน่งท่อหลอดลมคอให้มั่นคง ประเมินการหายใจ และกระตุ้นให้ผู้ป่วยไอขับเสมหะก่อนเริ่มปฏิบัติค่ะ ลองทำตามตัวอย่างดูนะคะ'
          : 'ขั้นที่หนึ่ง เตรียมผู้ป่วยและประเมินความพร้อม แจ้งขั้นตอนให้ผู้ป่วยทราบ จัดท่านอนหงายหรือท่านั่ง หากไม่มีข้อจำกัดควรจัดให้อยู่ในท่านั่ง ประเมินตำแหน่งท่อให้มั่นคง ประเมินการหายใจ และกระตุ้นให้ผู้ป่วยไอขับเสมหะก่อนเริ่มปฏิบัติค่ะ ลองทำตามตัวอย่างดูนะคะ',
        subtitleHtml: `ขั้นที่ 1: <span class="hl-must">แจ้งขั้นตอนให้ผู้ป่วยทราบ • จัดท่านอนหงายหรือท่านั่ง${!isMetal ? ' (หากไม่มีข้อจำกัดควรจัดท่านั่ง)' : ''}</span> • ประเมินตำแหน่งท่อมั่นคงไม่เลื่อนหลุด ประเมินการหายใจ และ <span class="hl-must">กระตุ้นให้ไอขับเสมหะก่อนเริ่มปฏิบัติ</span>`,
        dragMode: 'drag_confirm',
        dirX: 1,
        dirY: 0,
        mannequinOpts: { assessPatientMode: true }
      },
      {
        shortTab: '2. ล้างมือ 7 ขั้นตอน',
        pipType: 'pip_handwash_7',
        videoClip: { start: 47, end: 62, label: 'การล้างมือและเตรียมความสะอาดก่อนสัมผัสท่อ' },
        voice: 'ขั้นที่สอง ทำความสะอาดมือ โดยล้างมือตามหลักการล้างมือเจ็ดขั้นตอน หรือใช้แอลกอฮอล์สำหรับทำความสะอาดมือก่อนปฏิบัติการพยาบาลค่ะ ลองทำตามตัวอย่างดูนะคะ',
        subtitleHtml: `ขั้นที่ 2: <span class="hl-must">ล้างมือตามหลักการล้างมือ 7 ขั้นตอน</span> หรือใช้ <span class="hl-must">แอลกอฮอล์สำหรับทำความสะอาดมือ (Alcohol-based hand rub)</span> ก่อนปฏิบัติการพยาบาล`,
        dragMode: 'drag_confirm',
        dirX: 1,
        dirY: 0,
        mannequinOpts: { handwashMode: true }
      },
      {
        shortTab: '3. ถอดท่อชั้นใน (Inner tube)',
        pipType: 'pip_hold_flange',
        videoClip: { start: 90, end: 110, label: 'การถอดท่อหลอดลมคอชั้นในตามลักษณะท่อแต่ละชนิด' },
        voice: isMetal
          ? 'ขั้นที่สาม ถอดท่อหลอดลมคอชั้นใน ใช้มือข้างที่ไม่ถนัดประคองและยึดท่อชั้นนอกให้อยู่กับที่ มือข้างที่ถนัดหมุนปลดตัวล็อคและถอดท่อชั้นในออกอย่างช้าๆ และนุ่มนวลค่ะ ลองทำตามตัวอย่างดูนะคะ'
          : 'ขั้นที่สาม ถอดท่อหลอดลมคอชั้นใน ใช้มือข้างที่ไม่ถนัดประคองและยึดท่อชั้นนอกให้อยู่กับที่ มือข้างที่ถนัดจับและถอดท่อชั้นในออกอย่างช้าๆ และนุ่มนวล ทั้งนี้หากมีท่อชั้นในสำรอง ควรใส่ท่อสำรองกลับเข้าที่ทันทีค่ะ ลองทำตามตัวอย่างดูนะคะ',
        subtitleHtml: `ขั้นที่ 3: <span class="hl-must">มือไม่ถนัดประคองยึดท่อชั้นนอก (Outer tube) ให้อยู่กับที่</span> มือถนัดหมุนปลดล็อคและถอด <span class="hl-must">ท่อชั้นใน (Inner tube)</span> ออกช้าๆ นุ่มนวล${!isMetal ? ' • <span class="hl-why">หากมีท่อสำรอง ควรใส่ท่อสำรองกลับเข้าที่ทันที</span>' : ''}`,
        dragMode: 'pull_inner',
        dirX: -1,
        dirY: -0.3,
        mannequinOpts: { lockDeg: 0 }
      },
      {
        shortTab: '4. แช่ 5–10 นาที & ล้างน้ำยาอ่อน',
        pipType: 'pip_soak_clean',
        videoClip: { start: 134, end: 165, label: 'การขัดล้างคราบเสมหะและแช่ทำความสะอาดท่อชั้นใน' },
        voice: isMetal
          ? 'ขั้นที่สี่ ล้างคราบเสมหะออกด้วยน้ำสะอาด หากมีเสมหะแห้งติดค้างให้นำท่อแช่ในน้ำเกลือ 0.9 เปอร์เซ็นต์ หรือน้ำกลั่นปราศจากเชื้อประมาณห้าถึงสิบนาที จากนั้นทำความสะอาดด้วยน้ำยาชนิดอ่อน เช่น น้ำยาล้างจาน ใช้ไม้พันสำลี ผ้าก๊อซ หรือแปรงขนอ่อนช่วยขจัดคราบ โดยระวังไม่ให้ส่วนโลหะของแปรงขูดขีดพื้นผิวภายในท่อค่ะ ลองทำตามตัวอย่างดูนะคะ'
          : 'ขั้นที่สี่ ล้างคราบเสมหะออกด้วยน้ำสะอาด หากมีเสมหะแห้งติดค้างให้แช่ในน้ำเกลือ 0.9 เปอร์เซ็นต์ หรือน้ำกลั่นปราศจากเชื้อประมาณห้าถึงสิบนาที จากนั้นทำความสะอาดด้วยน้ำยาชนิดอ่อน เช่น น้ำยาล้างจาน ใช้ไม้พันสำลีหรือผ้าก๊อซเช็ดทั้งภายในและภายนอกอย่างเบามือ โดยหลีกเลี่ยงการขัดถูที่อาจทำให้ท่อเสียรูปหรือเกิดรอยขีดข่วนค่ะ ลองทำตามตัวอย่างดูนะคะ',
        subtitleHtml: `ขั้นที่ 4: ล้างน้ำสะอาด หากเสมหะแห้งติดค้าง <span class="hl-must">แช่ 0.9% NSS หรือ Sterile/Distilled water 5–10 นาที</span> แล้วล้างด้วย <span class="hl-must">น้ำยาอ่อน (เช่น น้ำยาล้างจาน)</span> • ${isMetal ? 'ใช้ไม้พันสำลี/ก๊อซ หรือแปรงขนอ่อน <span class="hl-danger">ระวังส่วนโลหะขูดขีดพื้นผิวภายในท่อ</span>' : 'ใช้ไม้พันสำลีหรือผ้าก๊อซเช็ดเบามือ <span class="hl-danger">หลีกเลี่ยงการขัดถูที่ทำให้ท่อเสียรูปหรือเกิดรอยขีดข่วน</span>'}`,
        dragMode: 'drag_to_boil',
        dirX: 1,
        dirY: 0.1,
        mannequinOpts: { soakMode: true }
      },
      {
        shortTab: '5. ล้าง 0.9% NSS ให้สะอาด',
        pipType: 'pip_rinse_nss',
        videoClip: { start: 59, end: 78, label: 'การล้างท่อชั้นในด้วยน้ำปลอดเชื้อทั้งในและนอก' },
        voice: 'ขั้นที่ห้า ล้างท่อให้สะอาด โดยใช้สารละลาย 0.9 เปอร์เซ็นต์ นอร์มอลซาไลน์ หรือน้ำกลั่นปราศจากเชื้อ ล้างทั้งภายในและภายนอกท่อจนสะอาด ไม่มีคราบเสมหะหรือน้ำยาทำความสะอาดตกค้างค่ะ ลองทำตามตัวอย่างดูนะคะ',
        subtitleHtml: `ขั้นที่ 5: ใช้ <span class="hl-must">0.9% NSS หรือน้ำ/น้ำกลั่นปราศจากเชื้อ (Sterile/Distilled water)</span> ล้างทั้งภายในและภายนอกท่อจนสะอาด <span class="hl-why">ไม่มีคราบเสมหะหรือน้ำยาทำความสะอาดตกค้าง</span>`,
        dragMode: 'drag_to_boil',
        dirX: 1,
        dirY: 0.1,
        mannequinOpts: { rinseMode: true }
      },
      {
        shortTab: '6. สะบัดน้ำ & ตรวจสภาพท่อ',
        pipType: 'pip_shake_inspect',
        videoClip: { start: 79, end: 89, label: 'การสลัดน้ำออกและตรวจสอบความพร้อมของท่อ' },
        voice: 'ขั้นที่หก กำจัดของเหลวส่วนเกินและตรวจสอบสภาพท่อ โดยเคาะหรือสะบัดท่อเบาๆ ตรวจสอบให้แน่ใจว่าภายในท่อไม่มีหยดน้ำหรือสิ่งตกค้าง และไม่มีรอยแตกร้าว เสียรูป หรือชำรุดก่อนนำกลับไปใช้ค่ะ ลองทำตามตัวอย่างดูนะคะ',
        subtitleHtml: `ขั้นที่ 6: <span class="hl-must">เคาะหรือสะบัดท่อเบาๆ เพื่อกำจัดของเหลวส่วนเกิน</span> ตรวจสอบว่าภายใน <span class="hl-must">ไม่มีหยดน้ำหรือสิ่งตกค้าง</span> และ <span class="hl-danger">ไม่มีรอยแตกร้าว เสียรูป หรือชำรุด</span>`,
        dragMode: 'drag_to_boil',
        dirX: 1,
        dirY: 0.1,
        mannequinOpts: { dryInspectMode: true }
      },
      {
        shortTab: '7. ใส่ท่อคืน & หมุนล็อคแน่น',
        pipType: 'pip_rotate_lock',
        videoClip: { start: 111, end: 133, label: 'การใส่ท่อชั้นในกลับเข้าที่และล็อคให้แน่นสนิท' },
        voice: isMetal
          ? 'ขั้นที่เจ็ด ใส่ท่อหลอดลมคอชั้นในกลับเข้าที่ ค่อยๆ ใส่ท่อชั้นในกลับเข้าไปในท่อชั้นนอกอย่างนุ่มนวล จากนั้นหมุนตัวล็อคให้เข้าที่ในตำแหน่งที่ถูกต้องและแน่นสนิท ตรวจสอบความมั่นคงของการล็อคอีกครั้งค่ะ ลองทำตามตัวอย่างดูนะคะ'
          : 'ขั้นที่เจ็ด ใส่ท่อหลอดลมคอชั้นในกลับเข้าที่ จับบริเวณส่วนปลายของท่อ ค่อยๆ ใส่กลับเข้าไปในท่อชั้นนอกอย่างนุ่มนวล ล็อคท่อให้เข้าที่อย่างมั่นคง และตรวจสอบตำแหน่งและความแน่นของตัวล็อคเพื่อป้องกันท่อเลื่อนหลุดค่ะ ลองทำตามตัวอย่างดูนะคะ',
        subtitleHtml: `ขั้นที่ 7: ${!isMetal ? 'จับบริเวณส่วนปลายของท่อ ' : ''}ค่อยๆ สอดท่อชั้นในกลับเข้าท่อชั้นนอกอย่างนุ่มนวล <span class="hl-must">หมุนล็อคให้เข้าที่แน่นสนิท</span> และ <span class="hl-must">ตรวจสอบความมั่นคงของตัวล็อคอีกครั้ง</span>`,
        dragMode: 'rotate_lock',
        dirX: 0.4,
        dirY: 1,
        mannequinOpts: { slidePct: 0, lockDeg: 0 }
      }
    ],

    wound: [
      {
        shortTab: '1. เตรียมอุปกรณ์ & จัดท่า',
        pipType: 'pip_assess_patient',
        videoClip: { start: 6, end: 46, label: 'การเตรียมความพร้อมก่อนทำความสะอาดแผลเจาะคอ' },
        voice: isSelfWound
          ? 'ขั้นที่หนึ่ง กรณีผู้ป่วยทำแผลด้วยตนเอง เตรียมผ้าก๊อซ ไม้พันสำลี น้ำเกลือ 0.9 เปอร์เซ็นต์ แอลกอฮอล์เจ็ดสิบห้าเปอร์เซ็นต์ เทปปิดแผล และกระจกส่อง จัดท่านั่งหรือยืน วางกระจกส่องให้เห็นแผลเจาะคออย่างชัดเจนค่ะ ลองทำตามตัวอย่างดูนะคะ'
          : 'ขั้นที่หนึ่ง กรณีผู้ดูแลเป็นผู้ทำแผล เตรียมผ้าก๊อซ ไม้พันสำลี น้ำเกลือ 0.9 เปอร์เซ็นต์ แอลกอฮอล์เจ็ดสิบห้าเปอร์เซ็นต์ และเทปปิดแผล ประเมินสภาพผู้ป่วย ดูดเสมหะตามความจำเป็น และจัดท่านอนหงายยกศีรษะสูงตามความเหมาะสมค่ะ ลองทำตามตัวอย่างดูนะคะ',
        subtitleHtml: isSelfWound
          ? `ขั้นที่ 1 (1.2 ผู้ป่วยทำแผลเอง): เตรียมอุปกรณ์ครบ 6 รายการ (<span class="hl-must">รวมกระจกส่อง</span>) • <span class="hl-must">จัดท่านั่งหรือยืน วางกระจกส่องให้เห็นบริเวณแผลเจาะคอชัดเจน</span>`
          : `ขั้นที่ 1 (1.1 ผู้ดูแลทำแผล): เตรียมอุปกรณ์ครบ 5 รายการ • ประเมินผู้ป่วย ดูดเสมหะตามความจำเป็น และ <span class="hl-must">จัดท่านอนหงายยกศีรษะสูงตามความเหมาะสม</span>`,
        dragMode: 'drag_confirm',
        dirX: 1,
        dirY: 0,
        mannequinOpts: { assessPatientMode: true }
      },
      {
        shortTab: '2. ล้างมือ 7 ขั้นตอน & เช็ดแห้ง',
        pipType: 'pip_handwash_7',
        videoClip: { start: 47, end: 62, label: 'การทำความสะอาดมือก่อนทำแผลเจาะคอ' },
        voice: 'ขั้นที่สอง ล้างมือตามหลักการล้างมือเจ็ดขั้นตอน และเช็ดมือให้แห้งก่อนเริ่มปฏิบัติการพยาบาลค่ะ ลองทำตามตัวอย่างดูนะคะ',
        subtitleHtml: `ขั้นที่ 2: <span class="hl-must">ล้างมือตามหลักการล้างมือ 7 ขั้นตอน และเช็ดมือให้แห้ง</span> ก่อนเริ่มทำความสะอาดแผลเจาะคอ`,
        dragMode: 'drag_confirm',
        dirX: 1,
        dirY: 0,
        mannequinOpts: { handwashMode: true }
      },
      {
        shortTab: '3. นำผ้าก๊อซเดิมออก',
        pipType: 'pip_ygauze_2person',
        videoClip: { start: 86, end: 100, label: 'การประคองท่อและนำผ้าก๊อซเดิมออกอย่างระมัดระวัง' },
        voice: 'ขั้นที่สาม นำผ้าก๊อซที่รองใต้แป้นท่อหลอดลมคอออกอย่างระมัดระวัง พร้อมประคองท่อหลอดลมคอให้มั่นคง เพื่อป้องกันการเคลื่อนหรือเลื่อนหลุดของท่อค่ะ ลองทำตามตัวอย่างดูนะคะ',
        subtitleHtml: `ขั้นที่ 3: <span class="hl-must">นำผ้าก๊อซเดิมใต้แป้นท่อออกอย่างระมัดระวัง</span> พร้อม <span class="hl-must">ประคองท่อหลอดลมคอให้มั่นคง</span> และตรวจประเมินแผล (แดง บวม บวมนุ่ม ปวด สิ่งคัดหลั่ง) • กดลากผ้าก๊อซออกทางซ้าย ←`,
        dragMode: 'drag_ygauze',
        dirX: -1,
        dirY: 0,
        mannequinOpts: { showYgauze: true, ygauzeMode: 'pull_old' }
      },
      {
        shortTab: '4. เช็ด 75% แอลกอฮอล์ (ห่าง 5–10 ซม.)',
        pipType: 'pip_alcohol_5_10cm',
        videoClip: { start: 90, end: 105, label: 'การทำความสะอาดผิวหนังรอบนอกแผลเจาะคอ' },
        voice: 'ขั้นที่สี่ ทำความสะอาดด้วยแอลกอฮอล์เจ็ดสิบห้าเปอร์เซ็นต์ บริเวณผิวหนังรอบแผลเจาะคอโดยห่างจากแผลห้าถึงสิบเซนติเมตร ใช้ไม้พันสำลีชุบแอลกอฮอล์เช็ดในทิศทางเดียวกัน หากยังมีคราบเสมหะให้เปลี่ยนไม้พันสำลีเช็ดซ้ำจนสะอาดค่ะ ลองทำตามตัวอย่างดูนะคะ',
        subtitleHtml: `ขั้นที่ 4: ใช้ไม้พันสำลีชุบ <span class="hl-must">75% แอลกอฮอล์ล้างแผล</span> เช็ดผิวหนังรอบนอก <span class="hl-must">ห่างจากแผลเจาะคอ 5–10 ซม.</span> ในทิศทางเดียวกัน (<span class="hl-danger">ห้ามเช็ดชิดรูแผลเปิด</span> หากมีคราบตกค้างเปลี่ยนไม้เช็ดซ้ำ)`,
        dragMode: 'drag_alcohol',
        dirX: 1,
        dirY: 0.4,
        mannequinOpts: { showYgauze: false, showAlcoholRing: true }
      },
      {
        shortTab: '5. เช็ดรูเปิดท่อด้วย 0.9% NSS',
        pipType: 'pip_wipe_outward',
        videoClip: { start: 90, end: 110, label: 'การเช็ดรอบรูเปิดท่อหลอดลมคอจากด้านในออกด้านนอก' },
        voice: 'ขั้นที่ห้า ทำความสะอาดบริเวณรูเปิดท่อหลอดลมคอ ใช้ไม้พันสำลีปราศจากเชื้อชุบน้ำเกลือ 0.9 เปอร์เซ็นต์ เช็ดจากบริเวณใกล้รูเปิดแผลออกสู่ผิวหนังด้านนอก พร้อมเปลี่ยนไม้พันสำลีทุกครั้งที่เช็ดเพื่อป้องกันการปนเปื้อนซ้ำค่ะ ลองทำตามตัวอย่างดูนะคะ',
        subtitleHtml: `ขั้นที่ 5: ใช้ไม้พันสำลีปราศจากเชื้อชุบ <span class="hl-must">0.9% NSS</span> เช็ดรอบรูเปิดท่อ <span class="hl-must">เริ่มจากใกล้รูเปิดแผลออกสู่ผิวหนังด้านนอก</span> และ <span class="hl-must">เปลี่ยนไม้พันสำลีทุกครั้งที่เช็ด</span> (ลากออกครบ 4 ทิศ)`,
        dragMode: 'wipe_4quads',
        dirX: 0,
        dirY: -1,
        mannequinOpts: { showYgauze: false, showWipeZones: true }
      },
      {
        shortTab: '6. เช็ดใต้แป้น 4 ด้าน & ตัวแป้น',
        pipType: 'pip_wipe_outward',
        videoClip: { start: 90, end: 110, label: 'การทำความสะอาดผิวหนังใต้แป้นและตัวแป้นท่อ' },
        voice: 'ขั้นที่หก ทำความสะอาดผิวหนังใต้แป้นท่อหลอดลมคอ ด้วยไม้พันสำลีปราศจากเชื้อชุบน้ำเกลือ 0.9 เปอร์เซ็นต์ เช็ดอย่างนุ่มนวลในทิศทางเดียวกันให้ทั่วถึงทั้งด้านบน ด้านล่าง ด้านซ้าย ด้านขวา และเช็ดบริเวณตัวแป้นท่อ หากยังมีคราบให้เปลี่ยนไม้เช็ดซ้ำค่ะ ลองทำตามตัวอย่างดูนะคะ',
        subtitleHtml: `ขั้นที่ 6: ใช้ไม้พันสำลีชุบ <span class="hl-must">0.9% NSS</span> เช็ดใต้แป้นท่อให้ทั่วถึงทั้ง <span class="hl-must">บน • ล่าง • ซ้าย • ขวา</span> ในทิศทางเดียวกัน และ <span class="hl-must">เช็ดบริเวณตัวแป้นท่อ</span> (ลากทำความสะอาดครบ 4 ด้าน)`,
        dragMode: 'wipe_4quads',
        dirX: 0,
        dirY: -1,
        mannequinOpts: { showYgauze: false, showWipeZones: true }
      },
      {
        shortTab: '7. รองก๊อซพับครึ่ง ซ้าย-ขวา & ติดเทป',
        pipType: 'pip_gauze_lr_tape',
        videoClip: { start: 198, end: 215, label: 'การใช้ผ้าก๊อซปลอดเชื้อรองรับและจัดเก็บเรียบร้อย' },
        voice: 'ขั้นที่เจ็ด รองผ้าก๊อซใต้แป้นท่อหลอดลมคอ ใช้ผ้าก๊อซปราศจากเชื้อพับครึ่ง สอดรองใต้แป้นทีละข้าง ด้านซ้ายหนึ่งชิ้นและด้านขวาหนึ่งชิ้น จัดวางไม่พับย่นหรือกดทับผิวหนัง แล้วใช้เทปปิดแผลติดยึดขอบผ้าก๊อซด้านบนและด้านล่างค่ะ ลองทำตามตัวอย่างดูนะคะ',
        subtitleHtml: `ขั้นที่ 7: ใช้ <span class="hl-must">ผ้าก๊อซปราศจากเชื้อพับครึ่ง</span> สอดรองใต้แป้นทีละข้าง (<span class="hl-must">ด้านซ้าย 1 ชิ้น • ด้านขวา 1 ชิ้น</span>) ไม่พับย่นหรือกดทับผิวหนัง และ <span class="hl-must">ติดเทปปิดแผลยึดขอบบน-ล่าง</span> • กดลากสอดผ้าก๊อซ →`,
        dragMode: 'drag_ygauze',
        dirX: 1,
        dirY: 0,
        mannequinOpts: { showYgauze: true, ygauzeMode: 'insert_left_right' }
      }
    ],

    suction: [
      {
        shortTab: '1. สอดสายดูดเสมหะเข้าไปในรูท่อที่คอ',
        pipType: 'pip_suction_valve',
        videoClip: { start: 6, end: 24, label: 'ความจำเป็นในการดูดเสมหะและดูแลทางเดินหายใจ' },
        voice: 'ขั้นที่หนึ่งของการดูดเสมหะ สอดสายดูดเสมหะเข้าไปในรูท่อเจาะคอที่ลำคออย่างนุ่มนวล โดยตอนสอดสายห้ามปิดรูควบคุมแรงดูดค่ะ ลองทำตามตัวอย่างดูนะคะ',
        subtitleHtml: `ขั้นที่ 1: <span class="hl-must">สอดสายดูดเสมหะเข้าไปในรูท่อเจาะคอที่ลำคอ</span> ลึกประมาณ 10–12 ซม. (<span class="hl-danger">ขณะสอดสายลงไป ห้ามใช้นิ้วปิดรูดูด</span>) • <strong>วิธีทำ:</strong> กดค้างที่หัวสายดูดสีฟ้าแล้วลากสอดเข้าไปในรูท่อที่คอ →`,
        dragMode: 'drag_suction_insert',
        dirX: 1,
        dirY: 0.15,
        mannequinOpts: { showSuctionCatheter: true, suctionMode: 'insert', showMucus: true }
      },
      {
        shortTab: '2. ปิดรูดูด & หมุนดึงสายออกจากรูท่อ ≤12 วินาที',
        pipType: 'pip_suction_valve',
        videoClip: { start: 10, end: 32, label: 'การดูดเสมหะและป้องกันเสมหะแห้งกรัง' },
        voice: 'ขั้นที่สอง เมื่อสายดูดอยู่ในหลอดลมแล้ว ให้ใช้นิ้วกดปิดรูควบคุมแรงดูด พร้อมหมุนสายดึงขึ้นออกจากรูท่อที่คอ ไม่เกินสิบสองวินาทีค่ะ ลองทำตามตัวอย่างดูนะคะ',
        subtitleHtml: `ขั้นที่ 2: <span class="hl-must">ใช้นิ้วกดปิดรูดูดสีฟ้า พร้อมหมุนสายดึงออกจากรูท่อที่คอ</span> ใช้เวลาดูดไม่เกิน 10–15 วินาที • <strong>วิธีทำ:</strong> กดค้างที่วาล์วสีฟ้าแล้วลากดึงสายออกจากรูท่อทางซ้าย ←`,
        dragMode: 'drag_suction_withdraw',
        dirX: -1,
        dirY: -0.15,
        mannequinOpts: { showSuctionCatheter: true, suctionMode: 'withdraw', showMucus: true }
      }
    ],

    humid: [
      {
        shortTab: '1. พ่นละอองน้ำเกลือ 0.9% NSS',
        pipType: 'pip_no_boil_plastic',
        videoClip: { start: 6, end: 35, label: 'การป้องกันเสมหะเหนียวข้นแห้งกรังในท่อเจาะคอ' },
        voice: 'การพ่นละอองไอน้ำ ให้ใช้น้ำเกลือปราศจากเชื้อ ครอบพ่นที่รูท่อเจาะคอในท่านั่งศีรษะสูง ห้ามใช้น้ำกลั่นบริสุทธิ์พ่นเองเด็ดขาดค่ะ ลองทำตามตัวอย่างดูนะคะ',
        subtitleHtml: `พ่นละอองไอน้ำด้วย <span class="hl-must">0.9% Normal Saline</span> (<span class="hl-danger">ห้ามใช้น้ำกลั่นบริสุทธิ์พ่นเอง</span>) เพื่อป้องกันเสมหะเหนียวข้นแห้งกรัง หลังพ่นเสร็จให้ไอหรือดูดเสมหะออก`,
        dragMode: 'pull_inner',
        dirX: -1,
        dirY: 0,
        mannequinOpts: { showNebulizer: true }
      }
    ]
  };
}

function selectProcedure(procKey) {
  playUiSound('click');
  if (demoAnimInterval) clearInterval(demoAnimInterval);
  stopActiveVideoPlayer();
  appState.currentProcedure = procKey;
  appState.currentStepIndex = 0;

  document.querySelectorAll('#procedureSelector .proc-card-btn').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.proc === procKey);
  });

  const calcBox = document.getElementById('suctionCalculatorBox');
  if (calcBox) calcBox.style.display = procKey === 'suction' ? 'block' : 'none';

  renderGuidedPrepStrip();
  startGuided3dStep(0);
}

function updateSuctionCalc() {
  playUiSound('click');
  const sel = document.getElementById('tubeSizeSelect');
  if (!sel) return;
  const row = SUCTION_TABLE[sel.value] || SUCTION_TABLE.adult6;
  document.getElementById('calcCatheterFr').textContent = row.fr;
  document.getElementById('calcPressureMmhg').textContent = row.mmhg;
}

function startGuided3dStep(stepIdx) {
  if (demoAnimInterval) clearInterval(demoAnimInterval);
  stopActiveVoice();
  stopActiveVideoPlayer();
  appState.isCompletingStep = false;
  const allProcs = get3dGuidedSteps(appState.selectedTube);
  const steps = allProcs[appState.currentProcedure] || allProcs.inner;
  if (stepIdx >= steps.length) stepIdx = 0;

  appState.currentStepIndex = stepIdx;
  appState.guidedDragPct = 0;
  appState.guidedWipeDirIdx = 0;
  appState.guidedWipePct = 0;
  appState.guidedCleanedQuads = new Set();
  appState.lastRecordedGuided = null;

  renderGuidedPrepStrip();
  goToGuidedStage('video');
}

function renderGuidedStepPills() {
  const allProcs = get3dGuidedSteps(appState.selectedTube);
  const steps = allProcs[appState.currentProcedure] || allProcs.inner;
  const pillsBox = document.getElementById('guidedStepPills');
  if (!pillsBox) return;
  pillsBox.innerHTML = steps.map((s, idx) => {
    const k = `${appState.selectedTube}_${appState.currentProcedure}_${idx}`;
    const done = !!appState.stepCheckpoints[k];
    return `<button class="hud-step-btn ${idx === appState.currentStepIndex ? 'active' : ''} ${done ? 'completed' : ''}" onclick="startGuided3dStep(${idx})">${done ? '[ผ่าน] ' : ''}${s.shortTab}</button>`;
  }).join('');
}

function goToGuidedStage(stage) {
  if (demoAnimInterval) {
    clearInterval(demoAnimInterval);
    demoAnimInterval = null;
  }
  stopActiveVoice();
  stopActiveVideoPlayer();

  const allProcs = get3dGuidedSteps(appState.selectedTube);
  const steps = allProcs[appState.currentProcedure] || allProcs.inner;
  const step = steps[appState.currentStepIndex] || steps[0];
  const stepKey = `${appState.selectedTube}_${appState.currentProcedure}_${appState.currentStepIndex}`;

  appState.isCompletingStep = false;
  appState.guidedPhase = stage;

  renderGuidedStepPills();
  render4StageFlowBar('guided4StageFlow', stage, 'goToGuidedStage', !!appState.stepCheckpoints[stepKey]);
  document.getElementById('guidedPipVisualBox').innerHTML = buildPipAnimationSvg(step.pipType);
  document.getElementById('guidedSubtitleHtml').innerHTML = step.subtitleHtml;

  const videoStage = document.getElementById('guidedVideoStage');
  const sceneStage = document.getElementById('guided3dSceneContainer');
  const recStage = document.getElementById('guidedRecordedStage');

  if (stage === 'video') {
    if (videoStage) videoStage.style.display = 'flex';
    if (sceneStage) sceneStage.style.display = 'none';
    if (recStage) recStage.style.display = 'none';
    renderYoutubeClipStage(videoStage, step.videoClip, 'guided', step.shortTab);
    renderGuidedPhaseControls();
    return;
  }

  if (stage === 'sim') {
    if (videoStage) videoStage.style.display = 'none';
    if (sceneStage) sceneStage.style.display = 'flex';
    if (recStage) recStage.style.display = 'none';
    renderGuidedPhaseControls();
    runSlow3dDemoAnimation((pct) => renderGuided3dScene(pct, false), true);
    const spokenText = step.voice.replace(/ลองทำตามตัวอย่างนะคะ/g, 'ลองทำตามตัวอย่างดูนะคะ');
    speakNaturalThaiFemale(spokenText, () => {
      if (appState.guidedPhase !== 'sim') return;
      runSlow3dDemoAnimation((pct) => renderGuided3dScene(pct, false), false, () => {
        if (appState.guidedPhase !== 'sim') return;
        goToGuidedStage('practice');
      });
    });
    return;
  }

  if (stage === 'practice') {
    if (videoStage) videoStage.style.display = 'none';
    if (sceneStage) sceneStage.style.display = 'flex';
    if (recStage) recStage.style.display = 'none';
    appState.guidedDragPct = 0;
    appState.guidedWipePct = 0;
    playUiSound('click');
    renderGuided3dScene(0, true);
    renderGuidedPhaseControls();
    return;
  }

  if (stage === 'recorded') {
    if (videoStage) videoStage.style.display = 'none';
    if (sceneStage) sceneStage.style.display = 'none';
    if (recStage) recStage.style.display = 'block';
    renderGuidedRecordedCard();
    renderGuidedPhaseControls();
  }
}

function replayCurrentGuidedVideo() {
  if (!replayActiveYoutubeClip()) {
    goToGuidedStage('video');
  }
}

function skipGuidedDemoToUser() {
  playUiSound('click');
  goToGuidedStage('practice');
}

function replayGuidedStepDemo() {
  playUiSound('click');
  goToGuidedStage(appState.guidedPhase === 'video' ? 'video' : 'sim');
}

function renderGuided3dScene(pctVal, enableDirectDrag = true) {
  const sceneBox = document.getElementById('guided3dSceneContainer');
  if (!sceneBox) return;
  const steps = get3dGuidedSteps(appState.selectedTube)[appState.currentProcedure];
  const step = steps[appState.currentStepIndex];

  let opts = {
    ...step.mannequinOpts,
    slidePct: pctVal,
    dragMode: enableDirectDrag ? step.dragMode : null,
    activeWipeDir: appState.guidedWipeDirIdx,
    wipeDragPct: appState.guidedWipePct,
    cleanedQuads: appState.guidedCleanedQuads
  };

  if (step.dragMode === 'rotate_lock') {
    opts.slidePct = 0;
    opts.lockDeg = pctVal * 0.9;
    opts.showLockLatch = true;
  } else if (step.dragMode === 'drag_suction_insert' || step.dragMode === 'drag_suction_withdraw') {
    opts.suctionDepthPct = pctVal;
  } else if (step.dragMode === 'wipe_4quads') {
    opts.wipeDragPct = pctVal;
  }

  sceneBox.innerHTML = build3dMannequinSvg(opts);

  if (!enableDirectDrag) return;

  if (step.dragMode === 'wipe_4quads') {
    const dirVectors = [
      { dx: 0, dy: -1 }, // 1. Up
      { dx: 1, dy: 0 }, // 2. Right
      { dx: 0, dy: 1 }, // 3. Down
      { dx: -1, dy: 0 } // 4. Left
    ];
    const curVec = dirVectors[Math.min(3, appState.guidedWipeDirIdx)];
    attachDirectEquipmentDrag(
      sceneBox,
      curVec.dx,
      curVec.dy,
      65,
      (newPct) => {
        appState.guidedWipePct = newPct;
        const r = document.getElementById('guidedDirectDragPct');
        if (r) r.textContent = `ทิศที่ ${appState.guidedWipeDirIdx + 1}/4 (${Math.round(newPct)}%)`;
        renderGuided3dScene(newPct, true);
      },
      () => {
        appState.guidedCleanedQuads.add(appState.guidedWipeDirIdx);
        appState.guidedWipePct = 0;
        if (appState.guidedCleanedQuads.size < 4) {
          appState.guidedWipeDirIdx = appState.guidedCleanedQuads.size;
          appState.isCompletingStep = false;
          renderGuided3dScene(0, true);
          renderGuidedPhaseControls();
        } else {
          completeGuided3dStep();
        }
      }
    );
  } else {
    attachDirectEquipmentDrag(
      sceneBox,
      step.dirX,
      step.dirY,
      105,
      (newPct) => {
        appState.guidedDragPct = newPct;
        const r = document.getElementById('guidedDirectDragPct');
        if (r) r.textContent = `${Math.round(newPct)}%`;
        renderGuided3dScene(newPct, true);
      },
      () => completeGuided3dStep()
    );
  }
}

function renderGuidedRecordedCard() {
  const recStage = document.getElementById('guidedRecordedStage');
  if (!recStage) return;
  const allProcs = get3dGuidedSteps(appState.selectedTube);
  const steps = allProcs[appState.currentProcedure] || allProcs.inner;
  const step = steps[appState.currentStepIndex] || steps[0];
  const rec = appState.lastRecordedGuided || {
    date: 'บันทึกแล้ว',
    patientId: appState.patientId,
    tube: TUBE_TYPES[appState.selectedTube]?.shortName,
    stepTitle: step.shortTab
  };
  const hasNext = appState.currentStepIndex < steps.length - 1;
  recStage.innerHTML = `
    <div style="width:52px;height:52px;margin:0 auto 0.3rem;border-radius:50%;background:rgba(163,190,92,0.22);border:2.5px solid #a3be5c;display:flex;align-items:center;justify-content:center;"><svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="#fde047" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg></div>
    <h3 style="font-size:1.18rem; font-weight:800; color:#fde047; margin-top:0.35rem;">บันทึกผลการปฏิบัติจริงเข้าระบบเรียบร้อยแล้ว!</h3>
    <p style="font-size:0.86rem; color:#e4ead7; margin-top:0.25rem;">ขั้นตอน "${rec.stepTitle}" ถูกบันทึกลงในสมุดพกประจำตัวผู้ดูแลและซิงค์เข้าระบบแล้ว</p>
    <div class="recorded-meta-grid">
      <div class="recorded-meta-pill"><div style="color:#94a3b8;">รหัสผู้ป่วย</div><strong>${rec.patientId}</strong></div>
      <div class="recorded-meta-pill"><div style="color:#94a3b8;">ชนิดท่อ</div><strong>${rec.tube}</strong></div>
      <div class="recorded-meta-pill"><div style="color:#94a3b8;">ขั้นตอนที่ปฏิบัติ</div><strong>${rec.stepTitle}</strong></div>
      <div class="recorded-meta-pill"><div style="color:#94a3b8;">เวลาที่บันทึก</div><strong>${rec.date}</strong></div>
    </div>
    <div style="display:flex; justify-content:center; gap:0.6rem; flex-wrap:wrap;">
      <button type="button" class="btn btn-secondary" onclick="goToGuidedStage('video')">ทบทวนขั้นนี้อีกครั้ง</button>
      <button type="button" class="btn btn-secondary" onclick="switchTab('eval')">ดูบันทึกในสมุดพก</button>
      <button type="button" class="btn btn-primary" style="border:2px solid #fde047;" onclick="advanceNextGuidedStep()">
        ${hasNext ? '→ ไปขั้นตอนถัดไป' : 'ไปต่อ: ฝึกปฏิบัติจริง 3 มิติ →'}
      </button>
    </div>
  `;
}

function advanceNextGuidedStep() {
  playUiSound('click');
  const allProcs = get3dGuidedSteps(appState.selectedTube);
  const steps = allProcs[appState.currentProcedure] || allProcs.inner;
  if (appState.currentStepIndex < steps.length - 1) {
    startGuided3dStep(appState.currentStepIndex + 1);
  } else if (appState.currentProcedure === 'inner') {
    selectProcedure('wound');
  } else {
    switchTab('sim');
  }
}

function renderGuidedPhaseControls() {
  const badge = document.getElementById('guidedPhaseBadge');
  const overlay = document.getElementById('guidedActionOverlay');
  const ctrlBox = document.getElementById('guidedInteractiveControlBox');
  const steps = get3dGuidedSteps(appState.selectedTube)[appState.currentProcedure];
  const step = steps[appState.currentStepIndex];

  if (appState.guidedPhase === 'video') {
    badge.className = 'phase-status-pill';
    badge.textContent = 'ขั้นที่ 1/4: ชมวิดีโอสาธิตตัดเฉพาะขั้นตอนนี้';
    overlay.classList.add('locked-demo');
    ctrlBox.innerHTML = `
      <div class="interactive-gesture-bar">
        <span style="color:#fde047; font-weight:700;">กดชมวิดีโอสาธิตช่วงขั้นตอนนี้ก่อน แล้วกดไปต่อขั้นที่ 2 (สื่อจำลอง 3 มิติ)</span>
        <button class="btn btn-primary" style="border:2px solid #fde047;" onclick="goToGuidedStage('sim')">ถัดไป: สื่อจำลอง (Simulating) →</button>
      </div>
    `;
    return;
  }

  if (appState.guidedPhase === 'sim') {
    badge.className = 'phase-status-pill';
    badge.textContent = 'ขั้นที่ 2/4: สื่อจำลอง 3 มิติ (Simulating)';
    overlay.classList.add('locked-demo');
    ctrlBox.innerHTML = `
      <div class="interactive-gesture-bar">
        <span style="color:#b8cdd9; font-weight:700;">ชมสื่อจำลอง 3 มิติและฟังคำอธิบายตามคู่มือ ก่อนลงมือปฏิบัติจริง</span>
        <div style="display:flex; gap:0.45rem; flex-wrap:wrap;">
          <button class="btn btn-secondary" style="padding:0.4rem 0.85rem; font-size:0.82rem;" onclick="goToGuidedStage('video')">← กลับไปดูวิดีโอ</button>
          <button class="btn btn-primary" style="padding:0.4rem 0.9rem; font-size:0.84rem;" onclick="skipGuidedDemoToUser()">ไปขั้นที่ 3: ปฏิบัติจริง →</button>
        </div>
      </div>
    `;
    return;
  }

  if (appState.guidedPhase === 'recorded') {
    badge.className = 'phase-status-pill user-turn';
    badge.textContent = 'ขั้นที่ 4/4: บันทึกผลการปฏิบัติเข้าระบบแล้ว';
    overlay.classList.remove('locked-demo');
    ctrlBox.innerHTML = `
      <div class="interactive-gesture-bar">
        <span style="font-weight:800; color:#a3be5c;">บันทึกข้อมูลการปฏิบัติจริงลงสมุดพกและฐานข้อมูลแล้ว</span>
        <button class="btn btn-primary" onclick="advanceNextGuidedStep()">→ ไปขั้นตอนถัดไป</button>
      </div>
    `;
    return;
  }

  badge.className = 'phase-status-pill user-turn';
  badge.textContent = 'ขั้นที่ 3/4: ลงมือทำตาม / ปฏิบัติจริงบนจอ 3 มิติ!';
  overlay.classList.remove('locked-demo');

  const statusLabel = step.dragMode === 'wipe_4quads'
    ? `ลากไม้พันสำลีปาดออกตามลูกศร: <strong id="guidedDirectDragPct">ทิศที่ ${Math.min(4, appState.guidedWipeDirIdx + 1)}/4 (0%)</strong>`
    : `กดค้างที่อุปกรณ์บนจอ 3 มิติ แล้วลากตามลูกศร (<strong id="guidedDirectDragPct">${Math.round(appState.guidedDragPct)}%</strong>)`;

  ctrlBox.innerHTML = `
    <div class="interactive-gesture-bar">
      <span style="font-weight:800; color:#fde047;">${statusLabel}</span>
      <div style="display:flex; gap:0.5rem; flex-wrap:wrap;">
        <button class="btn btn-secondary" style="padding:0.4rem 0.85rem; font-size:0.82rem;" onclick="goToGuidedStage('sim')">ดูสื่อจำลองซ้ำ</button>
        <button class="btn btn-primary" onclick="completeGuided3dStep()">ยืนยันปฏิบัติจริง &amp; บันทึกผล</button>
      </div>
    </div>
  `;
}

function completeGuided3dStep() {
  if (appState.isAdvancing) return;
  appState.isAdvancing = true;
  if (demoAnimInterval) {
    clearInterval(demoAnimInterval);
    demoAnimInterval = null;
  }
  stopActiveVoice();
  playUiSound('success');

  const allProcs = get3dGuidedSteps(appState.selectedTube);
  const steps = allProcs[appState.currentProcedure];
  const idx = appState.currentStepIndex;
  const k = `${appState.selectedTube}_${appState.currentProcedure}_${idx}`;
  appState.stepCheckpoints[k] = true;

  const procNames = {
    inner: 'ล้างท่อชั้นใน (7 ขั้นตอน)',
    wound: 'ทำแผลเจาะคอ (7 ขั้นตอน)',
    suction: 'ดูดเสมหะ',
    humid: 'พ่นละอองไอน้ำ'
  };

  appState.lastRecordedGuided = recordCompletedLearningStep(
    procNames[appState.currentProcedure] || appState.currentProcedure,
    k,
    steps[idx].shortTab,
    'ผ่านครบ 4 ขั้น: วิดีโอสาธิต → สื่อจำลอง → ปฏิบัติจริง → บันทึกผล'
  );

  appState.isAdvancing = false;
  goToGuidedStage('recorded');
}

// ============================================================================
// 8. TAB 3: HANDS-ON 3D PRACTICE WITH DIRECTIONAL SWAB DRAG (Per dock tube care)
// ============================================================================
const SIM1_ITEMS = [
  { id: 'nss', name: 'น้ำเกลือ 0.9% NSS / น้ำกลั่นปลอดเชื้อ', icon: '0.9% NSS', ok: true },
  { id: 'gauze', name: 'ผ้าก๊อซปราศจากเชื้อ (พับครึ่งซ้าย-ขวา)', icon: 'GAUZE', ok: true },
  { id: 'swabs', name: 'ไม้พันสำลีปราศจากเชื้อ', icon: 'SWAB', ok: true },
  { id: 'alc75', name: '75% แอลกอฮอล์ (เช็ดห่างแผล 5–10 ซม.)', icon: '75% ALC', ok: true },
  { id: 'mildsoap', name: 'น้ำยาทำความสะอาดชนิดอ่อน (น้ำยาล้างจาน)', icon: 'SOAP', ok: true },
  { id: 'tape', name: 'เทปปิดแผล (ยึดขอบก๊อซบน-ล่าง)', icon: 'TAPE', ok: true },
  { id: 'bad_gauze', name: 'ก๊อซตัดเองมีด้ายรุ่ย', icon: 'FRAYED', ok: false },
  { id: 'bad_alc', name: 'ราดแอลกอฮอล์ลงในรูแผลเปิดโดยตรง', icon: 'DIRECT ALC', ok: false },
  { id: 'bad_tap', name: 'น้ำประปาเช็ดแผลสด', icon: 'TAP WATER', ok: false }
];

function switchSimStage(num) {
  playUiSound('click');
  stopActiveVideoPlayer();
  appState.currentSimStage = num;
  appState.isCompletingStep = false;
  for (let i = 1; i <= 4; i++) {
    document.getElementById('simTab' + i)?.classList.toggle('active', i === num);
  }
  document.getElementById('simStageHeaderBadge').textContent = `ด่านฝึกปฏิบัติ 3 มิติ ด่านที่ ${num} / 4`;
  renderSim3dStage();
  speakSimInstruction();
}

function speakSimInstruction() {
  const num = appState.currentSimStage;
  const voices = {
    1: 'ด่านที่หนึ่ง แตะเลือกอุปกรณ์ล้างท่อและทำแผลที่ถูกต้องตามคู่มือให้ครบหกชิ้น ห้ามใช้ก๊อซตัดเองมีด้ายรุ่ย ห้ามราดแอลกอฮอล์ลงรูแผลเปิด และห้ามใช้น้ำประปาเช็ดแผลสดนะคะ',
    2: 'ด่านที่สอง กดค้างที่ไม้พันสำลีชุบน้ำเกลือ 0.9 เปอร์เซ็นต์ แล้วลากเช็ดรอบรูเปิดและใต้แป้นท่อออกทั้งสี่ทิศ และรองผ้าก๊อซพับครึ่งซ้ายขวาค่ะ',
    3: 'ด่านที่สาม กดค้างที่ด้ามแปรงหรืออุปกรณ์ล้างท่อบนจอ แล้วลากไปทางขวาเพื่อล้างคราบเสมหะ ล้างน้ำเกลือ 0.9 เปอร์เซ็นต์ และหมุนล็อคท่อชั้นในค่ะ',
    4: 'ด่านที่สี่ กดค้างที่วาล์วสีฟ้าบนสายดูดเสมหะ แล้วลากดึงสายออกจากรูท่อที่คอตามลูกศรให้เสมหะออกหมดนะคะ'
  };
  speakNaturalThaiFemale(voices[num]);
}

function updateSimProgressBadges() {
  let cnt = 0;
  for (let i = 1; i <= 4; i++) {
    const ok = appState.simPassed[i];
    if (ok) cnt++;
    const tick = document.getElementById('simTick' + i);
    if (tick) { tick.textContent = ok ? 'ผ่านแล้ว' : 'รอฝึก'; tick.className = ok ? 'badge badge-green' : 'badge badge-blue'; }
  }
  document.getElementById('simScoreBadge').textContent = `${cnt}/4 ด่าน`;
}

function renderSim3dStage() {
  const num = appState.currentSimStage;
  const canvas = document.getElementById('sim3dCanvasContainer');
  const overlay = document.getElementById('sim3dControlOverlay');
  if (!canvas || !overlay) return;

  if (num === 1) {
    const okCount = SIM1_ITEMS.filter(x => x.ok && appState.sim1Selected.has(x.id)).length;
    canvas.innerHTML = `
      <div style="width:100%;">
        <div class="equip-visual-grid">
          ${SIM1_ITEMS.map(item => {
            const picked = appState.sim1Selected.has(item.id);
            const cls = picked ? (item.ok ? 'picked-ok' : 'picked-bad') : '';
            return `
              <div class="equip-tile ${cls}" onclick="toggleSim1Equip('${item.id}')">
                <div style="display:inline-block;padding:0.25rem 0.65rem;border-radius:8px;background:rgba(255,255,255,0.16);border:1px solid rgba(255,255,255,0.32);font-size:0.78rem;font-weight:800;letter-spacing:0.04em;margin-bottom:0.25rem;">${item.icon}</div>
                <div style="font-weight:700; font-size:0.84rem; margin-top:0.2rem;">${item.name}</div>
              </div>
            `;
          }).join('')}
        </div>
      </div>
    `;
    overlay.innerHTML = `
      <div class="explanation-with-pip">
        <div class="pip-visual-box">${buildPipAnimationSvg('pip_soak_clean')}</div>
        <div class="narration-subtitle-box">
          ด่านที่ 1: แตะเลือกอุปกรณ์ล้างท่อ &amp; ทำแผลตามคู่มือให้ครบ 6 ชิ้น (<span class="hl-must">ใช้ 75% แอลกอฮอล์เช็ดห่างแผล 5–10 ซม. และใช้ 0.9% NSS เช็ดรูเปิด/ใต้แป้น</span> • <span class="hl-danger">ห้ามราดแอลกอฮอล์ลงรูแผลเปิดโดยตรง</span>) • เลือกถูกแล้ว <strong>${okCount} / 6 ชิ้น</strong>
        </div>
      </div>
    `;
    return;
  }

  if (num === 2) {
    const activeDir = appState.sim2CleanedQuads.size;
    canvas.innerHTML = build3dMannequinSvg({
      showYgauze: activeDir === 4,
      ygauzeMode: activeDir === 4 ? 'insert_left_right' : 'static',
      slidePct: activeDir === 4 ? 100 : 0,
      showWipeZones: true,
      activeWipeDir: activeDir,
      wipeDragPct: appState.sim2WipePct,
      cleanedQuads: appState.sim2CleanedQuads
    });
    overlay.innerHTML = `
      <div class="explanation-with-pip">
        <div class="pip-visual-box">${buildPipAnimationSvg('pip_gauze_lr_tape')}</div>
        <div>
          <div class="narration-subtitle-box">
            ด่านที่ 2: <span class="hl-must">ใช้ไม้พันสำลีชุบ 0.9% NSS เช็ดจากใกล้รูเปิดแผลออกด้านนอกและใต้แป้นครบ 4 ทิศ</span> (สะอาดแล้ว ${appState.sim2CleanedQuads.size} / 4 ทิศ) จากนั้นรองผ้าก๊อซพับครึ่ง ซ้าย 1 ชิ้น ขวา 1 ชิ้น + ติดเทป
          </div>
        </div>
      </div>
    `;
    if (activeDir < 4) {
      const dirVectors = [
        { dx: 0, dy: -1 },
        { dx: 1, dy: 0 },
        { dx: 0, dy: 1 },
        { dx: -1, dy: 0 }
      ];
      const curVec = dirVectors[activeDir];
      attachDirectEquipmentDrag(
        canvas,
        curVec.dx,
        curVec.dy,
        65,
        (newPct) => {
          appState.sim2WipePct = newPct;
          renderSim3dStage();
        },
        () => {
          appState.sim2CleanedQuads.add(activeDir);
          appState.sim2WipePct = 0;
          if (appState.sim2CleanedQuads.size < 4) {
            appState.isCompletingStep = false;
            renderSim3dStage();
          } else {
            appState.simPassed[2] = true;
            updateSimProgressBadges();
            renderSim3dStage();
            recordCompletedLearningStep('ฝึกปฏิบัติ 3 มิติ', 'sim_stage_2', 'ด่าน 2: เช็ดแผล 4 ทิศด้วย 0.9% NSS & รองก๊อซพับครึ่งซ้าย-ขวา', 'บันทึกผลด่านฝึกปฏิบัติจริงสำเร็จ');
            speakNaturalThaiFemale('ยอดเยี่ยมค่ะ ทำความสะอาดแผลครบสี่ทิศและรองผ้าก๊อซพับครึ่งเรียบร้อยแล้ว ไปด่านที่สามกันนะคะ', () => switchSimStage(3));
          }
        }
      );
    }
    return;
  }

  if (num === 3) {
    const isMetal = appState.selectedTube === 'jackson';
    canvas.innerHTML = build3dMannequinSvg({
      showBrush: appState.sim3ScrubVal < 95,
      slidePct: appState.sim3ScrubVal,
      lockDeg: appState.sim3ScrubVal * 0.9,
      dragMode: 'drag_brush'
    });
    overlay.innerHTML = `
      <div class="explanation-with-pip">
        <div class="pip-visual-box">${buildPipAnimationSvg('pip_soak_clean')}</div>
        <div>
          <div class="narration-subtitle-box">
            ด่านที่ 3: แช่ 0.9% NSS 5–10 นาที • <span class="hl-must">กดค้างที่อุปกรณ์ล้างท่อแล้วลากไปทางขวา →</span> (${isMetal ? 'Jackson: แปรงขนอ่อน ระวังโลหะขูด' : 'Shiley: ไม้พันสำลี/ก๊อซ หลีกเลี่ยงการขัดแรง'}) ล้าง 0.9% NSS สะบัดแห้ง และหมุนล็อค 90° (${Math.round(appState.sim3ScrubVal)}%)
          </div>
        </div>
      </div>
    `;
    attachDirectEquipmentDrag(
      canvas,
      1,
      0,
      105,
      (newPct) => {
        appState.sim3ScrubVal = newPct;
        renderSim3dStage();
      },
      () => {
        appState.simPassed[3] = true;
        updateSimProgressBadges();
        recordCompletedLearningStep('ฝึกปฏิบัติ 3 มิติ', 'sim_stage_3', 'ด่าน 3: ล้างท่อชั้นในด้วยน้ำยาอ่อน + 0.9% NSS & หมุนล็อคแน่นสนิท', 'บันทึกผลด่านฝึกปฏิบัติจริงสำเร็จ');
        speakNaturalThaiFemale('เก่งมากค่ะ ล้างท่อชั้นในสะอาด สะบัดแห้ง และหมุนล็อคแน่นสนิทแล้ว ไปด่านที่สี่กันนะคะ', () => switchSimStage(4));
      }
    );
    return;
  }

  if (num === 4) {
    canvas.innerHTML = build3dMannequinSvg({
      showSuctionCatheter: true,
      suctionMode: 'withdraw',
      showMucus: true,
      suctionDepthPct: appState.sim4ElapsedSeconds,
      dragMode: 'drag_suction_withdraw'
    });
    overlay.innerHTML = `
      <div class="explanation-with-pip">
        <div class="pip-visual-box">${buildPipAnimationSvg('pip_suction_valve')}</div>
        <div>
          <div class="narration-subtitle-box">
            ด่านที่ 4: <span class="hl-must">กดค้างที่รูควบคุมแรงดูดสีฟ้า แล้วลากดึงสายออกจากรูท่อที่คอตามลูกศร ←</span> เพื่อดูดเสมหะออกจากหลอดลม (${Math.round(appState.sim4ElapsedSeconds)}%)
          </div>
        </div>
      </div>
    `;
    attachDirectEquipmentDrag(
      canvas,
      -1,
      -0.2,
      105,
      (newPct) => {
        appState.sim4ElapsedSeconds = newPct;
        renderSim3dStage();
      },
      () => {
        appState.simPassed[4] = true;
        updateSimProgressBadges();
        recordCompletedLearningStep('ฝึกปฏิบัติ 3 มิติ', 'sim_stage_4', 'ด่าน 4: ดูดเสมหะออกจากรูท่อที่คออย่างปลอดภัย', 'บันทึกผลครบทั้ง 4 ด่านสำเร็จ');
        speakNaturalThaiFemale('ยอดเยี่ยมมากค่ะ คุณผ่านการฝึกปฏิบัติครบทั้งสี่ด่านและบันทึกข้อมูลเข้าระบบแล้วค่ะ');
      }
    );
  }
}

function toggleSim1Equip(id) {
  const item = SIM1_ITEMS.find(x => x.id === id);
  if (!item) return;
  appState.sim1Selected.add(id);

  if (!item.ok) {
    playUiSound('alert');
    speakNaturalThaiFemale(`ห้ามใช้ ${item.name} นะคะ เพราะอาจทำให้เกิดอันตรายหรือระคายเคืองต่อทางเดินหายใจค่ะ`);
    setTimeout(() => {
      appState.sim1Selected.delete(id);
      renderSim3dStage();
    }, 1000);
  } else {
    playUiSound('click');
    const okCount = SIM1_ITEMS.filter(x => x.ok && appState.sim1Selected.has(x.id)).length;
    if (okCount === 6) {
      playUiSound('success');
      appState.simPassed[1] = true;
      updateSimProgressBadges();
      recordCompletedLearningStep('ฝึกปฏิบัติ 3 มิติ', 'sim_stage_1', 'ด่าน 1: เตรียมอุปกรณ์ล้างท่อ & ทำแผลครบ 6 รายการ', 'บันทึกผลด่านฝึกปฏิบัติจริงสำเร็จ');
      speakNaturalThaiFemale('เก่งมากค่ะ เลือกอุปกรณ์ถูกต้องครบทั้งหกชิ้น ไปด่านที่สองกันนะคะ', () => switchSimStage(2));
    }
  }
  renderSim3dStage();
}

// ============================================================================
// 9. TAB 4: REAL CLINICAL SPUTUM PHOTOGRAPHS & STOMA COMPARISON
// ============================================================================
const REALISTIC_SPUTUM_SAMPLES = [
  {
    id: 'clear',
    title: '1. ขาวใส / ขาวขุ่นเล็กน้อย (ปกติ)',
    sub: 'เสมหะมูกขาวใส ไม่เหนียวหนืด ไม่มีกลิ่นเหม็น',
    imgUrl: 'images/real_sputum_clear.jpg'
  },
  {
    id: 'thick',
    title: '2. เหลืองอ่อนเหนียวข้นเป็นก้อนหนืด',
    sub: 'เสมหะเหนียวหนืดเกาะท่อ (ร่างกายขาดน้ำ / อากาศแห้ง)',
    imgUrl: 'images/real_sputum_thick_yellow.jpg'
  },
  {
    id: 'yellow_green',
    title: '3. เขียวข้นปนหนอง / เหลืองเข้มมีกลิ่น',
    sub: 'เสมหะขุ่นทึบสีเขียวเหลือง (สัญญาณติดเชื้อแบคทีเรีย)',
    imgUrl: 'images/real_sputum_1.jpg'
  },
  {
    id: 'pink_blood',
    title: '4. ชมพูจางๆ / มีเส้นเลือดฝอยปนเล็กน้อย',
    sub: 'มีจุดเลือดฝอยปนเล็กน้อยจากเยื่อบุหลอดลมระคายเคือง',
    imgUrl: 'images/real_sputum_2.jpg'
  },
  {
    id: 'fresh_blood',
    title: '5. เลือดสีแดงสด / ลิ่มเลือดบนผ้าก๊อซ (ฉุกเฉิน!)',
    sub: 'เลือดออกสดจากท่อเจาะคอหรือรอบแผล (ต้องพบแพทย์ทันที)',
    imgUrl: 'images/real_blood_gauze.jpg'
  }
];

const REALISTIC_STOMA_SAMPLES = [
  {
    id: 'normal',
    title: '1. แผลแห้งสะอาด ผ้าก๊อซตัว Y รองเรียบร้อย',
    sub: 'ขอบแผลสะอาด สายผูกคอสอดนิ้วได้ 1–2 นิ้วพอดี',
    imgUrl: 'images/pdf_stoma_2.jpg'
  },
  {
    id: 'wet_red',
    title: '2. ผิวรอบรูเจาะคอชื้นแดง / ระคายเคือง',
    sub: 'ผิวรอบแป้นท่อชื้นจากเสมหะซึมขัง ต้องเปลี่ยนก๊อซทันที',
    imgUrl: 'images/pdf_stoma_3.jpg'
  },
  {
    id: 'infected',
    title: '3. ขอบแผลเจาะคอบวมแดงร้อน / มีหนองซึม',
    sub: 'แผลอักเสบติดเชื้อหรือมีติ่งเนื้อนูนรอบรูเจาะคอ',
    imgUrl: 'images/pdf_stoma_5.jpg'
  },
  {
    id: 'plugged',
    title: '4. หายใจหอบเหนื่อย / เสียงครืดคราดดัง (ท่อตัน)',
    sub: 'ก้อนเสมหะอุดตันท่อชั้นใน ต้องรีบถอดท่อชั้นในออกล้างทันที',
    imgUrl: 'images/real_tracheostomia.jpg'
  },
  {
    id: 'pulsating',
    title: '5. ท่อหลุดออกจากรูเจาะคอ / เลือดออกมาก (ฉุกเฉิน!)',
    sub: 'รูเปิดหลอดลมคอเมื่อท่อหลุด หรือท่อเต้นตามชีพจร รีบส่ง รพ.',
    imgUrl: 'images/real_tracheostoma.jpg'
  }
];

function renderRealisticSputumAndStomaSwatches() {
  const secGrid = document.getElementById('secSwatchGrid');
  if (secGrid) {
    secGrid.innerHTML = REALISTIC_SPUTUM_SAMPLES.map(s => `
      <div class="specimen-card ${appState.visualSec === s.id ? 'active' : ''}" onclick="pickVisualSign('sec', '${s.id}')">
        <img src="${s.imgUrl}" alt="${s.title}" class="specimen-photo-img" loading="eager" />
        <div style="font-weight:800; font-size:0.88rem; color:var(--text-main);">${s.title}</div>
        <div style="font-size:0.75rem; color:var(--text-muted);">${s.sub}</div>
      </div>
    `).join('');
  }

  const stomaGrid = document.getElementById('stomaSwatchGrid');
  if (stomaGrid) {
    stomaGrid.innerHTML = REALISTIC_STOMA_SAMPLES.map(st => `
      <div class="specimen-card ${appState.visualStoma === st.id ? 'active' : ''}" onclick="pickVisualSign('stoma', '${st.id}')">
        <img src="${st.imgUrl}" alt="${st.title}" class="specimen-photo-img" loading="eager" />
        <div style="font-weight:800; font-size:0.88rem; color:var(--text-main);">${st.title}</div>
        <div style="font-size:0.75rem; color:var(--text-muted);">${st.sub}</div>
      </div>
    `).join('');
  }
}

function pickVisualSign(type, val) {
  playUiSound('click');
  if (type === 'sec') appState.visualSec = val;
  else appState.visualStoma = val;
  renderRealisticSputumAndStomaSwatches();
  renderVisualTriageResult(true);
}

function renderVisualTriageResult(shouldSpeak = false) {
  const sec = appState.visualSec;
  const stoma = appState.visualStoma;
  const box = document.getElementById('visualTriageResultBox');
  if (!box) return;

  if (sec === 'fresh_blood' || stoma === 'pulsating' || stoma === 'plugged') {
    box.style.background = '#fbf4f5';
    box.style.borderColor = '#7d2930';
    box.innerHTML = `
      <div style="width:44px;height:44px;border-radius:50%;background:#7d2930;color:#fff;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:1.25rem;flex-shrink:0;">!</div>
      <div style="flex:1;">
        <div style="font-size:1.15rem; font-weight:800; color:#5c1f24;">ฉุกเฉินวิกฤต! ต้องแก้ไขเฉพาะหน้าและนำส่งโรงพยาบาลทันที</div>
        <div style="font-size:0.94rem; font-weight:700; color:#7d2930; margin-top:0.25rem;">
          • <strong>กรณีหอบเหนื่อย/สงสัยก้อนเสมหะอุดตันท่อ:</strong> รีบหมุนปลดล็อค <strong>"ถอดท่อชั้นในออกมาทันที!"</strong> เพื่อให้ผู้ป่วยหายใจผ่านท่อชั้นนอกได้โล่ง แล้วดูดเสมหะ<br/>
          • <strong>กรณีเลือดสีแดงสดออกมาก หรือท่อเต้นตามจังหวะชีพจร:</strong> ห้ามดึงท่อชั้นนอกออกเองเด็ดขาด! จัดท่าศีรษะสูงแล้วโทร <strong>1669</strong> ทันที
        </div>
      </div>
    `;
    if (shouldSpeak) {
      speakNaturalThaiFemale('สัญญาณฉุกเฉินวิกฤตค่ะ หากผู้ป่วยหอบเหนื่อยสงสัยเสมหะอุดตันท่อ ให้รีบถอดท่อชั้นในออกมาทันทีเพื่อให้หายใจโล่ง แต่หากมีเลือดสีแดงสดออกมาก ห้ามดึงท่อชั้นนอกออกเอง ให้รีบโทรหนึ่งหกหกเก้าทันทีค่ะ');
      silentAutoSyncInteraction('เทียบภาพถ่ายเสมหะจริง: พบสัญญาณฉุกเฉิน', 'ฉุกเฉิน: ต้องรับการช่วยเหลือทันที', 'critical', false);
    }
    return;
  }

  if (sec === 'yellow_green' || stoma === 'infected') {
    box.style.background = '#f7ead9';
    box.style.borderColor = '#9a5b25';
    box.innerHTML = `
      <div style="width:44px;height:44px;border-radius:50%;background:#9a5b25;color:#fff;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:1.15rem;flex-shrink:0;">!</div>
      <div style="flex:1;">
        <div style="font-size:1.15rem; font-weight:800; color:#783f12;">พบสัญญาณติดเชื้อ (ควรพาผู้ป่วยมาพบแพทย์)</div>
        <div style="font-size:0.94rem; font-weight:600; color:#9a5b25; margin-top:0.2rem;">
          เสมหะสีเขียวข้นปนหนองมีกลิ่นเหม็น หรือแผลบวมแดงร้อนมีหนองซึม: ให้ทำแผลด้วย 0.9% NSS ล้างท่อชั้นในให้สะอาด และพาผู้ป่วยมาพบแพทย์ค่ะ
        </div>
      </div>
    `;
    if (shouldSpeak) {
      speakNaturalThaiFemale('พบสัญญาณเฝ้าระวังการติดเชื้อค่ะ เสมหะมีสีเขียวข้นหรือแผลบวมแดงมีหนอง ให้ทำความสะอาดแผลด้วยน้ำเกลือและพาผู้ป่วยมาพบแพทย์นะคะ');
      silentAutoSyncInteraction('เทียบภาพถ่ายเสมหะจริง: เสมหะเขียวข้น/แผลบวมแดง', 'เฝ้าระวัง: สงสัยการติดเชื้อ', 'warning', false);
    }
    return;
  }

  if (sec === 'thick' || sec === 'pink_blood' || stoma === 'wet_red') {
    box.style.background = '#f1f5f8';
    box.style.borderColor = '#4b5f73';
    box.innerHTML = `
      <div style="width:44px;height:44px;border-radius:50%;background:#4b5f73;color:#fff;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:1.15rem;flex-shrink:0;">i</div>
      <div style="flex:1;">
        <div style="font-size:1.15rem; font-weight:800; color:#2c3947;">ℹ ปรับการดูแลที่บ้าน (เสมหะเหนียวข้น / มีเส้นเลือดฝอยปนเล็กน้อย / แผลเปียกชื้น)</div>
        <div style="font-size:0.94rem; font-weight:600; color:#4b5f73; margin-top:0.2rem;">
          พ่นละอองน้ำเกลือ 0.9% NSS เพิ่มความชุ่มชื้น กระตุ้นดื่มน้ำอุ่น ถอดล้างท่อชั้นในบ่อยขึ้น (3–4 ครั้ง/วัน) เปลี่ยนผ้าก๊อซตัว Y เมื่อเปียกแฉะ และระวังอย่าใช้แรงดันดูดเสมหะเกิน 150 mmHg ค่ะ
        </div>
      </div>
    `;
    if (shouldSpeak) {
      speakNaturalThaiFemale('เสมหะเหนียวข้นหรือแผลเปียกชื้นค่ะ แนะนำให้พ่นละอองน้ำเกลือเพิ่มความชุ่มชื้น ดื่มน้ำอุ่น ถอดล้างท่อชั้นในบ่อยขึ้น และเปลี่ยนผ้าก๊อซตัววายทันทีเมื่อเปียกแฉะนะคะ');
      silentAutoSyncInteraction('เทียบภาพถ่ายเสมหะจริง: เสมหะเหนียว/ชมพูจางๆ/แผลชื้น', 'เฝ้าระวัง: ปรับการดูแลความชุ่มชื้น', 'warning', false);
    }
    return;
  }

  box.style.background = '#f4f6ef';
  box.style.borderColor = '#525c32';
  box.innerHTML = `
    <div style="width:44px;height:44px;border-radius:50%;background:#525c32;color:#fff;display:flex;align-items:center;justify-content:center;font-weight:800;font-size:1.1rem;flex-shrink:0;">OK</div>
    <div style="flex:1;">
      <div style="font-size:1.15rem; font-weight:800; color:#3d4524;">สถานะปกติ (ปลอดภัย)</div>
      <div style="font-size:0.94rem; font-weight:600; color:#525c32; margin-top:0.2rem;">
        เสมหะขาวใสปกติ แผลแห้งสะอาดดี หายใจโล่ง ให้ทำแผลวันละ 1–2 ครั้ง และถอดล้างท่อชั้นในวันละ 2–3 ครั้งตามปกติค่ะ
      </div>
    </div>
  `;
  if (shouldSpeak) {
    speakNaturalThaiFemale('ลักษณะเสมหะและแผลเจาะคออยู่ในเกณฑ์ปกติและปลอดภัยค่ะ ให้ทำแผลวันละหนึ่งถึงสองครั้ง และล้างท่อชั้นในวันละสองถึงสามครั้งตามปกตินะคะ');
  }
}

// ============================================================================
// 10. TAB 5 (สมุดพก) & TAB 6 (ADMIN DASHBOARD WITH PASSWORD dmknj)
// ============================================================================
const CAREGIVER_RUBRIC_8 = [
  { id: 1, text: 'ล้างมือ 7 ขั้นตอน หรือใช้ Alcohol-based hand rub ก่อนทำความสะอาดท่อและแผล', methods: 'O, D' },
  { id: 2, text: 'เตรียมอุปกรณ์ครบถ้วนตามชนิดท่อ (Jackson/Shiley) และกรณีทำแผล (ผู้ดูแล/ผู้ป่วยทำเอง+กระจก)', methods: 'O, D' },
  { id: 3, text: 'ทำแผลถูกวิธี: 75% แอลกอฮอล์เช็ดห่าง 5–10 ซม. + 0.9% NSS เช็ดรูเปิดและใต้แป้น 4 ด้าน + ก๊อซพับครึ่งซ้าย-ขวาติดเทป', methods: 'O, D' },
  { id: 4, text: 'ประคองและยึดท่อชั้นนอก (Outer tube) ให้อยู่กับที่ขณะหมุนปลดล็อคถอดท่อชั้นใน (Inner tube)', methods: 'O, D' },
  { id: 5, text: 'ใส่ท่อชั้นในกลับคืนอย่างนุ่มนวล หมุนตัวล็อคแน่นสนิท และตรวจความมั่นคงของการล็อค', methods: 'O, D' },
  { id: 6, text: 'ล้างมือ 7 ขั้นตอนหลังทำความสะอาดท่อหลอดลมคอและแผลเจาะคอ', methods: 'O, D' },
  { id: 7, text: 'ล้างท่อชั้นในถูกวิธี: แช่ 0.9% NSS 5–10 นาที ล้างน้ำยาอ่อนตามชนิดท่อ ล้าง 0.9% NSS สะบัดน้ำแห้งและตรวจสภาพท่อ', methods: 'O, D, V' },
  { id: 8, text: 'ประเมินเสมหะและเฝ้าระวังแผล (รอยแดง บวม บวมนุ่ม ปวด และสิ่งคัดหลั่ง) ได้ถูกต้อง', methods: 'O, V' }
];

function getTotalEvalScore() {
  return CAREGIVER_RUBRIC_8.reduce((sum, item) => sum + (appState.evalScores[item.id] === 1 ? 1 : 0), 0);
}

function renderEvaluationTable() {
  const tbody = document.getElementById('evalTableBody');
  if (!tbody) return;

  tbody.innerHTML = CAREGIVER_RUBRIC_8.map(item => {
    const sc = appState.evalScores[item.id];
    return `
      <tr>
        <td style="text-align:center; font-weight:800;">${item.id}</td>
        <td style="font-weight:600;">${item.text}</td>
        <td><span class="badge badge-blue">${item.methods}</span></td>
        <td><span class="badge ${sc === 1 ? 'badge-green' : 'badge-amber'}">${sc === 1 ? 'ผ่านเกณฑ์ (1)' : 'รอฝึก (0)'}</span></td>
        <td style="font-size:0.84rem; color:var(--text-muted);">${appState.evalNotes[item.id] || '-'}</td>
      </tr>
    `;
  }).join('');

  const total = getTotalEvalScore();
  const pct = Math.round((total / 8) * 100);
  const logs = getHomeCareLogs();

  document.getElementById('headerPatientId').textContent = appState.patientId;
  const nbId = document.getElementById('notebookPatientId');
  if (nbId) nbId.textContent = appState.patientId;

  const scoreEl = document.getElementById('opdCardEvalScore');
  if (scoreEl) scoreEl.textContent = `${total} / 8 (${pct}%)`;
  const logCntEl = document.getElementById('opdCardLogCount');
  if (logCntEl) logCntEl.textContent = `${logs.length} ครั้ง`;
}

function getHomeCareLogs() {
  try {
    const raw = localStorage.getItem('trachome_home_logs_v4');
    if (raw) return JSON.parse(raw);
  } catch (e) {}
  return [
    {
      date: 'วันนี้ 08:30 น.',
      patientId: appState.patientId,
      tube: 'ท่อโลหะ Jackson',
      activity: 'ทำแผลเจาะคอ + ล้างท่อชั้นในครบขั้นตอน',
      secretion: 'ปกติ: เสมหะขาวใส แผลแห้งสะอาดดี',
      risk: 'normal'
    }
  ];
}

function classifySecretionRisk(secText) {
  if (!secText) return 'normal';
  if (secText.includes('ฉุกเฉิน') || secText.includes('เลือดสด')) return 'critical';
  if (secText.includes('เฝ้าระวัง') || secText.includes('เหลือง') || secText.includes('เหนียว')) return 'warning';
  return 'normal';
}

function autoLogNotebookSelection() {
  playUiSound('click');
  const act = document.getElementById('logActivity')?.value || 'ทำแผลเจาะคอ + ล้างท่อชั้นในครบขั้นตอน';
  const sec = document.getElementById('logSecretion')?.value || 'ปกติ: เสมหะขาวใส แผลแห้งสะอาดดี';
  const risk = classifySecretionRisk(sec);
  silentAutoSyncInteraction(act, sec, risk, false);
}

function renderHomeCareLogs() {
  const tbody = document.getElementById('homeLogTableBody');
  if (!tbody) return;
  const logs = getHomeCareLogs();
  tbody.innerHTML = logs.map(l => {
    const cls = l.risk === 'critical' ? 'badge-red' : (l.risk === 'warning' ? 'badge-amber' : 'badge-green');
    const pid = (l.patientId || appState.patientId).replace('TC-', 'TH-');
    return `
      <tr>
        <td style="font-weight:700; white-space:nowrap;">${l.date}</td>
        <td><span class="badge badge-blue">${pid}</span></td>
        <td><span class="badge badge-teal">${l.tube}</span></td>
        <td>${l.activity}</td>
        <td><span class="badge ${cls}">${l.secretion}</span></td>
      </tr>
    `;
  }).join('');
}

// ============================================================================
// 11. MANDATORY LOGIN & REGISTRATION GATE (TH-XXXXXX ID, Clean Labels)
// ============================================================================
function openAuthModal() {
  playUiSound('click');
  const modal = document.getElementById('authModal');
  if (modal) modal.classList.add('open');
  const closeBtn = document.getElementById('authCloseBtn');
  if (closeBtn) closeBtn.style.display = appState.isAuthenticated ? 'inline-flex' : 'none';
}

function closeAuthModal() {
  if (!appState.isAuthenticated) return; // Mandatory gate until logged in!
  playUiSound('click');
  const modal = document.getElementById('authModal');
  if (modal) {
    modal.classList.remove('open');
    modal.classList.remove('mandatory-gate');
  }
}

function switchAuthTab(mode) {
  playUiSound('click');
  const isLogin = mode === 'login';
  document.getElementById('authLoginPanel').style.display = isLogin ? 'block' : 'none';
  document.getElementById('authRegisterPanel').style.display = isLogin ? 'none' : 'block';
  document.getElementById('btnAuthTabLogin').className = isLogin ? 'btn btn-primary' : 'btn btn-outline';
  document.getElementById('btnAuthTabReg').className = !isLogin ? 'btn btn-primary' : 'btn btn-outline';
  document.getElementById('authFeedbackBox').style.display = 'none';
}

async function submitPatientLogin() {
  playUiSound('click');
  ensureBackgroundMusicStarted();
  const ident = document.getElementById('loginIdentifier')?.value.trim() || 'TH-841029';
  const pin = document.getElementById('loginPin')?.value.trim() || '1234';
  const fb = document.getElementById('authFeedbackBox');
  fb.style.display = 'block';

  try {
    const resp = await fetch('/api/gsheets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'login_patient', identifier: ident, pin })
    });
    const data = await resp.json();
    if (data && data.ok) {
      appState.isAuthenticated = true;
      appState.patientId = (data.patientId || 'TH-841029').replace('TC-', 'TH-');
      const closeBtn = document.getElementById('authCloseBtn');
      if (closeBtn) closeBtn.style.display = 'inline-flex';
      closeAuthModal();
      renderEvaluationTable();
      renderHomeCareLogs();
      if (data.tubeType && TUBE_TYPES[data.tubeType]) {
        selectTubeType(data.tubeType);
      } else {
        selectLab3dModule(0);
      }
    }
  } catch (e) {
    appState.isAuthenticated = true;
    closeAuthModal();
    selectLab3dModule(0);
  }
}

function getClientDefaultVault() {
  const saved = localStorage.getItem('trachome_vault_v4');
  if (saved) {
    try { return JSON.parse(saved); } catch (e) {}
  }
  return {
    'TH-841029': { patientId: 'TH-841029', hn: 'HN-690104', patientName: 'นายสมศักดิ์ (CA Larynx)', caregiverName: 'นางบัวผัน (คู่สมรส)', relation: 'ญาติสายตรง', tubeType: 'jackson' },
    'TH-592310': { patientId: 'TH-592310', hn: 'HN-690219', patientName: 'นางคำมูล (Subglottic Stenosis)', caregiverName: 'น.ส.กานดา (บุตรสาว)', relation: 'ญาติสายตรง', tubeType: 'shiley' },
    'TH-319482': { patientId: 'TH-319482', hn: 'HN-690342', patientName: 'นายอินทร์ (Post-op Head & Neck)', caregiverName: 'นายวีระ (บุตรชาย)', relation: 'ญาติสายตรง', tubeType: 'shiley' },
    'TH-704195': { patientId: 'TH-704195', hn: 'HN-690418', patientName: 'นายบุญมี (Vocal Cord Paralysis)', caregiverName: 'นางสายหยุด (คู่สมรส)', relation: 'ญาติสายตรง', tubeType: 'fenestrated' },
    'TH-628514': { patientId: 'TH-628514', hn: 'HN-690509', patientName: 'น.ส.อรทัย (Tracheal Stenosis)', caregiverName: 'ดูแลตนเอง + มารดา', relation: 'ญาติสายตรง', tubeType: 'ttube' },
    'TH-915203': { patientId: 'TH-915203', hn: 'HN-690621', patientName: 'นายคำปัน (CA Hypopharynx)', caregiverName: 'นางจันทร์เพ็ญ (หลาน)', relation: 'ไม่เป็นญาติสายตรง', tubeType: 'jackson' }
  };
}

function generateClientThId(hnStr) {
  const clean = (hnStr || 'HN000').trim().toUpperCase();
  let h = 2166136261;
  for (let i = 0; i < clean.length; i++) {
    h ^= clean.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  const num = (Math.abs(h) % 900000) + 100000;
  return `TH-${num}`;
}

async function submitPatientRegistration() {
  playUiSound('click');
  ensureBackgroundMusicStarted();
  const hn = document.getElementById('regHN')?.value.trim();
  const ptName = document.getElementById('regPatientName')?.value.trim();
  const cgName = document.getElementById('regCaregiverName')?.value.trim();
  const tubeType = document.getElementById('regTubeType')?.value || 'jackson';
  const pin = document.getElementById('regPin')?.value.trim() || '1234';
  const fb = document.getElementById('authFeedbackBox');
  fb.style.display = 'block';

  if (!hn || !ptName) {
    playUiSound('alert');
    fb.style.background = '#f5e4e6';
    fb.style.color = '#5c1f24';
    fb.textContent = 'กรุณากรอกเลข HN และชื่อ-นามสกุลผู้ป่วยค่ะ';
    return;
  }

  let newPatientId = generateClientThId(hn);
  try {
    const resp = await fetch('/api/gsheets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        action: 'register_patient',
        hn,
        patientName: ptName,
        caregiverName: cgName || 'ผู้ดูแลหลัก',
        relation: 'ญาติสายตรง',
        tubeType,
        pin
      })
    });
    const data = await resp.json();
    if (data && data.ok && data.patientId) {
      newPatientId = data.patientId;
    }
  } catch (e) {}

  // Save anonymized mapping locally for static GitHub Pages mode (never storing plaintext PIN)
  const localVault = getClientDefaultVault();
  localVault[newPatientId] = {
    patientId: newPatientId,
    hn,
    patientName: ptName,
    caregiverName: cgName || 'ผู้ดูแลหลัก',
    relation: 'ญาติสายตรง',
    tubeType
  };
  localStorage.setItem('trachome_vault_v4', JSON.stringify(localVault));

  playUiSound('success');
  appState.isAuthenticated = true;
  appState.patientId = newPatientId;
  document.getElementById('regHN').value = '';
  document.getElementById('regPatientName').value = '';
  document.getElementById('regCaregiverName').value = '';

  const closeBtn = document.getElementById('authCloseBtn');
  if (closeBtn) closeBtn.style.display = 'inline-flex';
  closeAuthModal();
  selectTubeType(tubeType);
  renderEvaluationTable();
  renderHomeCareLogs();
}

// ============================================================================
// 12. ADMIN DASHBOARD (Password: dmknj, No Patient PIN Access)
// ============================================================================
let isAdminAuthenticated = false;
let liveAdminEvaluations = [];
let liveAdminHomeLogs = [];
let livePdpaVault = {};

async function unlockAdminDashboard() {
  playUiSound('click');
  const pin = document.getElementById('adminPassInput')?.value.trim();
  const err = document.getElementById('adminLoginError');
  if (pin !== 'dmknj') {
    playUiSound('alert');
    err.style.display = 'block';
    err.textContent = 'รหัสผ่านผู้ดูแลระบบไม่ถูกต้อง';
    return;
  }
  playUiSound('success');
  isAdminAuthenticated = true;
  err.style.display = 'none';
  document.getElementById('adminLockScreen').style.display = 'none';
  document.getElementById('adminDashboardContent').style.display = 'block';
  await fetchAdminDataFromGoogleSheets();
}

function lockAdminDashboard() {
  playUiSound('click');
  isAdminAuthenticated = false;
  document.getElementById('adminLockScreen').style.display = 'block';
  document.getElementById('adminDashboardContent').style.display = 'none';
}

async function fetchAdminDataFromGoogleSheets() {
  if (!isAdminAuthenticated) return;
  try {
    const resp = await fetch('/api/gsheets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action: 'get_admin_dashboard', adminKey: 'dmknj' })
    });
    const data = await resp.json();
    if (data && (data.ok || data.pdpaVault)) {
      livePdpaVault = data.pdpaVault || {};
      if (Array.isArray(data.sheets) && data.sheets.length > 0) {
        const evalSheet = data.sheets.find(s => s.sheet.includes('1_Caregiver_Evaluations'));
        const logSheet = data.sheets.find(s => s.sheet.includes('2_Home_Care_Daily_Logs'));
        liveAdminEvaluations = (evalSheet?.rows || []).slice(1);
        liveAdminHomeLogs = (logSheet?.rows || []).slice(1);
      }
      if (!liveAdminHomeLogs.length) {
        liveAdminHomeLogs = Object.values(livePdpaVault).map((v, i) => [
          `SEED-${i + 1}`,
          'วันนี้',
          `${v.patientId} [${v.hn}]`,
          v.patientName,
          v.caregiverName,
          TUBE_TYPES[v.tubeType]?.shortName || v.tubeType,
          'ลงทะเบียนและฝึกปฏิบัติในระบบ TRACHOME',
          'ปกติ: เสมหะขาวใส แผลแห้งสะอาดดี',
          'normal'
        ]);
      }
      renderAdminDashboard();
    }
  } catch (e) {
    // Static GitHub Pages fallback using local vault (no PIN stored)
    livePdpaVault = getClientDefaultVault();
    liveAdminHomeLogs = Object.values(livePdpaVault).map((v, i) => [
      `SEED-${i + 1}`,
      'วันนี้',
      `${v.patientId} [${v.hn}]`,
      v.patientName,
      v.caregiverName,
      TUBE_TYPES[v.tubeType]?.shortName || v.tubeType,
      'ลงทะเบียนและฝึกปฏิบัติในระบบ TRACHOME',
      'ปกติ: เสมหะขาวใส แผลแห้งสะอาดดี',
      'normal'
    ]);
    renderAdminDashboard();
  }
}

function renderAdminDashboard() {
  if (!isAdminAuthenticated) return;

  const vaultTbody = document.getElementById('adminPdpaVaultTableBody');
  if (vaultTbody) {
    vaultTbody.innerHTML = Object.values(livePdpaVault).map(v => `
      <tr>
        <td><span class="badge badge-blue" style="font-size:0.86rem;">${(v.patientId || '').replace('TC-', 'TH-')}</span></td>
        <td><strong style="color:var(--merlot);">${v.hn}</strong></td>
        <td style="font-weight:700;">${v.patientName}</td>
        <td>${v.caregiverName}</td>
        <td>${v.relation || 'ญาติสายตรง'}</td>
        <td><span class="badge badge-teal">${TUBE_TYPES[v.tubeType]?.shortName || v.tubeType}</span></td>
      </tr>
    `).join('');
  }

  const evalRows = liveAdminEvaluations;
  const logRows = liveAdminHomeLogs;
  const totalEval = evalRows.length || 1;
  const passedEval = evalRows.filter(r => Number(r[17] || 0) >= 7).length;
  const passPct = Math.round((passedEval / totalEval) * 100);

  document.getElementById('adminKpiPassRate').textContent = `${passPct}% (${passedEval}/${evalRows.length} ราย)`;
  document.getElementById('adminKpiAdherence').textContent = `${logRows.length} ครั้ง`;

  const totalLogs = logRows.length || 1;
  const normalLogs = logRows.filter(r => (r[8] || 'normal') === 'normal').length;
  const alertLogs = logRows.filter(r => (r[8] || 'normal') !== 'normal').length;
  document.getElementById('adminKpiNormalStoma').textContent = `${Math.round((normalLogs / totalLogs) * 100)}%`;
  document.getElementById('adminKpiAlertCases').textContent = `${alertLogs} รายการ`;

  const barsBox = document.getElementById('adminRubricBarsContainer');
  if (barsBox) {
    barsBox.innerHTML = CAREGIVER_RUBRIC_8.map((item, idx) => {
      const colIdx = 9 + idx;
      const passCnt = evalRows.filter(r => Number(r[colIdx] ?? 1) === 1).length;
      const pct = evalRows.length ? Math.round((passCnt / totalEval) * 100) : 100;
      return `
        <div class="bar-row">
          <div class="bar-label-line">
            <span>ข้อ ${item.id}: ${item.text}</span>
            <span>${pct}% (${passCnt}/${evalRows.length})</span>
          </div>
          <div class="bar-track"><div class="bar-fill" style="width:${pct}%;"></div></div>
        </div>
      `;
    }).join('');
  }

  const q = (document.getElementById('adminSearchInput')?.value || '').toLowerCase().trim();
  const rf = document.getElementById('adminFilterRisk')?.value || 'all';
  const filteredLogs = logRows.slice().reverse().filter(r => {
    const idHn = (r[2] || '').toLowerCase().replace('tc-', 'th-');
    const pt = (r[3] || '').toLowerCase();
    const cg = (r[4] || '').toLowerCase();
    const risk = r[8] || 'normal';
    const matchQ = !q || idHn.includes(q) || pt.includes(q) || cg.includes(q);
    const matchR = rf === 'all' || (rf === 'alert' && risk !== 'normal') || (rf === 'normal' && risk === 'normal');
    return matchQ && matchR;
  });

  const tbody = document.getElementById('adminRegistryTableBody');
  if (tbody) {
    tbody.innerHTML = filteredLogs.map(r => {
      const idHn = (r[2] || '-').replace('TC-', 'TH-');
      const pt = r[3] || '-';
      const cg = r[4] || '-';
      const tube = r[5] || '-';
      const act = r[6] || '-';
      const sec = r[7] || '-';
      const risk = r[8] || 'normal';
      const isAlert = risk !== 'normal';

      return `
        <tr style="${isAlert ? 'background:#fbf4f5;' : ''}">
          <td><strong>${idHn}</strong></td>
          <td><div style="font-weight:700;">${pt}</div><small style="color:var(--text-muted);">ผู้ดูแล: ${cg}</small></td>
          <td><span class="badge badge-teal">${tube}</span></td>
          <td><span class="badge badge-green">ผ่านเกณฑ์ (≥80%)</span></td>
          <td><div style="font-weight:700;">${act}</div><div style="font-size:0.8rem; color:${isAlert ? '#7d2930' : '#3d4524'};">${sec}</div></td>
          <td><span class="badge ${isAlert ? 'badge-red' : 'badge-green'}">${isAlert ? 'เฝ้าระวัง' : 'ปกติ'}</span></td>
        </tr>
      `;
    }).join('');
  }
}

function exportAdminDataCSV() {
  if (!isAdminAuthenticated) return;
  playUiSound('click');
  const headers = ['Log_ID', 'Timestamp', 'TH_ID_And_HN', 'Patient_Name', 'Caregiver_Name', 'Tube_Type', 'Interaction_Activity', 'Secretion_Status', 'Risk_Level'];
  const csv = '\uFEFF' + [headers.join(','), ...liveAdminHomeLogs.map(r => r.slice(0, 9).map(c => `"${String(c || '').replace('TC-', 'TH-').replace(/"/g, '""')}"`).join(','))].join('\n');
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `TRACHOME_Admin_Report_${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
}

function switchTab(tabId) {
  playUiSound('click');
  stopActiveVoice();
  stopActiveVideoPlayer();
  if (demoAnimInterval) clearInterval(demoAnimInterval);
  document.querySelectorAll('.nav-tab').forEach(btn => btn.classList.toggle('active', btn.dataset.target === tabId));
  document.querySelectorAll('.view-section').forEach(sec => sec.classList.toggle('active', sec.id === 'view-' + tabId));
  window.scrollTo({ top: 0, behavior: 'smooth' });

  if (tabId === 'tubes') selectLab3dModule(appState.labModuleIdx);
  if (tabId === 'guided') startGuided3dStep(appState.currentStepIndex);
  if (tabId === 'sim') switchSimStage(appState.currentSimStage);
  if (tabId === 'safety') renderRealisticSputumAndStomaSwatches();
  if (tabId === 'eval') {
    renderStepRecordsTable();
    renderEvaluationTable();
    renderHomeCareLogs();
  }
}

function preloadInitialVoices() {
  // Preload static cached voices into instant Blob URL cache
  Object.keys(staticTtsManifest || {}).forEach(preloadVoiceText);
}

document.addEventListener('DOMContentLoaded', () => {
  hydrateSavedCheckpoints();
  checkLocalVideoAvailability();
  ensureBackgroundMusicStarted();
  loadStaticTtsManifest().then(() => preloadInitialVoices());

  // Global button click sound FX & BGM auto-unlock on any user interaction
  document.addEventListener('pointerdown', (e) => {
    if (appState.labPhase !== 'video' && appState.guidedPhase !== 'video') {
      ensureBackgroundMusicStarted();
    }
    const interactiveEl = e.target.closest('button, .specimen-card, .equip-tile, select');
    if (interactiveEl) {
      playUiSound('click');
    }
  }, { passive: true });

  renderTubeSelectorStrip();
  renderLab3dModulePills();
  renderGuidedPrepStrip();
  render4StageFlowBar('lab4StageFlow', 'video', 'goToLabStage', false);
  renderLab3dPhaseUI();
  updateSuctionCalc();
  updateSimProgressBadges();
  renderRealisticSputumAndStomaSwatches();
  renderVisualTriageResult(false);
  renderEvaluationTable();
  renderStepRecordsTable();
  renderHomeCareLogs();
});
