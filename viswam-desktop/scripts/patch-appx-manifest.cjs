/**
 * Packaging hook — injects Store network capabilities into AppxManifest.xml
 * after electron-builder generates it (v25.1.8 has no appx.capabilities option).
 */
const fs = require('fs');

module.exports = async function patchAppxManifest(manifestPath) {
  let xml = fs.readFileSync(manifestPath, 'utf8');
  if (xml.includes('internetClient')) return;

  xml = xml.replace(
    '</Capabilities>',
    '    <Capability Name="internetClient"/>\n    <Capability Name="privateNetworkClientServer"/>\n  </Capabilities>',
  );
  fs.writeFileSync(manifestPath, xml, 'utf8');
  console.log('[store] Patched AppxManifest.xml with internetClient + privateNetworkClientServer');
};
