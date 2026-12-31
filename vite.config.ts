import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { defineConfig, runnerImport, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * Standalone build only: ship each bundled dataset (src/data/*.json) gzipped
 * and base64-encoded, unpacked in the browser when first used. The file is
 * a fraction of the size of plain JSON.
 */
function gzipData(): Plugin {
  const gunzip = resolve('src/lib/gunzip.ts');
  return {
    name: 'gzip-data',
    enforce: 'post',
    transform(_code, id) {
      if (!/[\\/]src[\\/]data[\\/](?:[^\\/]+[\\/])?[^\\/]+\.json$/.test(id)) return;
      const b64 = gzipSync(readFileSync(id), { level: 9 }).toString('base64');
      return { code: `import { gunzipJson } from ${JSON.stringify(gunzip)};\nexport default gunzipJson(${JSON.stringify(b64)});\n`, map: null };
    },
  };
}

/**
 * Small summaries of the bundled data for pages that would otherwise download
 * whole seasons to show a few numbers: past Christmases ('virtual:christmas')
 * and the counts on the Data health page ('virtual:health'). Worked out from
 * src/data at build time, so they always match the data they ship with.
 */
function dataSummaries(): Plugin {
  const dir = resolve('src/data');
  /** The app's own code, loaded the way Vite loads it in the app. */
  const appModule = async (name: string) => (await runnerImport<any>(resolve(`src/lib/${name}.ts`))).module;
  const make: Record<string, (read: (name: string) => any) => Promise<unknown>> = {
    'virtual:christmas': async (read) => {
      const { pastChristmas } = await appModule('christmas');
      return years()
        .map((y) => pastChristmas(read(`season-${y}.json`), read(`lines-${y}.json`)))
        .filter((c) => c.games.length);
    },
    'virtual:health': async (read) => {
      const { seasonHealth } = await appModule('health');
      const careers = read('careers.json');
      const franchises = read('franchises.json');
      const staff = read('staff.json');
      const graph = read('teammates.json');
      return {
        seasons: years().map((y) => seasonHealth({ ...read(`season-${y}.json`), payroll: read(`parts/season-${y}-payroll.json`) }, read(`lines-${y}.json`))),
        careers: Math.max(...careers.seasons.flatMap((rows: number[][]) => rows.map((r) => r[0]))),
        franchises: Math.max(...franchises.teamSeasons.map((t: number[]) => t[0])),
        hof: careers.hof?.length ?? 0,
        coaches: { count: staff?.coaches?.length ?? 0, generatedAt: staff?.generatedAt },
        graph: { players: graph.players.length, generatedAt: graph.generatedAt },
      };
    },
  };
  const years = () => readdirSync(dir).flatMap((f) => /^season-(\d+)\.json$/.exec(f)?.[1] ?? []).map(Number).sort((a, b) => b - a);
  return {
    name: 'data-summaries',
    resolveId: (id) => (id in make ? `\0${id}` : undefined),
    async load(id) {
      const build = make[id.slice(1)];
      if (!id.startsWith('\0') || !build) return;
      const value = await build((name) => {
        const file = resolve(dir, name);
        if (!existsSync(file)) return undefined;
        this.addWatchFile(file);
        return JSON.parse(readFileSync(file, 'utf8'));
      });
      return `export default ${JSON.stringify(value)};`;
    },
  };
}

// Relative base so the build works from any path (e.g. GitHub Pages /<repo>/).
export default defineConfig(({ mode }) => ({
  base: './',
  plugins: [react(), dataSummaries(), ...(mode === 'standalone' ? [gzipData()] : [])],
  build: {
    // The standalone file can't load font files beside it, so inline them (and other small assets) as data.
    assetsInlineLimit: mode === 'standalone' ? 200_000 : 4096,
    // The double-click standalone file must be a single script, so it can't
    // load data chunks on demand; the hosted site splits them out.
    rollupOptions: mode === 'standalone' ? { output: { inlineDynamicImports: true } } : {},
  },
}));
