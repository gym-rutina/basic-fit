/**
 * cloud-sync — the merge (phone, cloud, last-synced) → result (spec D1–D8, AC6, AC13).
 * PURE: no IndexedDB, no storage, no clock. Records are passed through by reference, never rebuilt, so
 * unknown fields survive and the caller can write only what changed.
 */

import { reconcileLastWeights } from '../backupFormat.js';
import { INVITE_KEY } from '../inviteStorage.js';
import { mergeMarks, hasMarks } from './marks.js';

const sortKeys = (_, v) =>
  v && typeof v === 'object' && !Array.isArray(v)
    ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, v[k]]))
    : v;

export const canonical = (value) => JSON.stringify(value, sortKeys);

/** FNV-1a over the canonical JSON, with the length against collisions. */
export function hashText(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193);
  return `${(h >>> 0).toString(36)}.${text.length}`;
}

const byId = (list) => new Map((list ?? []).map((x) => [x.id, x]));
const isPhoneWorkout = (s) => s.status === 'active' && s.source !== 'watch';
const byStart = (a, b) => (Date.parse(a.startedAt) || 0) - (Date.parse(b.startedAt) || 0);

const withoutInvite = (settings) => {
  const { [INVITE_KEY]: _, ...rest } = settings ?? {};
  return rest;
};

/**
 * @param {{
 *   local: { rutinas: any[], activeRutinaId: string|null, sessions: any[], marks: object, settings: object },
 *   cloud: { data: object }|null,
 *   base: { activeRutinaId?: string|null, sessions?: Record<string,string> }|null,
 *   validateRutina: (rutina: any) => { valid: boolean },
 * }} input
 * @returns `local` = what the phone stores, `data` = what is uploaded, `base` = the last-synced values once
 *   the upload succeeds, `confirmed` = those the cloud already holds.
 */
export function mergeSync({ local, cloud, base, validateRutina }) {
  const cloudData = cloud?.data ?? {};
  const texts = new Map();
  const text = (record) => {
    let t = texts.get(record);
    if (t === undefined) texts.set(record, (t = canonical(record)));
    return t;
  };
  const marks = mergeMarks(local.marks, cloudData.marks);
  const alive = (kind) => (record) => marks[kind][record.id]?.state !== 'deleted';

  const cloudSessions = byId(cloudData.sessions);
  const cloudRutinas = byId(cloudData.rutinas);
  const phoneSessions = byId(local.sessions);
  const phoneRutinas = byId(local.rutinas);

  // sessions (D2)
  const pick = (mine, theirs) => {
    if (!mine) return theirs;
    if (!theirs || text(mine) === text(theirs)) return mine;
    if ((mine.status === 'active') !== (theirs.status === 'active')) return mine.status === 'active' ? theirs : mine;
    if (mine.source === 'watch' || theirs.source === 'watch') return theirs;
    const synced = base?.sessions?.[mine.id];
    return synced !== undefined && hashText(text(mine)) === synced ? theirs : mine;
  };
  const sessions = [...new Set([...cloudSessions.keys(), ...phoneSessions.keys()])]
    .map((id) => pick(phoneSessions.get(id), cloudSessions.get(id)))
    .filter(alive('sessions'));

  // Another phone's workout in progress stays in the cloud, unless this phone has none (D8).
  const theirs = sessions.filter((s) => isPhoneWorkout(s) && !phoneSessions.has(s.id)).sort(byStart);
  const busyHere = sessions.some((s) => isPhoneWorkout(s) && phoneSessions.has(s.id));
  const cloudOnly = new Set(busyHere ? theirs : theirs.slice(0, -1));

  // routines (D1); one this app cannot read stays in the cloud only (AC13)
  const rutinas = [...new Set([...cloudRutinas.keys(), ...phoneRutinas.keys()])]
    .map((id) => phoneRutinas.get(id) ?? cloudRutinas.get(id))
    .filter(alive('rutinas'))
    .sort((a, b) => (a.seq || 0) - (b.seq || 0));
  const localRutinas = rutinas.filter((r) => phoneRutinas.has(r.id) || validateRutina(r.rutina).valid);
  const localSessions = sessions.filter((s) => !cloudOnly.has(s));

  // active routine (D4)
  const mine = local.activeRutinaId ?? null;
  const cloudActive = cloudData.activeRutinaId ?? null;
  const lastActive = base?.activeRutinaId;
  const cloudWins = lastActive !== undefined && mine === lastActive && cloudActive !== lastActive;
  const usable = new Set(localRutinas.map((r) => r.id));
  const activeRutinaId =
    (cloudWins ? [cloudActive, mine] : [mine, cloudActive]).find((id) => id != null && usable.has(id)) ??
    localRutinas.at(-1)?.id ??
    null;

  // settings (D6); the club access link is never uploaded or taken from the cloud (AC6)
  const cloudSettings = withoutInvite(cloudData.settings);
  const settings = { ...cloudSettings, ...local.settings };

  const data = {
    ...cloudData,
    rutinas,
    activeRutinaId: activeRutinaId ?? (rutinas.some((r) => r.id === cloudActive) ? cloudActive : null),
    sessions,
    lastWeights: reconcileLastWeights(sessions),
    settings: withoutInvite(settings),
  };
  if (hasMarks(marks)) data.marks = marks;

  const synced = { activeRutinaId: data.activeRutinaId, sessions: {} };
  const confirmed = { ...base, sessions: { ...base?.sessions } };
  if (cloud && data.activeRutinaId === cloudActive) confirmed.activeRutinaId = cloudActive;
  for (const s of sessions) {
    const hash = hashText(text(s));
    synced.sessions[s.id] = hash;
    const stored = cloudSessions.get(s.id);
    if (stored && text(stored) === text(s)) confirmed.sessions[s.id] = hash;
  }

  const sameRecords = (next, stored) =>
    next.length === (cloudData[stored]?.length ?? -1) &&
    next.every((r) => {
      const other = (stored === 'sessions' ? cloudSessions : cloudRutinas).get(r.id);
      return other !== undefined && text(r) === text(other);
    });
  const rest = ({ rutinas: _r, sessions: _s, lastWeights, ...other }) =>
    canonical({
      ...other,
      lastWeights: [...(lastWeights ?? [])].sort((a, b) => String(a.exerciseKey).localeCompare(String(b.exerciseKey))),
    });
  const uploadNeeded =
    !cloud || !sameRecords(sessions, 'sessions') || !sameRecords(rutinas, 'rutinas') || rest(data) !== rest(cloudData);

  const deletedActive = local.sessions.find((s) => isPhoneWorkout(s) && marks.sessions[s.id]?.state === 'deleted');

  return {
    local: {
      rutinas: localRutinas,
      activeRutinaId,
      sessions: localSessions,
      lastWeights: reconcileLastWeights(localSessions),
      marks,
      settings,
    },
    data,
    base: synced,
    confirmed,
    uploadNeeded,
    deletedActiveId: deletedActive?.id ?? null,
  };
}
