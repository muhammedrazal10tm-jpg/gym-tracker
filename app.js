(() => {
  'use strict';

  const STORAGE_KEY = 'ironlog_workouts_v3';

  function createEmptyState() {
    return {
      version: 3,
      splits: [],
      sessions: [],
      draft: null
    };
  }

  function safeReadStorage(key) {
    try {
      if (typeof localStorage === 'undefined') return null;
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : null;
    } catch (err) {
      return null;
    }
  }

  function safeWriteStorage(key, value) {
    try {
      if (typeof localStorage === 'undefined') return false;
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (err) {
      return false;
    }
  }

  function mergeWithDefaults(raw) {
    const base = createEmptyState();
    if (!raw || typeof raw !== 'object') return base;
    return {
      ...base,
      ...raw,
      splits: Array.isArray(raw.splits) ? raw.splits : [],
      sessions: Array.isArray(raw.sessions) ? raw.sessions : [],
      draft: raw.draft && typeof raw.draft === 'object' ? raw.draft : null
    };
  }

  function getLocalDateStr(date = new Date()) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function shiftDateStr(dateStr, deltaDays) {
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    dt.setDate(dt.getDate() + deltaDays);
    return getLocalDateStr(dt);
  }

  function getWeekStartDateStr(dateStr) {
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    const day = dt.getDay(); // 0=Sun..6=Sat
    const diffToMon = day === 0 ? -6 : 1 - day;
    dt.setDate(dt.getDate() + diffToMon);
    return getLocalDateStr(dt);
  }

  function formatDisplayDate(dateStr) {
    if (!dateStr) return '';
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    return dt.toLocaleDateString(undefined, {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });
  }

  function formatShortDate(dateStr) {
    if (!dateStr) return '';
    const [y, m, d] = dateStr.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    return dt.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });
  }

  function formatMonthLabel(monthKey) {
    if (!monthKey) return '';
    const [y, m] = monthKey.split('-').map(Number);
    const dt = new Date(y, m - 1, 1);
    return dt.toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
  }

  function formatWeekLabel(weekStartStr) {
    if (!weekStartStr) return '';
    const [y, m, d] = weekStartStr.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    return `Wk ${dt.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function formatNumber(n, maxDecimals = 1) {
    if (n === null || n === undefined || Number.isNaN(n)) return '0';
    const factor = Math.pow(10, maxDecimals);
    const rounded = Math.round(n * factor) / factor;
    return Number(rounded.toFixed(maxDecimals)).toString();
  }

  function formatWeightKg(weightKg) {
    return `${formatNumber(weightKg, 1)} kg`;
  }

  function uid(prefix = 'id') {
    return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
  }

  // Split template helpers
  function findSplitById(appState, splitId) {
    return (appState.splits || []).find((s) => s.id === splitId) || null;
  }

  function findSplitByName(appState, name) {
    const clean = String(name || '').trim().toLowerCase();
    if (!clean) return null;
    return (appState.splits || []).find((s) => s.name.toLowerCase() === clean) || null;
  }

  function createOrOpenDraft(appState, dateStr, rawSplitName, existingSplitId = null) {
    const cleanName = String(rawSplitName || '').trim();
    let split = existingSplitId ? findSplitById(appState, existingSplitId) : null;
    if (!split && cleanName) {
      split = findSplitByName(appState, cleanName);
    }

    const splitName = split ? split.name : cleanName;
    const splitId = split ? split.id : uid('split');

    const pendingExercises = split
      ? (split.exercises || []).map((ex) => ({
          id: ex.id,
          name: ex.name,
          lastWeightKg: ex.lastWeightKg,
          lastTargetReps: ex.lastTargetReps,
          lastTotalSets: ex.lastTotalSets,
          lastSetWeights: Array.isArray(ex.lastSetWeights) ? [...ex.lastSetWeights] : [],
          lastSetReps: Array.isArray(ex.lastSetReps) ? [...ex.lastSetReps] : []
        }))
      : [];

    const draft = {
      date: dateStr,
      splitId,
      splitName,
      editingSessionId: null,
      exercises: [],
      pendingExercises
    };
    appState.draft = draft;
    return draft;
  }

  function openSessionInDraft(appState, sessionId) {
    const session = (appState.sessions || []).find((s) => s.id === sessionId);
    if (!session) return null;
    const split = findSplitById(appState, session.splitId);
    const loggedNames = new Set(
      (session.exercises || []).map((ex) => ex.name.toLowerCase())
    );
    const pendingExercises = split
      ? (split.exercises || [])
          .filter((ex) => !loggedNames.has(ex.name.toLowerCase()))
          .map((ex) => ({
            id: ex.id,
            name: ex.name,
            lastWeightKg: ex.lastWeightKg,
            lastTargetReps: ex.lastTargetReps,
            lastTotalSets: ex.lastTotalSets,
            lastSetWeights: Array.isArray(ex.lastSetWeights) ? [...ex.lastSetWeights] : [],
            lastSetReps: Array.isArray(ex.lastSetReps) ? [...ex.lastSetReps] : []
          }))
      : [];

    appState.draft = {
      date: session.date,
      splitId: session.splitId,
      splitName: session.splitName,
      editingSessionId: session.id,
      exercises: (session.exercises || []).map((ex) => ({
        id: ex.id,
        name: ex.name,
        sets: (ex.sets || []).map((s) => ({ weightKg: Number(s.weightKg) || 0, reps: Number(s.reps) || 1 }))
      })),
      pendingExercises
    };
    return appState.draft;
  }

  function getLastExerciseLog(appState, splitName, exerciseName, beforeDate) {
    const targetSplit = String(splitName || '').trim().toLowerCase();
    const targetEx = String(exerciseName || '').trim().toLowerCase();
    const matchingSessions = (appState.sessions || [])
      .filter(
        (sess) =>
          sess.date < beforeDate &&
          sess.splitName.toLowerCase() === targetSplit &&
          (sess.exercises || []).some((e) => e.name.toLowerCase() === targetEx)
      )
      .sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0));

    if (matchingSessions.length === 0) {
      // Fall back to any workout split having the same exercise name
      const anySessions = (appState.sessions || [])
        .filter(
          (sess) =>
            sess.date < beforeDate &&
            (sess.exercises || []).some((e) => e.name.toLowerCase() === targetEx)
        )
        .sort((a, b) => b.date.localeCompare(a.date) || (b.createdAt || 0) - (a.createdAt || 0));
      if (anySessions.length === 0) return null;
      const ex = anySessions[0].exercises.find((e) => e.name.toLowerCase() === targetEx);
      return { date: anySessions[0].date, sets: ex ? ex.sets : [] };
    }

    const ex = matchingSessions[0].exercises.find((e) => e.name.toLowerCase() === targetEx);
    return { date: matchingSessions[0].date, sets: ex ? ex.sets : [] };
  }

  function upsertExerciseInDraft(draft, exercisePayload, replaceIndex = null) {
    if (!draft) return;
    const item = {
      id: exercisePayload.id || uid('ex'),
      name: String(exercisePayload.name || '').trim(),
      sets: (exercisePayload.sets || []).map((s) => ({
        weightKg: Number(Number(s.weightKg).toFixed(4)),
        reps: parseInt(s.reps, 10)
      }))
    };

    if (replaceIndex !== null && replaceIndex >= 0 && replaceIndex < draft.exercises.length) {
      draft.exercises[replaceIndex] = item;
    } else {
      draft.exercises.push(item);
    }

    // Remove from pendingExercises if matched
    const lower = item.name.toLowerCase();
    draft.pendingExercises = (draft.pendingExercises || []).filter(
      (p) => p.name.toLowerCase() !== lower
    );
  }

  function saveDraftWorkout(appState) {
    const draft = appState.draft;
    if (!draft || !draft.splitName || !draft.exercises || draft.exercises.length === 0) {
      return { session: null, highlights: [] };
    }

    // Compare each exercise vs previous sessions before saving
    const highlights = [];
    for (const ex of draft.exercises) {
      const prev = getLastExerciseLog(appState, draft.splitName, ex.name, draft.date);
      if (!prev || !prev.sets.length) continue;
      const prevBestW = Math.max(...prev.sets.map((s) => Number(s.weightKg) || 0));
      const newBestW = Math.max(...ex.sets.map((s) => Number(s.weightKg) || 0));
      const prevBestRAtW = Math.max(
        ...prev.sets.filter((s) => Number(s.weightKg) === prevBestW).map((s) => Number(s.reps) || 0)
      );
      const newBestRAtW = Math.max(
        ...ex.sets.filter((s) => Number(s.weightKg) === newBestW).map((s) => Number(s.reps) || 0)
      );

      if (newBestW > prevBestW) {
        highlights.push({
          exerciseName: ex.name,
          kind: 'weight_up',
          prevWeightKg: prevBestW,
          newWeightKg: newBestW
        });
      } else if (newBestW === prevBestW && newBestRAtW > prevBestRAtW) {
        highlights.push({
          exerciseName: ex.name,
          kind: 'reps_up',
          weightKg: newBestW,
          prevReps: prevBestRAtW,
          newReps: newBestRAtW
        });
      }
    }

    // Save or update session
    const now = Date.now();
    let session;
    if (draft.editingSessionId) {
      session = (appState.sessions || []).find((s) => s.id === draft.editingSessionId);
      if (session) {
        session.date = draft.date;
        session.splitId = draft.splitId;
        session.splitName = draft.splitName;
        session.exercises = draft.exercises.map((ex) => ({
          id: ex.id,
          name: ex.name,
          sets: ex.sets.map((s) => ({ ...s }))
        }));
        session.updatedAt = now;
      }
    }

    if (!session) {
      session = {
        id: uid('sess'),
        date: draft.date,
        splitId: draft.splitId,
        splitName: draft.splitName,
        exercises: draft.exercises.map((ex) => ({
          id: ex.id,
          name: ex.name,
          sets: ex.sets.map((s) => ({ ...s }))
        })),
        createdAt: now,
        updatedAt: now
      };
      appState.sessions.push(session);
    }

    // Update or create split template so next date repeats smoothly
    let split =
      findSplitById(appState, draft.splitId) || findSplitByName(appState, draft.splitName);
    if (!split) {
      split = {
        id: draft.splitId,
        name: draft.splitName,
        exercises: [],
        updatedAt: now
      };
      appState.splits.unshift(split);
    }
    split.name = draft.splitName;
    split.updatedAt = now;

    // Merge logged exercises + any remaining unlogged template exercises
    const updatedList = [];
    const seen = new Set();
    for (const ex of draft.exercises) {
      const lower = ex.name.toLowerCase();
      seen.add(lower);
      const firstWeight = ex.sets[0]?.weightKg ?? 0;
      const firstReps = ex.sets[0]?.reps ?? 10;
      updatedList.push({
        id: ex.id,
        name: ex.name,
        lastWeightKg: firstWeight,
        lastTargetReps: firstReps,
        lastTotalSets: ex.sets.length,
        lastSetWeights: ex.sets.map((s) => s.weightKg),
        lastSetReps: ex.sets.map((s) => s.reps)
      });
    }
    for (const p of draft.pendingExercises || []) {
      const lower = p.name.toLowerCase();
      if (!seen.has(lower)) {
        seen.add(lower);
        updatedList.push({ ...p });
      }
    }
    split.exercises = updatedList;

    appState.draft = null;
    return { session, highlights };
  }

  function renameSplitTemplate(appState, splitId, newName) {
    const clean = String(newName || '').trim();
    if (!clean) return null;
    const split = findSplitById(appState, splitId);
    if (!split) return null;
    split.name = clean;
    for (const sess of appState.sessions || []) {
      if (sess.splitId === splitId) {
        sess.splitName = clean;
      }
    }
    return split;
  }

  function deleteSplitTemplate(appState, splitId, alsoDeleteHistory = false) {
    const target = findSplitById(appState, splitId);
    const before = (appState.splits || []).length;
    appState.splits = (appState.splits || []).filter((s) => s.id !== splitId);
    if (alsoDeleteHistory && target) {
      const lower = target.name.toLowerCase();
      appState.sessions = (appState.sessions || []).filter(
        (sess) => sess.splitId !== splitId && (sess.splitName || '').toLowerCase() !== lower
      );
    }
    if (appState.draft && appState.draft.splitId === splitId && alsoDeleteHistory) {
      appState.draft = null;
    }
    return appState.splits.length < before;
  }

  function deleteSplitByNameWithHistory(appState, splitName) {
    const lower = String(splitName || '').trim().toLowerCase();
    if (!lower) return false;
    const beforeSplits = (appState.splits || []).length;
    const beforeSessions = (appState.sessions || []).length;
    appState.splits = (appState.splits || []).filter((s) => s.name.toLowerCase() !== lower);
    appState.sessions = (appState.sessions || []).filter(
      (sess) => (sess.splitName || '').toLowerCase() !== lower
    );
    if (appState.draft && (appState.draft.splitName || '').toLowerCase() === lower) {
      appState.draft = null;
    }
    return (
      (appState.splits || []).length < beforeSplits ||
      (appState.sessions || []).length < beforeSessions
    );
  }

  function removeExerciseFromSession(appState, sessionId, exIndex) {
    const sess = (appState.sessions || []).find((s) => s.id === sessionId);
    if (!sess || !Array.isArray(sess.exercises)) return false;
    if (exIndex < 0 || exIndex >= sess.exercises.length) return false;
    sess.exercises.splice(exIndex, 1);
    if (sess.exercises.length === 0) {
      appState.sessions = appState.sessions.filter((s) => s.id !== sessionId);
    }
    return true;
  }

  function removeExerciseAcrossSplitHistory(appState, splitName, exerciseName) {
    const sLower = String(splitName || '').trim().toLowerCase();
    const eLower = String(exerciseName || '').trim().toLowerCase();
    if (!sLower || !eLower) return false;

    for (const sp of appState.splits || []) {
      if (sp.name.toLowerCase() === sLower) {
        sp.exercises = (sp.exercises || []).filter((ex) => ex.name.toLowerCase() !== eLower);
      }
    }

    const nextSessions = [];
    for (const sess of appState.sessions || []) {
      if ((sess.splitName || '').toLowerCase() !== sLower) {
        nextSessions.push(sess);
        continue;
      }
      sess.exercises = (sess.exercises || []).filter((ex) => ex.name.toLowerCase() !== eLower);
      if (sess.exercises.length > 0) {
        nextSessions.push(sess);
      }
    }
    appState.sessions = nextSessions;
    return true;
  }

  function clearAllSavedWorkouts(appState, alsoDeleteHistory = false) {
    appState.splits = [];
    if (alsoDeleteHistory) {
      appState.sessions = [];
      appState.draft = null;
    }
  }

  function getOrderedSplits(appState) {
    const latestBySplit = new Map();
    for (const sess of appState.sessions || []) {
      const key = sess.splitId;
      const prev = latestBySplit.get(key) || '';
      if (sess.date > prev) latestBySplit.set(key, sess.date);
    }
    return [...(appState.splits || [])].sort((a, b) => {
      const da = latestBySplit.get(a.id) || '';
      const db = latestBySplit.get(b.id) || '';
      if (da !== db) return db.localeCompare(da);
      return (b.updatedAt || 0) - (a.updatedAt || 0);
    });
  }

  function getDistinctSplitNames(appState) {
    const map = new Map();
    for (const sp of appState.splits || []) {
      map.set(sp.name.toLowerCase(), sp.name);
    }
    for (const sess of appState.sessions || []) {
      if (sess.splitName) {
        map.set(sess.splitName.toLowerCase(), sess.splitName);
      }
    }
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b));
  }

  function getAllKnownExerciseNames(appState) {
    const set = new Map();
    for (const sp of appState.splits || []) {
      for (const ex of sp.exercises || []) {
        set.set(ex.name.toLowerCase(), ex.name);
      }
    }
    for (const sess of appState.sessions || []) {
      for (const ex of sess.exercises || []) {
        set.set(ex.name.toLowerCase(), ex.name);
      }
    }
    return Array.from(set.values()).sort((a, b) => a.localeCompare(b));
  }

  function computeExerciseVolumeKg(ex) {
    return (ex.sets || []).reduce(
      (sum, s) => sum + (Number(s.weightKg) || 0) * (Number(s.reps) || 0),
      0
    );
  }

  function computeSessionVolumeKg(sess) {
    return (sess.exercises || []).reduce((sum, ex) => sum + computeExerciseVolumeKg(ex), 0);
  }

  function getHistorySessions(appState, splitFilterName = 'All') {
    const targetLower = splitFilterName === 'All' ? 'all' : splitFilterName.toLowerCase();
    return [...(appState.sessions || [])]
      .filter((sess) => targetLower === 'all' || sess.splitName.toLowerCase() === targetLower)
      .sort((a, b) => {
        if (a.date !== b.date) return b.date.localeCompare(a.date);
        return (b.createdAt || 0) - (a.createdAt || 0);
      })
      .map((sess) => {
        const totalSets = (sess.exercises || []).reduce((sum, ex) => sum + (ex.sets || []).length, 0);
        return {
          ...sess,
          totalSets,
          totalVolumeKg: computeSessionVolumeKg(sess)
        };
      });
  }

  // Monthly or Weekly Analysis grouped by Workout Name -> Exercise
  function getPeriodAnalysis(appState, mode = 'monthly', splitFilterName = 'All') {
    const targetLower = splitFilterName === 'All' ? 'all' : splitFilterName.toLowerCase();
    const splitBuckets = new Map();

    for (const sess of appState.sessions || []) {
      if (!sess.date || sess.date.length < 7) continue;
      if (targetLower !== 'all' && sess.splitName.toLowerCase() !== targetLower) continue;

      const periodKey = mode === 'weekly' ? getWeekStartDateStr(sess.date) : sess.date.slice(0, 7);
      const splitKey = sess.splitName.toLowerCase();

      if (!splitBuckets.has(splitKey)) {
        splitBuckets.set(splitKey, {
          splitName: sess.splitName,
          exercises: new Map()
        });
      }
      const sb = splitBuckets.get(splitKey);

      for (const ex of sess.exercises || []) {
        const exKey = ex.name.toLowerCase();
        if (!sb.exercises.has(exKey)) {
          sb.exercises.set(exKey, {
            exerciseName: ex.name,
            periods: new Map()
          });
        }
        const eb = sb.exercises.get(exKey);
        if (!eb.periods.has(periodKey)) {
          eb.periods.set(periodKey, {
            period: periodKey,
            bestWeightKg: -1,
            bestRepsAtBestWeight: 0,
            maxRepsAnyWeight: 0,
            maxRepsWeightKg: 0,
            bestRepsByWeight: {},
            totalReps: 0,
            totalSets: 0,
            totalVolumeKg: 0
          });
        }
        const p = eb.periods.get(periodKey);
        for (const s of ex.sets || []) {
          const w = Number(s.weightKg) || 0;
          const r = Number(s.reps) || 0;
          p.totalSets += 1;
          p.totalReps += r;
          p.totalVolumeKg += w * r;

          const wKey = String(w);
          if (!p.bestRepsByWeight[wKey] || r > p.bestRepsByWeight[wKey]) {
            p.bestRepsByWeight[wKey] = r;
          }

          if (r > p.maxRepsAnyWeight) {
            p.maxRepsAnyWeight = r;
            p.maxRepsWeightKg = w;
          }
          if (w > p.bestWeightKg) {
            p.bestWeightKg = w;
            p.bestRepsAtBestWeight = r;
          } else if (w === p.bestWeightKg && r > p.bestRepsAtBestWeight) {
            p.bestRepsAtBestWeight = r;
          }
        }
      }
    }

    const result = [];
    for (const sb of splitBuckets.values()) {
      const exercises = [];
      for (const eb of sb.exercises.values()) {
        const sortedPeriods = Array.from(eb.periods.values()).sort((a, b) =>
          a.period.localeCompare(b.period)
        );
        const rows = sortedPeriods.map((curr, idx) => {
          if (idx === 0) {
            return {
              ...curr,
              changeKind: 'first',
              weightDiffKg: null,
              weightPct: null,
              repsDiff: null,
              repRefWeightKg: null
            };
          }
          const prev = sortedPeriods[idx - 1];
          const weightDiffKg = curr.bestWeightKg - prev.bestWeightKg;
          const weightPct = prev.bestWeightKg > 0 ? (weightDiffKg / prev.bestWeightKg) * 100 : null;
          const repsDiffAtBest = curr.bestRepsAtBestWeight - prev.bestRepsAtBestWeight;

          // Check if reps also improved at the previous best weight (e.g. 25 kg: 10 -> 12)
          const prevWKey = String(prev.bestWeightKg);
          const repsAtPrevBestNow = curr.bestRepsByWeight[prevWKey];
          const repsDiffAtPrevWeight =
            repsAtPrevBestNow !== undefined ? repsAtPrevBestNow - prev.bestRepsAtBestWeight : null;

          let changeKind = 'flat';
          let repsDiff = repsDiffAtBest;
          let repRefWeightKg = curr.bestWeightKg;

          if (weightDiffKg > 0) {
            changeKind = 'weight_up';
          } else if (weightDiffKg < 0) {
            changeKind = 'weight_down';
          } else if (repsDiffAtBest > 0) {
            changeKind = 'reps_up';
          } else if (repsDiffAtBest < 0) {
            changeKind = 'reps_down';
          } else if (curr.totalReps > prev.totalReps) {
            changeKind = 'volume_reps_up';
            repsDiff = curr.totalReps - prev.totalReps;
          }

          return {
            ...curr,
            changeKind,
            weightDiffKg,
            weightPct,
            repsDiff,
            repRefWeightKg,
            prevBestWeightKg: prev.bestWeightKg,
            repsDiffAtPrevWeight
          };
        });

        let overall = null;
        if (rows.length >= 2) {
          const first = rows[0];
          const last = rows[rows.length - 1];
          const weightDiffKg = last.bestWeightKg - first.bestWeightKg;
          const weightPct = first.bestWeightKg > 0 ? (weightDiffKg / first.bestWeightKg) * 100 : null;
          const firstWKey = String(first.bestWeightKg);
          const repsAtFirstWNow = last.bestRepsByWeight[firstWKey];
          const repsDiffAtFirstWeight =
            repsAtFirstWNow !== undefined ? repsAtFirstWNow - first.bestRepsAtBestWeight : null;

          overall = {
            firstWeightKg: first.bestWeightKg,
            lastWeightKg: last.bestWeightKg,
            weightDiffKg,
            weightPct,
            firstReps: first.bestRepsAtBestWeight,
            lastReps: last.bestRepsAtBestWeight,
            repsDiffAtBest: last.bestRepsAtBestWeight - first.bestRepsAtBestWeight,
            repsDiffAtFirstWeight
          };
        }

        exercises.push({
          exerciseName: eb.exerciseName,
          rows,
          overall
        });
      }

      exercises.sort((a, b) => a.exerciseName.localeCompare(b.exerciseName));
      result.push({
        splitName: sb.splitName,
        exercises
      });
    }

    result.sort((a, b) => a.splitName.localeCompare(b.splitName));
    return result;
  }

  // Runtime UI state
  let state = createEmptyState();
  const ui = {
    activeTab: 'log',
    selectedDate: getLocalDateStr(),
    newSplitName: '',
    editSplitsMode: false,

    // Exercise wizard inside active draft
    // 'list' | 'weight' | 'plan' | 'sets'
    exStep: 'list',
    editingExIndex: null,
    exName: '',
    exWeight: '',
    exInitialWeight: '',
    exTargetReps: '10',
    exInitialTargetReps: '10',
    exTotalSets: '3',
    exSetWeights: ['0', '0', '0'],
    exSetReps: ['10', '10', '10'],

    lastSaveHighlights: null,
    lastSavedSplitName: '',

    historyFilterName: 'All',
    analysisMode: 'monthly', // 'monthly' | 'weekly'
    analysisFilterName: 'All',
    modal: null
  };

  function persistState() {
    if (!safeWriteStorage(STORAGE_KEY, state)) {
      showToast('Storage error: could not save changes.');
    }
  }

  function showToast(msg) {
    if (typeof document === 'undefined') return;
    const root = document.getElementById('toastRoot');
    if (!root) return;
    const el = document.createElement('div');
    el.className = 'toast';
    el.textContent = msg;
    root.appendChild(el);
    setTimeout(() => el.remove(), 2500);
  }

  function focusEl(id) {
    if (typeof document === 'undefined') return;
    const el = document.getElementById(id);
    if (el) {
      el.focus();
      if (typeof el.select === 'function') el.select();
    }
  }

  function startExerciseWizard(exerciseName, pendingData = null, editIndex = null) {
    const draft = state.draft;
    if (!draft) return;

    ui.editingExIndex = editIndex;
    ui.exName = String(exerciseName || '').trim();

    if (editIndex !== null && draft.exercises[editIndex]) {
      const existing = draft.exercises[editIndex];
      const w0 = existing.sets[0]?.weightKg ?? 0;
      const r0 = existing.sets[0]?.reps ?? 10;
      ui.exWeight = formatNumber(w0, 1);
      ui.exInitialWeight = ui.exWeight;
      ui.exTargetReps = String(r0);
      ui.exInitialTargetReps = ui.exTargetReps;
      ui.exTotalSets = String(existing.sets.length || 3);
      ui.exSetWeights = existing.sets.map((s) => formatNumber(s.weightKg, 1));
      ui.exSetReps = existing.sets.map((s) => String(s.reps));
    } else {
      const prevLog = getLastExerciseLog(state, draft.splitName, ui.exName, draft.date);
      if (prevLog && prevLog.sets.length > 0) {
        ui.exWeight = formatNumber(prevLog.sets[0].weightKg, 1);
        ui.exInitialWeight = ui.exWeight;
        ui.exTargetReps = String(prevLog.sets[0].reps);
        ui.exInitialTargetReps = ui.exTargetReps;
        ui.exTotalSets = String(prevLog.sets.length);
        ui.exSetWeights = prevLog.sets.map((s) => formatNumber(s.weightKg, 1));
        ui.exSetReps = prevLog.sets.map((s) => String(s.reps));
      } else if (pendingData && pendingData.lastWeightKg !== undefined) {
        ui.exWeight = formatNumber(pendingData.lastWeightKg, 1);
        ui.exInitialWeight = ui.exWeight;
        ui.exTargetReps = String(pendingData.lastTargetReps || 10);
        ui.exInitialTargetReps = ui.exTargetReps;
        ui.exTotalSets = String(pendingData.lastTotalSets || 3);
        ui.exSetWeights =
          pendingData.lastSetWeights && pendingData.lastSetWeights.length
            ? pendingData.lastSetWeights.map((w) => formatNumber(w, 1))
            : Array.from({ length: Number(ui.exTotalSets) }, () => ui.exWeight);
        ui.exSetReps =
          pendingData.lastSetReps && pendingData.lastSetReps.length
            ? pendingData.lastSetReps.map(String)
            : Array.from({ length: Number(ui.exTotalSets) }, () => ui.exTargetReps);
      } else {
        ui.exWeight = '';
        ui.exInitialWeight = '';
        ui.exTargetReps = '10';
        ui.exInitialTargetReps = '10';
        ui.exTotalSets = '3';
        ui.exSetWeights = [];
        ui.exSetReps = ['10', '10', '10'];
      }
    }

    ui.exStep = 'weight';
    render();
    focusEl('exWeightInput');
  }

  function syncSetArraysLength() {
    const total = Math.max(1, Math.min(20, parseInt(ui.exTotalSets, 10) || 1));
    const defWeight = formatNumber(parseFloat(ui.exWeight) || 0, 1);
    const defRep = String(Math.max(1, parseInt(ui.exTargetReps, 10) || 10));
    const nextW = [];
    const nextR = [];
    for (let i = 0; i < total; i++) {
      nextW.push(ui.exSetWeights[i] !== undefined && ui.exSetWeights[i] !== '' ? ui.exSetWeights[i] : defWeight);
      nextR.push(ui.exSetReps[i] !== undefined && ui.exSetReps[i] !== '' ? ui.exSetReps[i] : defRep);
    }
    ui.exSetWeights = nextW;
    ui.exSetReps = nextR;
  }

  function renderLogTab() {
    const draft = state.draft;
    const dateVal = draft ? draft.date : ui.selectedDate;

    // Saved sessions on selected date
    const sessionsToday = getHistorySessions(state, 'All').filter((s) => s.date === dateVal);

    if (!draft) {
      const splits = getOrderedSplits(state);
      return `
        <section class="card" aria-label="Workout date">
          <div class="date-nav-row">
            <button type="button" class="icon-btn" id="prevDateBtn" aria-label="Previous day">‹</button>
            <div>
              <label for="logDateInput" class="sr-only">Date</label>
              <input type="date" id="logDateInput" class="input" value="${escapeHtml(ui.selectedDate)}">
            </div>
            <button type="button" class="btn btn-sm" id="todayDateBtn">Today</button>
            <button type="button" class="icon-btn" id="nextDateBtn" aria-label="Next day">›</button>
          </div>
        </section>

        ${
          ui.lastSaveHighlights !== null
            ? `
              <section class="card" style="border-color:var(--green);">
                <div class="pr-banner" style="margin-bottom:${ui.lastSaveHighlights.length ? '8px' : '0'};">
                  <span>✓ Workout saved: ${escapeHtml(ui.lastSavedSplitName)}</span>
                </div>
                ${
                  ui.lastSaveHighlights.length > 0
                    ? `
                      <div class="stack-sm">
                        ${ui.lastSaveHighlights
                          .map((h) =>
                            h.kind === 'weight_up'
                              ? `<div class="delta-up" style="font-size:0.88rem;">↑ ${escapeHtml(h.exerciseName)}: Weight ${escapeHtml(formatWeightKg(h.prevWeightKg))} → ${escapeHtml(formatWeightKg(h.newWeightKg))}</div>`
                              : `<div class="delta-up" style="font-size:0.88rem;">↑ ${escapeHtml(h.exerciseName)}: Reps ${h.prevReps} → ${h.newReps} on ${escapeHtml(formatWeightKg(h.weightKg))}</div>`
                          )
                          .join('')}
                      </div>
                    `
                    : ''
                }
              </section>
            `
            : ''
        }

        <section class="card card-accent" aria-label="Name today's workout">
          <div class="step-pills">
            <span class="step-pill is-active">1. Give Workout Name</span>
            <span class="step-pill">2. Add Exercises &amp; Sets</span>
            <span class="step-pill">3. Save Workout</span>
          </div>

          <form id="startSplitForm" class="stack-sm">
            <label for="newSplitInput" class="field-label">Today's workout name</label>
            <div class="inline-row">
              <input
                type="text"
                id="newSplitInput"
                class="input"
                placeholder="e.g. Chest Triceps, Back Biceps, Leg Day"
                value="${escapeHtml(ui.newSplitName)}"
                autocomplete="off"
                required
              >
              <button type="submit" class="btn btn-primary">Start →</button>
            </div>
          </form>

          ${
            splits.length > 0
              ? `
                <div style="margin-top:16px;">
                  <div class="section-header" style="margin-bottom:8px;">
                    <div>
                      <h2 class="section-title">Saved Workouts (Repeat)</h2>
                      <p class="section-subtitle">Tap Repeat to log on ${escapeHtml(formatShortDate(ui.selectedDate))}</p>
                    </div>
                    <button type="button" class="btn btn-xs btn-danger-soft" id="deleteAllSplitsBtn">Delete all</button>
                  </div>

                  <div class="workout-list">
                    ${splits
                      .map((sp) => {
                        const exNames = (sp.exercises || []).map((e) => e.name).join(', ');
                        const lastSess = (state.sessions || [])
                          .filter((s) => s.splitId === sp.id)
                          .sort((a, b) => b.date.localeCompare(a.date))[0];
                        const sub = `${(sp.exercises || []).length} exercise${(sp.exercises || []).length === 1 ? '' : 's'}${exNames ? ` • ${exNames}` : ''}${lastSess ? ` • Last: ${formatShortDate(lastSess.date)}` : ''}`;

                        return `
                          <div class="workout-item" style="flex-direction:column;align-items:stretch;gap:8px;">
                            <div class="row-between">
                              <div class="workout-item-main">
                                <div class="workout-item-title">${escapeHtml(sp.name)}</div>
                                <div class="workout-item-sub">${escapeHtml(sub)}</div>
                              </div>
                              <button type="button" class="btn btn-sm btn-primary" data-repeat-split="${escapeHtml(sp.id)}">Repeat →</button>
                            </div>
                            <div style="display:flex;gap:6px;justify-content:flex-end;">
                              <button type="button" class="btn btn-xs" data-rename-split="${escapeHtml(sp.id)}">Rename</button>
                              <button type="button" class="btn btn-xs btn-danger-soft" data-delete-split="${escapeHtml(sp.id)}">Delete</button>
                            </div>
                          </div>
                        `;
                      })
                      .join('')}
                  </div>
                </div>
              `
              : ''
          }
        </section>

        ${
          sessionsToday.length > 0
            ? `
              <section class="card" aria-label="Saved workouts on this date">
                <div class="section-header">
                  <div>
                    <h2 class="section-title">Saved on ${escapeHtml(formatShortDate(ui.selectedDate))}</h2>
                  </div>
                </div>
                <div class="stack-sm">
                  ${sessionsToday.map((sess) => renderSessionCardInner(sess, true)).join('')}
                </div>
              </section>
            `
            : ''
        }
      `;
    }

    // Active Draft Session UI
    const knownEx = getAllKnownExerciseNames(state);
    const activeExLabel = ui.exName || 'Exercise';

    let wizardHtml = '';
    if (ui.exStep === 'list') {
      wizardHtml = `
        ${
          draft.pendingExercises && draft.pendingExercises.length > 0
            ? `
              <div style="margin-bottom:14px;">
                <div class="field-label">Exercises from ${escapeHtml(draft.splitName)} (tap to log)</div>
                <div class="workout-list">
                  ${draft.pendingExercises
                    .map((p, idx) => {
                      const prev = getLastExerciseLog(state, draft.splitName, p.name, draft.date);
                      const formatSetsBrief = (setsArr) => {
                        const uniqW = new Set(setsArr.map((s) => Number(s.weightKg)));
                        if (uniqW.size <= 1 && setsArr.length > 0) {
                          return `${formatWeightKg(setsArr[0].weightKg)} × ${setsArr.map((s) => s.reps).join(', ')}`;
                        }
                        return setsArr.map((s) => `${formatNumber(s.weightKg, 1)}×${s.reps}`).join(', ');
                      };
                      const lastTxt =
                        prev && prev.sets.length
                          ? `Last (${formatShortDate(prev.date)}): ${formatSetsBrief(prev.sets)}`
                          : p.lastWeightKg !== undefined
                            ? `Previous: ${formatWeightKg(p.lastWeightKg)} × ${(p.lastSetReps || []).join(', ')}`
                            : 'Ready to log';
                      return `
                        <div class="workout-item" style="padding:10px 12px;">
                          <div class="workout-item-main">
                            <div class="workout-item-title">${escapeHtml(p.name)}</div>
                            <div class="workout-item-sub tabular">${escapeHtml(lastTxt)}</div>
                          </div>
                          <div style="display:flex;gap:6px;flex-shrink:0;">
                            <button type="button" class="btn btn-sm btn-primary" data-log-pending="${idx}">Log →</button>
                            <button type="button" class="btn btn-sm btn-danger-soft" data-skip-pending="${idx}" aria-label="Remove">✕</button>
                          </div>
                        </div>
                      `;
                    })
                    .join('')}
                </div>
              </div>
            `
            : ''
        }

        <form id="addExerciseNameForm" class="stack-sm">
          <label for="exNameInput" class="field-label">Add exercise to ${escapeHtml(draft.splitName)}</label>
          <div class="inline-row">
            <input
              type="text"
              id="exNameInput"
              class="input"
              placeholder="e.g. Chest Dumbbell Press, Pushdown"
              value="${escapeHtml(ui.exName)}"
              autocomplete="off"
              required
            >
            <button type="submit" class="btn btn-primary">Next →</button>
          </div>
          ${
            knownEx.length > 0
              ? `
                <div class="chip-row" style="margin-top:4px;">
                  ${knownEx
                    .slice(0, 10)
                    .map(
                      (name) =>
                        `<button type="button" class="preset-chip" data-quick-ex="${escapeHtml(name)}">${escapeHtml(name)}</button>`
                    )
                    .join('')}
                </div>
              `
              : ''
          }
        </form>
      `;
    } else if (ui.exStep === 'weight') {
      const prev = getLastExerciseLog(state, draft.splitName, activeExLabel, draft.date);
      wizardHtml = `
        <div class="step-pills">
          <span class="step-pill is-done">${escapeHtml(activeExLabel)} ✓</span>
          <span class="step-pill is-active">Weight</span>
          <span class="step-pill">Reps &amp; Sets</span>
          <span class="step-pill">Each Set</span>
        </div>

        <div class="row-between" style="margin-bottom:8px;">
          <h3 class="step-hero-title">${escapeHtml(activeExLabel)}</h3>
          <button type="button" class="btn btn-xs" id="exBackToListBtn">← Exercises</button>
        </div>

        <div class="last-time-box">
          <div class="last-time-text tabular">
            ${
              prev && prev.sets.length
                ? `<strong>Last (${escapeHtml(formatShortDate(prev.date))}):</strong> ${prev.sets
                    .map((s) => escapeHtml(`${formatWeightKg(s.weightKg)} × ${s.reps}`))
                    .join(', ')}`
                : 'First time logging this exercise'
            }
          </div>
        </div>

        <form id="exWeightForm" class="stack-md">
          <div>
            <label for="exWeightInput" class="field-label">Weight (kg)</label>
            <div class="stepper-group">
              <button type="button" class="stepper-btn" id="exWMinusBtn">−2.5</button>
              <input
                type="number"
                step="0.5"
                min="0"
                inputmode="decimal"
                id="exWeightInput"
                class="input big-number-input"
                placeholder="25"
                value="${escapeHtml(ui.exWeight)}"
                required
              >
              <button type="button" class="stepper-btn" id="exWPlusBtn">+2.5</button>
            </div>
          </div>
          <button type="submit" class="btn btn-primary btn-block">Next: Reps &amp; Total Sets →</button>
        </form>
      `;
    } else if (ui.exStep === 'plan') {
      wizardHtml = `
        <div class="step-pills">
          <span class="step-pill is-done">${escapeHtml(activeExLabel)} ✓</span>
          <span class="step-pill is-done">${escapeHtml(formatWeightKg(parseFloat(ui.exWeight) || 0))} ✓</span>
          <span class="step-pill is-active">Reps &amp; Sets</span>
          <span class="step-pill">Each Set</span>
        </div>

        <div class="row-between" style="margin-bottom:10px;">
          <div>
            <h3 class="step-hero-title">${escapeHtml(activeExLabel)}</h3>
            <span class="badge badge-accent tabular" style="margin-top:4px;">${escapeHtml(formatWeightKg(parseFloat(ui.exWeight) || 0))}</span>
          </div>
          <button type="button" class="btn btn-xs" id="exBackToWeightBtn">← Weight</button>
        </div>

        <form id="exPlanForm" class="stack-md">
          <div>
            <label for="exTargetRepsInput" class="field-label">Reps (default per set)</label>
            <div class="stepper-group">
              <button type="button" class="stepper-btn" id="exPlanRMinusBtn">−1</button>
              <input
                type="number"
                step="1"
                min="1"
                inputmode="numeric"
                id="exTargetRepsInput"
                class="input big-number-input"
                placeholder="10"
                value="${escapeHtml(ui.exTargetReps)}"
                required
              >
              <button type="button" class="stepper-btn" id="exPlanRPlusBtn">+1</button>
            </div>
          </div>

          <div>
            <label for="exTotalSetsInput" class="field-label">How many sets?</label>
            <div class="chip-row" style="margin-bottom:8px;">
              ${[1, 2, 3, 4, 5]
                .map(
                  (n) =>
                    `<button type="button" class="preset-chip ${Number(ui.exTotalSets) === n ? 'is-active' : ''}" data-preset-sets="${n}">${n} set${n === 1 ? '' : 's'}</button>`
                )
                .join('')}
            </div>
            <input
              type="number"
              step="1"
              min="1"
              max="20"
              inputmode="numeric"
              id="exTotalSetsInput"
              class="input big-number-input"
              value="${escapeHtml(ui.exTotalSets)}"
              required
            >
          </div>

          <button type="submit" class="btn btn-primary btn-block">Next: Enter Each Set Reps →</button>
        </form>
      `;
    } else if (ui.exStep === 'sets') {
      const weightNum = parseFloat(ui.exWeight) || 0;
      const total = Math.max(1, Math.min(20, parseInt(ui.exTotalSets, 10) || 1));

      wizardHtml = `
        <div class="step-pills">
          <span class="step-pill is-done">${escapeHtml(activeExLabel)} ✓</span>
          <span class="step-pill is-done">${escapeHtml(formatWeightKg(weightNum))} ✓</span>
          <span class="step-pill is-done">${total} sets ✓</span>
          <span class="step-pill is-active">Each Set</span>
        </div>

        <div class="row-between" style="margin-bottom:10px;">
          <div>
            <h3 class="step-hero-title">${escapeHtml(activeExLabel)}</h3>
            <span class="badge badge-accent tabular" style="margin-top:4px;">${total} set${total === 1 ? '' : 's'} • Edit weight &amp; reps per set</span>
          </div>
          <button type="button" class="btn btn-xs" id="exBackToPlanBtn">← Sets</button>
        </div>

        <form id="exEachSetForm" class="stack-sm">
          <div class="field-label">Weight (kg) &amp; Reps for each set:</div>
          ${Array.from({ length: total }, (_, idx) => {
            const wVal = ui.exSetWeights[idx] ?? formatNumber(weightNum, 1);
            const rVal = ui.exSetReps[idx] ?? ui.exTargetReps ?? '10';
            return `
              <div class="set-entry-row">
                <div class="row-between">
                  <span class="set-entry-label">Set ${idx + 1}</span>
                  ${
                    total > 1
                      ? `<button type="button" class="btn btn-xs btn-danger-soft" data-remove-wizard-set="${idx}">Remove</button>`
                      : ''
                  }
                </div>
                <div class="set-entry-grid">
                  <div>
                    <label class="field-label" style="margin-bottom:4px;font-size:0.74rem;">Weight (kg)</label>
                    <div class="stepper-group">
                      <button type="button" class="stepper-btn" data-set-weight-step="${idx}" data-delta="-2.5">−2.5</button>
                      <input
                        type="number"
                        step="0.5"
                        min="0"
                        inputmode="decimal"
                        class="input big-number-input"
                        data-set-weight-input="${idx}"
                        value="${escapeHtml(wVal)}"
                        required
                      >
                      <button type="button" class="stepper-btn" data-set-weight-step="${idx}" data-delta="2.5">+2.5</button>
                    </div>
                  </div>
                  <div>
                    <label class="field-label" style="margin-bottom:4px;font-size:0.74rem;">Reps</label>
                    <div class="stepper-group">
                      <button type="button" class="stepper-btn" data-set-rep-step="${idx}" data-delta="-1">−1</button>
                      <input
                        type="number"
                        step="1"
                        min="1"
                        inputmode="numeric"
                        class="input big-number-input"
                        data-set-rep-input="${idx}"
                        value="${escapeHtml(rVal)}"
                        required
                      >
                      <button type="button" class="stepper-btn" data-set-rep-step="${idx}" data-delta="1">+1</button>
                    </div>
                  </div>
                </div>
              </div>
            `;
          }).join('')}

          <button type="submit" class="btn btn-primary btn-block" style="margin-top:6px;">
            ${ui.editingExIndex !== null ? 'Update Exercise' : `Add ${escapeHtml(activeExLabel)}`}
          </button>
        </form>
      `;
    }

    return `
      <section class="card card-accent" aria-label="Active workout session">
        <div class="row-between" style="margin-bottom:10px;">
          <div>
            <span class="badge badge-accent">${escapeHtml(formatShortDate(draft.date))}</span>
            <h2 class="step-hero-title" style="margin-top:4px;">${escapeHtml(draft.splitName)}</h2>
          </div>
          <button type="button" class="btn btn-sm" id="cancelDraftBtn">← Cancel</button>
        </div>

        ${wizardHtml}
      </section>

      <section class="card" aria-label="Added exercises in current workout">
        <div class="section-header">
          <div>
            <h2 class="section-title">Exercises in ${escapeHtml(draft.splitName)}</h2>
            <p class="section-subtitle">${draft.exercises.length} exercise${draft.exercises.length === 1 ? '' : 's'} added</p>
          </div>
          ${
            ui.exStep !== 'list'
              ? '<button type="button" class="btn btn-xs btn-soft" id="jumpAddAnotherBtn">+ Add another</button>'
              : ''
          }
        </div>

        ${
          draft.exercises.length === 0
            ? '<div class="empty-state">Add your exercises above, then tap <strong>Save Workout</strong> when finished.</div>'
            : `
              <div class="stack-sm">
                ${draft.exercises
                  .map(
                    (ex, idx) => `
                    <div class="workout-log-card">
                      <div class="workout-log-head">
                        <span class="workout-log-name">${idx + 1}. ${escapeHtml(ex.name)}</span>
                        <div style="display:flex;gap:6px;">
                          <button type="button" class="btn btn-xs" data-edit-draft-ex="${idx}">Edit</button>
                          <button type="button" class="btn btn-xs btn-danger-soft" data-remove-draft-ex="${idx}">Remove</button>
                        </div>
                      </div>
                      <div class="muted tabular" style="margin-bottom:4px;">
                        ${ex.sets.length} sets • Total volume: ${escapeHtml(formatWeightKg(computeExerciseVolumeKg(ex)))}
                      </div>
                      ${ex.sets
                        .map(
                          (s, sIdx) => `
                          <div class="set-row">
                            <div class="set-row-info">
                              <span class="set-num">Set ${sIdx + 1}</span>
                              <span class="set-val tabular">${escapeHtml(formatWeightKg(s.weightKg))} × ${s.reps} reps</span>
                            </div>
                            <button type="button" class="btn btn-xs btn-danger-soft" data-remove-draft-set="${idx}:${sIdx}" aria-label="Remove Set ${sIdx + 1}">✕</button>
                          </div>
                        `
                        )
                        .join('')}
                    </div>
                  `
                  )
                  .join('')}
              </div>

              <div class="stack-sm" style="margin-top:14px;">
                ${
                  ui.exStep !== 'list'
                    ? '<button type="button" class="btn btn-soft btn-block" id="bottomAddAnotherBtn">+ Add another exercise</button>'
                    : ''
                }
                <button type="button" class="btn btn-green btn-block" id="saveWorkoutBtn">
                  Save Workout (${escapeHtml(draft.splitName)})
                </button>
              </div>
            `
        }
      </section>
    `;
  }

  function renderSessionCardInner(sess, showEditDelete = true) {
    return `
      <div class="workout-log-card" style="padding:12px;">
        <div class="row-between" style="margin-bottom:8px;">
          <div>
            <span class="badge badge-accent">${escapeHtml(sess.splitName)}</span>
            <span class="muted tabular" style="margin-left:6px;">${sess.totalSets} sets • ${escapeHtml(formatWeightKg(sess.totalVolumeKg))}</span>
          </div>
          ${
            showEditDelete
              ? `
                <div style="display:flex;gap:6px;">
                  <button type="button" class="btn btn-xs" data-edit-session="${escapeHtml(sess.id)}">Edit</button>
                  <button type="button" class="btn btn-xs btn-danger-soft" data-delete-session="${escapeHtml(sess.id)}">Delete</button>
                </div>
              `
              : ''
          }
        </div>
        <div class="stack-sm">
          ${(sess.exercises || [])
            .map(
              (ex, exIdx) => `
              <div style="border-top:1px solid var(--border);padding-top:6px;">
                <div class="workout-log-head" style="margin-bottom:2px;">
                  <span class="workout-log-name">${escapeHtml(ex.name)}</span>
                  <div style="display:flex;align-items:center;gap:6px;">
                    <span class="workout-log-vol tabular">Vol: ${escapeHtml(formatWeightKg(computeExerciseVolumeKg(ex)))}</span>
                    ${
                      showEditDelete
                        ? `<button type="button" class="btn btn-xs btn-danger-soft" data-remove-session-ex="${escapeHtml(sess.id)}:${exIdx}" aria-label="Remove ${escapeHtml(ex.name)}">✕</button>`
                        : ''
                    }
                  </div>
                </div>
                <div class="muted tabular">
                  ${(ex.sets || [])
                    .map((s, i) => `Set ${i + 1}: ${formatWeightKg(s.weightKg)} × ${s.reps}`)
                    .join('  •  ')}
                </div>
              </div>
            `
            )
            .join('')}
        </div>
      </div>
    `;
  }

  function renderHistoryTab() {
    const splitNames = getDistinctSplitNames(state);
    const sessions = getHistorySessions(state, ui.historyFilterName);

    // Group sessions by date (newest first)
    const byDate = new Map();
    for (const sess of sessions) {
      if (!byDate.has(sess.date)) byDate.set(sess.date, []);
      byDate.get(sess.date).push(sess);
    }

    return `
      <section class="card">
        <div class="section-header" style="margin-bottom:0;">
          <div>
            <h2 class="section-title">Workout History</h2>
            <p class="section-subtitle">${sessions.length} saved workout${sessions.length === 1 ? '' : 's'}</p>
          </div>
          <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">
            ${
              splitNames.length > 0
                ? `
                  <select id="historyFilterSelect" class="select" style="width:auto;min-height:40px;padding:6px 10px;" aria-label="Filter history by workout name">
                    <option value="All" ${ui.historyFilterName === 'All' ? 'selected' : ''}>All workouts</option>
                    ${splitNames
                      .map(
                        (n) =>
                          `<option value="${escapeHtml(n)}" ${ui.historyFilterName === n ? 'selected' : ''}>${escapeHtml(n)}</option>`
                      )
                      .join('')}
                  </select>
                `
                : ''
            }
            ${
              sessions.length > 0
                ? '<button type="button" class="btn btn-xs btn-danger-soft" id="clearAllHistoryBtn">Delete all history</button>'
                : ''
            }
          </div>
        </div>
      </section>

      ${
        sessions.length === 0
          ? '<div class="card empty-state">No saved workouts yet. Name a workout, log your exercises, and tap <strong>Save Workout</strong>.</div>'
          : Array.from(byDate.entries())
              .map(
                ([date, daySessions]) => `
                <article class="card">
                  <div class="section-header" style="margin-bottom:8px;">
                    <div>
                      <h3 class="section-title">${escapeHtml(formatDisplayDate(date))}</h3>
                    </div>
                  </div>
                  <div class="stack-sm">
                    ${daySessions.map((sess) => renderSessionCardInner(sess, true)).join('')}
                  </div>
                </article>
              `
              )
              .join('')
      }
    `;
  }

  function renderAnalysisChange(row) {
    if (row.changeKind === 'first') return '<span class="delta-flat">—</span>';

    if (row.changeKind === 'weight_up') {
      const pct = row.weightPct !== null ? ` (+${formatNumber(row.weightPct, 1)}%)` : '';
      const repNote =
        row.repsDiffAtPrevWeight !== null && row.repsDiffAtPrevWeight > 0
          ? `<div class="delta-up" style="font-size:0.75rem;">+${row.repsDiffAtPrevWeight} reps on ${escapeHtml(formatWeightKg(row.prevBestWeightKg))}</div>`
          : '';
      return `<span class="delta-up tabular">+${escapeHtml(formatNumber(row.weightDiffKg, 1))} kg${escapeHtml(pct)}</span>${repNote}`;
    }
    if (row.changeKind === 'weight_down') {
      const pct = row.weightPct !== null ? ` (${formatNumber(row.weightPct, 1)}%)` : '';
      return `<span class="delta-down tabular">${escapeHtml(formatNumber(row.weightDiffKg, 1))} kg${escapeHtml(pct)}</span>`;
    }
    if (row.changeKind === 'reps_up') {
      return `<span class="delta-up tabular">+${row.repsDiff} reps on ${escapeHtml(formatWeightKg(row.repRefWeightKg))}</span>`;
    }
    if (row.changeKind === 'reps_down') {
      return `<span class="delta-down tabular">${row.repsDiff} reps on ${escapeHtml(formatWeightKg(row.repRefWeightKg))}</span>`;
    }
    if (row.changeKind === 'volume_reps_up') {
      return `<span class="delta-up tabular">+${row.repsDiff} total reps</span>`;
    }
    return '<span class="delta-flat">No change</span>';
  }

  function renderOverallAnalysisBadge(overall) {
    if (!overall) return '<span class="badge">1 period</span>';
    if (overall.weightDiffKg > 0) {
      const pct = overall.weightPct !== null ? ` (+${formatNumber(overall.weightPct, 1)}%)` : '';
      return `<span class="badge badge-green tabular">${escapeHtml(formatWeightKg(overall.firstWeightKg))} → ${escapeHtml(formatWeightKg(overall.lastWeightKg))} (+${escapeHtml(formatNumber(overall.weightDiffKg, 1))} kg${escapeHtml(pct)})</span>`;
    }
    if (overall.weightDiffKg < 0) {
      const pct = overall.weightPct !== null ? ` (${formatNumber(overall.weightPct, 1)}%)` : '';
      return `<span class="badge badge-red tabular">${escapeHtml(formatWeightKg(overall.firstWeightKg))} → ${escapeHtml(formatWeightKg(overall.lastWeightKg))} (${escapeHtml(formatNumber(overall.weightDiffKg, 1))} kg${escapeHtml(pct)})</span>`;
    }
    if (overall.repsDiffAtBest > 0) {
      return `<span class="badge badge-green tabular">${escapeHtml(formatWeightKg(overall.lastWeightKg))}: ${overall.firstReps} → ${overall.lastReps} reps (+${overall.repsDiffAtBest})</span>`;
    }
    if (overall.repsDiffAtBest < 0) {
      return `<span class="badge badge-red tabular">${escapeHtml(formatWeightKg(overall.lastWeightKg))}: ${overall.firstReps} → ${overall.lastReps} reps (${overall.repsDiffAtBest})</span>`;
    }
    return '<span class="badge">Unchanged</span>';
  }

  function renderAnalysisTab() {
    const splitNames = getDistinctSplitNames(state);
    const groups = getPeriodAnalysis(state, ui.analysisMode, ui.analysisFilterName);

    return `
      <section class="card stack-md">
        <div class="section-header" style="margin-bottom:0;">
          <div>
            <h2 class="section-title">Progress Analysis</h2>
            <p class="section-subtitle">Weight &amp; rep gains grouped by workout name</p>
          </div>
          ${
            splitNames.length > 0
              ? `
                <select id="analysisFilterSelect" class="select" style="width:auto;min-height:40px;padding:6px 10px;" aria-label="Filter analysis by workout name">
                  <option value="All" ${ui.analysisFilterName === 'All' ? 'selected' : ''}>All workouts</option>
                  ${splitNames
                    .map(
                      (n) =>
                        `<option value="${escapeHtml(n)}" ${ui.analysisFilterName === n ? 'selected' : ''}>${escapeHtml(n)}</option>`
                    )
                    .join('')}
                </select>
              `
              : ''
          }
        </div>

        <div class="segmented-2" role="tablist" aria-label="Analysis period">
          <button type="button" class="segmented-btn ${ui.analysisMode === 'monthly' ? 'is-active' : ''}" data-analysis-mode="monthly">Monthly</button>
          <button type="button" class="segmented-btn ${ui.analysisMode === 'weekly' ? 'is-active' : ''}" data-analysis-mode="weekly">Weekly</button>
        </div>
      </section>

      ${
        groups.length === 0
          ? '<div class="card empty-state">Save workouts across days, weeks, or months to see weight and rep gains per workout name.</div>'
          : groups
              .map(
                (group) => `
                <section class="card">
                  <div class="section-header" style="margin-bottom:10px;">
                    <h3 class="section-title" style="color:var(--accent);">${escapeHtml(group.splitName)}</h3>
                    <div style="display:flex;gap:6px;align-items:center;">
                      <span class="badge">${group.exercises.length} exercise${group.exercises.length === 1 ? '' : 's'}</span>
                      <button type="button" class="btn btn-xs btn-danger-soft" data-delete-analysis-split="${escapeHtml(group.splitName)}">Delete</button>
                    </div>
                  </div>

                  <div class="stack-md">
                    ${group.exercises
                      .map(
                        (ex) => `
                        <div class="workout-log-card">
                          <div class="workout-log-head" style="margin-bottom:8px;">
                            <span class="workout-log-name">${escapeHtml(ex.exerciseName)}</span>
                            <div style="display:flex;gap:6px;align-items:center;">
                              ${renderOverallAnalysisBadge(ex.overall)}
                              <button type="button" class="btn btn-xs btn-danger-soft" data-delete-analysis-ex="${escapeHtml(group.splitName)}|||${escapeHtml(ex.exerciseName)}" aria-label="Remove ${escapeHtml(ex.exerciseName)}">✕</button>
                            </div>
                          </div>
                          <table class="monthly-table">
                            <thead>
                              <tr>
                                <th>${ui.analysisMode === 'monthly' ? 'Month' : 'Week'}</th>
                                <th>Best Lift</th>
                                <th>Gain</th>
                              </tr>
                            </thead>
                            <tbody>
                              ${ex.rows
                                .map((r) => {
                                  const periodLabel =
                                    ui.analysisMode === 'monthly'
                                      ? formatMonthLabel(r.period)
                                      : formatWeekLabel(r.period);
                                  return `
                                    <tr>
                                      <td>${escapeHtml(periodLabel)}</td>
                                      <td class="tabular">
                                        <strong>${escapeHtml(formatWeightKg(r.bestWeightKg))} × ${r.bestRepsAtBestWeight}</strong>
                                        <div class="muted" style="font-size:0.72rem;">${r.totalSets} sets • ${r.totalReps} total reps</div>
                                      </td>
                                      <td>${renderAnalysisChange(r)}</td>
                                    </tr>
                                  `;
                                })
                                .join('')}
                            </tbody>
                          </table>
                        </div>
                      `
                      )
                      .join('')}
                  </div>
                </section>
              `
              )
              .join('')
      }
    `;
  }

  function closeModal() {
    ui.modal = null;
    renderModal();
  }

  function renderModal() {
    if (typeof document === 'undefined') return;
    const root = document.getElementById('modalRoot');
    if (!root) return;
    if (!ui.modal) {
      root.hidden = true;
      root.innerHTML = '';
      return;
    }
    root.hidden = false;

    if (ui.modal.kind === 'rename_split') {
      const sp = findSplitById(state, ui.modal.splitId);
      if (!sp) {
        closeModal();
        return;
      }
      root.innerHTML = `
        <div class="modal-sheet" role="dialog" aria-modal="true" aria-labelledby="modalTitle">
          <div class="modal-head">
            <h2 id="modalTitle" class="modal-title">Rename Workout</h2>
            <button type="button" class="icon-btn" id="closeModalBtn" aria-label="Close">✕</button>
          </div>
          <form id="renameSplitForm" class="stack-md">
            <div>
              <label for="renameSplitInput" class="field-label">Workout name</label>
              <input id="renameSplitInput" type="text" class="input" value="${escapeHtml(sp.name)}" required>
            </div>
            <div class="modal-actions">
              <button type="button" class="btn" id="cancelModalBtn">Cancel</button>
              <button type="submit" class="btn btn-primary">Save</button>
            </div>
          </form>
        </div>
      `;
      document.getElementById('closeModalBtn').addEventListener('click', closeModal);
      document.getElementById('cancelModalBtn').addEventListener('click', closeModal);
      document.getElementById('renameSplitForm').addEventListener('submit', (e) => {
        e.preventDefault();
        const nextName = document.getElementById('renameSplitInput').value.trim();
        if (!nextName) return;
        renameSplitTemplate(state, sp.id, nextName);
        persistState();
        closeModal();
        render();
        showToast('Workout renamed');
      });
      return;
    }

    if (ui.modal.kind === 'delete_split') {
      const sp = findSplitById(state, ui.modal.splitId);
      if (!sp) {
        closeModal();
        return;
      }
      root.innerHTML = `
        <div class="modal-sheet" role="dialog" aria-modal="true" aria-labelledby="modalTitle">
          <div class="modal-head">
            <h2 id="modalTitle" class="modal-title">Delete "${escapeHtml(sp.name)}"?</h2>
            <button type="button" class="icon-btn" id="closeModalBtn" aria-label="Close">✕</button>
          </div>
          <p class="muted" style="margin:0;">Choose whether to keep past History &amp; Analysis or delete everything for this workout name.</p>
          <div class="stack-sm">
            <button type="button" class="btn" id="delSplitOnlyBtn">Remove from Saved Workouts (keep History)</button>
            <button type="button" class="btn btn-danger-soft" id="delSplitWithHistBtn">Delete Workout Name + ALL History</button>
            <button type="button" class="btn" id="cancelModalBtn">Cancel</button>
          </div>
        </div>
      `;
      document.getElementById('closeModalBtn').addEventListener('click', closeModal);
      document.getElementById('cancelModalBtn').addEventListener('click', closeModal);
      document.getElementById('delSplitOnlyBtn').addEventListener('click', () => {
        deleteSplitTemplate(state, sp.id, false);
        persistState();
        closeModal();
        render();
        showToast('Saved workout removed (history kept)');
      });
      document.getElementById('delSplitWithHistBtn').addEventListener('click', () => {
        deleteSplitTemplate(state, sp.id, true);
        persistState();
        closeModal();
        render();
        showToast('Workout and its history deleted');
      });
      return;
    }

    if (ui.modal.kind === 'delete_all_splits') {
      root.innerHTML = `
        <div class="modal-sheet" role="dialog" aria-modal="true" aria-labelledby="modalTitle">
          <div class="modal-head">
            <h2 id="modalTitle" class="modal-title">Delete All Saved Workouts?</h2>
            <button type="button" class="icon-btn" id="closeModalBtn" aria-label="Close">✕</button>
          </div>
          <p class="muted" style="margin:0;">You can remove just the saved workout list or delete all history too.</p>
          <div class="stack-sm">
            <button type="button" class="btn" id="delAllSplitsOnlyBtn">Remove Saved Workouts only (keep History)</button>
            <button type="button" class="btn btn-danger-soft" id="delEverythingBtn">Delete EVERYTHING (Workouts + History)</button>
            <button type="button" class="btn" id="cancelModalBtn">Cancel</button>
          </div>
        </div>
      `;
      document.getElementById('closeModalBtn').addEventListener('click', closeModal);
      document.getElementById('cancelModalBtn').addEventListener('click', closeModal);
      document.getElementById('delAllSplitsOnlyBtn').addEventListener('click', () => {
        clearAllSavedWorkouts(state, false);
        persistState();
        closeModal();
        render();
        showToast('All saved workouts removed');
      });
      document.getElementById('delEverythingBtn').addEventListener('click', () => {
        clearAllSavedWorkouts(state, true);
        ui.lastSaveHighlights = null;
        ui.historyFilterName = 'All';
        ui.analysisFilterName = 'All';
        persistState();
        closeModal();
        render();
        showToast('All workouts and history deleted');
      });
      return;
    }

    if (ui.modal.kind === 'clear_history') {
      root.innerHTML = `
        <div class="modal-sheet" role="dialog" aria-modal="true" aria-labelledby="modalTitle">
          <div class="modal-head">
            <h2 id="modalTitle" class="modal-title">Delete All History?</h2>
            <button type="button" class="icon-btn" id="closeModalBtn" aria-label="Close">✕</button>
          </div>
          <p class="muted" style="margin:0;">This removes all logged workout dates from History and Analysis.</p>
          <div class="modal-actions">
            <button type="button" class="btn" id="cancelModalBtn">Cancel</button>
            <button type="button" class="btn btn-danger-soft" id="confirmClearHistBtn">Delete all history</button>
          </div>
        </div>
      `;
      document.getElementById('closeModalBtn').addEventListener('click', closeModal);
      document.getElementById('cancelModalBtn').addEventListener('click', closeModal);
      document.getElementById('confirmClearHistBtn').addEventListener('click', () => {
        state.sessions = [];
        ui.historyFilterName = 'All';
        ui.analysisFilterName = 'All';
        persistState();
        closeModal();
        render();
        showToast('All history deleted');
      });
      return;
    }

    if (ui.modal.kind === 'delete_analysis_split') {
      const splitName = ui.modal.splitName;
      root.innerHTML = `
        <div class="modal-sheet" role="dialog" aria-modal="true" aria-labelledby="modalTitle">
          <div class="modal-head">
            <h2 id="modalTitle" class="modal-title">Delete "${escapeHtml(splitName)}"?</h2>
            <button type="button" class="icon-btn" id="closeModalBtn" aria-label="Close">✕</button>
          </div>
          <p class="muted" style="margin:0;">This deletes "${escapeHtml(splitName)}" and all its logged sessions from History and Analysis.</p>
          <div class="modal-actions">
            <button type="button" class="btn" id="cancelModalBtn">Cancel</button>
            <button type="button" class="btn btn-danger-soft" id="confirmDelAnalysisSplitBtn">Delete</button>
          </div>
        </div>
      `;
      document.getElementById('closeModalBtn').addEventListener('click', closeModal);
      document.getElementById('cancelModalBtn').addEventListener('click', closeModal);
      document.getElementById('confirmDelAnalysisSplitBtn').addEventListener('click', () => {
        deleteSplitByNameWithHistory(state, splitName);
        if (ui.analysisFilterName.toLowerCase() === splitName.toLowerCase()) ui.analysisFilterName = 'All';
        if (ui.historyFilterName.toLowerCase() === splitName.toLowerCase()) ui.historyFilterName = 'All';
        persistState();
        closeModal();
        render();
        showToast(`Deleted "${splitName}"`);
      });
      return;
    }

    if (ui.modal.kind === 'delete_analysis_ex') {
      const { splitName, exerciseName } = ui.modal;
      root.innerHTML = `
        <div class="modal-sheet" role="dialog" aria-modal="true" aria-labelledby="modalTitle">
          <div class="modal-head">
            <h2 id="modalTitle" class="modal-title">Remove "${escapeHtml(exerciseName)}"?</h2>
            <button type="button" class="icon-btn" id="closeModalBtn" aria-label="Close">✕</button>
          </div>
          <p class="muted" style="margin:0;">Removes "${escapeHtml(exerciseName)}" from "${escapeHtml(splitName)}" across saved workouts and History.</p>
          <div class="modal-actions">
            <button type="button" class="btn" id="cancelModalBtn">Cancel</button>
            <button type="button" class="btn btn-danger-soft" id="confirmDelAnalysisExBtn">Remove</button>
          </div>
        </div>
      `;
      document.getElementById('closeModalBtn').addEventListener('click', closeModal);
      document.getElementById('cancelModalBtn').addEventListener('click', closeModal);
      document.getElementById('confirmDelAnalysisExBtn').addEventListener('click', () => {
        removeExerciseAcrossSplitHistory(state, splitName, exerciseName);
        persistState();
        closeModal();
        render();
        showToast(`Removed "${exerciseName}"`);
      });
    }
  }

  function render() {
    if (typeof document === 'undefined') return;
    const main = document.getElementById('mainContent');
    if (!main) return;

    document.querySelectorAll('.nav-tab').forEach((btn) => {
      const active = btn.dataset.tab === ui.activeTab;
      btn.classList.toggle('is-active', active);
      btn.setAttribute('aria-current', active ? 'page' : 'false');
    });

    if (ui.activeTab === 'log') main.innerHTML = renderLogTab();
    else if (ui.activeTab === 'history') main.innerHTML = renderHistoryTab();
    else main.innerHTML = renderAnalysisTab();

    bindEvents();
  }

  function bindEvents() {
    const main = document.getElementById('mainContent');
    if (!main) return;

    // Date bar
    const dateInput = document.getElementById('logDateInput');
    if (dateInput) {
      dateInput.addEventListener('change', (e) => {
        if (e.target.value) {
          ui.selectedDate = e.target.value;
          ui.lastSaveHighlights = null;
          render();
        }
      });
    }
    const prevDateBtn = document.getElementById('prevDateBtn');
    if (prevDateBtn) {
      prevDateBtn.addEventListener('click', () => {
        ui.selectedDate = shiftDateStr(ui.selectedDate, -1);
        ui.lastSaveHighlights = null;
        render();
      });
    }
    const nextDateBtn = document.getElementById('nextDateBtn');
    if (nextDateBtn) {
      nextDateBtn.addEventListener('click', () => {
        ui.selectedDate = shiftDateStr(ui.selectedDate, 1);
        ui.lastSaveHighlights = null;
        render();
      });
    }
    const todayDateBtn = document.getElementById('todayDateBtn');
    if (todayDateBtn) {
      todayDateBtn.addEventListener('click', () => {
        ui.selectedDate = getLocalDateStr();
        ui.lastSaveHighlights = null;
        render();
      });
    }

    // Start new workout split
    const newSplitInput = document.getElementById('newSplitInput');
    if (newSplitInput) {
      newSplitInput.addEventListener('input', (e) => {
        ui.newSplitName = e.target.value;
      });
    }
    const startSplitForm = document.getElementById('startSplitForm');
    if (startSplitForm) {
      startSplitForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const name = (document.getElementById('newSplitInput')?.value || ui.newSplitName).trim();
        if (!name) {
          showToast('Enter a workout name.');
          return;
        }
        createOrOpenDraft(state, ui.selectedDate, name);
        ui.newSplitName = '';
        ui.editSplitsMode = false;
        ui.lastSaveHighlights = null;
        ui.exStep = 'list';
        ui.exName = '';
        persistState();
        render();
        focusEl('exNameInput');
      });
    }

    const deleteAllSplitsBtn = document.getElementById('deleteAllSplitsBtn');
    if (deleteAllSplitsBtn) {
      deleteAllSplitsBtn.addEventListener('click', () => {
        ui.modal = { kind: 'delete_all_splits' };
        renderModal();
      });
    }

    main.querySelectorAll('[data-repeat-split]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const sp = findSplitById(state, btn.dataset.repeatSplit);
        if (!sp) return;
        createOrOpenDraft(state, ui.selectedDate, sp.name, sp.id);
        ui.lastSaveHighlights = null;
        ui.exStep = 'list';
        ui.exName = '';
        persistState();
        render();
      });
    });

    main.querySelectorAll('[data-rename-split]').forEach((btn) => {
      btn.addEventListener('click', () => {
        ui.modal = { kind: 'rename_split', splitId: btn.dataset.renameSplit };
        renderModal();
      });
    });

    main.querySelectorAll('[data-delete-split]').forEach((btn) => {
      btn.addEventListener('click', () => {
        ui.modal = { kind: 'delete_split', splitId: btn.dataset.deleteSplit };
        renderModal();
      });
    });

    // Draft Session events
    const cancelDraftBtn = document.getElementById('cancelDraftBtn');
    if (cancelDraftBtn) {
      cancelDraftBtn.addEventListener('click', () => {
        state.draft = null;
        ui.exStep = 'list';
        ui.editingExIndex = null;
        persistState();
        render();
      });
    }

    main.querySelectorAll('[data-log-pending]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = parseInt(btn.dataset.logPending, 10);
        const p = state.draft?.pendingExercises?.[idx];
        if (p) startExerciseWizard(p.name, p, null);
      });
    });

    main.querySelectorAll('[data-skip-pending]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = parseInt(btn.dataset.skipPending, 10);
        if (state.draft?.pendingExercises) {
          state.draft.pendingExercises.splice(idx, 1);
          persistState();
          render();
        }
      });
    });

    const exNameInput = document.getElementById('exNameInput');
    if (exNameInput) {
      exNameInput.addEventListener('input', (e) => {
        ui.exName = e.target.value;
      });
    }

    const addExNameForm = document.getElementById('addExerciseNameForm');
    if (addExNameForm) {
      addExNameForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const name = (document.getElementById('exNameInput')?.value || ui.exName).trim();
        if (!name) {
          showToast('Enter an exercise name.');
          return;
        }
        startExerciseWizard(name, null, null);
      });
    }

    main.querySelectorAll('[data-quick-ex]').forEach((btn) => {
      btn.addEventListener('click', () => {
        startExerciseWizard(btn.dataset.quickEx, null, null);
      });
    });

    // Wizard step: Weight
    const exBackToListBtn = document.getElementById('exBackToListBtn');
    if (exBackToListBtn) {
      exBackToListBtn.addEventListener('click', () => {
        ui.exStep = 'list';
        ui.editingExIndex = null;
        ui.exName = '';
        render();
      });
    }

    const exWeightInput = document.getElementById('exWeightInput');
    if (exWeightInput) {
      exWeightInput.addEventListener('input', (e) => {
        ui.exWeight = e.target.value;
      });
    }
    const exWMinus = document.getElementById('exWMinusBtn');
    if (exWMinus) {
      exWMinus.addEventListener('click', () => {
        const curr = parseFloat(ui.exWeight) || 0;
        ui.exWeight = formatNumber(Math.max(0, curr - 2.5), 1);
        const inp = document.getElementById('exWeightInput');
        if (inp) inp.value = ui.exWeight;
      });
    }
    const exWPlus = document.getElementById('exWPlusBtn');
    if (exWPlus) {
      exWPlus.addEventListener('click', () => {
        const curr = parseFloat(ui.exWeight) || 0;
        ui.exWeight = formatNumber(curr + 2.5, 1);
        const inp = document.getElementById('exWeightInput');
        if (inp) inp.value = ui.exWeight;
      });
    }

    const exWeightForm = document.getElementById('exWeightForm');
    if (exWeightForm) {
      exWeightForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const w = parseFloat(document.getElementById('exWeightInput')?.value ?? ui.exWeight);
        if (!Number.isFinite(w) || w < 0) {
          showToast('Enter a valid weight (kg).');
          return;
        }
        ui.exWeight = formatNumber(w, 1);
        ui.exStep = 'plan';
        render();
        focusEl('exTargetRepsInput');
      });
    }

    // Wizard step: Target Reps & Total Sets
    const exBackToWeightBtn = document.getElementById('exBackToWeightBtn');
    if (exBackToWeightBtn) {
      exBackToWeightBtn.addEventListener('click', () => {
        ui.exStep = 'weight';
        render();
        focusEl('exWeightInput');
      });
    }

    const exTargetRepsInput = document.getElementById('exTargetRepsInput');
    if (exTargetRepsInput) {
      exTargetRepsInput.addEventListener('input', (e) => {
        ui.exTargetReps = e.target.value;
      });
    }
    const exPlanRMinus = document.getElementById('exPlanRMinusBtn');
    if (exPlanRMinus) {
      exPlanRMinus.addEventListener('click', () => {
        const curr = parseInt(ui.exTargetReps, 10) || 1;
        ui.exTargetReps = String(Math.max(1, curr - 1));
        const inp = document.getElementById('exTargetRepsInput');
        if (inp) inp.value = ui.exTargetReps;
      });
    }
    const exPlanRPlus = document.getElementById('exPlanRPlusBtn');
    if (exPlanRPlus) {
      exPlanRPlus.addEventListener('click', () => {
        const curr = parseInt(ui.exTargetReps, 10) || 0;
        ui.exTargetReps = String(curr + 1);
        const inp = document.getElementById('exTargetRepsInput');
        if (inp) inp.value = ui.exTargetReps;
      });
    }

    const exTotalSetsInput = document.getElementById('exTotalSetsInput');
    if (exTotalSetsInput) {
      exTotalSetsInput.addEventListener('input', (e) => {
        ui.exTotalSets = e.target.value;
      });
    }

    main.querySelectorAll('[data-preset-sets]').forEach((btn) => {
      btn.addEventListener('click', () => {
        ui.exTotalSets = btn.dataset.presetSets;
        render();
      });
    });

    const exPlanForm = document.getElementById('exPlanForm');
    if (exPlanForm) {
      exPlanForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const r = parseInt(document.getElementById('exTargetRepsInput')?.value ?? ui.exTargetReps, 10);
        const total = parseInt(document.getElementById('exTotalSetsInput')?.value ?? ui.exTotalSets, 10);
        if (!Number.isFinite(r) || r <= 0) {
          showToast('Enter valid reps.');
          return;
        }
        if (!Number.isFinite(total) || total <= 0 || total > 20) {
          showToast('Enter sets between 1 and 20.');
          return;
        }
        ui.exTargetReps = String(r);
        ui.exTotalSets = String(total);

        const weightChanged = ui.exWeight !== ui.exInitialWeight || ui.exSetWeights.length === 0;
        const repsChanged = ui.exTargetReps !== ui.exInitialTargetReps || ui.exSetReps.length === 0;

        if (ui.editingExIndex === null) {
          if (weightChanged) {
            ui.exSetWeights = Array.from({ length: total }, () => ui.exWeight);
            ui.exInitialWeight = ui.exWeight;
          }
          if (repsChanged) {
            ui.exSetReps = Array.from({ length: total }, () => String(r));
            ui.exInitialTargetReps = ui.exTargetReps;
          }
        }
        syncSetArraysLength();
        ui.exStep = 'sets';
        render();
      });
    }

    // Wizard step: Each Set (Weight & Reps)
    const exBackToPlanBtn = document.getElementById('exBackToPlanBtn');
    if (exBackToPlanBtn) {
      exBackToPlanBtn.addEventListener('click', () => {
        ui.exStep = 'plan';
        render();
      });
    }

    main.querySelectorAll('[data-set-weight-input]').forEach((inp) => {
      inp.addEventListener('input', (e) => {
        const idx = parseInt(inp.dataset.setWeightInput, 10);
        ui.exSetWeights[idx] = e.target.value;
      });
    });

    main.querySelectorAll('[data-set-weight-step]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = parseInt(btn.dataset.setWeightStep, 10);
        const delta = parseFloat(btn.dataset.delta);
        const curr = parseFloat(ui.exSetWeights[idx]) || 0;
        const next = formatNumber(Math.max(0, curr + delta), 1);
        ui.exSetWeights[idx] = next;
        const inp = main.querySelector(`[data-set-weight-input="${idx}"]`);
        if (inp) inp.value = next;
      });
    });

    main.querySelectorAll('[data-set-rep-input]').forEach((inp) => {
      inp.addEventListener('input', (e) => {
        const idx = parseInt(inp.dataset.setRepInput, 10);
        ui.exSetReps[idx] = e.target.value;
      });
    });

    main.querySelectorAll('[data-set-rep-step]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = parseInt(btn.dataset.setRepStep, 10);
        const delta = parseInt(btn.dataset.delta, 10);
        const curr = parseInt(ui.exSetReps[idx], 10) || 1;
        const next = Math.max(1, curr + delta);
        ui.exSetReps[idx] = String(next);
        const inp = main.querySelector(`[data-set-rep-input="${idx}"]`);
        if (inp) inp.value = String(next);
      });
    });

    main.querySelectorAll('[data-remove-wizard-set]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = parseInt(btn.dataset.removeWizardSet, 10);
        const total = Math.max(1, parseInt(ui.exTotalSets, 10) || 1);
        if (total <= 1) return;
        ui.exSetWeights.splice(idx, 1);
        ui.exSetReps.splice(idx, 1);
        ui.exTotalSets = String(total - 1);
        render();
      });
    });

    const exEachSetForm = document.getElementById('exEachSetForm');
    if (exEachSetForm) {
      exEachSetForm.addEventListener('submit', (e) => {
        e.preventDefault();
        const draft = state.draft;
        if (!draft) return;

        const total = Math.max(1, Math.min(20, parseInt(ui.exTotalSets, 10) || 1));
        const sets = [];

        for (let i = 0; i < total; i++) {
          const wInp = main.querySelector(`[data-set-weight-input="${i}"]`);
          const rInp = main.querySelector(`[data-set-rep-input="${i}"]`);
          const wVal = parseFloat(wInp ? wInp.value : ui.exSetWeights[i]);
          const repVal = parseInt(rInp ? rInp.value : ui.exSetReps[i], 10);
          if (!Number.isFinite(wVal) || wVal < 0) {
            showToast(`Enter valid weight for Set ${i + 1}.`);
            return;
          }
          if (!Number.isFinite(repVal) || repVal <= 0) {
            showToast(`Enter valid reps for Set ${i + 1}.`);
            return;
          }
          sets.push({ weightKg: wVal, reps: repVal });
        }

        upsertExerciseInDraft(
          draft,
          { name: ui.exName, sets },
          ui.editingExIndex
        );
        persistState();
        showToast(ui.editingExIndex !== null ? 'Exercise updated' : `${ui.exName} added`);
        ui.exStep = 'list';
        ui.editingExIndex = null;
        ui.exName = '';
        render();
      });
    }

    // Draft exercise list & Save Workout
    const goAddAnother = () => {
      ui.exStep = 'list';
      ui.editingExIndex = null;
      ui.exName = '';
      render();
      focusEl('exNameInput');
    };
    const jBtn = document.getElementById('jumpAddAnotherBtn');
    if (jBtn) jBtn.addEventListener('click', goAddAnother);
    const bBtn = document.getElementById('bottomAddAnotherBtn');
    if (bBtn) bBtn.addEventListener('click', goAddAnother);

    main.querySelectorAll('[data-edit-draft-ex]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = parseInt(btn.dataset.editDraftEx, 10);
        const ex = state.draft?.exercises?.[idx];
        if (ex) startExerciseWizard(ex.name, null, idx);
      });
    });

    main.querySelectorAll('[data-remove-draft-ex]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const idx = parseInt(btn.dataset.removeDraftEx, 10);
        if (state.draft?.exercises) {
          state.draft.exercises.splice(idx, 1);
          persistState();
          render();
        }
      });
    });

    main.querySelectorAll('[data-remove-draft-set]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [exIdxStr, sIdxStr] = btn.dataset.removeDraftSet.split(':');
        const exIdx = parseInt(exIdxStr, 10);
        const sIdx = parseInt(sIdxStr, 10);
        const ex = state.draft?.exercises?.[exIdx];
        if (!ex) return;
        ex.sets.splice(sIdx, 1);
        if (ex.sets.length === 0) {
          state.draft.exercises.splice(exIdx, 1);
        }
        persistState();
        render();
      });
    });

    const saveWorkoutBtn = document.getElementById('saveWorkoutBtn');
    if (saveWorkoutBtn) {
      saveWorkoutBtn.addEventListener('click', () => {
        const splitName = state.draft?.splitName || '';
        const { session, highlights } = saveDraftWorkout(state);
        if (!session) {
          showToast('Add at least one exercise first.');
          return;
        }
        ui.lastSavedSplitName = splitName;
        ui.lastSaveHighlights = highlights;
        ui.exStep = 'list';
        ui.editingExIndex = null;
        ui.exName = '';
        persistState();
        render();
        showToast('Workout saved!');
      });
    }

    // Saved session Edit / Delete (on Log & History)
    main.querySelectorAll('[data-edit-session]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const draft = openSessionInDraft(state, btn.dataset.editSession);
        if (draft) {
          ui.activeTab = 'log';
          ui.selectedDate = draft.date;
          ui.exStep = 'list';
          ui.exName = '';
          persistState();
          render();
        }
      });
    });

    main.querySelectorAll('[data-delete-session]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.deleteSession;
        state.sessions = (state.sessions || []).filter((s) => s.id !== id);
        persistState();
        render();
        showToast('Workout session deleted');
      });
    });

    main.querySelectorAll('[data-remove-session-ex]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [sessId, exIdxStr] = btn.dataset.removeSessionEx.split(':');
        const exIdx = parseInt(exIdxStr, 10);
        if (removeExerciseFromSession(state, sessId, exIdx)) {
          persistState();
          render();
          showToast('Exercise removed');
        }
      });
    });

    const clearAllHistoryBtn = document.getElementById('clearAllHistoryBtn');
    if (clearAllHistoryBtn) {
      clearAllHistoryBtn.addEventListener('click', () => {
        ui.modal = { kind: 'clear_history' };
        renderModal();
      });
    }

    main.querySelectorAll('[data-delete-analysis-split]').forEach((btn) => {
      btn.addEventListener('click', () => {
        ui.modal = { kind: 'delete_analysis_split', splitName: btn.dataset.deleteAnalysisSplit };
        renderModal();
      });
    });

    main.querySelectorAll('[data-delete-analysis-ex]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [splitName, exerciseName] = btn.dataset.deleteAnalysisEx.split('|||');
        ui.modal = { kind: 'delete_analysis_ex', splitName, exerciseName };
        renderModal();
      });
    });

    // History & Analysis filters
    const histSelect = document.getElementById('historyFilterSelect');
    if (histSelect) {
      histSelect.addEventListener('change', (e) => {
        ui.historyFilterName = e.target.value;
        render();
      });
    }

    const analysisSelect = document.getElementById('analysisFilterSelect');
    if (analysisSelect) {
      analysisSelect.addEventListener('change', (e) => {
        ui.analysisFilterName = e.target.value;
        render();
      });
    }

    main.querySelectorAll('[data-analysis-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        ui.analysisMode = btn.dataset.analysisMode;
        render();
      });
    });
  }

  function initBrowserApp() {
    state = mergeWithDefaults(safeReadStorage(STORAGE_KEY));

    document.querySelectorAll('.nav-tab').forEach((btn) => {
      btn.addEventListener('click', () => {
        ui.activeTab = btn.dataset.tab;
        render();
      });
    });

    const modalRoot = document.getElementById('modalRoot');
    if (modalRoot) {
      modalRoot.addEventListener('click', (e) => {
        if (e.target === modalRoot) closeModal();
      });
    }
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && ui.modal) closeModal();
    });

    if ('serviceWorker' in navigator) {
      window.addEventListener('load', () => {
        navigator.serviceWorker.register('./service-worker.js', { scope: './' }).catch(() => {});
      });
    }

    render();
  }

  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', initBrowserApp);
    } else {
      initBrowserApp();
    }
  }

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = {
      createEmptyState,
      mergeWithDefaults,
      createOrOpenDraft,
      openSessionInDraft,
      upsertExerciseInDraft,
      saveDraftWorkout,
      renameSplitTemplate,
      deleteSplitTemplate,
      deleteSplitByNameWithHistory,
      removeExerciseFromSession,
      removeExerciseAcrossSplitHistory,
      clearAllSavedWorkouts,
      getLastExerciseLog,
      getHistorySessions,
      getPeriodAnalysis,
      getWeekStartDateStr
    };
  }
})();
