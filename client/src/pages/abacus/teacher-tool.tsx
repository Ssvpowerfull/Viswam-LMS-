import { useEffect, useRef, useState } from 'react';
import { useLocation } from 'wouter';
import { Calculator, ChevronLeft, ChevronRight, Lightbulb, RotateCcw, X } from 'lucide-react';
import { AbacusModuleLayout } from '@/components/abacus/AbacusModuleLayout';
import { AbacusDashboardSkeleton } from '@/components/abacus/AbacusPortalShell';
import { useAbacusLegacyScripts, useAbacusStylesheet } from '@/hooks/use-abacus-legacy-scripts';
import { useAbacusPortal } from '@/hooks/use-abacus-portal';
import { usePageTitle } from '@/hooks/use-page-title';
import { ABACUS_ROUTES } from '@/lib/abacus-routes';
import { installAbacusBrowserApi } from '@/lib/abacus-browser-api';
import { validateTeacherQuestionForLevel } from '@/lib/abacus-teacher-question-level';
import { abacusPageBg } from '@/lib/abacus-theme';
import { TEACHER_TOOL_LABEL } from '@/lib/abacus-practice-labels';
import { AbacusTeacherQuestionField } from '@/components/abacus/AbacusTeacherQuestionField';
import type { AbacusPortalProfile } from '@/lib/abacus-api';
import '@/styles/abacus-teacher-tool.css';

declare global {
  interface Window {
    validateTeacherQuestionForLevel?: typeof validateTeacherQuestionForLevel;
  }
}

type TeacherToolContentProps = {
  profile: AbacusPortalProfile;
  /** Leave fullscreen tutorial (defaults to Abacus practice hub). */
  backHref?: string;
};

/** Reset answer / steps / board when the tutorial question is cleared. */
function resetTutorialAnswerUi() {
  window.clearQuestion?.();
  const answerEl = document.getElementById('answerResult');
  if (answerEl) answerEl.textContent = '0';
  const techniqueEl = document.getElementById('techniqueResult');
  if (techniqueEl) techniqueEl.textContent = 'Ready';
  const stepListEl = document.getElementById('stepList');
  if (stepListEl) stepListEl.innerHTML = '';
  const errorEl = document.getElementById('errorBox');
  if (errorEl) {
    errorEl.textContent = '';
    errorEl.classList.remove('att-notice');
  }
}

