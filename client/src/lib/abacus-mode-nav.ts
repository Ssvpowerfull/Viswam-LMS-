/** Show Digital / Physical / Assessment tabs only while on those practice routes. */
export function shouldShowAbacusModeSubNav(activeId: string) {
  return activeId === 'digital' || activeId === 'physical' || activeId === 'assessment';
}
