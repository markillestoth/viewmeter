import { preview } from 'vite';
import { launch } from 'chrome-launcher';
import lighthouse from 'lighthouse';
import { mkdir, writeFile } from 'node:fs/promises';

const server = await preview({
  root: 'apps/web',
  preview: { host: '127.0.0.1', port: 4174, strictPort: true },
});
let chrome;
try {
  chrome = await launch({ chromeFlags: ['--headless', '--enable-unsafe-swiftshader'] });
  const result = await lighthouse('http://127.0.0.1:4174/', {
    port: chrome.port,
    output: 'html',
    onlyCategories: ['accessibility', 'performance'],
  });
  if (!result || result.lhr.runtimeError)
    throw Error(result?.lhr.runtimeError?.message ?? 'No audit result');
  await mkdir('qa/reports', { recursive: true });
  await writeFile('qa/reports/lighthouse.html', result.report);
  for (const [name, category] of Object.entries(result.lhr.categories)) {
    console.log(name, category.score * 100);
    if (category.score === null || category.score < 0.9) process.exitCode = 1;
  }
} finally {
  if (chrome) await chrome.kill();
  await server.close();
}
