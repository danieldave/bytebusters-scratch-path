// Preload: lets the browser suites use a system Chrome when Playwright's own browser isn't installed.
// Set CHROME_PATH to override. Used by test/run.js.
const fs = require('fs');
const pw = require('playwright');
const exe = process.env.CHROME_PATH || ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find((p) => fs.existsSync(p));
if (exe) {
  const launch = pw.chromium.launch.bind(pw.chromium);
  pw.chromium.launch = (o = {}) => launch({ executablePath: exe, args: ['--no-sandbox'], ...o });
}
