import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import firebaseConfigHandler from '../api/firebase-config.js';
import scheduleHandler from '../api/schedule.js';

function loadOdakCore() {
  const code = fs.readFileSync(new URL('../lib/odak-core.js', import.meta.url), 'utf8');
  const ctx = { globalThis: {} };
  ctx.globalThis = ctx;
  vm.runInNewContext(code, ctx);
  return ctx.OdakCore;
}

const Core = loadOdakCore();

test('sanitizeCfg handles 0, out-of-range, and new flags properly', () => {
  const cfg = Core.sanitizeCfg({
    pomo: 0,
    short: 999,
    every: 1,
    goal: 'abc',
    ambient: 'fireplace',
    theme: 'sunset',
    pauseAmbientOnBreak: true,
    localNotif: false
  });
  assert.equal(cfg.pomo, 1); // 0 clamps to min 1 instead of falling back to 25
  assert.equal(cfg.short, 60);
  assert.equal(cfg.every, 2);
  assert.equal(cfg.goal, 4);
  assert.equal(cfg.ambient, 'fireplace');
  assert.equal(cfg.theme, 'sunset');
  assert.equal(cfg.pauseAmbientOnBreak, true);
  assert.equal(cfg.localNotif, false);
});

test('computeExtraMinutesUpdate handles positive, negative, sub-minute clamp, and limits', () => {
  const sub = Core.computeExtraMinutesUpdate({
    currentLeft: 25 * 60,
    currentSessionMin: 25,
    fallbackMin: 25,
    mins: -5
  });
  assert.equal(sub.ok, true);
  assert.equal(sub.newLeft, 20 * 60);
  assert.equal(sub.newSessionMin, 20);
  assert.equal(sub.message, '-5 dk azaltıldı');

  const subClampMin = Core.computeExtraMinutesUpdate({
    currentLeft: 80,
    currentSessionMin: 25,
    fallbackMin: 25,
    mins: -5
  });
  assert.equal(subClampMin.ok, true);
  assert.equal(subClampMin.newLeft, 60);
  assert.equal(subClampMin.deltaSec, -20);
  assert.equal(subClampMin.message, '-20 sn azaltıldı');

  const atFloor = Core.computeExtraMinutesUpdate({
    currentLeft: 60,
    currentSessionMin: 25,
    fallbackMin: 25,
    mins: -5
  });
  assert.equal(atFloor.ok, false);
  assert.equal(atFloor.reason, 'min');

  const add = Core.computeExtraMinutesUpdate({
    currentLeft: 25 * 60,
    currentSessionMin: 25,
    fallbackMin: 25,
    mins: 5
  });
  assert.equal(add.ok, true);
  assert.equal(add.newLeft, 30 * 60);
  assert.equal(add.newSessionMin, 30);
  assert.equal(add.message, '+5 dk eklendi');
});

test('normalizeTasks preserves est (1..12) and pomos cleanly', () => {
  const tasks = Core.normalizeTasks([
    { id: 'a', title: 'Rapor yaz', done: false, pomos: 2, est: 5 },
    { id: 'b', title: '  Test  ', done: true, pomos: -3, est: 99 },
    { title: '   ' }
  ]);
  assert.equal(tasks.length, 2);
  assert.equal(tasks[0].est, 5);
  assert.equal(tasks[1].title, 'Test');
  assert.equal(tasks[1].pomos, 0);
  assert.equal(tasks[1].est, 12);
});

test('normalizeLog preserves sessions, tags, hours, tasks, and times', () => {
  const log = Core.normalizeLog({
    '2026-12-02': {
      sessions: [25, 30],
      tags: ['Kod'],
      hours: [10, 99],
      tasks: ['API', 'Test'],
      times: ['10:25', 'invalid']
    },
    'bad-key': { n: 2 }
  });
  assert.ok(log['2026-12-02']);
  assert.equal(log['bad-key'], undefined);
  assert.equal(log['2026-12-02'].n, 2);
  assert.deepEqual(log['2026-12-02'].tags, ['Kod', 'Genel']);
  assert.deepEqual(log['2026-12-02'].hours, [10, null]);
  assert.deepEqual(log['2026-12-02'].times, ['10:25', '']);
});

test('computeStreak calculates active consecutive days including yesterday fallback', () => {
  const ref = new Date(2026, 11, 2, 12, 0, 0);
  const log = {
    '2026-12-01': { n: 2 },
    '2026-11-30': { n: 1 },
    '2026-11-28': { n: 3 }
  };
  assert.equal(Core.computeStreak(log, ref), 2);
  log['2026-12-02'] = { n: 1 };
  assert.equal(Core.computeStreak(log, ref), 3);
});

test('csvSafe neutralizes spreadsheet formula injection', () => {
  assert.equal(Core.csvSafe('=SUM(A1:A2)'), '"\'=SUM(A1:A2)"');
  assert.equal(Core.csvSafe('Kod "Test"\nSatır'), '"Kod ""Test"" Satır"');
});

