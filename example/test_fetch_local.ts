import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import { fetchWithLocalParser } from "../src/fetchers.js";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const response = await fetchWithLocalParser("https://claude.com/blog/key-benefits-transitioning-agentic-coding");

const title = response.title;
const content = response.content;

// save to local file
fs.writeFileSync(path.join(__dirname, "test.md"), content, { encoding: "utf-8", flag: "w" });

console.log(`Saved to ${title}.md`);

