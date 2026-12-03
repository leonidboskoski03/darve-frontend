import { defineConfig, mergeConfig } from 'vite';
import baseConfig from './vite.config';
import { designPreview } from './tools/design/server';

export default defineConfig((environment) => {
  if (
    environment.command !== 'serve' ||
    environment.isPreview ||
    environment.mode !== 'design' ||
    process.env.NODE_ENV === 'production'
  ) {
    throw new Error('Design mode is available only through the local development server.');
  }

  // DARVE_DESIGN_PORT lets a second preview (e.g. dev next to design/founder) run side by side.
  const port = Number(process.env.DARVE_DESIGN_PORT ?? 5178);
  if (!Number.isInteger(port) || port < 1024 || port > 65535)
    throw new Error('DARVE_DESIGN_PORT must be a port number between 1024 and 65535.');
  const origin = `http://127.0.0.1:${port}`;
  const base = baseConfig({ ...environment, mode: 'development' });
  // The base config denies every tools/ file. The preview menu script is the
  // only one the browser needs; every other tools/ file stays denied.
  const deny = (base.server?.fs?.deny ?? []).flatMap((pattern) =>
    pattern === '**/tools/**'
      ? ['**/tools/*', '**/tools/!(design)/**', '**/tools/design/!(switcher.ts)']
      : [pattern],
  );
  return mergeConfig(
    { ...base, server: { ...base.server, fs: { ...base.server?.fs, deny } } },
    {
      envDir: false,
      envPrefix: 'DARVE_DESIGN_UNUSED_',
      define: {
        'import.meta.env.VITE_PUBLIC_API_ORIGIN': JSON.stringify(origin),
        'import.meta.env.VITE_APP_ENV': JSON.stringify('local'),
      },
      server: { host: '127.0.0.1', port, strictPort: true },
      plugins: [designPreview(origin)],
    },
  );
});