test('api/firebase-config rejects non-GET and returns only public firebase fields', () => {
  const makeRes = () => ({
    statusCode: 200,
    headers: {},
    body: null,
    setHeader(k, v) { this.headers[k] = v; },
    status(c) { this.statusCode = c; return this; },
    json(b) { this.body = b; return this; },
    send(b) { this.body = b; return this; }
  });

  const postRes = makeRes();
  firebaseConfigHandler({ method: 'POST' }, postRes);
  assert.equal(postRes.statusCode, 405);

  const getRes = makeRes();
  firebaseConfigHandler({ method: 'GET' }, getRes);
  assert.equal(getRes.statusCode, 200);
  assert.equal(getRes.headers['Cache-Control'], 'no-store');
  assert.equal('ONESIGNAL_REST_API_KEY' in getRes.body, false);
});

test('api/schedule validates origin and required fields cleanly', async () => {
  const makeRes = () => ({
    statusCode: 200,
    headers: {},
    body: null,
    setHeader(k, v) { this.headers[k] = v; },
    status(c) { this.statusCode = c; return this; },
    json(b) { this.body = b; return this; },
    send(b) { this.body = b; return this; }
  });

  const badOrigin = makeRes();
  await scheduleHandler({
    method: 'POST',
    headers: { host: 'pomodoro-teal-gamma.vercel.app', origin: 'https://evil.example' },
    body: {}
  }, badOrigin);
  assert.equal(badOrigin.statusCode, 403);

  const missingFields = makeRes();
  await scheduleHandler({
    method: 'POST',
    headers: { host: 'localhost:3000', origin: 'http://localhost:3000' },
    body: { title: 'Test' }
  }, missingFields);
  assert.equal(missingFields.statusCode, 400);
});

test('computeNextModeOnSkip never triggers false long break on new cycle start', () => {
  assert.equal(Core.computeNextModeOnSkip({ mode: 'pomo', total: 4, every: 4 }), 'short');
  assert.equal(Core.computeNextModeOnSkip({ mode: 'pomo', total: 0, every: 4 }), 'short');
  assert.equal(Core.computeNextModeOnSkip({ mode: 'short', total: 4, every: 4 }), 'pomo');
  assert.equal(Core.computeNextModeOnSkip({ mode: 'long', total: 4, every: 4 }), 'pomo');
});

test('resolveDayRolloverState resets total across day boundaries even if running was true', () => {
  const yesterday = new Date(2026, 11, 1, 23, 50, 0).getTime();
  const today = '2026-12-02';
  const log = { '2026-12-01': { n: 5 }, '2026-12-02': { n: 1 } };
  assert.equal(Core.resolveDayRolloverState({
    lastUpdate: yesterday,
    log,
    todayStr: today,
    currentTotal: 5
  }), 1);
  assert.equal(Core.resolveDayRolloverState({
    lastUpdate: new Date(2026, 11, 2, 9, 0, 0).getTime(),
    log,
    todayStr: today,
    currentTotal: 2
  }), 2);
});

test('computeQueueEstimate calculates remaining pomodoros, minutes, and finish HH:MM', () => {
  const now = new Date(2026, 11, 2, 10, 0, 0).getTime();
  const est = Core.computeQueueEstimate({
    tasks: [
      { id: '1', title: 'A', done: false, pomos: 1, est: 2 },
      { id: '2', title: 'B', done: false, pomos: 0, est: 2 },
      { id: '3', title: 'C', done: true, pomos: 2, est: 2 }
    ],
    cfg: { pomo: 25, short: 5, long: 15, every: 4 },
    currentMode: 'pomo',
    currentLeftSec: 25 * 60,
    nowMs: now
  });
  assert.equal(est.openCount, 2);
  assert.equal(est.remainingPomos, 3); // 1 + 2
  assert.equal(est.totalMinutes, 25 + 5 + 25 + 5 + 25); // 85 dk
  assert.equal(est.etaStr, '11:25');
});

test('computeFlowBreakMinutes calculates proportional break cleanly', () => {
  assert.equal(Core.computeFlowBreakMinutes(25 * 60), 5);
  assert.equal(Core.computeFlowBreakMinutes(50 * 60), 10);
  assert.equal(Core.computeFlowBreakMinutes(60), 1);
  assert.equal(Core.computeFlowBreakMinutes(200 * 60), 30);
});

test('buildSessionsCsv outputs session-level rows safely', () => {
  const csv = Core.buildSessionsCsv({
    '2026-12-02': {
      n: 2,
      sessions: [25, 50],
      tags: ['Kod', '=Formula'],
      tasks: ['UI', 'API'],
      times: ['09:30', '10:45']
    }
  });
  const lines = csv.split('\n');
  assert.equal(lines.length, 3);
  assert.equal(lines[0], 'tarih,oturum_no,saat,sure_dk,etiket,gorev');
  assert.equal(lines[1], '2026-12-02,1,"09:30",25,"Kod","UI"');
  assert.equal(lines[2], '2026-12-02,2,"10:45",50,"\'=Formula","API"');
});

