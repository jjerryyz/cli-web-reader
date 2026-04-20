export interface FetchMetadata {
  url: string;
  fetchedAt: string;
  contentLength: number;
  method: string;
}

export interface FetchResult {
  title: string;
  content: string;
  metadata: FetchMetadata;
}

export interface WebFetcherDependencies {
  fetchWithJinaReader(url: string): Promise<FetchResult>;
  fetchWithLocalParser(url: string): Promise<FetchResult>;
  fetchWithPlaywright(url: string): Promise<FetchResult>;
  shouldUseBrowser?(error: Error, statusCode?: number, content?: string): boolean;
}

export function isValidUrl(urlString: string): boolean {
  try {
    const url = new URL(urlString);
    return url.protocol === "http:" || url.protocol === "https:";
  } catch {
    return false;
  }
}

export function shouldUseBrowser(error: Error, statusCode?: number, content?: string): boolean {
  const errorMessage = error.message.toLowerCase();

  if (statusCode && [403, 429, 503, 520, 521, 522, 523, 524].includes(statusCode)) {
    return true;
  }

  const browserTriggers = [
    "cloudflare",
    "access denied",
    "forbidden",
    "captcha",
    "rate limit",
    "robot",
    "security",
    "blocked",
    "protection",
    "verification required",
  ];

  if (browserTriggers.some((trigger) => errorMessage.includes(trigger))) {
    return true;
  }

  if (content) {
    const contentLower = content.toLowerCase();
    const contentTriggers = [
      "cloudflare",
      "ray id",
      "access denied",
      "security check",
      "human verification",
      "captcha",
    ];

    if (contentTriggers.some((trigger) => contentLower.includes(trigger))) {
      return true;
    }
  }

  return false;
}

export function createWebContentFetcher({
  fetchWithJinaReader,
  fetchWithLocalParser,
  fetchWithPlaywright,
  shouldUseBrowser: detectBrowser = shouldUseBrowser,
}: WebFetcherDependencies) {
  return async function fetchWebContent(url: string, preferJina: boolean = true): Promise<FetchResult> {
    if (preferJina) {
      try {
        return await fetchWithJinaReader(url);
      } catch (jinaError) {
        console.error("Jina Reader失败，尝试本地解析:", jinaError instanceof Error ? jinaError.message : String(jinaError));

        try {
          return await fetchWithLocalParser(url);
        } catch (localError) {
          console.error("本地解析失败，检查是否需要浏览器模式:", localError instanceof Error ? localError.message : String(localError));

          const jinaErr = jinaError instanceof Error ? jinaError : new Error(String(jinaError));
          const localErr = localError instanceof Error ? localError : new Error(String(localError));

          if (detectBrowser(jinaErr) || detectBrowser(localErr)) {
            console.error("检测到访问限制，使用Playwright浏览器模式");

            try {
              return await fetchWithPlaywright(url);
            } catch (browserError) {
              throw new Error(
                `所有方法都失败了。Jina: ${jinaErr.message}, 本地: ${localErr.message}, 浏览器: ${browserError instanceof Error ? browserError.message : String(browserError)}`
              );
            }
          }

          throw new Error(`Jina和本地解析都失败了。Jina: ${jinaErr.message}, 本地: ${localErr.message}`);
        }
      }
    }

    try {
      return await fetchWithLocalParser(url);
    } catch (localError) {
      const localErr = localError instanceof Error ? localError : new Error(String(localError));

      if (detectBrowser(localErr)) {
        console.error("本地解析失败，检测到访问限制，使用Playwright浏览器模式");
        return await fetchWithPlaywright(url);
      }

      throw localErr;
    }
  };
}
