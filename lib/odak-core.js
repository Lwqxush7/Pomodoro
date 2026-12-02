(function (global) {
  'use strict';

  const DEF = {
    pomo: 25,
    short: 5,
    long: 15,
    every: 4,
    goal: 4,
    autoB: true,
    autoP: false,
    push: false,
    localNotif: true,
    pauseAmbientOnBreak: false,
    vol: 0.7,
    sound: 'bell',
    weekMode: 'fixed',
    theme: 'default',
    ambient: 'off',
    ambientVol: 0.35,
    ambient2: 'off',
    ambient2Vol: 0.25,
    tickSound: 'off',
    ringMode: true,
    autoNextTask: true
  };

  const DEFAULT_TAGS = ['Genel', 'Kod', 'Ders', 'Okuma', 'İş'];
  const DAYS = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];
  const DAYSF = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
  const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
  const AMBIENT_MODES = ['off', 'rain', 'brown', 'hum', 'fireplace', 'white'];

  function escHtml(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function localKey(d) {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${day}`;
  }

  function parseLocal(key) {
    const [y, m, d] = String(key).split('-').map(Number);
    return new Date(y, m - 1, d);
  }

  function startOfWeek(d) {
    const day = d.getDay();
    const diff = (day + 6) % 7;
    const nd = new Date(d);
    nd.setDate(d.getDate() - diff);
    nd.setHours(0, 0, 0, 0);
    return nd;
  }

  function addDays(d, n) {
    const nd = new Date(d);
    nd.setDate(d.getDate() + n);
    return nd;
  }

  function validMode(m) {
    return ['pomo', 'short', 'long'].includes(m) ? m : 'pomo';
  }

  function sanitizeCfg(raw) {
    const c = { ...DEF, ...(raw && typeof raw === 'object' ? raw : {}) };
    const clamp = (v, min, max, fb) => {
      const n = parseInt(v, 10);
      return Number.isNaN(n) ? fb : Math.max(min, Math.min(max, n));
    };
    c.pomo = clamp(c.pomo, 1, 120, DEF.pomo);
    c.short = clamp(c.short, 1, 60, DEF.short);
    c.long = clamp(c.long, 1, 60, DEF.long);
    c.every = clamp(c.every, 2, 12, DEF.every);
    c.goal = clamp(c.goal, 1, 24, DEF.goal);
    const vol = parseFloat(c.vol);
    c.vol = Number.isNaN(vol) ? DEF.vol : Math.max(0, Math.min(1, vol));
    const av = parseFloat(c.ambientVol);
    c.ambientVol = Number.isNaN(av) ? DEF.ambientVol : Math.max(0, Math.min(1, av));
    const av2 = parseFloat(c.ambient2Vol);
    c.ambient2Vol = Number.isNaN(av2) ? DEF.ambient2Vol : Math.max(0, Math.min(1, av2));
    c.sound = ['bell', 'classic', 'chime', 'digital'].includes(c.sound) ? c.sound : DEF.sound;
    c.weekMode = c.weekMode === 'iso' ? 'iso' : 'fixed';
    c.theme = ['default', 'oled', 'forest', 'sunset'].includes(c.theme) ? c.theme : 'default';
    c.ambient = AMBIENT_MODES.includes(c.ambient) ? c.ambient : 'off';
    c.ambient2 = AMBIENT_MODES.includes(c.ambient2) ? c.ambient2 : 'off';
    c.tickSound = ['off', 'soft', 'mech'].includes(c.tickSound) ? c.tickSound : 'off';
    c.autoB = !!c.autoB;
    c.autoP = !!c.autoP;
    c.push = !!c.push;
    c.localNotif = c.localNotif !== false;
    c.pauseAmbientOnBreak = !!c.pauseAmbientOnBreak;
    c.ringMode = c.ringMode !== false;
    c.autoNextTask = c.autoNextTask !== false;
    return c;
  }

  function normalizeLog(log) {
    if (!log || typeof log !== 'object') return {};
    const out = {};
    for (const k of Object.keys(log)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(k)) continue;
      const e = log[k];
      if (!e || typeof e !== 'object') continue;
      const entry = { ...e };
      if (!Array.isArray(entry.sessions)) {
        const count = typeof entry.n === 'number' ? Math.max(0, Math.min(100, entry.n)) : 0;
        const pLen = typeof entry.pomo === 'number' && entry.pomo > 0 ? entry.pomo : 25;
        entry.sessions = Array(count).fill(pLen);
      } else {
        entry.sessions = entry.sessions.map((v) => Math.max(1, Math.min(240, Number(v) || 25)));
      }
      if (entry.sessions.length === 0) continue;
      const len = entry.sessions.length;
      entry.tags = Array.isArray(entry.tags)
        ? entry.tags.map((t) => (typeof t === 'string' && t.trim() ? t.trim().slice(0, 20) : 'Genel'))
        : [];
      while (entry.tags.length < len) entry.tags.push('Genel');
      if (entry.tags.length > len) entry.tags = entry.tags.slice(0, len);
      if (Array.isArray(entry.hours)) {
        entry.hours = entry.hours.slice(0, len).map((h) => {
          const n = Number(h);
          return Number.isInteger(n) && n >= 0 && n <= 23 ? n : null;
        });
      }
      if (Array.isArray(entry.tasks)) {
        entry.tasks = entry.tasks.slice(0, len).map((t) => (typeof t === 'string' ? t.slice(0, 60) : ''));
      }
      if (Array.isArray(entry.times)) {
        entry.times = entry.times.slice(0, len).map((tm) => (typeof tm === 'string' && /^\d{2}:\d{2}$/.test(tm) ? tm : ''));
      }
      entry.n = len;
      entry.date = k;
      delete entry.pomo;
      out[k] = entry;
    }
    return out;
  }

  function normalizeTasks(list) {
    if (!Array.isArray(list)) return [];
    return list
      .filter((x) => x && typeof x === 'object' && typeof x.title === 'string' && x.title.trim())
      .slice(0, 30)
      .map((x) => {
        const estRaw = parseInt(x.est, 10);
        const est = Number.isNaN(estRaw) ? 1 : Math.max(1, Math.min(12, estRaw));
        return {
          id: typeof x.id === 'string' && x.id ? x.id : 't_' + Math.random().toString(36).slice(2, 9),
          title: x.title.trim().slice(0, 60),
          done: !!x.done,
          pomos: Math.max(0, parseInt(x.pomos, 10) || 0),
          est
        };
      });
  }

  function fmt(s) {
    const safe = Math.max(0, Math.floor(Number(s) || 0));
    const m = Math.floor(safe / 60).toString().padStart(2, '0');
    const sec = (safe % 60).toString().padStart(2, '0');
    return `${m}:${sec}`;
  }

  function fmtMin(min) {
    const m = Math.max(0, Math.round(Number(min) || 0));
    if (m < 60) return m + ' dk';
    const h = Math.floor(m / 60);
    const r = m % 60;
    return r ? `${h} sa ${r} dk` : `${h} sa`;
  }

  function computeStreak(log, todayRef) {
    let streak = 0;
    let d = new Date(todayRef || Date.now());
    d.setHours(0, 0, 0, 0);
    if (!((log && log[localKey(d)] && log[localKey(d)].n) > 0)) {
      d = addDays(d, -1);
    }
    while ((log && log[localKey(d)] && log[localKey(d)].n) > 0) {
      streak++;
      d = addDays(d, -1);
    }
    return streak;
  }

  function getMonthWeeks(year, month, mode) {
    const mStart = new Date(year, month, 1);
    const mEnd = new Date(year, month + 1, 0);
    const dim = mEnd.getDate();
    const weeks = [];
    if (mode === 'iso') {
      let cur = new Date(mStart);
      while (cur <= mEnd) {
        const wStart = new Date(cur);
        const dayOfWeek = (cur.getDay() + 6) % 7;
        const daysUntilSun = 6 - dayOfWeek;
        const candidateEnd = addDays(wStart, daysUntilSun);
        const wEnd = candidateEnd > mEnd ? new Date(mEnd) : candidateEnd;
        weeks.push({ wStart, wEnd });
        cur = addDays(wEnd, 1);
      }
      return weeks;
    }
    for (let w = 0; w < 4; w++) {
      const wStart = new Date(year, month, w * 7 + 1);
      const wLastDay = w === 3 ? dim : Math.min((w + 1) * 7, dim);
      const wEnd = new Date(year, month, wLastDay);
      weeks.push({ wStart, wEnd });
    }
    return weeks;
  }

  function computeExtraMinutesUpdate({ currentLeft, currentSessionMin, fallbackMin, mins }) {
    const addSec = mins * 60;
    if (mins < 0 && currentLeft <= 60) {
      return { ok: false, reason: 'min', message: 'Süre en az 1 dakika olabilir' };
    }
    if (mins > 0 && currentLeft >= 240 * 60) {
      return { ok: false, reason: 'max', message: 'Süre en fazla 240 dakika olabilir' };
    }
    const newLeft = mins < 0 ? Math.max(60, currentLeft + addSec) : Math.min(240 * 60, currentLeft + addSec);
    const deltaSec = newLeft - currentLeft;
    if (deltaSec === 0) {
      return { ok: false, reason: 'noop', message: '' };
    }
    const minRequired = Math.max(1, Math.min(240, Math.ceil(newLeft / 60)));
    const newSessionMin = Math.min(240, Math.max(minRequired, Math.round((currentSessionMin || fallbackMin || 25) + deltaSec / 60)));
    const absSec = Math.abs(deltaSec);
    const message = absSec < 60
      ? (deltaSec < 0 ? `-${absSec} sn azaltıldı` : `+${absSec} sn eklendi`)
      : (deltaSec < 0 ? `-${Math.round(absSec / 60)} dk azaltıldı` : `+${Math.round(absSec / 60)} dk eklendi`);
    return {
      ok: true,
      newLeft,
      deltaSec,
      newSessionMin,
      message
    };
  }

  function computeNextModeOnSkip({ mode }) {
    // Atlanan tamamlanmamış bir pomodoro hiçbir zaman otomatik uzun mola ödülü vermez
    return mode === 'pomo' ? 'short' : 'pomo';
  }

  function resolveDayRolloverState({ lastUpdate, log, todayStr, currentTotal }) {
    if (lastUpdate && localKey(new Date(lastUpdate)) !== todayStr) {
      return (log && log[todayStr] && log[todayStr].n) || 0;
    }
    return Math.max(0, parseInt(currentTotal, 10) || 0);
  }

  function computeQueueEstimate({ tasks, cfg, currentMode, currentLeftSec, nowMs }) {
    const openTasks = Array.isArray(tasks) ? tasks.filter((t) => !t.done) : [];
    const remainingPomos = openTasks.reduce((sum, t) => {
      const est = Math.max(1, parseInt(t.est, 10) || 1);
      const pomos = Math.max(0, parseInt(t.pomos, 10) || 0);
      return sum + Math.max(1, est - pomos);
    }, 0);
    if (remainingPomos <= 0) {
      return { openCount: openTasks.length, remainingPomos: 0, totalMinutes: 0, etaStr: '' };
    }
    const pomoMin = Math.max(1, Number(cfg?.pomo) || 25);
    const shortMin = Math.max(1, Number(cfg?.short) || 5);
    const longMin = Math.max(1, Number(cfg?.long) || 15);
    const every = Math.max(2, Number(cfg?.every) || 4);
    let totalSec = 0;
    const firstLeft = currentMode === 'pomo' ? Math.max(0, Number(currentLeftSec) || pomoMin * 60) : pomoMin * 60;
    if (currentMode !== 'pomo') {
      totalSec += Math.max(0, Number(currentLeftSec) || 0);
    }
    totalSec += firstLeft;
    for (let i = 1; i < remainingPomos; i++) {
      const breakMin = (i % every === 0) ? longMin : shortMin;
      totalSec += breakMin * 60 + pomoMin * 60;
    }
    const refNow = Number.isFinite(nowMs) ? nowMs : Date.now();
    const etaDate = new Date(refNow + totalSec * 1000);
    const etaStr = `${String(etaDate.getHours()).padStart(2, '0')}:${String(etaDate.getMinutes()).padStart(2, '0')}`;
    return {
      openCount: openTasks.length,
      remainingPomos,
      totalMinutes: Math.round(totalSec / 60),
      etaStr
    };
  }

  function computeFlowBreakMinutes(elapsedSec) {
    const mins = Math.max(1, Math.round(Math.max(60, Number(elapsedSec) || 0) / 60));
    return Math.max(1, Math.min(30, Math.round(mins / 5)));
  }

  function csvSafe(val) {
    let s = String(val ?? '').replace(/\r?\n/g, ' ');
    if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
    return '"' + s.replace(/"/g, '""') + '"';
  }

  function buildSessionsCsv(log, fallbackPomoMin = 25) {
    const rows = ['tarih,oturum_no,saat,sure_dk,etiket,gorev'];
    const keys = Object.keys(log || {}).sort();
    for (const k of keys) {
      const e = log[k];
      if (!e) continue;
      const sessions = Array.isArray(e.sessions) && e.sessions.length
        ? e.sessions
        : Array(Math.max(0, e.n || 0)).fill(typeof e.pomo === 'number' && e.pomo > 0 ? e.pomo : fallbackPomoMin);
      for (let i = 0; i < sessions.length; i++) {
        const mins = Math.max(1, Number(sessions[i]) || fallbackPomoMin);
        const tag = (Array.isArray(e.tags) && e.tags[i]) ? e.tags[i] : 'Genel';
        const task = (Array.isArray(e.tasks) && e.tasks[i]) ? e.tasks[i] : '';
        const tm = (Array.isArray(e.times) && e.times[i])
          ? e.times[i]
          : (Array.isArray(e.hours) && Number.isInteger(e.hours[i]) ? `${String(e.hours[i]).padStart(2, '0')}:00` : '');
        rows.push(`${k},${i + 1},${csvSafe(tm)},${mins},${csvSafe(tag)},${csvSafe(task)}`);
      }
    }
    return rows.join('\n');
  }

  global.OdakCore = {
    DEF,
    DEFAULT_TAGS,
    DAYS,
    DAYSF,
    MONTHS,
    AMBIENT_MODES,
    escHtml,
    localKey,
    parseLocal,
    startOfWeek,
    addDays,
    validMode,
    sanitizeCfg,
    normalizeLog,
    normalizeTasks,
    fmt,
    fmtMin,
    computeStreak,
    getMonthWeeks,
    computeExtraMinutesUpdate,
    computeNextModeOnSkip,
    resolveDayRolloverState,
    computeQueueEstimate,
    computeFlowBreakMinutes,
    csvSafe,
    buildSessionsCsv
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
