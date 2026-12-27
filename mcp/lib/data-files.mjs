// The user's files of the data folder, named once: every reader, every writer and every announcer takes the name from here. A writer tells the open
// hub which one changed (`emit('file', { root: 'data', rel })` in the bridge, `bridgeNotify('file', ...)` from a tool), so the two front doors cannot
// name it differently. (migrate.mjs keeps its own table of schema versions, keyed by these names, and the engine's Python reads them by their own path.)
export const DATA_FILE = {
  profile: 'profile.json',
  settings: 'settings.local.json',
  credentials: 'credentials/local.json',
  lessons: 'lessons/lessons.jsonl',
  dailyMail: 'reports/daily/mail.json',
  knowledge: (project) => `knowledge/${project}/knowledge.jsonl`,
};
