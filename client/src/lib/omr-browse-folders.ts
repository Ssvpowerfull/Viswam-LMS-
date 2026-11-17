import {
  isCbaOmrProgramme,
  normalizeCbaExamName,
  OMR_TEST_NAME_LABELS,
  type OmrAssessment,
  type OmrTestReportGroup,
} from "@/lib/omr-api";

const OTHER_TEST = "Other";

export type OmrBrowseLevel =
  | { level: "tests" }
  | { level: "classes"; testName: string }
  | { level: "items"; testName: string; classNumber: string };

export type OmrTestFolder = {
  testName: string;
  classCount: number;
  itemCount: number;
};

export type OmrClassFolder = {
  classNumber: string;
  itemCount: number;
};

function classSortKey(cn: string): number {
  const n = parseInt(String(cn || "").replace(/\D/g, ""), 10);
  return Number.isFinite(n) ? n : 999;
}

function testSortKey(name: string): number {
  const idx = (OMR_TEST_NAME_LABELS as readonly string[]).findIndex(
    (t) => t.toUpperCase() === name.toUpperCase(),
  );
  return idx >= 0 ? idx : 1000 + name.localeCompare("zzz");
}

export function resolveOmrTestName(row: Pick<OmrAssessment, "testName" | "name">): string {
  const explicit = String(row.testName || "").trim();
  if (explicit) return explicit;
  const title = String(row.name || "");
  for (const label of OMR_TEST_NAME_LABELS) {
    if (new RegExp(`(?:^|[\\s_\\-])${label.replace("-", "\\-")}(?:$|[\\s_\\-])`, "i").test(title)) {
      return label;
    }
  }
  return OTHER_TEST;
}

export function resolveOmrClassNumber(row: Pick<OmrAssessment, "classNumber" | "name">): string {
  const explicit = String(row.classNumber || "").trim();
  if (explicit) return explicit;
  const m = String(row.name || "").match(/\b(\d{1,2})(?:th|st|nd|rd)?\b/i);
  return m ? m[1] : "—";
}

export function classFolderLabel(classNumber: string): string {
  const cn = String(classNumber || "").trim();
  if (!cn || cn === "—") return "Class —";
  if (/^class\b/i.test(cn)) return cn;
  return `Class ${cn}`;
}

export function listOmrTestFoldersFromAssessments(rows: OmrAssessment[]): OmrTestFolder[] {
  const map = new Map<string, { classes: Set<string>; count: number }>();
  for (const row of rows) {
    const testName = resolveOmrTestName(row);
    const classNumber = resolveOmrClassNumber(row);
    const entry = map.get(testName) || { classes: new Set<string>(), count: 0 };
    entry.classes.add(classNumber);
    entry.count += 1;
    map.set(testName, entry);
  }
  return [...map.entries()]
    .map(([testName, v]) => ({
      testName,
      classCount: v.classes.size,
      itemCount: v.count,
    }))
    .sort((a, b) => testSortKey(a.testName) - testSortKey(b.testName) || a.testName.localeCompare(b.testName));
}

export function listOmrClassFoldersForTest(rows: OmrAssessment[], testName: string): OmrClassFolder[] {
  const map = new Map<string, number>();
  for (const row of rows) {
    if (resolveOmrTestName(row) !== testName) continue;
    const classNumber = resolveOmrClassNumber(row);
    map.set(classNumber, (map.get(classNumber) || 0) + 1);
  }
  return [...map.entries()]
    .map(([classNumber, itemCount]) => ({ classNumber, itemCount }))
    .sort((a, b) => classSortKey(a.classNumber) - classSortKey(b.classNumber));
}

export function assessmentsInTestClass(
  rows: OmrAssessment[],
  testName: string,
  classNumber: string,
): OmrAssessment[] {
  return rows
    .filter(
      (row) => resolveOmrTestName(row) === testName && resolveOmrClassNumber(row) === classNumber,
    )
    .sort(
      (a, b) =>
        String(a.productCode || "").localeCompare(String(b.productCode || "")) ||
        String(a.subject || "").localeCompare(String(b.subject || "")) ||
        String(a.name || "").localeCompare(String(b.name || "")),
    );
}

