"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { ArithRecord, EvalsData, GsmRecord } from "./types";

const ARITH_TASKS = [
  { key: "arithmetic_1dc", label: "Single-digit, 3 ops" },
  { key: "arithmetic_2da", label: "2-digit addition" },
  { key: "arithmetic_2ds", label: "2-digit subtraction" },
  { key: "arithmetic_3da", label: "3-digit addition" },
  { key: "arithmetic_3ds", label: "3-digit subtraction" },
  { key: "arithmetic_4da", label: "4-digit addition" },
  { key: "arithmetic_4ds", label: "4-digit subtraction" },
  { key: "arithmetic_5da", label: "5-digit addition" },
  { key: "arithmetic_5ds", label: "5-digit subtraction" },
  { key: "arithmetic_2dm", label: "2-digit multiplication" },
] as const;

const ARITH_MODELS = [
  { key: "talkie-1930-13b-base", label: "Talkie 1930, base" },
  { key: "talkie-1930-13b-it", label: "Talkie 1930, instruct" },
  { key: "talkie-web-13b-base", label: "Modern-web twin, base" },
] as const;

type Tab = "gsm8k" | "arithmetic";
type Correctness = "all" | "correct" | "wrong";
type Run = "zero-shot" | "5-shot";
type Metric = "strict" | "flexible";

const PAGE_SIZE = 8;
const ROMAN: string[] = [
  "",
  "I",
  "II",
  "III",
  "IV",
  "V",
  "VI",
  "VII",
  "VIII",
  "IX",
  "X",
];

function toRoman(n: number): string {
  if (n <= 0) return "0";
  if (n < ROMAN.length) return ROMAN[n];
  // Simple roman for larger numbers — tens, units
  const map: [number, string][] = [
    [1000, "M"],
    [900, "CM"],
    [500, "D"],
    [400, "CD"],
    [100, "C"],
    [90, "XC"],
    [50, "L"],
    [40, "XL"],
    [10, "X"],
    [9, "IX"],
    [5, "V"],
    [4, "IV"],
    [1, "I"],
  ];
  let r = "";
  let v = n;
  for (const [num, sym] of map) {
    while (v >= num) {
      r += sym;
      v -= num;
    }
  }
  return r;
}

