/** Show practice mode tabs under the Abacus header. */
export function shouldShowAbacusModeSubNav(activeId: string) {
  return (
    activeId === 'digital' ||
    activeId === 'physical' ||
    activeId === 'assessment' ||
    activeId === 'tool'
  );
}