export function listOmrTestFoldersFromReportGroups(rows: OmrTestReportGroup[]): OmrTestFolder[] {
  const map = new Map<string, { classes: Set<string>; count: number }>();
  for (const row of rows) {
    const testName = String(row.testName || "").trim() || OTHER_TEST;
    const classNumber = String(row.classNumber || "").trim() || "—";
    const entry = map.get(testName) || { classes: new Set<string>(), count: 0 };
    entry.classes.add(classNumber);
    entry.count += 1;
    map.set(testName, entry);
  }
  return [...map.entries()]
    .map(([testName, v]) => ({
      testName,
      classCount: v.classes.size,
      itemCount: v.count,
    }))
    .sort((a, b) => testSortKey(a.testName) - testSortKey(b.testName) || a.testName.localeCompare(b.testName));
}

export function listOmrClassFoldersForReportTest(
  rows: OmrTestReportGroup[],
  testName: string,
): OmrClassFolder[] {
  const map = new Map<string, number>();
  for (const row of rows) {
    const tn = String(row.testName || "").trim() || OTHER_TEST;
    if (tn !== testName) continue;
    const classNumber = String(row.classNumber || "").trim() || "—";
    map.set(classNumber, (map.get(classNumber) || 0) + 1);
  }
  return [...map.entries()]
    .map(([classNumber, itemCount]) => ({ classNumber, itemCount }))
    .sort((a, b) => classSortKey(a.classNumber) - classSortKey(b.classNumber));
}

export function reportGroupsInTestClass(
  rows: OmrTestReportGroup[],
  testName: string,
  classNumber: string,
): OmrTestReportGroup[] {
  return rows
    .filter((row) => {
      const tn = String(row.testName || "").trim() || OTHER_TEST;
      const cn = String(row.classNumber || "").trim() || "—";
      return tn === testName && cn === classNumber;
    })
    .sort(
      (a, b) =>
        String(a.program || "").localeCompare(String(b.program || "")) ||
        String(a.stream || "").localeCompare(String(b.stream || "")),
    );
}

export type OmrProgramReportFolder = {
  program: string;
  reportCount: number;
  paperCount: number;
  streams: string[];
};

/** Build report cards from the same assignment list Super Admin already sees —
 * keyed by Test Name + Program + Class + Stream so MPC / MBIPC / M never collapse. */
export function buildOmrTestReportGroupsFromAssessments(
  rows: OmrAssessment[],
): OmrTestReportGroup[] {
  const groups = new Map<
    string,
    OmrTestReportGroup & { subjectSet: Set<string> }
  >();

  for (const a of rows) {
    const bubbleTestName = String(a.testName || "").trim();
    const program = String(a.program || "").trim();
    const classNumber = String(a.classNumber || "").trim();
    const stream = String(a.stream || "").trim().toUpperCase();
    const id = String(a.id || a._id || "").trim();
    const cbaExam = isCbaOmrProgramme(a.productCode, a.productName)
      ? normalizeCbaExamName(a.examName)
      : null;
    if (!id && !bubbleTestName && !cbaExam) continue;

    const key = cbaExam
      ? `cba::${cbaExam}::${program}::${classNumber}::${stream}`
      : bubbleTestName
        ? `${bubbleTestName}::${program}::${classNumber}::${stream}`
        : `paper::${id || bubbleTestName}`;
    const testName = cbaExam
      ? cbaExam
      : bubbleTestName ||
        String(a.examName || a.name || "Untitled paper").trim() ||
        id;

    if (!groups.has(key)) {
      groups.set(key, {
        key,
        name: String(a.name || "").trim() || testName,
        testName,
        program,
        classNumber,
        stream,
        examDate: a.examDate || null,
        subjects: [],
        assessmentIds: [],
        subjectSet: new Set(),
      });
    }
    const group = groups.get(key)!;
    if (id && !group.assessmentIds.includes(id)) group.assessmentIds.push(id);
    const paperSubject = String(a.subject || stream || "").trim();
    if (paperSubject) group.subjectSet.add(paperSubject);
    if (a.examDate && (!group.examDate || new Date(a.examDate) < new Date(group.examDate))) {
      group.examDate = a.examDate;
    }
  }

  return [...groups.values()]
    .map(({ subjectSet, ...group }) => ({
      ...group,
      subjects: [...subjectSet],
    }))
    .sort(
      (a, b) =>
        new Date(b.examDate || 0).getTime() - new Date(a.examDate || 0).getTime() ||
        a.testName.localeCompare(b.testName) ||
        a.program.localeCompare(b.program) ||
        String(a.stream || "").localeCompare(String(b.stream || "")),
    );
}

