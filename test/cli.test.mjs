import assert from 'node:assert/strict';
import test from 'node:test';

import { formatFetchResult, parseCliArgs, runCli } from '../dist/cli.js';

function createResult(method, url = 'https://example.com') {
  return {
    title: 'Example Title',
    content: 'Example content',
    metadata: {
      url,
      fetchedAt: '2026-01-01T00:00:00.000Z',
      contentLength: 15,
      method,
    },
  };
}

test('parseCliArgs treats a bare URL as the default fetch command', () => {
  const parsed = parseCliArgs(['https://example.com']);

  assert.deepEqual(parsed, {
    command: 'fetch',
    url: 'https://example.com',
    help: false,
  });
});

test('parseCliArgs supports explicit subcommands', () => {
  const parsed = parseCliArgs(['local', 'https://example.com']);

  assert.deepEqual(parsed, {
    command: 'local',
    url: 'https://example.com',
    help: false,
  });
});

test('parseCliArgs returns help mode when asked', () => {
  const parsed = parseCliArgs(['--help']);

  assert.deepEqual(parsed, {
    command: 'help',
    help: true,
  });
});

test('formatFetchResult renders metadata and content as markdown text', () => {
  const output = formatFetchResult(createResult('local-parser'));

  assert.match(output, /^# Example Title/m);
  assert.match(output, /\*\*URL\*\*: https:\/\/example\.com/);
  assert.match(output, /\*\*解析方法\*\*: local-parser/);
  assert.match(output, /Example content/);
});

test('runCli dispatches the default fetch command for a bare URL', async () => {
  const writes = [];
  const fetchWebContent = async (url, preferJina) => {
    assert.equal(url, 'https://example.com');
    assert.equal(preferJina, true);
    return createResult('jina-reader', url);
  };

  const exitCode = await runCli(['https://example.com'], {
    fetchWebContent,
    fetchWithJinaReader: async () => createResult('jina-reader'),
    fetchWithLocalParser: async () => createResult('local-parser'),
    fetchWithPlaywright: async () => createResult('playwright-browser'),
    stdout: { write: (chunk) => writes.push(chunk) },
    stderr: { write: () => {} },
  });

  assert.equal(exitCode, 0);
  assert.match(writes.join(''), /Example Title/);
});

test('runCli dispatches explicit local subcommand', async () => {
  let localCalled = false;

  const exitCode = await runCli(['local', 'https://example.com'], {
    fetchWebContent: async () => createResult('jina-reader'),
    fetchWithJinaReader: async () => createResult('jina-reader'),
    fetchWithLocalParser: async (url) => {
      localCalled = true;
      assert.equal(url, 'https://example.com');
      return createResult('local-parser', url);
    },
    fetchWithPlaywright: async () => createResult('playwright-browser'),
    stdout: { write: () => {} },
    stderr: { write: () => {} },
  });

  assert.equal(exitCode, 0);
  assert.equal(localCalled, true);
});

test('runCli prints help text and does not invoke fetchers in help mode', async () => {
  let called = false;
  const stdout = [];

  const exitCode = await runCli(['--help'], {
    fetchWebContent: async () => {
      called = true;
      return createResult('jina-reader');
    },
    fetchWithJinaReader: async () => {
      called = true;
      return createResult('jina-reader');
    },
    fetchWithLocalParser: async () => {
      called = true;
      return createResult('local-parser');
    },
    fetchWithPlaywright: async () => {
      called = true;
      return createResult('playwright-browser');
    },
    stdout: { write: (chunk) => stdout.push(chunk) },
    stderr: { write: () => {} },
  });

  assert.equal(exitCode, 0);
  assert.equal(called, false);
  assert.match(stdout.join(''), /Usage:/);
});

test('runCli rejects invalid URLs with a non-zero exit code', async () => {
  const stderr = [];

  const exitCode = await runCli(['not-a-url'], {
    fetchWebContent: async () => createResult('jina-reader'),
    fetchWithJinaReader: async () => createResult('jina-reader'),
    fetchWithLocalParser: async () => createResult('local-parser'),
    fetchWithPlaywright: async () => createResult('playwright-browser'),
    stdout: { write: () => {} },
    stderr: { write: (chunk) => stderr.push(chunk) },
  });

  assert.equal(exitCode, 1);
  assert.match(stderr.join(''), /无效的URL格式/);
});