export default function Home() {
  const [data, setData] = useState<EvalsData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>("gsm8k");

  const [gsmRun, setGsmRun] = useState<Run>("5-shot");
  const [gsmCorrectness, setGsmCorrectness] = useState<Correctness>("all");
  const [gsmMetric, setGsmMetric] = useState<Metric>("flexible");
  const [gsmSearch, setGsmSearch] = useState("");
  const [gsmIdx, setGsmIdx] = useState(0);
  const [gsmJumpInput, setGsmJumpInput] = useState("");

  const [arithTask, setArithTask] = useState<string>("arithmetic_2dm");
  const [arithModel, setArithModel] = useState<string>("talkie-1930-13b-it");
  const [arithCorrectness, setArithCorrectness] = useState<Correctness>("all");
  const [arithSearch, setArithSearch] = useState("");
  const [arithPage, setArithPage] = useState(0);

  useEffect(() => {
    fetch("/data/evals.json")
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        return r.json();
      })
      .then(setData)
      .catch((e: unknown) =>
        setError(e instanceof Error ? e.message : String(e))
      );
  }, []);

  // Reset position when filters change.
  // React docs pattern: "adjusting state when a prop changes" — run during render,
  // not in an effect, to avoid cascading renders.
  const gsmFiltersKey = `${gsmRun}|${gsmCorrectness}|${gsmMetric}|${gsmSearch}`;
  const [gsmFiltersSnapshot, setGsmFiltersSnapshot] = useState(gsmFiltersKey);
  if (gsmFiltersSnapshot !== gsmFiltersKey) {
    setGsmFiltersSnapshot(gsmFiltersKey);
    setGsmIdx(0);
  }
  const arithFiltersKey = `${arithTask}|${arithModel}|${arithCorrectness}|${arithSearch}`;
  const [arithFiltersSnapshot, setArithFiltersSnapshot] =
    useState(arithFiltersKey);
  if (arithFiltersSnapshot !== arithFiltersKey) {
    setArithFiltersSnapshot(arithFiltersKey);
    setArithPage(0);
  }

  // ---- URL deep-linking ----
  // Parse window.location.search on first mount, then sync state -> URL on changes.
  const urlInitialized = useRef(false);
  const pendingDocIdRef = useRef<number | null>(null);
  // One-time URL → state hydration on mount. Synchronous setState in this effect is
  // intentional (read URL once at boot); not the cascading-render anti-pattern.
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (typeof window === "undefined") return;
    const p = new URLSearchParams(window.location.search);
    const t = p.get("tab");
    if (t === "arithmetic" || t === "gsm8k") setTab(t);
    const run = p.get("run");
    if (run === "zero-shot" || run === "5-shot") setGsmRun(run);
    const metric = p.get("metric");
    if (metric === "strict" || metric === "flexible") setGsmMetric(metric);
    const grade = p.get("grade");
    if (grade === "correct" || grade === "wrong" || grade === "all") {
      setGsmCorrectness(grade);
      setArithCorrectness(grade);
    }
    const q = p.get("q");
    if (q) {
      setGsmSearch(q);
      setArithSearch(q);
    }
    const task = p.get("task");
    if (task) setArithTask(task);
    const model = p.get("model");
    if (model) setArithModel(model);
    const n = p.get("n");
    if (n) {
      const docId = parseInt(n, 10) - 1;
      if (!Number.isNaN(docId) && docId >= 0) {
        // Set after data loads via the doc-id resolver below
        pendingDocIdRef.current = docId;
      }
    }
    urlInitialized.current = true;
  }, []);
  /* eslint-enable react-hooks/set-state-in-effect */

  useEffect(() => {
    if (!urlInitialized.current || typeof window === "undefined") return;
    const p = new URLSearchParams();
    if (tab !== "gsm8k") p.set("tab", tab);
    if (tab === "gsm8k") {
      if (gsmRun !== "5-shot") p.set("run", gsmRun);
      if (gsmMetric !== "flexible") p.set("metric", gsmMetric);
      if (gsmCorrectness !== "all") p.set("grade", gsmCorrectness);
      if (gsmSearch) p.set("q", gsmSearch);
    } else {
      if (arithModel !== "talkie-1930-13b-it") p.set("model", arithModel);
      if (arithTask !== "arithmetic_2dm") p.set("task", arithTask);
      if (arithCorrectness !== "all") p.set("grade", arithCorrectness);
      if (arithSearch) p.set("q", arithSearch);
    }
    const search = p.toString();
    const url = search ? `?${search}` : window.location.pathname;
    window.history.replaceState(null, "", url);
  }, [
    tab,
    gsmRun,
    gsmMetric,
    gsmCorrectness,
    gsmSearch,
    arithModel,
    arithTask,
    arithCorrectness,
    arithSearch,
  ]);

  // ---- Keyboard navigation for GSM8K single-card view ----
  useEffect(() => {
    if (tab !== "gsm8k") return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const tag = target?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "ArrowLeft") {
        setGsmIdx((i) => Math.max(0, i - 1));
        e.preventDefault();
      } else if (e.key === "ArrowRight") {
        setGsmIdx((i) => i + 1); // clamped in render
        e.preventDefault();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [tab]);

  // When embedded, post body height to the parent so the iframe can size itself.
  useEffect(() => {
    if (typeof window === "undefined" || window.parent === window) return;
    const post = () => {
      const height = Math.max(
        document.documentElement.scrollHeight,
        document.body.scrollHeight
      );
      window.parent.postMessage(
        { source: "talkie-evals-browser", height },
        "*"
      );
    };
    post();
    const ro = new ResizeObserver(post);
    ro.observe(document.body);
    return () => ro.disconnect();
  }, [data, tab, gsmIdx, arithPage, gsmFiltersKey, arithFiltersKey]);

  const gsmFiltered = useMemo<GsmRecord[]>(() => {
    if (!data) return [];
    const base = data.gsm8k[gsmRun];
    const search = gsmSearch.trim().toLowerCase();
    return base.filter((r) => {
      const correct =
        gsmMetric === "strict" ? r.strict_correct : r.flex_correct;
      if (gsmCorrectness === "correct" && !correct) return false;
      if (gsmCorrectness === "wrong" && correct) return false;
      if (search && !r.question.toLowerCase().includes(search)) return false;
      return true;
    });
  }, [data, gsmRun, gsmCorrectness, gsmMetric, gsmSearch]);

  const arithFiltered = useMemo<ArithRecord[]>(() => {
    if (!data) return [];
    const search = arithSearch.trim().toLowerCase();
    return data.arithmetic.filter((r) => {
      if (r.model !== arithModel) return false;
      if (arithTask !== "all" && r.task !== arithTask) return false;
      if (arithCorrectness === "correct" && !r.correct) return false;
      if (arithCorrectness === "wrong" && r.correct) return false;
      if (search && !r.context.toLowerCase().includes(search)) return false;
      return true;
    });
  }, [data, arithTask, arithModel, arithCorrectness, arithSearch]);

  return (
    <div className="mx-auto max-w-3xl px-5 pt-10 pb-16 sm:pt-14">
      <Masthead loaded={!!data} />

      {error && (
        <div className="mt-10 border border-[var(--color-red-ink)] bg-[var(--color-paper-3)] p-4 font-[family-name:var(--font-body)] text-[var(--color-red-ink)]">
          <p className="smallcaps text-xs">Errata</p>
          <p className="mt-1 text-sm">Failed to load examination booklet — {error}</p>
        </div>
      )}

      {!data && !error && (
        <div className="mt-10 text-center">
          <p className="smallcaps text-xs text-[var(--color-ink-3)]">
            collating papers
          </p>
          <div className="mt-3 flex justify-center">
            <div className="h-px w-24 origin-left animate-pulse bg-[var(--color-rule)]" />
          </div>
        </div>
      )}

      {data && (
        <>
          <div className="mt-9 flex items-center justify-center gap-8 sm:gap-12">
            <SectionTab
              label="Word problems"
              sub="GSM8K"
              active={tab === "gsm8k"}
              onClick={() => setTab("gsm8k")}
            />
            <span className="text-[var(--color-rule)]" aria-hidden>
              ❦
            </span>
            <SectionTab
              label="Arithmetic"
              sub="EleutherAI/OpenAI"
              active={tab === "arithmetic"}
              onClick={() => setTab("arithmetic")}
            />
          </div>

          <div className="rule-fancy mt-6 mb-8 anim-rule" aria-hidden>
            <span className="text-[10px] tracking-[0.4em] uppercase">
              {tab === "gsm8k" ? "Examination I" : "Examination II"}
            </span>
          </div>

          {tab === "gsm8k" ? (
            <GsmView
              rows={gsmFiltered}
              run={gsmRun}
              setRun={setGsmRun}
              correctness={gsmCorrectness}
              setCorrectness={setGsmCorrectness}
              metric={gsmMetric}
              setMetric={setGsmMetric}
              search={gsmSearch}
              setSearch={setGsmSearch}
              idx={gsmIdx}
              setIdx={setGsmIdx}
              jumpInput={gsmJumpInput}
              setJumpInput={setGsmJumpInput}
              pendingDocIdRef={pendingDocIdRef}
            />
          ) : (
            <ArithView
              rows={arithFiltered}
              task={arithTask}
              setTask={setArithTask}
              model={arithModel}
              setModel={setArithModel}
              correctness={arithCorrectness}
              setCorrectness={setArithCorrectness}
              search={arithSearch}
              setSearch={setArithSearch}
              page={arithPage}
              setPage={setArithPage}
            />
          )}

          <Footer />
        </>
      )}
    </div>
  );
}

