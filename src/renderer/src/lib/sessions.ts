import { sameSession, type SessionChoice, type SessionKind } from '../../../shared/tracker-state';

export { sameSession };

/** Each kind of session's short name, for the top bar. */
export const sessionKindLabels: Record<SessionKind, string> = {
  mm3d: 'MM3D',
  'recomp-solo': 'Recomp solo',
  'recomp-multiworld': 'Multiworld'
};

/**
 * Names a session briefly. MM3D seeds are all `code.ips`, so their folder tells them apart; recomp
 * solo seeds carry the seed's number in the file name; multiworld rooms show `slot @ address`.
 *
 * @param session - The session.
 * @returns A short human-readable label.
 */
export const sessionLabel = (session: SessionChoice) => {
  if (session.kind === 'recomp-multiworld') return `${session.slot} @ ${session.address}`;

  const parts = session.path.split(/[\\/]/);
  return parts.slice(session.kind === 'mm3d' ? -2 : -1).join('/');
};

/**
 * Full identifying text for a session, shown in hover tooltips.
 *
 * @param session - The session.
 * @returns The full path for seed files, or `slot @ address` for multiworld rooms.
 */
export const sessionTitle = (session: SessionChoice) =>
  session.kind === 'recomp-multiworld' ? `${session.slot} @ ${session.address}` : session.path;

/**
 * Stable list key for any session kind: the path for seed files, and the address and slot for
 * multiworld rooms.
 *
 * @param session - The session.
 * @returns A unique string key for the session.
 */
export const sessionKey = (session: SessionChoice) =>
  session.kind === 'recomp-multiworld'
    ? `recomp-multiworld:${session.address}\0${session.slot}`
    : session.path;
