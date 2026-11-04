import { useState } from 'react';
import type { OmrSchoolRank } from '@/lib/omr-api';

export function OmrSchoolRanks({ schools = [] }: { schools?: OmrSchoolRank[] }) {
  const [state, setState] = useState('');
  if (!schools.length) return null;
  const states = Array.from(new Set(schools.map(s => s.state).filter((s): s is string => Boolean(s)))).sort();
  return <section className="border rounded-xl p-4 space-y-3">
    <h3 className="font-semibold">School rankings</h3>
    <p className="text-sm">Average percentage for this assessment. Equal averages share a rank. Schools without a state have a national rank only.</p>
    <select aria-label="School ranking state" value={state} onChange={e => setState(e.target.value)} className="border rounded p-2 bg-transparent">
      <option value="">All India</option>{states.map(s => <option key={s}>{s}</option>)}
    </select>
    <div className="overflow-auto"><table className="w-full text-sm"><thead><tr className="text-left">
      {['School', 'State', 'Students', 'Average %', 'State rank', 'National rank'].map(h => <th key={h} className="p-2">{h}</th>)}
    </tr></thead><tbody>{schools.filter(s => !state || s.state === state).map(s => <tr key={s.schoolAdminId}>
      {[s.schoolName, s.state || 'Not set', s.sheetsCount, s.averagePercentage,
        s.stateRankReleased === false && s.rankState == null ? 'Not released' : (s.rankState ?? '—'),
        s.nationalRankReleased === false && s.rankNational == null ? 'Not released' : (s.rankNational ?? '—'),
      ].map((v, i) => <td className="p-2" key={i}>{v}</td>)}
    </tr>)}</tbody></table></div>
  </section>;
}