function Masthead({ loaded }: { loaded: boolean }) {
  return (
    <header className="text-center">
      <p
        className="smallcaps text-[10px] text-[var(--color-ink-3)] anim-ink"
        style={{ animationDelay: "0ms" }}
      >
        Examination booklet · MCMXXX
      </p>
      <h1
        className="mt-3 font-[family-name:var(--font-display)] text-[2.4rem] leading-tight tracking-tight text-[var(--color-ink)] sm:text-5xl anim-ink"
        style={{ animationDelay: "60ms" }}
      >
        Talkie<span className="text-[var(--color-rule)]">·</span>1930
        <span className="block font-[family-name:var(--font-display)] italic text-[var(--color-ink-2)] text-[1.4rem] sm:text-2xl mt-1">
          a record of arithmetical examinations
        </span>
      </h1>
      <p
        className="mt-4 mx-auto max-w-md font-[family-name:var(--font-body)] text-[15px] italic leading-snug text-[var(--color-ink-2)] anim-ink"
        style={{ animationDelay: "120ms" }}
      >
        Wherein the candidate, schooled solely in writings published before the
        thirty&#8209;first day of December, MCMXXX, sits two examinations of
        modern devising — and the responses are recorded for inspection.
      </p>
      <div
        className="rule-fancy mt-6 anim-rule"
        style={{ animationDelay: "260ms" }}
        aria-hidden
      >
        <span className="text-[var(--color-amber)]">✦</span>
      </div>
      {loaded && (
        <p
          className="mt-3 smallcaps text-[10px] text-[var(--color-ink-3)] anim-ink"
          style={{ animationDelay: "360ms" }}
        >
          See the{" "}
          <a
            className="border-b border-[var(--color-rule)] pb-[1px] hover:text-[var(--color-red-ink)] hover:border-[var(--color-red-ink)] focus-visible:text-[var(--color-red-ink)] focus-visible:border-[var(--color-red-ink)] focus-visible:outline-none transition-colors"
          target="_blank"
          rel="noopener noreferrer"
            href="https://maxghenis.com/blog/talkie-1930-math-evals/"
          >
            write&#8209;up
          </a>{" "}
          ·{" "}
          <a
            className="border-b border-[var(--color-rule)] pb-[1px] hover:text-[var(--color-red-ink)] hover:border-[var(--color-red-ink)] focus-visible:text-[var(--color-red-ink)] focus-visible:border-[var(--color-red-ink)] focus-visible:outline-none transition-colors"
          target="_blank"
          rel="noopener noreferrer"
            href="https://github.com/MaxGhenis/talkie-evals"
          >
            evaluator repository
          </a>
        </p>
      )}
    </header>
  );
}

