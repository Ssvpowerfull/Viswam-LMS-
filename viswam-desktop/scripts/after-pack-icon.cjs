/**
 * Embeds SkillHour icon into the .exe after pack (avoids winCodeSign symlink issues on Windows).
 */
const path = require('path');
const rcedit = require('rcedit');

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

module.exports = async function afterPack(context) {
  const exeName = `${context.packager.appInfo.productFilename}.exe`;
  const exePath = path.join(context.appOutDir, exeName);
  const iconPath = path.join(context.packager.info.buildResourcesDir, 'icon.ico');
  const options = {
    icon: iconPath,
    'version-string': {
      FileDescription: 'SkillHour by Viswam Edutech',
      ProductName: context.packager.appInfo.productName,
      LegalCopyright: context.packager.appInfo.copyright,
    },
    'file-version': context.packager.appInfo.shortVersion || context.packager.appInfo.buildVersion,
    'product-version':
      context.packager.appInfo.shortVersionWindows ||
      context.packager.appInfo.getVersionInWeirdWindowsForm(),
  };

  let lastError;
  for (let attempt = 1; attempt <= 5; attempt += 1) {
    try {
      await rcedit(exePath, options);
      console.log('Embedded SkillHour icon into', exePath);
      return;
    } catch (error) {
      lastError = error;
      const message = String(error?.message || error);
      const locked = /unable to commit changes|being used by another process|EPERM|EBUSY/i.test(message);
      if (!locked || attempt === 5) break;
      console.warn(`Icon stamp was locked (attempt ${attempt}/5). Retrying…`);
      await wait(2000 * attempt);
    }
  }
  throw lastError;
};
