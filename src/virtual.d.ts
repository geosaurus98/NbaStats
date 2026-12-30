// Small summaries of the bundled data, worked out when the site is built (vite.config.ts).
declare module 'virtual:christmas' {
  const past: import('./lib/christmas').PastChristmas[];
  export default past;
}
declare module 'virtual:health' {
  const health: import('./lib/health').Health;
  export default health;
}
