import test from 'node:test';
import assert from 'node:assert/strict';
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';

const frontendRoot = path.resolve(import.meta.dirname, '..');
const require = createRequire(path.join(frontendRoot, 'package.json'));
const React = require('react');
const { renderToStaticMarkup } = require('react-dom/server');

const { createServer } = await import(
  pathToFileURL(path.join(frontendRoot, 'node_modules/vite/dist/node/index.js')).href
);

test('MetricsCharts UI flows (loading, HTTP 500 error + correlationId + retry, success + inline dismissible banner)', async () => {
  const server = await createServer({
    root: frontendRoot,
    server: { middlewareMode: true },
    appType: 'custom',
    ssr: {
      external: ['react', 'react-dom', 'react/jsx-runtime', 'react/jsx-dev-runtime', 'lucide-react'],
    },
  });

  try {
    const { MetricsCharts } = await server.ssrLoadModule(path.join(frontendRoot, 'src/components/MetricsCharts.tsx'));

    // Flow 1: Loading state
    const loadingHtml = renderToStaticMarkup(
      React.createElement(MetricsCharts, {
        stats: null,
        selectedProject: '',
        isLoading: true,
        error: null,
        onRefresh: () => {},
      })
    );
    assert.match(loadingHtml, /role="status"/);
    assert.match(loadingHtml, /motion-reduce:animate-none/);
    assert.match(loadingHtml, /Querying real-time telemetry metrics/);

    // Flow 2: System Error 500 state
    const errorHtml = renderToStaticMarkup(
      React.createElement(MetricsCharts, {
        stats: null,
        selectedProject: '',
        isLoading: false,
        error: {
          message: 'An internal server error occurred. Telemetry diagnostics recorded.',
          correlationId: 'corr-qa-500-xyz',
          status: 500,
        },
        onRefresh: () => {},
      })
    );
    assert.match(errorHtml, /role="alert"/);
    assert.match(errorHtml, /Telemetry Engine Unavailable/);
    assert.match(errorHtml, /corr-qa-500-xyz/);
    assert.match(errorHtml, /type="button"/);
    assert.match(errorHtml, /Retry Telemetry Sync/);

    // Flow 3: Success state + inline dismissible error banner + WCAG AA contrast
    const successHtml = renderToStaticMarkup(
      React.createElement(MetricsCharts, {
        stats: {
          totalProjects: 2,
          activeProjects: 2,
          totalLogs: 10,
          totalActiveUnresolved: 4,
          activeCriticalCount: 1,
          activeErrorCount: 2,
          activeWarningCount: 1,
          activeInfoCount: 0,
          resolvedCount: 6,
          topEndpoints: [],
        },
        selectedProject: '',
        isLoading: false,
        error: {
          message: 'Transient refresh warning',
          correlationId: 'corr-warn-1',
          status: 500,
        },
        onRefresh: () => {},
      })
    );
    assert.match(successHtml, /Telemetry Analytics &amp; System Control Deck/);
    assert.match(successHtml, /Ingestion Engine: ONLINE/);
    assert.match(successHtml, /aria-label="Dismiss telemetry error"/);
    assert.doesNotMatch(successHtml, /text-zinc-500/);
  } finally {
    await server.close();
  }
});
