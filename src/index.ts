#!/usr/bin/env node

import { runCli } from "./cli.js";
import {
  closeBrowser,
  fetchWebContent,
  fetchWithJinaReader,
  fetchWithLocalParser,
  fetchWithPlaywright,
} from "./fetchers.js";

let isShuttingDown = false;

async function shutdown(signal: string): Promise<void> {
  if (isShuttingDown) {
    return;
  }

  isShuttingDown = true;
  console.error(`接收到${signal}信号，正在关闭浏览器...`);
  await closeBrowser();
  process.exit(0);
}

process.on("SIGINT", () => {
  void shutdown("SIGINT");
});

process.on("SIGTERM", () => {
  void shutdown("SIGTERM");
});

async function main(): Promise<void> {
  try {
    const exitCode = await runCli(process.argv.slice(2), {
      fetchWebContent,
      fetchWithJinaReader,
      fetchWithLocalParser,
      fetchWithPlaywright,
      stdout: process.stdout,
      stderr: process.stderr,
    });

    process.exitCode = exitCode;
  } finally {
    await closeBrowser();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
});