function SectionTab({
  label,
  sub,
  active,
  onClick,
}: {
  label: string;
  sub: string;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className="group relative text-center transition-colors rounded-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--color-red-ink)]"
    >
      <span
        className={`block font-[family-name:var(--font-display)] text-lg sm:text-xl ${
          active
            ? "text-[var(--color-ink)]"
            : "text-[var(--color-ink-3)] group-hover:text-[var(--color-ink-2)]"
        }`}
      >
        {label}
      </span>
      <span
        className={`smallcaps mt-0.5 block text-[9px] ${
          active ? "text-[var(--color-red-ink)]" : "text-[var(--color-ink-3)]"
        }`}
      >
        {sub}
      </span>
      <span
        className={`absolute -bottom-1.5 left-1/2 h-px -translate-x-1/2 transition-all duration-300 ${
          active
            ? "w-12 bg-[var(--color-red-ink)]"
            : "w-0 bg-transparent group-hover:w-8 group-hover:bg-[var(--color-rule)]"
        }`}
        aria-hidden
      />
    </button>
  );
}

/* ---------- GSM8K ---------- */

function GsmView({
  rows,
  run,
  setRun,
  correctness,
  setCorrectness,
  metric,
  setMetric,
  search,
  setSearch,
  idx,
  setIdx,
  jumpInput,
  setJumpInput,
  pendingDocIdRef,
}: {
  rows: GsmRecord[];
  run: Run;
  setRun: (v: Run) => void;
  correctness: Correctness;
  setCorrectness: (v: Correctness) => void;
  metric: Metric;
  setMetric: (v: Metric) => void;
  search: string;
  setSearch: (v: string) => void;
  idx: number;
  setIdx: React.Dispatch<React.SetStateAction<number>>;
  jumpInput: string;
  setJumpInput: (v: string) => void;
  pendingDocIdRef: React.RefObject<number | null>;
}) {
  const correctCount = rows.filter((r) =>
    metric === "strict" ? r.strict_correct : r.flex_correct
  ).length;
  const total = rows.length;
  const clampedIdx = total === 0 ? 0 : Math.min(Math.max(0, idx), total - 1);

  // Adjust state when filters or row count change. React's "adjusting state on
  // prop change" pattern: setState during render of the same component is safe
  // and doesn't cascade.
  const [idxSnapshot, setIdxSnapshot] = useState(idx);
  if (idx !== clampedIdx && idxSnapshot === idx) {
    setIdxSnapshot(clampedIdx);
    setIdx(clampedIdx);
  }

  // Honor a pending doc-id from the URL once data is available. Done in an effect
  // so we can mutate the ref safely.
  useEffect(() => {
    if (pendingDocIdRef.current == null || total === 0) return;
    const docId = pendingDocIdRef.current;
    const target = rows.findIndex((r) => r.doc_id === docId);
    pendingDocIdRef.current = null;
    if (target >= 0) setIdx(target);
    // If not in current filtered set, leave idx alone — user can clear filters.
  }, [total, rows, setIdx, pendingDocIdRef]);

  const current = total > 0 ? rows[clampedIdx] : null;

  const goPrev = useCallback(
    () => setIdx((i) => Math.max(0, i - 1)),
    [setIdx]
  );
  const goNext = useCallback(
    () => setIdx((i) => Math.min(total - 1, i + 1)),
    [setIdx, total]
  );
  const goRandom = useCallback(() => {
    if (total <= 1) return;
    let next = Math.floor(Math.random() * total);
    if (next === clampedIdx) next = (next + 1) % total;
    setIdx(next);
  }, [total, clampedIdx, setIdx]);
  const goJump = useCallback(() => {
    const n = parseInt(jumpInput, 10);
    if (Number.isNaN(n)) return;
    const docId = n - 1;
    const target = rows.findIndex((r) => r.doc_id === docId);
    if (target >= 0) setIdx(target);
  }, [jumpInput, rows, setIdx]);

  return (
    <section>
      <Toolbar>
        <Field label="Run">
          <select
            className="ledger w-full bg-transparent border-b border-[var(--color-rule)] py-1 text-sm text-[var(--color-ink)] focus:border-[var(--color-red-ink)] outline-none"
            value={run}
            onChange={(e) => setRun(e.target.value as Run)}
          >
            <option value="5-shot">5-shot</option>
            <option value="zero-shot">Zero-shot</option>
          </select>
        </Field>
        <Field label="Metric">
          <select
            className="ledger w-full bg-transparent border-b border-[var(--color-rule)] py-1 text-sm text-[var(--color-ink)] focus:border-[var(--color-red-ink)] outline-none"
            value={metric}
            onChange={(e) => setMetric(e.target.value as Metric)}
          >
            <option value="flexible">Flexible extract</option>
            <option value="strict">Strict match</option>
          </select>
        </Field>
        <Field label="Grade">
          <select
            className="ledger w-full bg-transparent border-b border-[var(--color-rule)] py-1 text-sm text-[var(--color-ink)] focus:border-[var(--color-red-ink)] outline-none"
            value={correctness}
            onChange={(e) => setCorrectness(e.target.value as Correctness)}
          >
            <option value="all">All</option>
            <option value="correct">Correct only</option>
            <option value="wrong">Wrong only</option>
          </select>
        </Field>
        <Field label="Search" wide>
          <input
            className="ledger w-full bg-transparent border-b border-[var(--color-rule)] py-1 text-sm text-[var(--color-ink)] focus:border-[var(--color-red-ink)] outline-none"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="e.g., bakery, miles, $20…"
          />
        </Field>
      </Toolbar>

      <Tally
        total={rows.length}
        correct={correctCount}
        unit={rows.length === 1 ? "question" : "questions"}
      />

      <div className="mt-4">
        {current ? (
          <GsmCard
            key={`${current.run}-${current.doc_id}-${clampedIdx}`}
            row={current}
            metric={metric}
          />
        ) : (
          <Empty />
        )}
      </div>

      {total > 0 && (
        <SinglePager
          position={clampedIdx + 1}
          total={total}
          onPrev={goPrev}
          onNext={goNext}
          onRandom={goRandom}
          onJump={goJump}
          jumpInput={jumpInput}
          setJumpInput={setJumpInput}
          docId={current ? current.doc_id + 1 : 0}
        />
      )}
    </section>
  );
}

