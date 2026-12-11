import React, { useState, useEffect, useMemo } from "react";
import { Link } from "react-router-dom";

type FormulaPreset = "unilag_50_20_30" | "standard_50_50" | "olevel_60_40";

type OLevelGrade = "A1" | "B2" | "B3" | "C4" | "C5" | "C6";

const GRADE_POINTS: Record<OLevelGrade, number> = {
  A1: 4.0,
  B2: 3.6,
  B3: 3.2,
  C4: 2.8,
  C5: 2.4,
  C6: 2.0,
};

const CORE_SLOTS = [
  "Use of English",
  "Mathematics",
  "Subject 3 (Major)",
  "Subject 4 (Major)",
  "Subject 5 (Core)",
];

const CUTOFF_BENCHMARKS = [
  { course: "Medicine & Surgery (MBBS)", federal: "78% – 86%", state: "72% – 80%", utmeTarget: "300 – 340+" },
  { course: "Law (LL.B)", federal: "72% – 80%", state: "66% – 74%", utmeTarget: "275 – 310+" },
  { course: "Nursing Science", federal: "73% – 81%", state: "67% – 75%", utmeTarget: "275 – 315+" },
  { course: "Computer Science / Software Eng.", federal: "68% – 77%", state: "60% – 70%", utmeTarget: "260 – 300+" },
  { course: "Pharmacy (Pharm.D / B.Pharm)", federal: "72% – 79%", state: "66% – 73%", utmeTarget: "270 – 305+" },
  { course: "Civil / Electrical / Mech. Engineering", federal: "66% – 75%", state: "58% – 68%", utmeTarget: "250 – 290+" },
  { course: "Accounting / Finance", federal: "65% – 74%", state: "58% – 67%", utmeTarget: "245 – 285+" },
  { course: "Mass Communication", federal: "64% – 72%", state: "56% – 65%", utmeTarget: "240 – 280+" },
];

