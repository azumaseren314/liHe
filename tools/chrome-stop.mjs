#!/usr/bin/env node
// Close the shared headless Chrome started by tools/chrome-start.ps1.
import { Browser } from './lib/cdp.mjs';
const port = Number(process.argv.find((a) => /^\d+$/.test(a)) || 9222);
try {
  const b = await Browser.connect(port);
  console.log(`[chrome-stop] closing ${b.version.Browser} on port ${port} ...`);
  await b.close();
  await new Promise((r) => setTimeout(r, 800));
  console.log('[chrome-stop] done');
} catch (e) {
  console.log('[chrome-stop] not running or unreachable:', e.message.split('\n')[0]);
}