function GsmCard({ row, metric }: { row: GsmRecord; metric: Metric }) {
  const pred = metric === "strict" ? row.strict_pred : row.flex_pred;
  const correct =
    (metric === "strict" ? row.strict_correct : row.flex_correct) ?? false;
  return (
    <article className="relative overflow-hidden border border-[var(--color-rule)] bg-[var(--color-paper-3)] p-6 sm:p-8 anim-ink">
      <GradeStamp correct={correct} />
      <div className="mb-4 flex items-baseline gap-3">
        <span className="font-[family-name:var(--font-display)] italic text-[var(--color-ink-3)] text-base">
          № {row.doc_id + 1}
        </span>
        <span className="smallcaps text-[10px] text-[var(--color-ink-3)]">
          {row.run}
        </span>
      </div>
      <p className="font-[family-name:var(--font-body)] text-[18px] leading-relaxed text-[var(--color-ink)]">
        <span className="float-left mr-2 mt-[2px] font-[family-name:var(--font-display)] text-4xl leading-none text-[var(--color-amber)]">
          “
        </span>
        {row.question}
      </p>
      <div className="my-5 flex items-center gap-2">
        <span className="h-px flex-1 bg-[var(--color-rule-faint)]" aria-hidden />
        <span className="smallcaps text-[9px] text-[var(--color-ink-3)]">
          candidate&apos;s response
        </span>
        <span className="h-px flex-1 bg-[var(--color-rule-faint)]" aria-hidden />
      </div>
      <pre className="whitespace-pre-wrap break-words font-[family-name:var(--font-mono)] text-[13px] leading-6 text-[var(--color-ink-2)]">
        {row.response.trim() || "(no response)"}
      </pre>
      <div className="mt-5 grid grid-cols-2 gap-3 border-t border-[var(--color-rule-faint)] pt-3 text-[12px]">
        <Verdict label="extracted" value={pred ?? "—"} red={!correct} />
        <Verdict label="gold" value={row.gold ?? "—"} />
      </div>
    </article>
  );
}