export function listOmrProgramFoldersFromReportGroups(
  rows: OmrTestReportGroup[],
): OmrProgramReportFolder[] {
  const map = new Map<string, { reportCount: number; papers: Set<string>; streams: Set<string> }>();
  for (const row of rows) {
    const program = String(row.program || "").trim() || "No program";
    const entry = map.get(program) || {
      reportCount: 0,
      papers: new Set<string>(),
      streams: new Set<string>(),
    };
    entry.reportCount += 1;
    for (const id of row.assessmentIds || []) entry.papers.add(id);
    if (row.stream) entry.streams.add(String(row.stream).toUpperCase());
    map.set(program, entry);
  }
  return [...map.entries()]
    .map(([program, v]) => ({
      program,
      reportCount: v.reportCount,
      paperCount: v.papers.size,
      streams: [...v.streams].sort(),
    }))
    .sort((a, b) => a.program.localeCompare(b.program));
}

export function reportGroupsForProgram(
  rows: OmrTestReportGroup[],
  program: string,
): OmrTestReportGroup[] {
  const target = String(program || "").trim() || "No program";
  return rows
    .filter((row) => (String(row.program || "").trim() || "No program") === target)
    .sort(
      (a, b) =>
        classSortKey(a.classNumber) - classSortKey(b.classNumber) ||
        String(a.stream || "").localeCompare(String(b.stream || "")) ||
        a.testName.localeCompare(b.testName),
    );
}

/** Prefer API payloads when keys match; always keep every local (stream-aware) group. */
export function mergeOmrTestReportGroups(
  localGroups: OmrTestReportGroup[],
  apiGroups: OmrTestReportGroup[],
): OmrTestReportGroup[] {
  // Assignments list is the catalogue — enrich matching API rows, never append
  // legacy API groups that collapsed multiple streams into one card.
  const byKey = new Map(apiGroups.map((g) => [g.key, g]));
  return localGroups.map((g) => {
    const api = byKey.get(g.key);
    if (!api) return g;
    return {
      ...g,
      ...api,
      stream: api.stream || g.stream || "",
      subjects: api.subjects?.length ? api.subjects : g.subjects,
      assessmentIds: g.assessmentIds?.length ? g.assessmentIds : api.assessmentIds,
    };
  });
}

export type OmrStreamReportFolder = {
  stream: string;
  label: string;
  reportCount: number;
  paperCount: number;
  programs: string[];
};

