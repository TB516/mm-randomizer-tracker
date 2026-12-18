/** Channel names shared by the main process and preload so the two cannot drift apart. */
export const channels = {
  watchTracker: 'watch-tracker',
  watchRecentSessions: 'watch-recent-sessions',
  chooseSeed: 'choose-seed',
  openSession: 'open-session',
  forgetSession: 'forget-session',
  connectMultiworld: 'connect-multiworld',
  restartTracking: 'restart-tracking',
  findChecksNeeds: 'find-checks-needs'
} as const;