export function AbacusTeacherToolContent({
  profile: _profile,
  backHref = ABACUS_ROUTES.practice,
}: TeacherToolContentProps) {
  useAbacusStylesheet();
  const [, setLocation] = useLocation();
  const [question, setQuestion] = useState('');
  const [keypadOpen, setKeypadOpen] = useState(false);
  const stepsPanelRef = useRef<HTMLDivElement>(null);

  const dismissKeypad = () => setKeypadOpen(false);

  useEffect(() => {
    installAbacusBrowserApi();
    window.validateTeacherQuestionForLevel = validateTeacherQuestionForLevel;
    void window.AbacusAPI?.ensureSession().then(() => {
      const student = JSON.parse(localStorage.getItem('student') || '{}');
      if (student.role !== 'teacher') setLocation(ABACUS_ROUTES.practice);
    });
    return () => {
      delete window.validateTeacherQuestionForLevel;
    };
  }, [setLocation]);

  const { loaded, error } = useAbacusLegacyScripts({
    scripts: ['/abacus/js/Teacherabacus.js'],
    requiredSelector: '#abacus',
  });

  useEffect(() => {
    if (!loaded) return;
    window.initTeacherAbacusBoard?.();
  }, [loaded]);

  // Keypad Clear (C) / backspace-to-empty only updates React question state —
  // also reset answer, steps, and board so stale answers never stick.
  useEffect(() => {
    if (!loaded || question.trim()) return;
    resetTutorialAnswerUi();
  }, [question, loaded]);

  useEffect(() => {
    const panel = stepsPanelRef.current;
    if (!panel) return;

    const scrollStepsIntoView = () => {
      if (panel.childElementCount > 0) {
        panel.scrollTop = panel.scrollHeight;
      }
    };

    const observer = new MutationObserver(scrollStepsIntoView);
    observer.observe(panel, { childList: true, subtree: true });
    return () => observer.disconnect();
  }, [loaded]);

  return (
    <div
      className="abacus-teacher-tool abacus-teacher-tool--fullscreen"
      role="dialog"
      aria-label={TEACHER_TOOL_LABEL}
    >
      <div className="att-fullscreen-bar">
        <h1 className="att-fullscreen-title">{TEACHER_TOOL_LABEL}</h1>
        <button
          type="button"
          className="att-btn att-btn-ghost att-fullscreen-close"
          onClick={() => setLocation(backHref)}
          aria-label="Close tutorial"
        >
          <X className="h-4 w-4" aria-hidden />
          Close
        </button>
      </div>

      {!loaded && !error ? (
        <p className="att-loading text-slate-500">Loading {TEACHER_TOOL_LABEL.toLowerCase()}…</p>
      ) : null}
      {error ? <p className="att-load-error">{error}</p> : null}

      <div className="att-workspace">
        <div className="att-grid">
          <section className="att-card att-abacus-card" aria-label="Interactive soroban">
            <div className="att-card-head">
              <h2>
                <Calculator className="mr-1.5 inline h-4 w-4 align-text-bottom" aria-hidden />
                Interactive Soroban
              </h2>
              <button
                type="button"
                className="att-btn att-btn-ghost"
                onClick={() => window.clearAbacus?.()}
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden />
                Reset board
              </button>
            </div>

            <div className="abacus-wrapper">
              <div className="abacus-board-wrap">
                <div className="abacus" id="abacus" />
              </div>
              <div className="below-board">
                <div className="rod-values-row" id="rodValuesRow" />
                <div className="abacus-value-box">
                  Board value: <span id="totalValue">0</span>
                </div>
              </div>
            </div>
          </section>

          <section className="att-card att-question-card" aria-label="Question workspace">
            <div id="errorBox" className="att-error" role="alert" />

            <AbacusTeacherQuestionField
              value={question}
              onChange={setQuestion}
              placeholder="Type question"
              keypadOpen={keypadOpen}
              onKeypadOpenChange={setKeypadOpen}
            />

            <div className="att-actions">
              <button
                type="button"
                className="att-btn att-btn-primary"
                onClick={() => {
                  dismissKeypad();
                  window.startSolve?.();
                }}
              >
                Show answer
              </button>
              <button
                type="button"
                className="att-btn att-btn-secondary"
                onClick={() => {
                  dismissKeypad();
                  window.previousStep?.();
                }}
              >
                <ChevronLeft className="h-4 w-4 shrink-0" aria-hidden />
                Previous
              </button>
              <button
                type="button"
                className="att-btn att-btn-secondary"
                onClick={() => {
                  dismissKeypad();
                  window.nextStep?.();
                }}
              >
                Next
                <ChevronRight className="h-4 w-4 shrink-0" aria-hidden />
              </button>
              <button
                type="button"
                className="att-btn att-btn-outline"
                onClick={() => {
                  dismissKeypad();
                  setQuestion('');
                  // Empty-question effect calls clearQuestion; call it here too so
                  // Clear still works when the field was already empty.
                  resetTutorialAnswerUi();
                }}
              >
                Clear
              </button>
            </div>

            <div className="att-status-row">
              <div className="att-technique-box">
                <Lightbulb className="mr-1.5 inline h-4 w-4 shrink-0 opacity-70" aria-hidden />
                <span id="techniqueResult">Ready</span>
              </div>
              <div className="att-answer-box">
                Answer: <span id="answerResult">0</span>
              </div>
            </div>
          </section>

          <section className="att-card att-steps-card" aria-label="Solution steps">
            <div className="att-card-head">
              <h2>Step-by-step solution</h2>
              <span>Click Show answer, then Previous / Next</span>
            </div>
            <div className="steps-panel" id="stepList" ref={stepsPanelRef} />
          </section>
        </div>
      </div>
    </div>
  );
}

export default function AbacusTeacherToolPage() {
  usePageTitle(TEACHER_TOOL_LABEL);
  const { loading, profile, error } = useAbacusPortal({ role: 'teacher', strict: true });

  if (loading) {
    return (
      <div className="abacus-page-shell min-h-screen p-6" style={{ backgroundColor: abacusPageBg() }}>
        <AbacusDashboardSkeleton />
      </div>
    );
  }

  if (error || !profile) {
    return (
      <div className="flex min-h-screen items-center justify-center p-6 text-sm text-red-600">
        {error || 'Unable to load abacus session'}
      </div>
    );
  }

  return (
    <AbacusModuleLayout page="teacher" title={TEACHER_TOOL_LABEL} wide requiredRole="teacher">
      <AbacusTeacherToolContent profile={profile} backHref={ABACUS_ROUTES.practice} />
    </AbacusModuleLayout>
  );
}
