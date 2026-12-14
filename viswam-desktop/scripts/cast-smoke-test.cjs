/**
 * S-03 device check without the full app: uses the same Cast code as the Windows app.
 *   node scripts/cast-smoke-test.cjs                 -> list Cast TVs on this Wi‑Fi
 *   node scripts/cast-smoke-test.cjs "Sanyo" [url]   -> play a public sample video on that TV,
 *                                                      pause, resume, then stop
 * Run with Windows Node (not inside WSL), so the scan uses the PC's real Wi‑Fi.
 */
const { discoverCastDevices, CastSession } = require('../electron/cast-sender.cjs');

// Google's public Cast sample clip; no SkillHour login or Bunny link involved.
const SAMPLE_URL = 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/BigBuckBunny.mp4';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const [nameFilter, url = SAMPLE_URL] = process.argv.slice(2);
  console.log('Looking for Cast TVs for 5 seconds...');
  const devices = await discoverCastDevices({ timeoutMs: 5000 });
  if (devices.length === 0) {
    console.log('No TV found. Check: TV on, same Wi-Fi as this PC, Windows Firewall allowed for Node.');
    process.exitCode = 1;
    return;
  }
  for (const d of devices) console.log(`  found: ${d.name}  (${d.host}:${d.port})`);
  if (!nameFilter) return;

  const tv = devices.find((d) => d.name.toLowerCase().includes(nameFilter.toLowerCase()));
  if (!tv) {
    console.log(`No TV name contains "${nameFilter}".`);
    process.exitCode = 1;
    return;
  }
  const session = new CastSession({ host: tv.host, port: tv.port });
  session.on('status', (s) => console.log(`  TV status: ${s.playerState}${s.idleReason ? ` (${s.idleReason})` : ''}`));
  session.on('closed', ({ reason }) => console.log(`  session closed: ${reason}`));
  console.log(`Casting to ${tv.name}...`);
  await session.start({ url, title: 'SkillHour cast test' });
  console.log('Playing. Pausing in 15 s.');
  await wait(15000);
  await session.control('pause');
  console.log('Paused. Resuming in 5 s.');
  await wait(5000);
  await session.control('play');
  console.log('Resumed. Stopping in 10 s.');
  await wait(10000);
  await session.control('stop');
  console.log('Done: the TV should be back on its home screen.');
}

main().catch((error) => {
  console.error(`FAILED: ${error.code || ''} ${error.message}`);
  process.exitCode = 1;
});