test('sanitizeCfg handles tickSound, ringMode, autoNextTask, and ambient2', () => {
  const cfg = Core.sanitizeCfg({
    ambient2: 'rain',
    ambient2Vol: 0.6,
    tickSound: 'mech',
    ringMode: false,
    autoNextTask: false
  });
  assert.equal(cfg.ambient2, 'rain');
  assert.equal(cfg.ambient2Vol, 0.6);
  assert.equal(cfg.tickSound, 'mech');
  assert.equal(cfg.ringMode, false);
  assert.equal(cfg.autoNextTask, false);
});

test('computeTimerRingOffset shrinks clockwise in countdown and grows clockwise in flow mode', () => {
  const c = 678.584;
  // Geri sayım: tam dolu (0) -> saat yönünde boşalma (-0.25C -> -0.5C -> -C)
  assert.equal(Core.computeTimerRingOffset({ ratio: 1, flowMode: false, circumference: c }), 0);
  assert.equal(Core.computeTimerRingOffset({ ratio: 0.75, flowMode: false, circumference: c }), -169.65);
  assert.equal(Core.computeTimerRingOffset({ ratio: 0.5, flowMode: false, circumference: c }), -339.29);
  assert.equal(Core.computeTimerRingOffset({ ratio: 0, flowMode: false, circumference: c }), -678.58);

  // Akış: boş (+C) -> saat yönünde dolma (+0.75C -> +0.5C -> 0)
  assert.equal(Core.computeTimerRingOffset({ ratio: 0, flowMode: true, circumference: c }), 678.58);
  assert.equal(Core.computeTimerRingOffset({ ratio: 0.25, flowMode: true, circumference: c }), 508.94);
  assert.equal(Core.computeTimerRingOffset({ ratio: 0.5, flowMode: true, circumference: c }), 339.29);
  assert.equal(Core.computeTimerRingOffset({ ratio: 1, flowMode: true, circumference: c }), 0);
});

test('normalizeLog, extended CSV, and buildIcsExport preserve notes, ratings, distractions, and taskIds', () => {
  const log = Core.normalizeLog({
    '2026-12-02': {
      sessions: [25],
      tags: ['Kod'],
      tasks: ['API'],
      taskIds: ['t_1'],
      times: ['14:30'],
      notes: ['  Endpoint bitti  '],
      ratings: [5],
      distractions: [2]
    }
  });
  assert.deepEqual(log['2026-12-02'].notes, ['Endpoint bitti']);
  assert.deepEqual(log['2026-12-02'].ratings, [5]);
  assert.deepEqual(log['2026-12-02'].distractions, [2]);
  assert.deepEqual(log['2026-12-02'].taskIds, ['t_1']);

  const extCsv = Core.buildSessionsCsv(log, 25, { extended: true });
  assert.match(extCsv, /not,verim,kesinti/);
  assert.match(extCsv, /"Endpoint bitti",5,2/);

  const ics = Core.buildIcsExport(log, 25);
  assert.match(ics, /BEGIN:VCALENDAR/);
  assert.match(ics, /DTSTART:20261202T140500/);
  assert.match(ics, /DTEND:20261202T143000/);
  assert.match(ics, /SUMMARY:🍅 Kod: API/);
  assert.match(ics, /END:VCALENDAR/);
});

test('normalizeTagColors, normalizeTemplates, and computeFocusRecords work cleanly', () => {
  const colors = Core.normalizeTagColors({ Kod: '#1234AB', Bad: 'red' }, ['Genel', 'Kod']);
  assert.equal(colors.Kod, '#1234ab');
  assert.match(colors.Genel, /^#[0-9a-f]{6}$/);

  const tpls = Core.normalizeTemplates([
    { id: 'r1', name: 'Sabah Rutini', tasks: [{ title: 'Okuma', est: 2 }, { title: '' }] },
    { name: 'Boş', tasks: [] }
  ]);
  assert.equal(tpls.length, 1);
  assert.equal(tpls[0].tasks.length, 1);

  const recs = Core.computeFocusRecords({
    '2026-11-30': { n: 2, sessions: [25, 25], ratings: [4, 5], distractions: [1, 0] },
    '2026-12-01': { n: 3, sessions: [25, 25, 30], ratings: [5, 5, 4], distractions: [0, 1, 0] }
  }, 25, new Date(2026, 11, 2, 12, 0, 0));
  assert.equal(recs.bestStreak, 2);
  assert.equal(recs.bestDay.date, '2026-12-01');
  assert.equal(recs.bestDay.minutes, 80);
  assert.equal(recs.totalDistractions, 2);
  assert.equal(recs.avgRating, 4.6);
  assert.equal(recs.weeklyTrend.length, 8);
});

