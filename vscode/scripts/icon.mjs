// Draws icons/icon.png from the mark of the product. Only needed when the mark changes.
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright';

process.chdir(new URL('..', import.meta.url).pathname);
const browser = await chromium.launch({ headless: true });
const page = await browser.newPage({ viewport: { width: 256, height: 256 } });
await page.setContent(`<style>body{margin:0;background:none}svg{display:block;width:256px;height:256px}</style>${readFileSync('icons/mark.svg', 'utf8')}`);
await page.screenshot({ path: 'icons/icon.png', omitBackground: true });
await browser.close();
