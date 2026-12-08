import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  fetchExamPerformanceReport,
  fetchPendingEvaluations,
  gradeDescriptiveAnswers,
  type ExamReportRow,
  type PendingEvaluation,
} from '@/lib/exam-api';

const GROUPS = [
  { id: 'student', label: 'Student' },
  { id: 'class', label: 'Class' },
  { id: 'school', label: 'School' },
  { id: 'programme', label: 'Programme' },
] as const;

export function ExamPerformanceReports() {
  const [groupBy, setGroupBy] = useState<(typeof GROUPS)[number]['id']>('programme');
  const [rows, setRows] = useState<ExamReportRow[]>([]);
  const [pending, setPending] = useState<PendingEvaluation[]>([]);
  const [scores, setScores] = useState<Record<string, Record<string, string>>>({});
  const [message, setMessage] = useState('');

  const load = async (next = groupBy) => {
    const [report, waiting] = await Promise.all([
      fetchExamPerformanceReport(next),
      fetchPendingEvaluations(),
    ]);
    setRows(report.rows || []);
    setPending(waiting || []);
  };

  useEffect(() => {
    void load(groupBy).catch((error) => setMessage(String(error)));
  }, [groupBy]);

  const saveMarks = async (item: PendingEvaluation) => {
    const entered = scores[item._id] || {};
    const payload: Record<string, number> = {};
    for (const question of item.questions) {
      const raw = entered[question._id];
      if (raw === undefined || raw === '') continue;
      payload[question._id] = Number(raw);
    }
    await gradeDescriptiveAnswers(item._id, payload);
    setMessage('Marks saved');
    await load();
  };

  return (
    <Card className="mb-4">
      <CardContent className="space-y-4 p-4">
        <div>
          <h3 className="font-bold text-slate-900">Performance reports</h3>
          <p className="text-sm text-slate-500">Student, class, school, and programme results from submitted exams.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {GROUPS.map((group) => (
            <Button
              key={group.id}
              type="button"
              size="sm"
              variant={groupBy === group.id ? 'default' : 'outline'}
              onClick={() => setGroupBy(group.id)}
            >
              {group.label}
            </Button>
          ))}
        </div>
        {message ? <p className="text-sm text-slate-600">{message}</p> : null}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b text-xs uppercase text-slate-500">
                <th className="py-2 pr-3">Name</th>
                <th className="py-2 pr-3">Attempts</th>
                <th className="py-2 pr-3">Students</th>
                <th className="py-2 pr-3">Average</th>
                <th className="py-2">Waiting</th>
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 ? (
                <tr>
                  <td className="py-3 text-slate-500" colSpan={5}>No submitted exams yet.</td>
                </tr>
              ) : rows.map((row) => (
                <tr key={row.key} className="border-b border-slate-100">
                  <td className="py-2 pr-3">
                    <div className="font-medium">{row.label}</div>
                    {row.className || row.school || row.programme ? (
                      <div className="text-xs text-slate-500">
                        {[row.className && `Class ${row.className}`, row.school, row.programme].filter(Boolean).join(' · ')}
                      </div>
                    ) : null}
                  </td>
                  <td className="py-2 pr-3">{row.attempts}</td>
                  <td className="py-2 pr-3">{row.students}</td>
                  <td className="py-2 pr-3">{row.averagePercentage}%</td>
                  <td className="py-2">{row.pendingManual}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div>
          <h4 className="font-semibold text-slate-900">Descriptive answers to mark</h4>
          {pending.length === 0 ? (
            <p className="mt-1 text-sm text-slate-500">Nothing is waiting for manual marking.</p>
          ) : pending.map((item) => (
            <div key={item._id} className="mt-3 rounded-xl border p-3">
              <p className="font-medium">{item.studentName} · {item.examTitle}</p>
              <p className="text-xs text-slate-500">{item.className ? `Class ${item.className}` : ''}</p>
              {item.questions.map((question) => (
                <div key={question._id} className="mt-2 space-y-1">
                  <p className="text-sm">{question.questionText}</p>
                  <p className="text-xs text-slate-500">Answer: {String(item.answers?.[question._id] ?? 'Not answered')}</p>
                  <Input
                    type="number"
                    min={0}
                    max={question.marks}
                    placeholder={`Marks out of ${question.marks}`}
                    value={scores[item._id]?.[question._id] ?? (item.manualMarks?.[question._id] ?? '')}
                    onChange={(e) => setScores((current) => ({
                      ...current,
                      [item._id]: { ...(current[item._id] || {}), [question._id]: e.target.value },
                    }))}
                  />
                </div>
              ))}
              <Button type="button" size="sm" className="mt-2" onClick={() => void saveMarks(item)}>
                Save marks
              </Button>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
