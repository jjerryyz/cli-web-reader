import assert from 'node:assert/strict';
import { afterEach, beforeEach } from 'node:test';
import test from 'node:test';

import {
  createWebContentFetcher,
  isValidUrl,
  shouldUseBrowser,
} from '../dist/core.js';

function createResult(method, url = 'https://example.com') {
  return {
    title: 'Example',
    content: 'content',
    metadata: {
      url,
      fetchedAt: '2026-01-01T00:00:00.000Z',
      contentLength: 7,
      method,
    },
  };
}

const originalConsoleError = console.error;

beforeEach(() => {
  console.error = () => {};
});

afterEach(() => {
  console.error = originalConsoleError;
});

test('isValidUrl accepts http and https URLs', () => {
  assert.equal(isValidUrl('http://example.com'), true);
  assert.equal(isValidUrl('https://example.com/path?q=1'), true);
});

test('isValidUrl rejects non-http protocols and malformed URLs', () => {
  assert.equal(isValidUrl('ftp://example.com'), false);
  assert.equal(isValidUrl('not-a-url'), false);
});

test('shouldUseBrowser detects blocking signals from status, error, and content', () => {
  assert.equal(shouldUseBrowser(new Error('ordinary error'), 403), true);
  assert.equal(shouldUseBrowser(new Error('Blocked by Cloudflare')), true);
  assert.equal(shouldUseBrowser(new Error('ordinary error'), undefined, 'captcha required'), true);
});

test('shouldUseBrowser returns false when no blocking signal exists', () => {
  assert.equal(shouldUseBrowser(new Error('network reset')), false);
});

test('fetcher returns Jina result when preferred fetch succeeds', async () => {
  const expected = createResult('jina-reader');
  const fetchWebContent = createWebContentFetcher({
    fetchWithJinaReader: async () => expected,
    fetchWithLocalParser: async () => createResult('local-parser'),
    fetchWithPlaywright: async () => createResult('playwright-browser'),
  });

  const result = await fetchWebContent('https://example.com');

  assert.deepEqual(result, expected);
});

test('fetcher falls back to local parser after Jina failure', async () => {
  const expected = createResult('local-parser');
  const fetchWebContent = createWebContentFetcher({
    fetchWithJinaReader: async () => {
      throw new Error('Jina down');
    },
    fetchWithLocalParser: async () => expected,
    fetchWithPlaywright: async () => createResult('playwright-browser'),
  });

  const result = await fetchWebContent('https://example.com');

  assert.equal(result.metadata.method, 'local-parser');
  assert.deepEqual(result, expected);
});

test('fetcher falls back to browser when blocking is detected', async () => {
  const expected = createResult('playwright-browser');
  const fetchWebContent = createWebContentFetcher({
    fetchWithJinaReader: async () => {
      throw new Error('Access denied by Cloudflare');
    },
    fetchWithLocalParser: async () => {
      throw new Error('captcha required');
    },
    fetchWithPlaywright: async () => expected,
  });

  const result = await fetchWebContent('https://example.com');

  assert.deepEqual(result, expected);
});

test('fetcher throws a combined error when browser fallback is not needed', async () => {
  const fetchWebContent = createWebContentFetcher({
    fetchWithJinaReader: async () => {
      throw new Error('Jina unavailable');
    },
    fetchWithLocalParser: async () => {
      throw new Error('socket hang up');
    },
    fetchWithPlaywright: async () => createResult('playwright-browser'),
  });

  await assert.rejects(
    () => fetchWebContent('https://example.com'),
    /Jina和本地解析都失败了。Jina: Jina unavailable, 本地: socket hang up/
  );
});

test('fetcher starts from local parser when preferJina is false', async () => {
  let jinaCalled = false;
  const expected = createResult('local-parser');
  const fetchWebContent = createWebContentFetcher({
    fetchWithJinaReader: async () => {
      jinaCalled = true;
      return createResult('jina-reader');
    },
    fetchWithLocalParser: async () => expected,
    fetchWithPlaywright: async () => createResult('playwright-browser'),
  });

  const result = await fetchWebContent('https://example.com', false);

  assert.equal(jinaCalled, false);
  assert.deepEqual(result, expected);
});

test('fetcher uses browser from local parser path when blocking is detected and preferJina is false', async () => {
  const expected = createResult('playwright-browser');
  const fetchWebContent = createWebContentFetcher({
    fetchWithJinaReader: async () => createResult('jina-reader'),
    fetchWithLocalParser: async () => {
      throw new Error('Verification required');
    },
    fetchWithPlaywright: async () => expected,
  });

  const result = await fetchWebContent('https://example.com', false);

  assert.deepEqual(result, expected);
});