/** Browse Test reports by academic stream (MPC / MBIPC / M / …). */
export function listOmrStreamFoldersFromReportGroups(
  rows: OmrTestReportGroup[],
): OmrStreamReportFolder[] {
  const map = new Map<
    string,
    { reportCount: number; papers: Set<string>; programs: Set<string> }
  >();
  for (const row of rows) {
    const stream = String(row.stream || "").trim().toUpperCase() || "NO_STREAM";
    const entry = map.get(stream) || {
      reportCount: 0,
      papers: new Set<string>(),
      programs: new Set<string>(),
    };
    entry.reportCount += 1;
    for (const id of row.assessmentIds || []) entry.papers.add(id);
    const program = String(row.program || "").trim();
    if (program) entry.programs.add(program);
    map.set(stream, entry);
  }
  return [...map.entries()]
    .map(([stream, v]) => ({
      stream,
      label: stream === "NO_STREAM" ? "No stream" : stream,
      reportCount: v.reportCount,
      paperCount: v.papers.size,
      programs: [...v.programs].sort(),
    }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

export function reportGroupsForStream(
  rows: OmrTestReportGroup[],
  stream: string,
): OmrTestReportGroup[] {
  const target = String(stream || "").trim().toUpperCase();
  const wantEmpty = !target || target === "NO_STREAM";
  return rows
    .filter((row) => {
      const s = String(row.stream || "").trim().toUpperCase();
      return wantEmpty ? !s : s === target;
    })
    .sort(
      (a, b) =>
        String(a.program || "").localeCompare(String(b.program || "")) ||
        classSortKey(a.classNumber) - classSortKey(b.classNumber) ||
        a.testName.localeCompare(b.testName),
    );
}

export type OmrReportStreamFolder = {
  stream: string;
  label: string;
  reports: OmrTestReportGroup[];
};

export type OmrReportTestFolder = {
  testName: string;
  streams: OmrReportStreamFolder[];
  reportCount: number;
};

export type OmrReportClassFolder = {
  classNumber: string;
  tests: OmrReportTestFolder[];
  reportCount: number;
};

export type OmrReportProgramFolder = {
  program: string;
  classes: OmrReportClassFolder[];
  reportCount: number;
};

/** Program → Class → Test Name → Stream folders for Test reports. */
export function buildOmrReportFolderTree(rows: OmrTestReportGroup[]): OmrReportProgramFolder[] {
  type StreamBucket = Map<string, OmrTestReportGroup[]>;
  type TestBucket = Map<string, StreamBucket>;
  type ClassBucket = Map<string, TestBucket>;
  const programs = new Map<string, ClassBucket>();

  for (const row of rows) {
    const program = String(row.program || "").trim() || "No program";
    const classNumber = String(row.classNumber || "").trim() || "—";
    const testName = String(row.testName || "").trim() || OTHER_TEST;
    const stream = String(row.stream || "").trim().toUpperCase() || "NO_STREAM";

    if (!programs.has(program)) programs.set(program, new Map());
    const classes = programs.get(program)!;
    if (!classes.has(classNumber)) classes.set(classNumber, new Map());
    const tests = classes.get(classNumber)!;
    if (!tests.has(testName)) tests.set(testName, new Map());
    const streams = tests.get(testName)!;
    if (!streams.has(stream)) streams.set(stream, []);
    streams.get(stream)!.push(row);
  }

  return [...programs.entries()]
    .map(([program, classes]) => {
      const classFolders: OmrReportClassFolder[] = [...classes.entries()]
        .map(([classNumber, tests]) => {
          const testFolders: OmrReportTestFolder[] = [...tests.entries()]
            .map(([testName, streams]) => {
              const streamFolders: OmrReportStreamFolder[] = [...streams.entries()]
                .map(([stream, reports]) => ({
                  stream,
                  label: stream === "NO_STREAM" ? "No stream" : stream,
                  reports: [...reports].sort((a, b) =>
                    String(a.name || "").localeCompare(String(b.name || "")),
                  ),
                }))
                .sort((a, b) => a.label.localeCompare(b.label));
              return {
                testName,
                streams: streamFolders,
                reportCount: streamFolders.reduce((n, s) => n + s.reports.length, 0),
              };
            })
            .sort(
              (a, b) =>
                testSortKey(a.testName) - testSortKey(b.testName) ||
                a.testName.localeCompare(b.testName),
            );
          return {
            classNumber,
            tests: testFolders,
            reportCount: testFolders.reduce((n, t) => n + t.reportCount, 0),
          };
        })
        .sort((a, b) => classSortKey(a.classNumber) - classSortKey(b.classNumber));
      return {
        program,
        classes: classFolders,
        reportCount: classFolders.reduce((n, c) => n + c.reportCount, 0),
      };
    })
    .sort((a, b) => a.program.localeCompare(b.program));
}

export type OmrAssignmentStreamFolder = {
  stream: string;
  label: string;
  papers: OmrAssessment[];
};

export type OmrAssignmentTestFolder = {
  testName: string;
  streams: OmrAssignmentStreamFolder[];
  paperCount: number;
};

export type OmrAssignmentClassFolder = {
  classNumber: string;
  tests: OmrAssignmentTestFolder[];
  paperCount: number;
};

export type OmrAssignmentProgramFolder = {
  productCode: string;
  productName: string;
  classes: OmrAssignmentClassFolder[];
  paperCount: number;
};

/** Program → Class → Test Name → Stream folders for the Assignments list. */
export function buildOmrAssignmentFolderTree(
  rows: OmrAssessment[],
  productNameByCode: Map<string, string> | Record<string, string> = {},
): OmrAssignmentProgramFolder[] {
  const nameOf = (code: string) => {
    if (productNameByCode instanceof Map) return productNameByCode.get(code) || code;
    return productNameByCode[code] || code;
  };

  type StreamBucket = Map<string, OmrAssessment[]>;
  type TestBucket = Map<string, StreamBucket>;
  type ClassBucket = Map<string, TestBucket>;
  const programs = new Map<string, ClassBucket>();

  for (const row of rows) {
    const productCode = String(row.productCode || "").trim() || "UNKNOWN";
    const classNumber = resolveOmrClassNumber(row);
    const testName = resolveOmrTestName(row);
    const stream = String(row.stream || "").trim().toUpperCase() || "NO_STREAM";

    if (!programs.has(productCode)) programs.set(productCode, new Map());
    const classes = programs.get(productCode)!;
    if (!classes.has(classNumber)) classes.set(classNumber, new Map());
    const tests = classes.get(classNumber)!;
    if (!tests.has(testName)) tests.set(testName, new Map());
    const streams = tests.get(testName)!;
    if (!streams.has(stream)) streams.set(stream, []);
    streams.get(stream)!.push(row);
  }

  return [...programs.entries()]
    .map(([productCode, classes]) => {
      const classFolders: OmrAssignmentClassFolder[] = [...classes.entries()]
        .map(([classNumber, tests]) => {
          const testFolders: OmrAssignmentTestFolder[] = [...tests.entries()]
            .map(([testName, streams]) => {
              const streamFolders: OmrAssignmentStreamFolder[] = [...streams.entries()]
                .map(([stream, papers]) => ({
                  stream,
                  label: stream === "NO_STREAM" ? "No stream" : stream,
                  papers: [...papers].sort((a, b) =>
                    String(a.name || "").localeCompare(String(b.name || "")),
                  ),
                }))
                .sort((a, b) => a.label.localeCompare(b.label));
              return {
                testName,
                streams: streamFolders,
                paperCount: streamFolders.reduce((n, s) => n + s.papers.length, 0),
              };
            })
            .sort((a, b) => testSortKey(a.testName) - testSortKey(b.testName) || a.testName.localeCompare(b.testName));
          return {
            classNumber,
            tests: testFolders,
            paperCount: testFolders.reduce((n, t) => n + t.paperCount, 0),
          };
        })
        .sort((a, b) => classSortKey(a.classNumber) - classSortKey(b.classNumber));
      return {
        productCode,
        productName: nameOf(productCode) || productCode,
        classes: classFolders,
        paperCount: classFolders.reduce((n, c) => n + c.paperCount, 0),
      };
    })
    .sort((a, b) => a.productName.localeCompare(b.productName));
}
