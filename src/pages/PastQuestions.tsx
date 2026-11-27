import React, { useState, useEffect, useMemo } from "react";
import { Link, useParams, useNavigate } from "react-router-dom";
import {
  PUBLIC_QUESTIONS,
  PUBLIC_SUBJECT_META,
  type PublicQuestion,
} from "../data/publicQuestions";

export const PastQuestions: React.FC = () => {
  const { subject } = useParams<{ subject?: string }>();
  const navigate = useNavigate();

  const [searchQuery, setSearchQuery] = useState("");
  const [selectedAnswers, setSelectedAnswers] = useState<Record<string, number>>({});
  const [showExplanations, setShowExplanations] = useState<boolean>(true);

  const activeSubjectMeta = useMemo(
    () => PUBLIC_SUBJECT_META.find((s) => s.slug === subject) || null,
    [subject]
  );

  useEffect(() => {
    window.scrollTo(0, 0);
    if (activeSubjectMeta) {
      document.title = `${activeSubjectMeta.name} JAMB Past Questions & Worked Solutions | JAMBStar`;
      const metaDesc = document.querySelector('meta[name="description"]');
      if (metaDesc) {
        metaDesc.setAttribute(
          "content",
          `Study ${activeSubjectMeta.name} UTME past questions with step-by-step worked explanations. Covers ${activeSubjectMeta.highYieldTopics.slice(0, 4).join(", ")}.`
        );
      }
    } else {
      document.title = "JAMB UTME Past Questions & Worked Solutions Bank | JAMBStar";
      const metaDesc = document.querySelector('meta[name="description"]');
      if (metaDesc) {
        metaDesc.setAttribute(
          "content",
          "Explore 64+ exam-standard JAMB UTME past questions and step-by-step worked explanations across English, Mathematics, Physics, Chemistry, Biology, Economics, Government, and Literature."
        );
      }
    }
  }, [activeSubjectMeta]);

  const filteredQuestions = useMemo(() => {
    return PUBLIC_QUESTIONS.filter((q: PublicQuestion) => {
      const matchesSubject = !activeSubjectMeta || q.subjectSlug === activeSubjectMeta.slug;
      const term = searchQuery.trim().toLowerCase();
      if (!term) return matchesSubject;

      const matchesSearch =
        q.question.toLowerCase().includes(term) ||
        q.topic.toLowerCase().includes(term) ||
        q.subject.toLowerCase().includes(term) ||
        q.explanation.toLowerCase().includes(term);

      return matchesSubject && matchesSearch;
    });
  }, [activeSubjectMeta, searchQuery]);

  const handleSelectOption = (questionId: string, optionIdx: number) => {
    setSelectedAnswers((prev) => ({ ...prev, [questionId]: optionIdx }));
  };

  const optionLetters = ["A", "B", "C", "D"];

  return (
    <div className="py-8 sm:py-12 px-4 sm:px-6 lg:px-8 max-w-7xl mx-auto space-y-8">
      {/* Breadcrumb Navigation */}
      <nav className="flex items-center gap-2 text-xs text-gray-500 flex-wrap">
        <Link to="/" className="hover:text-emerald-600 transition-colors">
          Home
        </Link>
        <span>/</span>
        <Link to="/past-questions" className="hover:text-emerald-600 transition-colors">
          Past Questions
        </Link>
        {activeSubjectMeta && (
          <>
            <span>/</span>
            <span className="text-gray-900 font-semibold">{activeSubjectMeta.name}</span>
          </>
        )}
      </nav>

      {/* Hero Header */}
      <header className="text-center max-w-3xl mx-auto space-y-4">
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
          <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
          Free Public Study Bank • {PUBLIC_QUESTIONS.length} Worked UTME Solutions
        </span>
        <h1 className="text-3xl sm:text-5xl font-extrabold text-gray-900 tracking-tight leading-tight">
          {activeSubjectMeta
            ? `${activeSubjectMeta.name} UTME Past Questions & Solutions`
            : "JAMB UTME Past Questions & Worked Solutions"}
        </h1>
        <p className="text-base sm:text-lg text-gray-600 leading-relaxed">
          Review authentic, syllabus-aligned UTME multiple-choice questions with verified answers and
          step-by-step pedagogical explanations across 8 core JAMB subjects.
        </p>
      </header>

      {/* Subject Filter Tabs & Search Toolbar */}
      <section className="bg-white p-4 sm:p-6 rounded-2xl border border-gray-200 shadow-2xs space-y-4">
        <div className="flex flex-col md:flex-row gap-4 items-center justify-between">
          <div className="relative w-full md:max-w-md">
            <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none text-gray-400">
              <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
            </span>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search questions, topics, formulas, or keywords..."
              className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-gray-300 focus:outline-none focus:ring-2 focus:ring-emerald-500 text-base sm:text-sm placeholder-gray-400"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute inset-y-0 right-0 pr-3 flex items-center text-gray-400 hover:text-gray-600 cursor-pointer"
                aria-label="Clear search"
              >
                ✕
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={() => setShowExplanations((prev) => !prev)}
            className={`w-full md:w-auto px-4 py-2.5 rounded-xl text-xs font-bold border transition-colors cursor-pointer ${
              showExplanations
                ? "bg-emerald-50 text-emerald-800 border-emerald-200 hover:bg-emerald-100"
                : "bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100"
            }`}
          >
            {showExplanations ? "✓ Study Mode: Explanations Visible" : "Self-Test Mode: Explanations Hidden"}
          </button>
        </div>

        {/* Horizontal Scrollable Subject Pills */}
        <div className="flex flex-nowrap items-center gap-2 overflow-x-auto no-scrollbar pb-1 touch-pan-x -mx-2 px-2 sm:mx-0 sm:px-0">
          <button
            type="button"
            onClick={() => navigate("/past-questions")}
            className={`shrink-0 px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer border ${
              !activeSubjectMeta
                ? "bg-emerald-600 text-white border-emerald-600 shadow-xs"
                : "bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100"
            }`}
          >
            All Subjects ({PUBLIC_QUESTIONS.length})
          </button>
          {PUBLIC_SUBJECT_META.map((meta) => {
            const isSelected = activeSubjectMeta?.slug === meta.slug;
            const count = PUBLIC_QUESTIONS.filter((q) => q.subjectSlug === meta.slug).length;
            return (
              <button
                key={meta.slug}
                type="button"
                onClick={() => navigate(`/past-questions/${meta.slug}`)}
                className={`shrink-0 px-3.5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer border ${
                  isSelected
                    ? "bg-emerald-600 text-white border-emerald-600 shadow-xs"
                    : "bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100"
                }`}
              >
                {meta.name} ({count})
              </button>
            );
          })}
        </div>
      </section>

      {/* Subject Overview Notes */}
      {activeSubjectMeta ? (
        <section className="bg-emerald-50/60 border border-emerald-200 rounded-2xl p-6 sm:p-8 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-700">
                {activeSubjectMeta.track} Track • Official JAMB Syllabus Overview
              </span>
              <h2 className="text-xl sm:text-2xl font-extrabold text-gray-900">
                {activeSubjectMeta.name}: Exam Structure &amp; High-Yield Topics
              </h2>
            </div>
            <div className="flex items-center gap-3 text-xs font-mono">
              <span className="px-3 py-1.5 rounded-lg bg-white border border-emerald-200 text-emerald-900 font-bold">
                {activeSubjectMeta.utmeQuestions} UTME Questions
              </span>
              <span className="px-3 py-1.5 rounded-lg bg-white border border-emerald-200 text-emerald-900 font-bold">
                ~{activeSubjectMeta.recommendedMinutes} Mins Budget
              </span>
            </div>
          </div>

          <p className="text-sm text-emerald-950 leading-relaxed">{activeSubjectMeta.overview}</p>

          <div className="flex flex-wrap gap-2 pt-1">
            {activeSubjectMeta.highYieldTopics.map((topic) => (
              <span
                key={topic}
                className="px-3 py-1 rounded-lg text-xs font-semibold bg-white text-emerald-800 border border-emerald-200"
              >
                {topic}
              </span>
            ))}
          </div>
        </section>
      ) : (
        <section className="bg-white border border-gray-200 rounded-2xl p-6 space-y-3 shadow-2xs">
          <h2 className="text-lg font-bold text-gray-900">
            Subject-by-Subject UTME Question Allocation
          </h2>
          <p className="text-xs sm:text-sm text-gray-600 leading-relaxed">
            Every JAMB UTME candidate sits 180 multiple-choice questions in 120 minutes: 60 questions
            in compulsory Use of English and 40 questions in each of three chosen subjects. Select a
            subject tab above to view syllabus notes and filter worked questions.
          </p>
        </section>
      )}

      {/* Worked Questions List */}
      {filteredQuestions.length === 0 ? (
        <div className="bg-white p-12 rounded-2xl border border-gray-200 text-center space-y-3">
          <p className="text-base font-bold text-gray-900">No matching questions found</p>
          <p className="text-xs text-gray-500">Try clearing your search keyword or switching subject tabs.</p>
        </div>
      ) : (
        <div className="space-y-6">
          {filteredQuestions.map((q, index) => {
            const selected = selectedAnswers[q.id];
            const hasAnswered = selected !== undefined;
            const isCorrect = selected === q.correctOptionIndex;

            return (
              <article
                key={q.id}
                className="bg-white p-6 sm:p-7 rounded-2xl border border-gray-200 shadow-2xs space-y-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-2.5 py-0.5 rounded-md bg-emerald-50 text-emerald-700 font-bold border border-emerald-200">
                      {q.subject}
                    </span>
                    <span className="font-semibold text-gray-500">
                      Q{index + 1} • {q.topic}
                    </span>
                  </div>
                  {hasAnswered && (
                    <span
                      className={`px-2.5 py-0.5 rounded-md text-xs font-bold ${
                        isCorrect
                          ? "bg-green-100 text-green-800 border border-green-200"
                          : "bg-rose-100 text-rose-800 border border-rose-200"
                      }`}
                    >
                      {isCorrect ? "✓ Correct" : `✗ Correct Answer: ${optionLetters[q.correctOptionIndex]}`}
                    </span>
                  )}
                </div>

                <h3 className="text-base sm:text-lg font-semibold text-gray-900 leading-relaxed">
                  {q.question}
                </h3>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {q.options.map((opt, optIdx) => {
                    const isSelected = selected === optIdx;
                    const isCorrectOpt = optIdx === q.correctOptionIndex;

                    let style = "bg-gray-50 border-gray-200 text-gray-800 hover:bg-gray-100";
                    if (hasAnswered) {
                      if (isCorrectOpt) {
                        style = "bg-green-50 border-green-500 text-green-950 font-semibold ring-1 ring-green-500";
                      } else if (isSelected && !isCorrectOpt) {
                        style = "bg-rose-50 border-rose-400 text-rose-950 ring-1 ring-rose-400";
                      } else {
                        style = "bg-gray-50 border-gray-200 text-gray-400 opacity-75";
                      }
                    }

                    return (
                      <button
                        key={optIdx}
                        type="button"
                        onClick={() => handleSelectOption(q.id, optIdx)}
                        className={`text-left px-4 py-3 rounded-xl border text-xs sm:text-sm transition-all cursor-pointer flex items-start gap-2.5 ${style}`}
                      >
                        <span className="font-bold shrink-0">{optionLetters[optIdx]}.</span>
                        <span>{opt}</span>
                      </button>
                    );
                  })}
                </div>

                {(showExplanations || hasAnswered) && (
                  <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-1.5 text-xs sm:text-sm">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-bold text-emerald-800 uppercase tracking-wider text-[11px]">
                        Worked Solution • Correct Option: {optionLetters[q.correctOptionIndex]}
                      </span>
                    </div>
                    <p className="text-gray-700 whitespace-pre-line leading-relaxed">{q.explanation}</p>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Editorial Footer & CBT CTA */}
      <section className="bg-gradient-to-r from-emerald-600 to-teal-700 text-white rounded-3xl p-8 sm:p-10 text-center space-y-4">
        <h2 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
          Practice Full 180-Question Timed UTME Simulations
        </h2>
        <p className="text-emerald-100 text-sm max-w-2xl mx-auto">
          Ready to test your speed under real 120-minute CBT conditions with 8-key keyboard controls?
          Try our free 10-question diagnostic or unlock full access for a one-time ₦1,000 fee.
        </p>
        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
          <Link
            to="/quiz"
            className="w-full sm:w-auto px-6 py-3 rounded-xl bg-white text-emerald-800 font-bold text-sm hover:bg-emerald-50 transition-colors shadow-xs"
          >
            Launch Free CBT Demo
          </Link>
          <Link
            to="/utme-calculator"
            className="w-full sm:w-auto px-6 py-3 rounded-xl bg-emerald-700/60 border border-emerald-300/40 text-white font-bold text-sm hover:bg-emerald-700 transition-colors"
          >
            Calculate UTME Aggregate Score
          </Link>
        </div>
      </section>
    </div>
  );
};

export default PastQuestions;
