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
    autoNextTask: true,
    repeatAlarm: false,
    last10Pulse: true,
    boxBreathing: false,
    weeklyGoal: 20,
    autoCompleteTask: false,
    prepCountdown: false,
    overtimeTrack: false,
    haptic: true
  };

  const DEFAULT_TAGS = ['Genel', 'Kod', 'Ders', 'Okuma', 'İş'];
  const TAG_PALETTE = ['#ffbe6a', '#64d2ff', '#5ee6a8', '#c09cff', '#ff8aa8', '#ffd166', '#4ce3d4', '#ff9e82'];
  const DAYS = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];
  const DAYSF = ['Pazar', 'Pazartesi', 'Salı', 'Çarşamba', 'Perşembe', 'Cuma', 'Cumartesi'];
  const MONTHS = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
  const AMBIENT_MODES = ['off', 'rain', 'brown', 'hum', 'fireplace', 'white', 'ocean', 'forest', 'cafe', 'alpha', 'gamma'];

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
    c.repeatAlarm = !!c.repeatAlarm;
    c.last10Pulse = c.last10Pulse !== false;
    c.boxBreathing = !!c.boxBreathing;
    c.weeklyGoal = clamp(c.weeklyGoal, 1, 100, DEF.weeklyGoal);
    c.autoCompleteTask = !!c.autoCompleteTask;
    c.prepCountdown = !!c.prepCountdown;
    c.overtimeTrack = !!c.overtimeTrack;
    c.haptic = c.haptic !== false;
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
      if (Array.isArray(entry.taskIds)) {
        entry.taskIds = entry.taskIds.slice(0, len).map((id) => (typeof id === 'string' ? id.slice(0, 48) : ''));
      }
      if (Array.isArray(entry.times)) {
        entry.times = entry.times.slice(0, len).map((tm) => (typeof tm === 'string' && /^\d{2}:\d{2}$/.test(tm) ? tm : ''));
      }
      if (Array.isArray(entry.notes)) {
        entry.notes = entry.notes.slice(0, len).map((n) => (typeof n === 'string' ? n.trim().slice(0, 120) : ''));
      }
      if (Array.isArray(entry.ratings)) {
        entry.ratings = entry.ratings.slice(0, len).map((r) => {
          const n = parseInt(r, 10);
          return n >= 1 && n <= 5 ? n : null;
        });
      }
      if (Array.isArray(entry.distractions)) {
        entry.distractions = entry.distractions.slice(0, len).map((d) => Math.max(0, Math.min(99, parseInt(d, 10) || 0)));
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
        const tag = typeof x.tag === 'string' && x.tag.trim() ? x.tag.trim().slice(0, 20) : '';
        const repeat = ['none', 'daily', 'weekly'].includes(x.repeat) ? x.repeat : 'none';
        const lastResetKey = typeof x.lastResetKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x.lastResetKey) ? x.lastResetKey : '';
        return {
          id: typeof x.id === 'string' && x.id ? x.id : 't_' + Math.random().toString(36).slice(2, 9),
          title: x.title.trim().slice(0, 60),
          done: !!x.done,
          pomos: Math.max(0, parseInt(x.pomos, 10) || 0),
          est,
          tag,
          repeat,
          lastResetKey
        };
      });
  }

  function rolloverRecurringTasks(list, todayRef) {
    if (!Array.isArray(list) || !list.length) return { tasks: [], changed: false };
    const ref = new Date(todayRef || Date.now());
    ref.setHours(0, 0, 0, 0);
    const todayStr = localKey(ref);
    const curWeekStr = localKey(startOfWeek(ref));
    let changed = false;
    const tasks = list.map((t) => {
      if (!t || typeof t !== 'object') return t;
      const rep = ['daily', 'weekly'].includes(t.repeat) ? t.repeat : 'none';
      if (rep === 'none') return t;
      const prevKey = typeof t.lastResetKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(t.lastResetKey) ? t.lastResetKey : '';
      if (!prevKey) {
        changed = true;
        return { ...t, lastResetKey: todayStr };
      }
      if (rep === 'daily' && prevKey !== todayStr) {
        changed = true;
        return { ...t, done: false, pomos: 0, lastResetKey: todayStr };
      }
      if (rep === 'weekly') {
        const prevWeekStr = localKey(startOfWeek(parseLocal(prevKey)));
        if (prevWeekStr !== curWeekStr) {
          changed = true;
          return { ...t, done: false, pomos: 0, lastResetKey: todayStr };
        }
      }
      return t;
    });
    return { tasks, changed };
  }

  function normalizeCustomPresets(list) {
    if (!Array.isArray(list)) return [];
    const clamp = (v, min, max, fb) => {
      const n = parseInt(v, 10);
      return Number.isNaN(n) ? fb : Math.max(min, Math.min(max, n));
    };
    return list
      .filter((p) => p && typeof p === 'object')
      .slice(0, 6)
      .map((p) => {
        const pomo = clamp(p.pomo, 1, 120, 25);
        const short = clamp(p.short, 1, 60, 5);
        const long = clamp(p.long, 1, 60, 15);
        const label = typeof p.label === 'string' && p.label.trim() ? p.label.trim().slice(0, 18) : `${pomo}/${short}`;
        return {
          id: typeof p.id === 'string' && p.id ? p.id : 'cp_' + Math.random().toString(36).slice(2, 8),
          label,
          pomo,
          short,
          long
        };
      });
  }

  function normalizeSoundPresets(list) {
    if (!Array.isArray(list)) return [];
    return list
      .filter((p) => p && typeof p === 'object' && typeof p.name === 'string' && p.name.trim())
      .slice(0, 8)
      .map((p) => {
        const ambient = AMBIENT_MODES.includes(p.ambient) ? p.ambient : 'off';
        const ambient2 = AMBIENT_MODES.includes(p.ambient2) ? p.ambient2 : 'off';
        const v1 = parseFloat(p.ambientVol);
        const v2 = parseFloat(p.ambient2Vol);
        return {
          id: typeof p.id === 'string' && p.id ? p.id : 'sp_' + Math.random().toString(36).slice(2, 8),
          name: p.name.trim().slice(0, 28),
          ambient,
          ambientVol: Number.isNaN(v1) ? 0.35 : Math.max(0, Math.min(1, v1)),
          ambient2,
          ambient2Vol: Number.isNaN(v2) ? 0.25 : Math.max(0, Math.min(1, v2))
        };
      })
      .filter((p) => p.ambient !== 'off' || p.ambient2 !== 'off');
  }

  function normalizeRestDays(list) {
    if (!Array.isArray(list)) return [];
    const unique = new Set();
    for (const item of list) {
      if (typeof item === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item)) {
        unique.add(item);
      }
    }
    return Array.from(unique).sort().slice(-180);
  }

  function normalizeTagColors(raw, tags = DEFAULT_TAGS) {
    const out = {};
    const list = Array.isArray(tags) ? tags : DEFAULT_TAGS;
    list.forEach((tg, i) => {
      const candidate = raw && typeof raw === 'object' ? raw[tg] : null;
      if (typeof candidate === 'string' && /^#[0-9a-fA-F]{6}$/.test(candidate)) {
        out[tg] = candidate.toLowerCase();
      } else {
        out[tg] = TAG_PALETTE[i % TAG_PALETTE.length];
      }
    });
    return out;
  }

  function normalizeTemplates(list) {
    if (!Array.isArray(list)) return [];
    return list
      .filter((tpl) => tpl && typeof tpl === 'object' && typeof tpl.name === 'string' && tpl.name.trim() && Array.isArray(tpl.tasks))
      .slice(0, 12)
      .map((tpl) => {
        const cleanTasks = tpl.tasks
          .filter((t) => t && typeof t === 'object' && typeof t.title === 'string' && t.title.trim())
          .slice(0, 15)
          .map((t) => ({
            title: t.title.trim().slice(0, 60),
            est: Math.max(1, Math.min(12, parseInt(t.est, 10) || 1))
          }));
        return {
          id: typeof tpl.id === 'string' && tpl.id ? tpl.id : 'tpl_' + Math.random().toString(36).slice(2, 8),
          name: tpl.name.trim().slice(0, 40),
          tasks: cleanTasks
        };
      })
      .filter((tpl) => tpl.tasks.length > 0);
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

  function computeStreak(log, todayRef, restDays = []) {
    let streak = 0;
    let d = new Date(todayRef || Date.now());
    d.setHours(0, 0, 0, 0);
    const restSet = restDays instanceof Set ? restDays : new Set(Array.isArray(restDays) ? restDays : []);
    if (!((log && log[localKey(d)] && log[localKey(d)].n) > 0)) {
      d = addDays(d, -1);
    }
    let guard = 0;
    while (guard < 3650) {
      guard++;
      const k = localKey(d);
      const cnt = (log && log[k] && log[k].n) ? log[k].n : 0;
      if (cnt > 0) {
        streak++;
        d = addDays(d, -1);
      } else if (restSet.has(k)) {
        d = addDays(d, -1);
      } else {
        break;
      }
    }
    return streak;
  }

  function filterLogByTag(log, tagFilter) {
    if (!log || typeof log !== 'object') return {};
    if (!tagFilter || tagFilter === 'ALL') return log;
    const out = {};
    for (const k of Object.keys(log)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(k)) continue;
      const e = log[k];
      if (!e || !e.n) continue;
      const sessions = Array.isArray(e.sessions) && e.sessions.length ? e.sessions : Array(e.n).fill(25);
      const idxs = [];
      for (let i = 0; i < sessions.length; i++) {
        const tg = (Array.isArray(e.tags) && e.tags[i]) ? e.tags[i] : 'Genel';
        if (tg === tagFilter) idxs.push(i);
      }
      if (!idxs.length) continue;
      const pick = (arr, fb) => (Array.isArray(arr) ? idxs.map((i) => (arr[i] !== undefined ? arr[i] : fb)) : undefined);
      const entry = {
        date: k,
        n: idxs.length,
        sessions: idxs.map((i) => sessions[i]),
        tags: idxs.map((i) => ((Array.isArray(e.tags) && e.tags[i]) ? e.tags[i] : 'Genel'))
      };
      if (Array.isArray(e.hours)) entry.hours = pick(e.hours, null);
      if (Array.isArray(e.tasks)) entry.tasks = pick(e.tasks, '');
      if (Array.isArray(e.taskIds)) entry.taskIds = pick(e.taskIds, '');
      if (Array.isArray(e.times)) entry.times = pick(e.times, '');
      if (Array.isArray(e.notes)) entry.notes = pick(e.notes, '');
      if (Array.isArray(e.ratings)) entry.ratings = pick(e.ratings, null);
      if (Array.isArray(e.distractions)) entry.distractions = pick(e.distractions, 0);
      out[k] = entry;
    }
    return out;
  }

  function onlyRestDaysBetween(prevDate, curDate, restSet) {
    if (!prevDate || !restSet || restSet.size === 0) return false;
    const diff = Math.round((curDate - prevDate) / 86400000);
    if (diff <= 1 || diff > 90) return false;
    for (let step = 1; step < diff; step++) {
      const midKey = localKey(addDays(prevDate, step));
      if (!restSet.has(midKey)) return false;
    }
    return true;
  }

  function computeFocusRecords(log, fallbackPomoMin = 25, todayRef = new Date(), opts = {}) {
    const srcLog = opts && opts.tagFilter && opts.tagFilter !== 'ALL'
      ? filterLogByTag(log, opts.tagFilter)
      : (log || {});
    const restSet = opts && opts.restDays
      ? (opts.restDays instanceof Set ? opts.restDays : new Set(Array.isArray(opts.restDays) ? opts.restDays : []))
      : new Set();
    const keys = Object.keys(srcLog).filter((k) => /^\d{4}-\d{2}-\d{2}$/.test(k)).sort();
    let bestDay = null;
    let bestStreak = 0;
    let curRun = 0;
    let prevDate = null;
    let totalPomos = 0;
    let totalMinutes = 0;
    let totalDistractions = 0;
    let ratingSum = 0;
    let ratingCount = 0;
    let activeDaysTotal = 0;
    const weekdayProfile = [1, 2, 3, 4, 5, 6, 0].map((dow) => ({
      dow,
      label: DAYS[dow],
      pomos: 0,
      minutes: 0
    }));

    for (const k of keys) {
      const e = srcLog[k];
      if (!e || !e.n) continue;
      activeDaysTotal++;
      const sessions = Array.isArray(e.sessions) && e.sessions.length ? e.sessions : Array(e.n).fill(fallbackPomoMin);
      const mins = sessions.reduce((a, b) => a + (Number(b) || fallbackPomoMin), 0);
      totalPomos += e.n;
      totalMinutes += mins;
      if (Array.isArray(e.distractions)) {
        totalDistractions += e.distractions.reduce((a, b) => a + (Number(b) || 0), 0);
      }
      if (Array.isArray(e.ratings)) {
        e.ratings.forEach((r) => {
          const n = Number(r);
          if (n >= 1 && n <= 5) {
            ratingSum += n;
            ratingCount++;
          }
        });
      }
      if (!bestDay || mins > bestDay.minutes || (mins === bestDay.minutes && e.n > bestDay.pomos)) {
        bestDay = { date: k, pomos: e.n, minutes: mins };
      }
      const d = parseLocal(k);
      const wIdx = (d.getDay() + 6) % 7;
      weekdayProfile[wIdx].pomos += e.n;
      weekdayProfile[wIdx].minutes += mins;
      if (prevDate && (Math.round((d - prevDate) / 86400000) === 1 || onlyRestDaysBetween(prevDate, d, restSet))) {
        curRun += 1;
      } else {
        curRun = 1;
      }
      if (curRun > bestStreak) bestStreak = curRun;
      prevDate = d;
    }

    const refToday = new Date(todayRef);
    let activeDaysLast30 = 0;
    for (let i = 0; i < 30; i++) {
      const dk = localKey(addDays(refToday, -i));
      const de = srcLog[dk];
      if ((de && de.n > 0) || restSet.has(dk)) activeDaysLast30++;
    }
    const consistencyPct = Math.round((activeDaysLast30 / 30) * 100);
    let topWeekday = null;
    weekdayProfile.forEach((wp) => {
      if (wp.pomos > 0 && (!topWeekday || wp.minutes > topWeekday.minutes || (wp.minutes === topWeekday.minutes && wp.pomos > topWeekday.pomos))) {
        topWeekday = { label: wp.label, pomos: wp.pomos, minutes: wp.minutes };
      }
    });

    // Son 8 haftalık trend
    const curWeekStart = startOfWeek(refToday);
    const weeklyTrend = [];
    for (let w = 7; w >= 0; w--) {
      const ws = addDays(curWeekStart, -w * 7);
      const we = addDays(ws, 6);
      let pomos = 0;
      let minutes = 0;
      let activeDays = 0;
      const days = [];
      for (let i = 0; i < 7; i++) {
        const dayDate = addDays(ws, i);
        const dayKey = localKey(dayDate);
        const e = srcLog && srcLog[dayKey];
        let dayPomos = 0;
        let dayMins = 0;
        if (e && e.n) {
          dayPomos = e.n;
          const ss = Array.isArray(e.sessions) && e.sessions.length ? e.sessions : Array(e.n).fill(fallbackPomoMin);
          dayMins = ss.reduce((a, b) => a + (Number(b) || fallbackPomoMin), 0);
          pomos += dayPomos;
          minutes += dayMins;
          activeDays++;
        }
        days.push({
          key: dayKey,
          dayName: DAYS[dayDate.getDay()],
          dayNum: dayDate.getDate(),
          pomos: dayPomos,
          minutes: dayMins
        });
      }
      const startMon = MONTHS[ws.getMonth()].slice(0, 3);
      const endMon = MONTHS[we.getMonth()].slice(0, 3);
      const rangeLabel = ws.getMonth() === we.getMonth()
        ? `${ws.getDate()}-${we.getDate()} ${startMon}`
        : `${ws.getDate()} ${startMon}-${we.getDate()} ${endMon}`;
      weeklyTrend.push({
        label: `${ws.getDate()} ${startMon}`,
        startKey: localKey(ws),
        endKey: localKey(we),
        rangeLabel,
        pomos,
        minutes,
        activeDays,
        isCurrent: w === 0,
        days
      });
    }

    return {
      bestDay,
      bestStreak,
      totalPomos,
      totalMinutes,
      avgSessionMin: totalPomos ? Math.round(totalMinutes / totalPomos) : 0,
      avgRating: ratingCount ? Number((ratingSum / ratingCount).toFixed(1)) : 0,
      totalDistractions,
      activeDaysTotal,
      activeDaysLast30,
      consistencyPct,
      weekdayProfile,
      topWeekday,
      weeklyTrend
    };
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
      return sum + Math.max(0, est - pomos);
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

  function filterLogByRange(log, opts = {}) {
    if (!log || typeof log !== 'object') return {};
    const { year, startKey, endKey } = opts || {};
    const out = {};
    for (const k of Object.keys(log)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(k)) continue;
      if (year && !k.startsWith(String(year) + '-')) continue;
      if (startKey && k < startKey) continue;
      if (endKey && k > endKey) continue;
      out[k] = log[k];
    }
    return out;
  }

  function computeWeeklyGoalProgress(log, weeklyGoal = 20, todayRef = new Date()) {
    const ref = new Date(todayRef || Date.now());
    ref.setHours(0, 0, 0, 0);
    const ws = startOfWeek(ref);
    const we = addDays(ws, 6);
    const goal = Math.max(1, parseInt(weeklyGoal, 10) || 20);
    let done = 0;
    let minutes = 0;
    for (let i = 0; i < 7; i++) {
      const dk = localKey(addDays(ws, i));
      const e = log && log[dk];
      if (e && e.n) {
        done += e.n;
        const ss = Array.isArray(e.sessions) && e.sessions.length ? e.sessions : Array(e.n).fill(25);
        minutes += ss.reduce((a, b) => a + (Number(b) || 25), 0);
      }
    }
    const pct = Math.min(100, Math.round((done / goal) * 100));
    return {
      done,
      minutes,
      goal,
      pct,
      weekStartKey: localKey(ws),
      weekEndKey: localKey(we)
    };
  }

  function computeDailyTimeline(entry, fallbackPomoMin = 25, startHour = 8, endHour = 23) {
    const winStart = startHour * 60;
    const winEnd = (endHour + 1) * 60;
    const winSpan = Math.max(60, winEnd - winStart);
    if (!entry || !entry.n) {
      return { startHour, endHour, blocks: [] };
    }
    const sessions = Array.isArray(entry.sessions) && entry.sessions.length ? entry.sessions : Array(entry.n).fill(fallbackPomoMin);
    const blocks = [];
    for (let i = 0; i < sessions.length; i++) {
      const mins = Math.max(1, Number(sessions[i]) || fallbackPomoMin);
      const tag = (Array.isArray(entry.tags) && entry.tags[i]) ? entry.tags[i] : 'Genel';
      const task = (Array.isArray(entry.tasks) && entry.tasks[i]) ? entry.tasks[i] : '';
      const tm = (Array.isArray(entry.times) && entry.times[i]) ? entry.times[i] : '';
      let endMin = null;
      if (/^\d{2}:\d{2}$/.test(tm)) {
        const [hh, mm] = tm.split(':').map(Number);
        endMin = hh * 60 + mm;
      } else if (Array.isArray(entry.hours) && Number.isInteger(entry.hours[i])) {
        endMin = entry.hours[i] * 60 + Math.min(59, mins);
      }
      if (endMin === null) continue;
      const startMin = endMin - mins;
      if (endMin <= winStart || startMin >= winEnd) {
        blocks.push({ idx: i, mins, tag, task, timeStr: tm || `${String(Math.floor(endMin / 60)).padStart(2, '0')}:00`, outOfWindow: true, leftPct: 0, widthPct: 0 });
        continue;
      }
      const cStart = Math.max(winStart, startMin);
      const cEnd = Math.min(winEnd, endMin);
      const leftPct = Number((((cStart - winStart) / winSpan) * 100).toFixed(2));
      const widthPct = Math.max(1.2, Number((((cEnd - cStart) / winSpan) * 100).toFixed(2)));
      blocks.push({
        idx: i,
        mins,
        tag,
        task,
        timeStr: tm || `${String(Math.floor(endMin / 60)).padStart(2, '0')}:${String(endMin % 60).padStart(2, '0')}`,
        outOfWindow: false,
        leftPct,
        widthPct
      });
    }
    return { startHour, endHour, blocks };
  }

  function buildSessionsCsv(log, fallbackPomoMin = 25, opts = {}) {
    const extended = !!opts.extended;
    const srcLog = filterLogByRange(log, opts);
    const rows = [
      extended
        ? 'tarih,oturum_no,saat,sure_dk,etiket,gorev,not,verim,kesinti'
        : 'tarih,oturum_no,saat,sure_dk,etiket,gorev'
    ];
    const keys = Object.keys(srcLog).sort();
    for (const k of keys) {
      const e = srcLog[k];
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
        if (extended) {
          const note = (Array.isArray(e.notes) && e.notes[i]) ? e.notes[i] : '';
          const rating = (Array.isArray(e.ratings) && e.ratings[i] >= 1 && e.ratings[i] <= 5) ? e.ratings[i] : '';
          const dist = (Array.isArray(e.distractions) && Number.isFinite(Number(e.distractions[i]))) ? Number(e.distractions[i]) : 0;
          rows.push(`${k},${i + 1},${csvSafe(tm)},${mins},${csvSafe(tag)},${csvSafe(task)},${csvSafe(note)},${rating},${dist}`);
        } else {
          rows.push(`${k},${i + 1},${csvSafe(tm)},${mins},${csvSafe(tag)},${csvSafe(task)}`);
        }
      }
    }
    return rows.join('\n');
  }

  function icsEscape(s) {
    return String(s ?? '')
      .replace(/\\/g, '\\\\')
      .replace(/\r?\n/g, '\\n')
      .replace(/;/g, '\\;')
      .replace(/,/g, '\\,');
  }

  function fmtIcsDate(d) {
    return (
      d.getFullYear() +
      String(d.getMonth() + 1).padStart(2, '0') +
      String(d.getDate()).padStart(2, '0') +
      'T' +
      String(d.getHours()).padStart(2, '0') +
      String(d.getMinutes()).padStart(2, '0') +
      '00'
    );
  }

  function buildIcsExport(log, fallbackPomoMin = 25, opts = {}) {
    const srcLog = filterLogByRange(log, opts);
    const lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Odak Pomodoro//TR',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH'
    ];
    const keys = Object.keys(srcLog).filter((k) => /^\d{4}-\d{2}-\d{2}$/.test(k)).sort();
    for (const k of keys) {
      const e = srcLog[k];
      if (!e || !e.n) continue;
      const sessions = Array.isArray(e.sessions) && e.sessions.length ? e.sessions : Array(e.n).fill(fallbackPomoMin);
      for (let i = 0; i < sessions.length; i++) {
        const mins = Math.max(1, Number(sessions[i]) || fallbackPomoMin);
        const tag = (Array.isArray(e.tags) && e.tags[i]) ? e.tags[i] : 'Genel';
        const task = (Array.isArray(e.tasks) && e.tasks[i]) ? e.tasks[i] : '';
        const note = (Array.isArray(e.notes) && e.notes[i]) ? e.notes[i] : '';
        const tm = (Array.isArray(e.times) && e.times[i]) ? e.times[i] : '';
        const endD = parseLocal(k);
        if (/^\d{2}:\d{2}$/.test(tm)) {
          const [hh, mm] = tm.split(':').map(Number);
          endD.setHours(hh, mm, 0, 0);
        } else if (Array.isArray(e.hours) && Number.isInteger(e.hours[i])) {
          endD.setHours(e.hours[i], 0, 0, 0);
        } else {
          endD.setHours(12, i % 60, 0, 0);
        }
        const startD = new Date(endD.getTime() - mins * 60000);
        const summary = task ? `🍅 ${tag}: ${task}` : `🍅 Odak (${tag})`;
        const descParts = [`Süre: ${mins} dk`, `Etiket: ${tag}`];
        if (task) descParts.push(`Görev: ${task}`);
        if (note) descParts.push(`Not: ${note}`);
        lines.push(
          'BEGIN:VEVENT',
          `UID:odak-${k}-${i + 1}@odak.app`,
          `DTSTAMP:${fmtIcsDate(endD)}`,
          `DTSTART:${fmtIcsDate(startD)}`,
          `DTEND:${fmtIcsDate(endD)}`,
          `SUMMARY:${icsEscape(summary)}`,
          `DESCRIPTION:${icsEscape(descParts.join(' | '))}`,
          'END:VEVENT'
        );
      }
    }
    lines.push('END:VCALENDAR');
    return lines.join('\r\n');
  }

  function resolveActiveTask(tasks, activeTaskId) {
    if (!Array.isArray(tasks) || !tasks.length) return null;
    if (typeof activeTaskId === 'string' && activeTaskId) {
      const exact = tasks.find((t) => t && t.id === activeTaskId && !t.done);
      if (exact) return exact;
    }
    return tasks.find((t) => t && !t.done) || null;
  }

  function computeTimerRingOffset({ ratio, flowMode, circumference = 678.584 }) {
    const r = Math.max(0, Math.min(1, Number(ratio) || 0));
    const c = Math.max(1, Number(circumference) || 678.584);
    if (flowMode) {
      return Number((c * (1 - r)).toFixed(2));
    }
    const raw = -c * (1 - r);
    return Math.abs(raw) < 0.005 ? 0 : Number(raw.toFixed(2));
  }

  global.OdakCore = {
    DEF,
    DEFAULT_TAGS,
    TAG_PALETTE,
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
    rolloverRecurringTasks,
    normalizeCustomPresets,
    normalizeSoundPresets,
    normalizeRestDays,
    normalizeTagColors,
    normalizeTemplates,
    fmt,
    fmtMin,
    computeStreak,
    filterLogByTag,
    filterLogByRange,
    computeFocusRecords,
    computeWeeklyGoalProgress,
    computeDailyTimeline,
    getMonthWeeks,
    computeExtraMinutesUpdate,
    computeNextModeOnSkip,
    resolveDayRolloverState,
    computeQueueEstimate,
    computeFlowBreakMinutes,
    resolveActiveTask,
    computeTimerRingOffset,
    csvSafe,
    buildSessionsCsv,
    buildIcsExport
  };
})(typeof globalThis !== 'undefined' ? globalThis : window);
