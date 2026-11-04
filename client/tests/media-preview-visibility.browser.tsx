import React, { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { jsPDF } from 'jspdf';
import { LearningPathItemActionsDialog } from '../src/components/desktop/teacher/LearningPathItemActionsDialog';
import type { LearningPathContentRow } from '../src/lib/learning-path-groups';
import '../src/index.css';
import '../src/styles/mobile-app.css';

// Real desktop theme and preview components, with local fixture documents only.
document.documentElement.classList.add('viswam-desktop-app', 'viswam-desktop-dark');
const pdf = new jsPDF();
pdf.setFontSize(22);
pdf.text('Reasoning and Aptitude', 25, 30);
pdf.setFontSize(14);
pdf.text('Micro Schedule - Level 3', 25, 45);
['17-Jul-26   Chapter 1 - Number Series', '24-Jul-26   Chapter 1 - Number Series',
  '31-Jul-26   Chapter 2 - Number Analogy', '07-Aug-26   Chapter 2 - Number Analogy'].forEach((text, index) => {
  pdf.setFillColor(index % 2 ? '#e9f5e7' : '#fff4d4');
  pdf.rect(20, 60 + index * 20, 170, 20, 'F');
  pdf.text(text, 25, 72 + index * 20);
});
const pdfUrl = pdf.output('bloburl').toString();
const sheetUrl = URL.createObjectURL(new Blob(['Month,Date,Lesson\nJuly,17-Jul-26,Number Series\nJuly,24-Jul-26,Number Analogy'], { type: 'text/csv' }));
// Exercise the desktop/native PDF route without a real Electron preload or API.
(window as any).viswamDesktop = {
  isDesktopApp: true,
  fetchBinaryFromUrl: async () => ({ ok: true, base64: btoa(await (await fetch(sheetUrl)).text()) }),
};
const rows: Record<string, LearningPathContentRow> = {
  pdf: { _id: 'pdf', title: 'R&A Level 3 Micro Schedule', type: 'material', fileUrl: pdfUrl,
    classNumber: '3', subject: 'R & A', productCode: 'BRAIN_BYTES' },
  sheet: { _id: 'sheet', title: 'Micro Schedule.csv', type: 'material', fileUrl: '/fixture/microschedule.csv' },
  youtube: { _id: 'youtube', title: 'Reasoning lesson', type: 'video', youtubeUrl: 'https://www.youtube.com/watch?v=fixture1234' },
  video: { _id: 'video', title: 'Local video lesson', type: 'video', fileUrl: `${location.origin}/logovideo.mp4` },
};

function Fixture() {
  const [row, setRow] = useState<LearningPathContentRow | null>(null);
  return <main style={{ position: 'fixed', inset: 0, zIndex: 100, padding: 40 }}>
    <h1>Learning path</h1>
    {Object.entries(rows).map(([key, value]) => <button key={key} data-open={key} onClick={() => setRow(value)}>{key} </button>)}
    <LearningPathItemActionsDialog open={!!row} row={row} onClose={() => setRow(null)} />
  </main>;
}
createRoot(document.getElementById('root')!).render(<Fixture />);