export const UtmeCalculator: React.FC = () => {
  const [preset, setPreset] = useState<FormulaPreset>("unilag_50_20_30");
  const [utmeScore, setUtmeScore] = useState<number>(275);
  const [postUtmeScore, setPostUtmeScore] = useState<number>(72);
  const [oLevelGrades, setOLevelGrades] = useState<OLevelGrade[]>([
    "B2",
    "B3",
    "A1",
    "B2",
    "B3",
  ]);

  useEffect(() => {
    window.scrollTo(0, 0);
    document.title = "JAMB UTME Aggregate Score & Cut-Off Mark Calculator | JAMBStar";
    const metaDesc = document.querySelector('meta[name="description"]');
    if (metaDesc) {
      metaDesc.setAttribute(
        "content",
        "Calculate your Nigerian university admission aggregate score from JAMB UTME, O'Level WAEC/NECO grades, and Post-UTME. Includes departmental cut-off benchmarks and subject combination rules."
      );
    }
  }, []);

  const calculation = useMemo(() => {
    const clampedUtme = Math.max(0, Math.min(400, Number(utmeScore) || 0));
    const clampedPost = Math.max(0, Math.min(100, Number(postUtmeScore) || 0));

    // O'Level score out of 20 (each of 5 subjects max 4.0)
    const oLevelOutOf20 = oLevelGrades.reduce((sum, g) => sum + GRADE_POINTS[g], 0);
    const oLevelPercent = (oLevelOutOf20 / 20) * 100;

    let utmePart: number;
    let oLevelPart: number;
    let postPart: number;

    if (preset === "unilag_50_20_30") {
      utmePart = (clampedUtme / 400) * 50;
      oLevelPart = oLevelOutOf20; // out of 20
      postPart = (clampedPost / 100) * 30;
    } else if (preset === "standard_50_50") {
      utmePart = (clampedUtme / 400) * 50;
      oLevelPart = 0;
      postPart = (clampedPost / 100) * 50;
    } else {
      // O'Level + UTME screening only (no Post-UTME CBT)
      utmePart = (clampedUtme / 400) * 60;
      oLevelPart = (oLevelOutOf20 / 20) * 40;
      postPart = 0;
    }

    const total = Number((utmePart + oLevelPart + postPart).toFixed(2));
    return {
      utmePart: Number(utmePart.toFixed(2)),
      oLevelPart: Number(oLevelPart.toFixed(2)),
      postPart: Number(postPart.toFixed(2)),
      oLevelPercent: Number(oLevelPercent.toFixed(1)),
      total,
    };
  }, [preset, utmeScore, postUtmeScore, oLevelGrades]);

  const handleGradeChange = (index: number, grade: OLevelGrade) => {
    setOLevelGrades((prev) => prev.map((g, i) => (i === index ? grade : g)));
  };

  const competitivenessTier =
    calculation.total >= 78
      ? { label: "Highly Competitive (Medicine, Law, Nursing Tier)", color: "bg-emerald-100 text-emerald-900 border-emerald-300" }
      : calculation.total >= 68
      ? { label: "Strong Competitive (Engineering, CS, Pharmacy, Accounting)", color: "bg-blue-100 text-blue-900 border-blue-300" }
      : calculation.total >= 58
      ? { label: "Good Merit / Catchment Prospect (Most Sciences & Arts)", color: "bg-amber-100 text-amber-900 border-amber-300" }
      : { label: "Developing Score - Target Higher UTME / Post-UTME", color: "bg-rose-100 text-rose-900 border-rose-300" };

  return (
    <div className="py-8 sm:py-12 px-4 sm:px-6 lg:px-8 max-w-5xl mx-auto space-y-10">
      {/* Breadcrumb Navigation */}
      <nav className="flex items-center gap-2 text-xs text-gray-500">
        <Link to="/" className="hover:text-emerald-600 transition-colors">
          Home
        </Link>
        <span>/</span>
        <span className="text-gray-900 font-semibold">UTME Aggregate Calculator</span>
      </nav>

      {/* Hero Header */}
      <header className="text-center max-w-3xl mx-auto space-y-4">
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
          2026/2027 Nigerian University Admission Tool
        </span>
        <h1 className="text-3xl sm:text-5xl font-extrabold text-gray-900 tracking-tight leading-tight">
          JAMB UTME Aggregate Score &amp; Cut-Off Mark Calculator
        </h1>
        <p className="text-base sm:text-lg text-gray-600 leading-relaxed">
          Estimate your composite admission score by combining your JAMB UTME result, O&apos;Level
          (WAEC/NECO) grades, and Post-UTME screening score, and compare against departmental cut-offs.
        </p>
      </header>

      {/* Interactive Calculator Card */}
      <section className="bg-white rounded-3xl border border-gray-200 shadow-sm p-6 sm:p-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-gray-100 pb-4">
          <div>
            <h2 className="text-lg sm:text-xl font-bold text-gray-900">
              Interactive Aggregate Simulator
            </h2>
            <p className="text-xs text-gray-500">
              Choose your university&apos;s weighting formula and adjust your scores below.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {[
              { id: "unilag_50_20_30" as const, label: "50% UTME + 20% O'Level + 30% Post-UTME" },
              { id: "standard_50_50" as const, label: "50% UTME + 50% Post-UTME" },
              { id: "olevel_60_40" as const, label: "60% UTME + 40% O'Level (No Post-UTME)" },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setPreset(item.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                  preset === item.id
                    ? "bg-emerald-600 text-white border-emerald-600 shadow-xs"
                    : "bg-gray-50 text-gray-700 border-gray-200 hover:bg-gray-100"
                }`}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Inputs Column */}
          <div className="lg:col-span-7 space-y-5">
            <div>
              <div className="flex items-center justify-between text-xs font-bold text-gray-700 mb-1.5">
                <label htmlFor="utme-score-input">JAMB UTME Score (0 – 400)</label>
                <span className="font-mono text-emerald-700 text-sm">{utmeScore} / 400</span>
              </div>
              <input
                id="utme-score-input"
                type="range"
                min={0}
                max={400}
                value={utmeScore}
                onChange={(e) => setUtmeScore(Number(e.target.value))}
                className="w-full accent-emerald-600 cursor-pointer"
              />
              <input
                type="number"
                min={0}
                max={400}
                value={utmeScore}
                onChange={(e) => setUtmeScore(Math.max(0, Math.min(400, Number(e.target.value) || 0)))}
                className="mt-2 w-32 px-3 py-1.5 border border-gray-300 rounded-lg text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            {preset !== "olevel_60_40" && (
              <div>
                <div className="flex items-center justify-between text-xs font-bold text-gray-700 mb-1.5">
                  <label htmlFor="post-utme-input">Post-UTME Score (0 – 100%)</label>
                  <span className="font-mono text-emerald-700 text-sm">{postUtmeScore}%</span>
                </div>
                <input
                  id="post-utme-input"
                  type="range"
                  min={0}
                  max={100}
                  value={postUtmeScore}
                  onChange={(e) => setPostUtmeScore(Number(e.target.value))}
                  className="w-full accent-emerald-600 cursor-pointer"
                />
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={postUtmeScore}
                  onChange={(e) => setPostUtmeScore(Math.max(0, Math.min(100, Number(e.target.value) || 0)))}
                  className="mt-2 w-32 px-3 py-1.5 border border-gray-300 rounded-lg text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500"
                />
              </div>
            )}

            {preset !== "standard_50_50" && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-xs font-bold text-gray-700">
                  <span>5 Core O&apos;Level Subjects (WAEC / NECO)</span>
                  <span className="font-mono text-emerald-700">Strength: {calculation.oLevelPercent}%</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {CORE_SLOTS.map((slotName, idx) => (
                    <div key={slotName} className="flex items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2">
                      <span className="text-xs font-medium text-gray-700 truncate">{slotName}</span>
                      <select
                        value={oLevelGrades[idx]}
                        onChange={(e) => handleGradeChange(idx, e.target.value as OLevelGrade)}
                        className="px-2 py-1 rounded-lg border border-gray-300 bg-white text-xs font-bold text-gray-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      >
                        {(Object.keys(GRADE_POINTS) as OLevelGrade[]).map((grade) => (
                          <option key={grade} value={grade}>
                            {grade} ({GRADE_POINTS[grade]} pts)
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Live Output Card */}
          <div className="lg:col-span-5 bg-slate-900 text-white rounded-2xl p-6 space-y-5">
            <div className="space-y-1">
              <span className="text-[11px] font-bold uppercase tracking-wider text-emerald-400">
                Estimated Composite Aggregate
              </span>
              <div className="text-4xl sm:text-5xl font-black font-mono text-white">
                {calculation.total}%
              </div>
            </div>

            <div className={`px-3.5 py-2.5 rounded-xl border text-xs font-bold ${competitivenessTier.color}`}>
              {competitivenessTier.label}
            </div>

            <div className="space-y-2 pt-2 border-t border-slate-800 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-400">UTME Contribution:</span>
                <span className="font-mono font-bold text-emerald-300">+{calculation.utmePart}%</span>
              </div>
              {preset !== "standard_50_50" && (
                <div className="flex justify-between">
                  <span className="text-slate-400">O&apos;Level Contribution:</span>
                  <span className="font-mono font-bold text-blue-300">+{calculation.oLevelPart}%</span>
                </div>
              )}
              {preset !== "olevel_60_40" && (
                <div className="flex justify-between">
                  <span className="text-slate-400">Post-UTME Contribution:</span>
                  <span className="font-mono font-bold text-amber-300">+{calculation.postPart}%</span>
                </div>
              )}
            </div>

            <Link
              to="/quiz"
              className="block w-full text-center py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs transition-colors"
            >
              Boost Your UTME Score with Free CBT Practice →
            </Link>
          </div>
        </div>
      </section>

      {/* Departmental Cut-Off Benchmarks Table */}
      <section className="bg-white rounded-2xl border border-gray-200 p-6 sm:p-8 space-y-4 shadow-2xs">
        <h2 className="text-xl sm:text-2xl font-bold text-gray-900">
          Typical Nigerian University Departmental Cut-Off Benchmarks
        </h2>
        <p className="text-xs sm:text-sm text-gray-600">
          While JAMB sets a national minimum eligibility floor (commonly 140–160 for universities),
          individual institutions enforce strict departmental merit aggregates. Below are realistic
          target bands across top Nigerian federal and state universities:
        </p>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[600px] text-left text-xs sm:text-sm border-collapse">
            <thead>
              <tr className="bg-slate-50 border-b border-gray-200 text-gray-600 uppercase text-[11px]">
                <th className="py-3 px-4">Course / Programme</th>
                <th className="py-3 px-4">Top Federal Merit</th>
                <th className="py-3 px-4">State University Merit</th>
                <th className="py-3 px-4">Safe UTME Target</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {CUTOFF_BENCHMARKS.map((row) => (
                <tr key={row.course} className="hover:bg-slate-50/70">
                  <td className="py-3 px-4 font-semibold text-gray-900">{row.course}</td>
                  <td className="py-3 px-4 font-mono text-emerald-700 font-bold">{row.federal}</td>
                  <td className="py-3 px-4 font-mono text-blue-700 font-semibold">{row.state}</td>
                  <td className="py-3 px-4 font-mono text-gray-700">{row.utmeTarget}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Comprehensive Editorial Guide (1,000+ words) */}
      <article className="space-y-6 text-sm sm:text-base text-gray-700 leading-relaxed">
        <section className="bg-white p-6 sm:p-8 rounded-2xl border border-gray-200 shadow-2xs space-y-4">
          <h2 className="text-xl sm:text-2xl font-bold text-gray-900">
            How Nigerian Federal, State, and Private Universities Calculate Admission Aggregates
          </h2>
          <p>
            Scoring well in the Joint Admissions and Matriculation Board (JAMB) Unified Tertiary
            Matriculation Examination (UTME) is the first major hurdle toward securing admission into
            a Nigerian tertiary institution, but it is rarely the sole determinant. Most federal and
            state universities use a weighted composite score, commonly called the <strong>aggregate
            score</strong> or <strong>screening point</strong>, to rank applicants fairly within each
            department. Understanding how these formulas work empowers candidates to set realistic
            UTME targets and avoid common registration errors.
          </p>
          <p>
            Across Nigeria, universities generally adopt one of three aggregate structures. The first
            is the <strong>Three-Factor Model (50% UTME + 20% O&apos;Level + 30% Post-UTME)</strong>,
            popularized by institutions such as the University of Lagos (UNILAG). Under this system,
            your UTME score out of 400 is divided by 8 to yield a maximum of 50 points. Your five
            relevant O&apos;Level subjects (WAEC, NECO, or NABTEB) are graded on a 4-point scale
            where A1 earns 4.0, B2 earns 3.6, B3 earns 3.2, C4 earns 2.8, C5 earns 2.4, and C6 earns
            2.0, giving a maximum of 20 points. Finally, your Post-UTME test score contributes up to 30
            points. Notably, universities using this model frequently mandate <strong>one sitting</strong>
            in O&apos;Level for high-demand courses like Medicine and Law.
          </p>
          <p>
            The second widespread framework is the <strong>Two-Factor 50/50 Model (50% UTME + 50%
            Post-UTME)</strong>, utilized by institutions such as the University of Ibadan (UI),
            Obafemi Awolowo University (OAU), and Ahmadu Bello University (ABU) in several cycles. In
            this model, your UTME score is divided by 8 (contributing up to 50%) and your Post-UTME
            percentage score is divided by 2 (contributing up to 50%). Because O&apos;Level grades do
            not directly enter the numerical formula, beyond meeting the mandatory five-credit minimum
            prerequisite, a strong Post-UTME performance can dramatically elevate a candidate who
            scored slightly below expectation in JAMB.
          </p>
          <p>
            The third framework is the <strong>O&apos;Level Screening Model (60% UTME + 40% O&apos;Level
            or 50% UTME + 50% O&apos;Level)</strong>, commonly used by universities that suspend
            physical Post-UTME CBT exams in favor of online credential verification, such as the
            University of Nigeria, Nsukka (UNN) and several state and private universities. When no
            Post-UTME exam is written, your WAEC/NECO grades carry massive weight: an A1 versus a C6
            across five subjects can swing your final aggregate by more than 15 percentage points.
          </p>
        </section>

        <section className="bg-white p-6 sm:p-8 rounded-2xl border border-gray-200 shadow-2xs space-y-4">
          <h2 className="text-xl sm:text-2xl font-bold text-gray-900">
            Merit Quota, Catchment Area, and Educationally Less Developed States (ELDS)
          </h2>
          <p>
            When Nigerian federal universities release departmental cut-off marks, candidates often
            notice three distinct thresholds for the same course: <strong>Merit</strong>,
            <strong>Catchment Area</strong>, and <strong>ELDS</strong>. Under federal admission
            guidelines, roughly 45% of departmental slots are awarded strictly on national merit
            regardless of state of origin. Another 35% is allocated to candidates from the
            university&apos;s designated catchment states (neighboring geopolitical states), while the
            remaining 20% supports candidates from Educationally Less Developed States (ELDS).
          </p>
          <p>
            Because merit slots are open to every Nigerian candidate nationwide, the Merit cut-off
            mark is always the highest and safest benchmark to target. Aiming for a UTME score of
            <strong>280 to 320+</strong> places you comfortably in the merit bracket for almost any
            course, eliminating anxiety over quota boundaries. State universities similarly apply a
            distinction between indigene and non-indigene applicants, while private universities
            typically emphasize meeting the JAMB minimum floor, five relevant O&apos;Level credits,
            and passing an institutional interview or screening exercise.
          </p>
        </section>

        <section className="bg-white p-6 sm:p-8 rounded-2xl border border-gray-200 shadow-2xs space-y-4">
          <h2 className="text-xl sm:text-2xl font-bold text-gray-900">
            Critical UTME Subject Combination Rules You Must Never Violate
          </h2>
          <p>
            Every year, thousands of candidates achieve impressive UTME scores, sometimes above 290, only
            to be disqualified during departmental screening because of an invalid <strong>JAMB
            subject combination</strong>. Remember that Use of English is compulsory for every
            candidate, leaving three other subjects that must align strictly with the JAMB Integrated
            Brochure for your chosen course and specific university:
          </p>
          <ul className="list-disc pl-5 space-y-2 text-sm text-gray-700">
            <li>
              <strong>Medicine, Nursing, Pharmacy, &amp; Biological Sciences:</strong> Use of English,
              Biology, Chemistry, and Physics. Substituting Mathematics for Physics or Biology is
              rejected by almost all medical colleges.
            </li>
            <li>
              <strong>Engineering &amp; Computer Science:</strong> Use of English, Mathematics,
              Physics, and Chemistry (some universities accept Further Mathematics or Biology/Economics
              as the fourth subject for Computer Science, so always verify your target school&apos;s
              brochure).
            </li>
            <li>
              <strong>Law (LL.B):</strong> Use of English, Literature-in-English, Government (or
              History), and one other Arts/Social Science subject (CRS/IRS or Economics).
              Literature-in-English is non-negotiable at virtually all Nigerian faculties of law.
            </li>
            <li>
              <strong>Accounting, Economics, &amp; Business Administration:</strong> Use of English,
              Mathematics, Economics, and one other Commercial/Social Science subject (Commerce,
              Financial Accounting, or Government). Mathematics is mandatory for Economics and
              Accounting at nearly every federal university.
            </li>
          </ul>
          <p>
            Finally, ensure your O&apos;Level results match your UTME subject requirements before
            uploading them on the JAMB Central Admissions Processing System (CAPS). Combining smart
            subject selection with consistent timed CBT practice on JAMBStar is the surest pathway to
            clearing your departmental merit cut-off mark on the first attempt.
          </p>
        </section>
      </article>
    </div>
  );
};

export default UtmeCalculator;
