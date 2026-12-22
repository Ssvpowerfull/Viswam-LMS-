/** Never correlate a renderer by name or public IP. Only a verified shared ID can merge transports. */
export type CloudDevice = { deviceId: string; deviceName: string };
export function castChoices<T extends { name: string; verifiedDeviceId?: string }>(
  local: T[], registered: CloudDevice[],
) {
  const seen = new Set(local.map(d => d.verifiedDeviceId).filter(Boolean));
  return [
    ...local.map(device => ({ name: device.name, local: device })),
    ...registered.filter(d => {
      if (!d.deviceId || seen.has(d.deviceId)) return false;
      seen.add(d.deviceId);
      return true;
    }).map(device => ({ name: device.deviceName, cloud: device })),
  ];
}