function SinglePager({
  position,
  total,
  onPrev,
  onNext,
  onRandom,
  onJump,
  jumpInput,
  setJumpInput,
  docId,
}: {
  position: number;
  total: number;
  onPrev: () => void;
  onNext: () => void;
  onRandom: () => void;
  onJump: () => void;
  jumpInput: string;
  setJumpInput: (v: string) => void;
  docId: number;
}) {
  return (
    <nav
      className="mt-6 border-t border-[var(--color-rule-soft)] pt-4"
      aria-label="Question navigation"
    >
      <div className="flex items-center justify-between gap-4">
        <button
          onClick={onPrev}
          disabled={position <= 1}
          className="smallcaps text-[10px] text-[var(--color-ink-2)] disabled:cursor-not-allowed disabled:opacity-30 hover:text-[var(--color-red-ink)] focus-visible:text-[var(--color-red-ink)] focus-visible:outline focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-red-ink)] focus-visible:rounded-sm transition-colors"
        >
          ← previous
        </button>
        <span className="font-[family-name:var(--font-display)] italic text-[var(--color-ink-3)] text-sm">
          № <span className="not-italic">{toRoman(position)}</span>{" "}
          <span className="text-[var(--color-rule)]">of</span>{" "}
          <span className="not-italic">{toRoman(total)}</span>
        </span>
        <button
          onClick={onNext}
          disabled={position >= total}
          className="smallcaps text-[10px] text-[var(--color-ink-2)] disabled:cursor-not-allowed disabled:opacity-30 hover:text-[var(--color-red-ink)] focus-visible:text-[var(--color-red-ink)] focus-visible:outline focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-red-ink)] focus-visible:rounded-sm transition-colors"
        >
          next →
        </button>
      </div>
      <div className="mt-3 flex flex-wrap items-end justify-between gap-3">
        <button
          onClick={onRandom}
          disabled={total <= 1}
          className="smallcaps text-[10px] text-[var(--color-ink-2)] hover:text-[var(--color-red-ink)] disabled:opacity-30 disabled:cursor-not-allowed focus-visible:text-[var(--color-red-ink)] focus-visible:outline focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-red-ink)] focus-visible:rounded-sm transition-colors border-b border-dotted border-[var(--color-rule)] pb-[2px]"
        >
          ✦ draw at random
        </button>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onJump();
          }}
          className="flex items-center gap-2"
        >
          <label
            htmlFor="gsm-jump"
            className="smallcaps text-[10px] text-[var(--color-ink-3)]"
          >
            Jump to №
          </label>
          <input
            id="gsm-jump"
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            value={jumpInput}
            onChange={(e) => setJumpInput(e.target.value)}
            placeholder={String(docId)}
            className="ledger w-20 bg-transparent border-b border-[var(--color-rule)] py-0.5 text-sm text-[var(--color-ink)] tnum text-right focus:border-[var(--color-red-ink)] outline-none"
            aria-label="Jump to question number"
          />
          <button
            type="submit"
            className="smallcaps text-[10px] text-[var(--color-ink-2)] hover:text-[var(--color-red-ink)] focus-visible:text-[var(--color-red-ink)] focus-visible:outline focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-red-ink)] focus-visible:rounded-sm transition-colors"
          >
            go →
          </button>
        </form>
      </div>
      <p className="mt-3 smallcaps text-[9px] text-[var(--color-ink-3)] text-center">
        Use ← → arrow keys to step through
      </p>
    </nav>
  );
}

/* ---------- Arithmetic ---------- */

