const path = require('node:path');

const moduleName = process.env.PLAYWRIGHT_PATH || 'playwright';
const playwrightPath = require.resolve(moduleName);
const playwright = require(playwrightPath);
const playwrightVersion = require(path.join(path.dirname(playwrightPath), 'package.json')).version;

function launchOptions() {
  const { CHROME_PATH, AIWB_BROWSER_CHANNEL, AIWB_HEADLESS } = process.env;
  return {
    headless: AIWB_HEADLESS !== '0',
    ...(CHROME_PATH ? { executablePath: CHROME_PATH }
      : AIWB_BROWSER_CHANNEL ? { channel: AIWB_BROWSER_CHANNEL } : {})
  };
}

module.exports = { playwright, playwrightPath, playwrightVersion, launchOptions };
