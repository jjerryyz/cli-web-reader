import { isValidUrl, type FetchResult } from "./core.js";

export type CliCommand = "fetch" | "local" | "jina" | "browser" | "help";

export interface ParsedCliArgs {
  command: CliCommand;
  url?: string;
  help: boolean;
}

export interface CliDependencies {
  fetchWebContent(url: string, preferJina?: boolean): Promise<FetchResult>;
  fetchWithJinaReader(url: string): Promise<FetchResult>;
  fetchWithLocalParser(url: string): Promise<FetchResult>;
  fetchWithPlaywright(url: string): Promise<FetchResult>;
  stdout: { write(chunk: string): void };
  stderr: { write(chunk: string): void };
}

const SUBCOMMANDS = new Set<CliCommand>(["fetch", "local", "jina", "browser", "help"]);

export function parseCliArgs(argv: string[]): ParsedCliArgs {
  const [first, second] = argv;

  if (!first || first === "--help" || first === "-h" || first === "help") {
    return {
      command: "help",
      help: true,
    };
  }

  if (SUBCOMMANDS.has(first as CliCommand)) {
    return {
      command: first as CliCommand,
      url: second,
      help: first === "help",
    };
  }

  return {
    command: "fetch",
    url: first,
    help: false,
  };
}

export function formatFetchResult(result: FetchResult): string {
  return `# ${result.title}

**URL**: ${result.metadata.url}
**获取时间**: ${result.metadata.fetchedAt}
**内容长度**: ${result.metadata.contentLength} 字符
**解析方法**: ${result.metadata.method}

---

${result.content}`;
}

export function getHelpText(): string {
  return `Usage:
  web-reader <url>
  web-reader fetch <url>
  web-reader local <url>
  web-reader jina <url>
  web-reader browser <url>

Commands:
  fetch    智能抓取，默认按 Jina -> 本地解析 -> Playwright 降级
  local    强制使用本地解析
  jina     强制使用 Jina Reader
  browser  强制使用 Playwright 浏览器
  help     显示帮助
`;
}

export async function runCli(argv: string[], deps: CliDependencies): Promise<number> {
  const parsed = parseCliArgs(argv);

  if (parsed.help) {
    deps.stdout.write(getHelpText());
    return 0;
  }

  if (!parsed.url || !isValidUrl(parsed.url)) {
    deps.stderr.write("无效的URL格式，请提供 http 或 https URL\n");
    return 1;
  }

  try {
    let result: FetchResult;

    switch (parsed.command) {
      case "local":
        result = await deps.fetchWithLocalParser(parsed.url);
        break;
      case "jina":
        result = await deps.fetchWithJinaReader(parsed.url);
        break;
      case "browser":
        result = await deps.fetchWithPlaywright(parsed.url);
        break;
      case "fetch":
        result = await deps.fetchWebContent(parsed.url, true);
        break;
      default:
        deps.stdout.write(getHelpText());
        return 0;
    }

    deps.stdout.write(`${formatFetchResult(result)}\n`);
    return 0;
  } catch (error) {
    deps.stderr.write(`${error instanceof Error ? error.message : String(error)}\n`);
    return 1;
  }
}