function ArithView({
  rows,
  task,
  setTask,
  model,
  setModel,
  correctness,
  setCorrectness,
  search,
  setSearch,
  page,
  setPage,
}: {
  rows: ArithRecord[];
  task: string;
  setTask: (v: string) => void;
  model: string;
  setModel: (v: string) => void;
  correctness: Correctness;
  setCorrectness: (v: Correctness) => void;
  search: string;
  setSearch: (v: string) => void;
  page: number;
  setPage: (v: number) => void;
}) {
  const correctCount = rows.filter((r) => r.correct).length;
  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const visible = rows.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE);

  return (
    <section>
      <Toolbar>
        <Field label="Candidate">
          <select
            className="ledger w-full bg-transparent border-b border-[var(--color-rule)] py-1 text-sm text-[var(--color-ink)] focus:border-[var(--color-red-ink)] outline-none"
            value={model}
            onChange={(e) => setModel(e.target.value)}
          >
            {ARITH_MODELS.map((m) => (
              <option key={m.key} value={m.key}>
                {m.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Subject">
          <select
            className="ledger w-full bg-transparent border-b border-[var(--color-rule)] py-1 text-sm text-[var(--color-ink)] focus:border-[var(--color-red-ink)] outline-none"
            value={task}
            onChange={(e) => setTask(e.target.value)}
          >
            <option value="all">All subjects</option>
            {ARITH_TASKS.map((t) => (
              <option key={t.key} value={t.key}>
                {t.label}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Grade">
          <select
            className="ledger w-full bg-transparent border-b border-[var(--color-rule)] py-1 text-sm text-[var(--color-ink)] focus:border-[var(--color-red-ink)] outline-none"
            value={correctness}
            onChange={(e) => setCorrectness(e.target.value as Correctness)}
          >
            <option value="all">All</option>
            <option value="correct">Correct only</option>
            <option value="wrong">Wrong only</option>
          </select>
        </Field>
        <Field label="Search" wide>
          <input
            className="ledger w-full bg-transparent border-b border-[var(--color-rule)] py-1 text-sm text-[var(--color-ink)] focus:border-[var(--color-red-ink)] outline-none"
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="e.g., 98, plus, times…"
          />
        </Field>
      </Toolbar>

      <Tally
        total={rows.length}
        correct={correctCount}
        unit={rows.length === 1 ? "row" : "rows"}
      />

      <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
        {visible.map((r, i) => (
          <ArithCard
            key={`${r.model}-${r.task}-${r.index}`}
            row={r}
            index={i}
          />
        ))}
        {visible.length === 0 && (
          <div className="sm:col-span-2">
            <Empty />
          </div>
        )}
      </div>

      <Pagination page={page} pageCount={pageCount} setPage={setPage} />
    </section>
  );
}

function ArithCard({ row, index }: { row: ArithRecord; index: number }) {
  const question = row.context
    .replace(/^Question:\s*/, "")
    .replace(/\nAnswer:\s*$/, "")
    .replace(/^What is\s*/, "")
    .replace(/\?$/, "");
  return (
    <article
      className="relative overflow-hidden border border-[var(--color-rule)] bg-[var(--color-paper-3)] px-4 py-3 anim-ink"
      style={{ animationDelay: `${index * 20}ms` }}
    >
      <GradeStamp correct={row.correct} small />
      <div className="mb-1 flex items-baseline justify-between">
        <span className="smallcaps text-[9px] text-[var(--color-ink-3)]">
          {row.task_desc}
        </span>
        <span className="font-[family-name:var(--font-display)] italic text-[10px] text-[var(--color-ink-3)]">
          № {row.index + 1}
        </span>
      </div>
      <p className="font-[family-name:var(--font-display)] text-[1.45rem] leading-tight text-[var(--color-ink)] tnum">
        {question}
      </p>
      <div className="mt-3 flex items-baseline gap-2 font-[family-name:var(--font-mono)] text-[12.5px]">
        <span className="smallcaps text-[9px] text-[var(--color-ink-3)]">
          said
        </span>
        <span
          className={`tnum font-bold ${
            row.correct
              ? "text-[var(--color-green-ink)]"
              : "text-[var(--color-red-ink)]"
          }`}
        >
          {row.top.trim() || "(empty)"}
        </span>
        <span className="text-[var(--color-rule)]">·</span>
        <span className="smallcaps text-[9px] text-[var(--color-ink-3)]">
          gold
        </span>
        <span className="tnum text-[var(--color-ink-2)]">
          {row.gold.trim()}
        </span>
      </div>
    </article>
  );
}

/* ---------- Shared chrome ---------- */

function Toolbar({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid grid-cols-1 gap-x-5 gap-y-3 sm:grid-cols-4 anim-ink">
      {children}
    </div>
  );
}

function Field({
  label,
  children,
  wide,
}: {
  label: string;
  children: React.ReactNode;
  wide?: boolean;
}) {
  return (
    <label className={`flex flex-col gap-1 ${wide ? "sm:col-span-1" : ""}`}>
      <span className="smallcaps text-[10px] text-[var(--color-ink-3)]">
        {label}
      </span>
      {children}
    </label>
  );
}

function Tally({
  total,
  correct,
  unit,
}: {
  total: number;
  correct: number;
  unit: string;
}) {
  const pct = total ? (correct / total) * 100 : 0;
  return (
    <div className="mt-6 flex items-baseline justify-between border-t border-[var(--color-rule-soft)] pt-3 anim-ink">
      <p className="font-[family-name:var(--font-body)] text-sm italic text-[var(--color-ink-2)]">
        Showing <span className="tnum not-italic">{total.toLocaleString()}</span>{" "}
        {unit}
      </p>
      <p className="smallcaps text-[10px] text-[var(--color-ink-3)] tnum">
        <span className="text-[var(--color-green-ink)]">
          {correct.toLocaleString()}
        </span>{" "}
        correct ·{" "}
        <span className="font-[family-name:var(--font-mono)] not-italic text-[11px]">
          {pct.toFixed(1)}%
        </span>
      </p>
    </div>
  );
}

function Verdict({
  label,
  value,
  red = false,
}: {
  label: string;
  value: string;
  red?: boolean;
}) {
  return (
    <div className="flex items-baseline gap-2">
      <span className="smallcaps text-[9px] text-[var(--color-ink-3)]">
        {label}
      </span>
      <span
        className={`font-[family-name:var(--font-mono)] text-[12px] tnum ${
          red ? "text-[var(--color-red-ink)]" : "text-[var(--color-ink)]"
        }`}
      >
        {value}
      </span>
    </div>
  );
}

function GradeStamp({
  correct,
  small,
}: {
  correct: boolean;
  small?: boolean;
}) {
  const size = small ? 36 : 48;
  return (
    <span
      aria-hidden
      className="pointer-events-none absolute right-3 top-3 select-none opacity-90"
      style={{ width: size, height: size }}
    >
      {correct ? (
        <svg viewBox="0 0 64 64" width={size} height={size}>
          <g
            stroke="var(--color-green-ink)"
            strokeWidth="3.5"
            strokeLinecap="round"
            strokeLinejoin="round"
            fill="none"
          >
            <path d="M14 36 L26 48 L52 18" opacity="0.92" />
          </g>
        </svg>
      ) : (
        <svg viewBox="0 0 64 64" width={size} height={size}>
          <g
            stroke="var(--color-red-ink)"
            strokeWidth="3.5"
            strokeLinecap="round"
          >
            <line x1="16" y1="16" x2="48" y2="48" opacity="0.92" />
            <line x1="48" y1="16" x2="16" y2="48" opacity="0.92" />
          </g>
        </svg>
      )}
    </span>
  );
}

function Empty() {
  return (
    <div className="border border-dashed border-[var(--color-rule)] bg-[var(--color-paper-2)] py-10 text-center">
      <p className="font-[family-name:var(--font-display)] italic text-[var(--color-ink-3)]">
        No entries match the present examination filters.
      </p>
    </div>
  );
}

function Pagination({
  page,
  pageCount,
  setPage,
}: {
  page: number;
  pageCount: number;
  setPage: (v: number) => void;
}) {
  if (pageCount <= 1) return null;
  return (
    <nav
      className="mt-8 flex items-center justify-between gap-4 border-t border-[var(--color-rule-soft)] pt-4"
      aria-label="Pagination"
    >
      <button
        onClick={() => setPage(Math.max(0, page - 1))}
        disabled={page === 0}
        className="smallcaps text-[10px] text-[var(--color-ink-2)] disabled:cursor-not-allowed disabled:opacity-30 hover:text-[var(--color-red-ink)] focus-visible:text-[var(--color-red-ink)] focus-visible:outline focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-red-ink)] focus-visible:rounded-sm transition-colors"
      >
        ← previous
      </button>
      <span className="font-[family-name:var(--font-display)] italic text-[var(--color-ink-3)] text-sm">
        Page <span className="not-italic">{toRoman(page + 1)}</span>{" "}
        <span className="text-[var(--color-rule)]">of</span>{" "}
        <span className="not-italic">{toRoman(pageCount)}</span>
      </span>
      <button
        onClick={() => setPage(Math.min(pageCount - 1, page + 1))}
        disabled={page >= pageCount - 1}
        className="smallcaps text-[10px] text-[var(--color-ink-2)] disabled:cursor-not-allowed disabled:opacity-30 hover:text-[var(--color-red-ink)] focus-visible:text-[var(--color-red-ink)] focus-visible:outline focus-visible:outline-1 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-red-ink)] focus-visible:rounded-sm transition-colors"
      >
        next →
      </button>
    </nav>
  );
}

function Footer() {
  return (
    <footer className="mt-16 text-center">
      <div className="rule-fancy" aria-hidden>
        <span className="text-[var(--color-amber)]">✦</span>
      </div>
      <p className="mt-4 smallcaps text-[10px] text-[var(--color-ink-3)]">
        Set in Old Standard, EB Garamond &amp; Courier Prime · Bound for the web by{" "}
        <a
          href="https://maxghenis.com"
          className="border-b border-[var(--color-rule)] pb-[1px] hover:text-[var(--color-red-ink)] hover:border-[var(--color-red-ink)] focus-visible:text-[var(--color-red-ink)] focus-visible:border-[var(--color-red-ink)] focus-visible:outline-none transition-colors"
          target="_blank"
          rel="noopener noreferrer"
        >
          Max Ghenis
        </a>
      </p>
    </footer>
  );
}
