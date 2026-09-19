/** A timed-out native capture must be followed by a camera remount, not an
 * overlapping retry on the same camera session. */
export function cameraDeadline<T>(operation: Promise<T>, milliseconds: number,
  onLateResult?: (value: T) => void): Promise<T> {
  return new Promise((resolve, reject) => {
    let expired = false;
    const timer = setTimeout(() => {
      expired = true;
      reject(new Error('Camera timed out. The camera will restart; please capture again.'));
    }, milliseconds);
    operation.then(value => {
      clearTimeout(timer);
      if (expired) onLateResult?.(value);
      else resolve(value);
    }, error => { clearTimeout(timer); if (!expired) reject(error); });
  });
}
