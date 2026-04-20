import fetch from "node-fetch";
import { JSDOM } from "jsdom";
import TurndownService from "turndown";
import { chromium, Browser, Page } from "playwright";
import { createWebContentFetcher, type FetchResult } from "./core.js";

const turndownService = new TurndownService({
  headingStyle: "atx",
  codeBlockStyle: "fenced",
});

turndownService.addRule("skipScripts", {
  filter: ["script", "style", "noscript"],
  replacement: () => "",
});

let browser: Browser | null = null;

async function getBrowser(): Promise<Browser> {
  if (!browser) {
    browser = await chromium.launch({
      headless: true,
      args: ["--no-sandbox", "--disable-dev-shm-usage"],
    });
  }

  return browser;
}

export async function closeBrowser(): Promise<void> {
  if (browser) {
    await browser.close();
    browser = null;
  }
}

export async function fetchWithJinaReader(url: string): Promise<FetchResult> {
  try {
    const jinaUrl = `https://r.jina.ai/${url}`;
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 30000);

    const response = await fetch(jinaUrl, {
      headers: {
        Accept: "text/markdown",
        "User-Agent": "Web-Reader-CLI/2.0",
      },
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    if (!response.ok) {
      throw new Error(`Jina Reader API error! status: ${response.status}`);
    }

    const markdown = await response.text();
    const titleMatch = markdown.match(/^#\s+(.+)$/m);
    const title = titleMatch ? titleMatch[1] : "无标题";

    return {
      title,
      content: markdown,
      metadata: {
        url,
        fetchedAt: new Date().toISOString(),
        contentLength: markdown.length,
        method: "jina-reader",
      },
    };
  } catch (error) {
    if (error instanceof Error) {
      if (error.name === "AbortError") {
        throw new Error("Jina Reader请求超时（30秒）");
      }

      throw new Error(`Jina Reader获取失败: ${error.message}`);
    }

    throw new Error(`Jina Reader获取失败: ${String(error)}`);
  }
}

export async function fetchWithPlaywright(url: string): Promise<FetchResult> {
  let page: Page | null = null;

  try {
    const browserInstance = await getBrowser();
    page = await browserInstance.newPage();

    await page.setViewportSize({ width: 1920, height: 1080 });
    await page.setExtraHTTPHeaders({
      "Accept-Language": "zh-CN,zh;q=0.9,en;q=0.8",
    });

    await page.route("**/*", (route) => {
      const resourceType = route.request().resourceType();
      if (["image", "stylesheet", "font", "media"].includes(resourceType)) {
        route.abort();
      } else {
        route.continue();
      }
    });

    await page.goto(url, {
      timeout: 30000,
      waitUntil: "domcontentloaded",
    });

    await page.waitForTimeout(2000);

    const title = (await page.title()) || "无标题";

    await page.evaluate(() => {
      const elementsToRemove = document.querySelectorAll(
        "script, style, nav, header, footer, aside, .advertisement, .ads, .sidebar, .comments, .social-share"
      );
      elementsToRemove.forEach((element) => element.remove());
    });

    const htmlContent = await page.evaluate(() => {
      const mainContent =
        document.querySelector("main") ||
        document.querySelector("article") ||
        document.querySelector('[role="main"]') ||
        document.querySelector(".content") ||
        document.querySelector("#content") ||
        document.querySelector(".post") ||
        document.querySelector(".entry-content") ||
        document.body;

      return mainContent ? mainContent.innerHTML : document.body.innerHTML;
    });

    const markdown = turndownService.turndown(htmlContent);
    const cleanedContent = markdown
      .replace(/\n{3,}/g, "\n\n")
      .replace(/^\s+$/gm, "")
      .trim();

    return {
      title,
      content: cleanedContent,
      metadata: {
        url,
        fetchedAt: new Date().toISOString(),
        contentLength: cleanedContent.length,
        method: "playwright-browser",
      },
    };
  } catch (error) {
    if (error instanceof Error) {
      throw new Error(`Playwright获取失败: ${error.message}`);
    }

    throw new Error(`Playwright获取失败: ${String(error)}`);
  } finally {
    if (page) {
      await page.close();
    }
  }
}

export async function fetchWithLocalParser(url: string): Promise<FetchResult> {
  try {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 30000);

    const response = await fetch(url, {
      headers: {
        "User-Agent": "Mozilla/5.0 (compatible; Web-Reader-CLI/2.0)",
      },
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    if (!response.ok) {
      throw new Error(`HTTP error! status: ${response.status}`);
    }

    const html = await response.text();
    const dom = new JSDOM(html);
    const document = dom.window.document;
    const title = document.querySelector("title")?.textContent || "无标题";

    const elementsToRemove = document.querySelectorAll(
      "script, style, nav, header, footer, aside, .advertisement, .ads, .sidebar, .comments"
    );
    elementsToRemove.forEach((element) => element.remove());

    const mainContent =
      document.querySelector("main") ||
      document.querySelector("article") ||
      document.querySelector('[role="main"]') ||
      document.querySelector(".content") ||
      document.querySelector("#content") ||
      document.querySelector(".post") ||
      document.querySelector(".entry-content") ||
      document.body;

    const markdown = turndownService.turndown(mainContent.innerHTML);
    const cleanedContent = markdown
      .replace(/\n{3,}/g, "\n\n")
      .replace(/^\s+$/gm, "")
      .trim();

    return {
      title,
      content: cleanedContent,
      metadata: {
        url,
        fetchedAt: new Date().toISOString(),
        contentLength: cleanedContent.length,
        method: "local-parser",
      },
    };
  } catch (error) {
    if (error instanceof Error) {
      if (error.name === "AbortError") {
        throw new Error("本地解析请求超时（30秒）");
      }

      throw new Error(`本地解析失败: ${error.message}`);
    }

    throw new Error(`本地解析失败: ${String(error)}`);
  }
}

export const fetchWebContent = createWebContentFetcher({
  fetchWithJinaReader,
  fetchWithLocalParser,
  fetchWithPlaywright,
});
