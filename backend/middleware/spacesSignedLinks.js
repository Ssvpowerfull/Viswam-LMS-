import { isCloudStorageEnabled, signSpacesUrl, unsignSpacesUrl } from '../services/cloud-storage.js';

function unsignDeep(value) {
  if (typeof value === 'string') return unsignSpacesUrl(value);
  if (Array.isArray(value)) return value.map(unsignDeep);
  if (value && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    for (const k of Object.keys(value)) value[k] = unsignDeep(value[k]);
  }
  return value;
}

/**
 * Spaces files are private. Every JSON reply gets short-lived signed links for our Spaces addresses, and a
 * signed link that comes back in a request body (a saved form) is stored as the plain address again.
 * Off when cloud storage is off; replies without a Spaces address are unchanged.
 */
export function spacesSignedLinks(req, res, next) {
  if (!isCloudStorageEnabled()) return next();
  if (req.body && typeof req.body === 'object') req.body = unsignDeep(req.body);
  const json = res.json.bind(res);
  res.json = (body) => {
    const text = JSON.stringify(body, (_key, value) => (typeof value === 'string' ? signSpacesUrl(value) : value));
    if (text === undefined) return json(body);
    if (!res.get('Content-Type')) res.set('Content-Type', 'application/json; charset=utf-8');
    return res.send(text);
  };
  return next();
}
