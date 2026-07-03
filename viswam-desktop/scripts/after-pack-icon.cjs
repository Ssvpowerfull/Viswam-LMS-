/**
 * Embeds SkillHour icon into the .exe after pack (avoids winCodeSign symlink issues on Windows).
 */
const path = require('path');
const rcedit = require('rcedit');

module.exports = async function afterPack(context) {
  const exeName = `${context.packager.appInfo.productFilename}.exe`;
  const exePath = path.join(context.appOutDir, exeName);
  const iconPath = path.join(context.packager.info.buildResourcesDir, 'icon.ico');

  await rcedit(exePath, {
    icon: iconPath,
    'version-string': {
      FileDescription: context.packager.appInfo.description || 'SkillHour by Viswam Edutech',
      ProductName: context.packager.appInfo.productName,
      LegalCopyright: context.packager.appInfo.copyright,
    },
    'file-version': context.packager.appInfo.shortVersion || context.packager.appInfo.buildVersion,
    'product-version':
      context.packager.appInfo.shortVersionWindows ||
      context.packager.appInfo.getVersionInWeirdWindowsForm(),
  });

  console.log('Embedded SkillHour icon into', exePath);
};
