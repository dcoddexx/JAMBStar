// scripts/prerender.mjs
// Zero-dependency post-build static HTML pre-rendering for public SEO & AdSense crawler routes
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { STUDY_GUIDES } from '../src/data/studyGuides.ts'
import { PUBLIC_QUESTIONS, PUBLIC_SUBJECT_META } from '../src/data/publicQuestions.ts'

const __filename = fileURLToPath(import.meta.url)
const __dirname = path.dirname(__filename)
const rootDir = path.resolve(__dirname, '..')
const distDir = path.join(rootDir, 'dist')
const baseHtmlPath = path.join(distDir, 'index.html')

if (!fs.existsSync(baseHtmlPath)) {
  console.error('[prerender] dist/index.html not found. Run vite build first.')
  process.exit(1)
}

const baseHtml = fs.readFileSync(baseHtmlPath, 'utf-8')
const SITE_URL = 'https://jambstar.tech'

const escapeHtml = (str = '') =>
  String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')

const renderPageShell = ({ title, description, canonicalPath, bodyHtml, jsonLd = null }) => {
  let html = baseHtml

  html = html.replace(/<title>.*?<\/title>/i, `<title>${escapeHtml(title)}</title>`)
  html = html.replace(
    /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/i,
    `<meta name="description" content="${escapeHtml(description)}" />`
  )

  const extraHead = [
    `<link rel="canonical" href="${SITE_URL}${canonicalPath}" />`,
    `<meta name="robots" content="index, follow" />`,
    jsonLd ? `<script type="application/ld+json">${JSON.stringify(jsonLd)}</script>` : '',
  ]
    .filter(Boolean)
    .join('\n    ')

  html = html.replace('</head>', `    ${extraHead}\n  </head>`)
  html = html.replace(
    '<div id="root"></div>',
    `<div id="root">${bodyHtml}</div>`
  )

  return html
}

const writeRouteHtml = (routePath, html) => {
  const clean = routePath.replace(/^\/+/, '').replace(/\/+$/, '')
  const targetDir = clean ? path.join(distDir, clean) : distDir
  fs.mkdirSync(targetDir, { recursive: true })
  fs.writeFileSync(path.join(targetDir, 'index.html'), html, 'utf-8')
}

const navFooterWrap = (innerHtml) => `
<div class="min-h-screen flex flex-col bg-slate-50 text-slate-900">
  <header class="border-b border-slate-200 bg-white py-4 px-6">
    <div class="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4">
      <a href="/" class="font-extrabold text-xl text-emerald-700">JAMBStar</a>
      <nav class="flex flex-wrap gap-4 text-sm font-semibold text-slate-700">
        <a href="/">Home</a>
        <a href="/past-questions">Past Questions</a>
        <a href="/study-guides">Study Guides</a>
        <a href="/utme-calculator">UTME Calculator</a>
        <a href="/pricing">Pricing</a>
        <a href="/about">About</a>
        <a href="/contact">Contact</a>
      </nav>
    </div>
  </header>
  <main class="flex-1 max-w-5xl mx-auto w-full px-4 py-10 space-y-8">
    ${innerHtml}
  </main>
  <footer class="border-t border-slate-200 bg-white py-6 px-6 text-xs text-slate-500 text-center">
    JAMBStar • Independent JAMB UTME CBT Preparation &amp; Study Platform • <a href="/privacy-policy">Privacy Policy</a> • <a href="/terms">Terms of Service</a>
  </footer>
</div>`

let generatedCount = 0

// 1. /study-guides
writeRouteHtml(
  '/study-guides',
  renderPageShell({
    title: 'JAMB UTME Study Guides & Worked Past Solutions | JAMBStar',
    description:
      'Comprehensive, syllabus-aligned study guides and step-by-step worked solutions across 14 core JAMB UTME subjects and exam strategies.',
    canonicalPath: '/study-guides',
    bodyHtml: navFooterWrap(`
      <header class="space-y-3">
        <h1 class="text-3xl font-extrabold text-gray-900">JAMB UTME Study Guides &amp; Worked Past Solutions</h1>
        <p class="text-gray-600">Browse ${STUDY_GUIDES.length} comprehensive, syllabus-aligned revision guides reviewed by the JAMBStar Academic Editorial Team.</p>
      </header>
      <section class="grid grid-cols-1 md:grid-cols-2 gap-6">
        ${STUDY_GUIDES.map(
          (g) => `
          <article class="bg-white p-6 rounded-2xl border border-gray-200 space-y-2">
            <div class="text-xs font-bold text-emerald-700">${escapeHtml(g.track)} Track • ${escapeHtml(g.subject)}</div>
            <h2 class="text-lg font-bold text-gray-900"><a href="/study-guides/${escapeHtml(g.slug)}">${escapeHtml(g.title)}</a></h2>
            <p class="text-sm text-gray-600">${escapeHtml(g.excerpt)}</p>
          </article>`
        ).join('')}
      </section>
    `),
  })
)
generatedCount++

// 2. /study-guides/<slug> (all 14 guides)
for (const guide of STUDY_GUIDES) {
  const guideHtml = navFooterWrap(`
    <article class="space-y-6">
      <header class="space-y-3 border-b border-gray-200 pb-6">
        <div class="text-xs font-bold text-emerald-700">${escapeHtml(guide.track)} Track • ${escapeHtml(guide.subject)} • ${escapeHtml(guide.readTime)}</div>
        <h1 class="text-3xl font-extrabold text-gray-900">${escapeHtml(guide.title)}</h1>
        <p class="text-lg text-gray-600">${escapeHtml(guide.subtitle)}</p>
        <p class="text-xs text-gray-500">Reviewed by JAMBStar Academic Editorial Team • Aligned with Official JAMB UTME Syllabus • Last Updated: ${escapeHtml(guide.publishedDate)}</p>
      </header>
      <section class="bg-emerald-50 p-6 rounded-2xl border border-emerald-200 space-y-2">
        <h2 class="text-sm font-bold uppercase text-emerald-900">Core Examination Objectives &amp; Takeaways</h2>
        <ul class="list-disc pl-5 space-y-1 text-sm text-emerald-950">
          ${guide.keyTakeaways.map((t) => `<li>${escapeHtml(t)}</li>`).join('')}
        </ul>
      </section>
      ${guide.sections
        .map(
          (sec) => `
        <section class="bg-white p-6 rounded-2xl border border-gray-200 space-y-3">
          <h2 class="text-xl font-bold text-gray-900">${escapeHtml(sec.heading)}</h2>
          ${sec.content.map((p) => `<p class="text-gray-700 leading-relaxed">${escapeHtml(p)}</p>`).join('')}
        </section>`
        )
        .join('')}
      <section class="space-y-4">
        <h2 class="text-2xl font-bold text-gray-900">Step-by-Step Worked Past Examination Questions</h2>
        ${guide.workedQuestions
          .map(
            (q, idx) => `
          <div class="bg-white p-6 rounded-2xl border border-gray-200 space-y-2">
            <div class="text-xs font-bold text-emerald-700">Question ${idx + 1} • ${escapeHtml(q.topic)}</div>
            <h3 class="font-semibold text-gray-900">${escapeHtml(q.question)}</h3>
            <ul class="list-disc pl-5 text-sm text-gray-700">
              ${q.options.map((opt, oi) => `<li>${['A', 'B', 'C', 'D'][oi]}. ${escapeHtml(opt)}</li>`).join('')}
            </ul>
            <p class="text-sm text-gray-700 bg-slate-50 p-3 rounded-xl"><strong>Worked Solution (${['A', 'B', 'C', 'D'][q.correctOptionIndex]}):</strong> ${escapeHtml(q.explanation)}</p>
          </div>`
          )
          .join('')}
      </section>
    </article>
  `)

  writeRouteHtml(
    `/study-guides/${guide.slug}`,
    renderPageShell({
      title: `${guide.title} | JAMBStar Study Guide`,
      description: guide.metaDescription,
      canonicalPath: `/study-guides/${guide.slug}`,
      bodyHtml: guideHtml,
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'Article',
        headline: guide.title,
        description: guide.metaDescription,
        author: { '@type': 'Organization', name: guide.author },
        publisher: { '@type': 'Organization', name: 'JAMBStar', url: SITE_URL },
        dateModified: guide.publishedDate,
        mainEntityOfPage: `${SITE_URL}/study-guides/${guide.slug}`,
      },
    })
  )
  generatedCount++
}

// 3. /past-questions and /past-questions/<subject>
const renderQuestionsListHtml = (questions) =>
  questions
    .map(
      (q, idx) => `
    <article class="bg-white p-6 rounded-2xl border border-gray-200 space-y-2">
      <div class="text-xs font-bold text-emerald-700">${escapeHtml(q.subject)} • Q${idx + 1} • ${escapeHtml(q.topic)}</div>
      <h3 class="font-semibold text-gray-900">${escapeHtml(q.question)}</h3>
      <ul class="list-disc pl-5 text-sm text-gray-700">
        ${q.options.map((opt, oi) => `<li>${['A', 'B', 'C', 'D'][oi]}. ${escapeHtml(opt)}</li>`).join('')}
      </ul>
      <p class="text-sm text-gray-700 bg-slate-50 p-3 rounded-xl"><strong>Worked Solution (${['A', 'B', 'C', 'D'][q.correctOptionIndex]}):</strong> ${escapeHtml(q.explanation)}</p>
    </article>`
    )
    .join('')

writeRouteHtml(
  '/past-questions',
  renderPageShell({
    title: 'JAMB UTME Past Questions & Worked Solutions Bank | JAMBStar',
    description:
      'Study 64+ exam-standard JAMB UTME past questions and step-by-step worked solutions across Use of English, Mathematics, Physics, Chemistry, Biology, Economics, Government, and Literature.',
    canonicalPath: '/past-questions',
    bodyHtml: navFooterWrap(`
      <header class="space-y-3">
        <h1 class="text-3xl font-extrabold text-gray-900">JAMB UTME Past Questions &amp; Worked Solutions</h1>
        <p class="text-gray-600">Free public study bank featuring ${PUBLIC_QUESTIONS.length} worked UTME solutions across 8 core subjects.</p>
        <div class="flex flex-wrap gap-2 text-xs font-bold">
          ${PUBLIC_SUBJECT_META.map(
            (m) => `<a href="/past-questions/${escapeHtml(m.slug)}" class="px-3 py-1.5 rounded-lg bg-white border border-gray-200">${escapeHtml(m.name)}</a>`
          ).join('')}
        </div>
      </header>
      <section class="space-y-4">
        ${renderQuestionsListHtml(PUBLIC_QUESTIONS)}
      </section>
    `),
  })
)
generatedCount++

for (const meta of PUBLIC_SUBJECT_META) {
  const subjectQuestions = PUBLIC_QUESTIONS.filter((q) => q.subjectSlug === meta.slug)
  writeRouteHtml(
    `/past-questions/${meta.slug}`,
    renderPageShell({
      title: `${meta.name} JAMB Past Questions & Worked Solutions | JAMBStar`,
      description: `Study ${meta.name} UTME past questions with step-by-step worked explanations covering ${meta.highYieldTopics.join(', ')}.`,
      canonicalPath: `/past-questions/${meta.slug}`,
      bodyHtml: navFooterWrap(`
        <header class="space-y-3">
          <h1 class="text-3xl font-extrabold text-gray-900">${escapeHtml(meta.name)} UTME Past Questions &amp; Worked Solutions</h1>
          <p class="text-gray-700">${escapeHtml(meta.overview)}</p>
          <p class="text-xs font-mono text-emerald-800">${meta.utmeQuestions} UTME Questions • ~${meta.recommendedMinutes} Mins Budget</p>
        </header>
        <section class="space-y-4">
          ${renderQuestionsListHtml(subjectQuestions)}
        </section>
      `),
    })
  )
  generatedCount++
}

// 4. /utme-calculator
writeRouteHtml(
  '/utme-calculator',
  renderPageShell({
    title: 'JAMB UTME Aggregate Score & Cut-Off Mark Calculator | JAMBStar',
    description:
      'Calculate your Nigerian university admission aggregate score from JAMB UTME, O-Level WAEC/NECO grades, and Post-UTME with departmental cut-off benchmarks.',
    canonicalPath: '/utme-calculator',
    bodyHtml: navFooterWrap(`
      <header class="space-y-3">
        <h1 class="text-3xl font-extrabold text-gray-900">JAMB UTME Aggregate Score &amp; Cut-Off Mark Calculator</h1>
        <p class="text-gray-600">Estimate your Nigerian university composite admission score across 50/20/30, 50/50, and 60/40 screening formulas.</p>
      </header>
      <section class="bg-white p-6 rounded-2xl border border-gray-200 space-y-3">
        <h2 class="text-xl font-bold text-gray-900">How Nigerian Universities Calculate Admission Aggregates</h2>
        <p class="text-gray-700">Most Nigerian federal, state, and private universities combine JAMB UTME scores (out of 400), O-Level WAEC/NECO grades (A1=4.0, B2=3.6, B3=3.2, C4=2.8, C5=2.4, C6=2.0), and Post-UTME screening percentages into a 100-point composite aggregate. Competitive courses such as Medicine &amp; Surgery (78%–86%), Law (72%–80%), Nursing (73%–81%), and Computer Science (68%–77%) require strong merit scores and strict adherence to JAMB subject combinations.</p>
      </section>
    `),
  })
)
generatedCount++

// 5. Static informational & legal pages
const staticRoutes = [
  {
    route: '/about',
    title: 'About Us | JAMBStar UTME Preparatory Platform',
    description:
      'Learn about JAMBStar, our academic editorial team, three-stage question verification pipeline, and mission to empower Nigerian UTME candidates.',
    heading: 'About JAMBStar',
    body: 'JAMBStar is an independent Nigerian educational technology platform built to help UTME candidates master the 8-key CBT environment, study syllabus-aligned guides, and achieve 300+ scores. Every guide and solution is reviewed by experienced Nigerian subject specialists.',
  },
  {
    route: '/pricing',
    title: 'Pricing & Pro Access | JAMBStar',
    description:
      'Unlock lifetime JAMBStar Pro access for a one-time ₦1,000 fee—full 25,000+ UTME question bank, topic drills, and analytics.',
    heading: 'Simple, Transparent Pricing — ₦1,000 One-Time Pro Access',
    body: 'Start with free public study guides, worked past questions, the UTME aggregate calculator, and a 10-question CBT demo, or upgrade to JAMBStar Pro for a single ₦1,000 lifetime payment.',
  },
  {
    route: '/contact',
    title: 'Contact Us | JAMBStar Support & Academic Helpdesk',
    description:
      'Contact JAMBStar support and our academic editorial board for technical assistance, question feedback, or partnership inquiries.',
    heading: 'Contact JAMBStar Support & Academic Team',
    body: 'Reach our candidate helpdesk at support@jambstar.com or our academic editorial board at academic@jambstar.com for question verification feedback and support.',
  },
  {
    route: '/privacy-policy',
    title: 'Privacy Policy | JAMBStar',
    description:
      'Read the JAMBStar Privacy Policy detailing how we collect, protect, and manage candidate data and cookies.',
    heading: 'JAMBStar Privacy Policy',
    body: 'JAMBStar respects candidate privacy and protects account data, CBT performance records, and payment verification details in accordance with applicable data protection standards.',
  },
  {
    route: '/privacy',
    title: 'Privacy Policy | JAMBStar',
    description:
      'Read the JAMBStar Privacy Policy detailing how we collect, protect, and manage candidate data and cookies.',
    heading: 'JAMBStar Privacy Policy',
    body: 'JAMBStar respects candidate privacy and protects account data, CBT performance records, and payment verification details in accordance with applicable data protection standards.',
  },
  {
    route: '/terms',
    title: 'Terms of Service | JAMBStar',
    description:
      'Review the JAMBStar Terms of Service governing platform usage, Pro lifetime access, and academic content.',
    heading: 'JAMBStar Terms of Service',
    body: 'By accessing JAMBStar CBT simulations, study guides, and affiliate tools, users agree to abide by our academic integrity, fair use, and platform usage policies.',
  },
]

for (const item of staticRoutes) {
  writeRouteHtml(
    item.route,
    renderPageShell({
      title: item.title,
      description: item.description,
      canonicalPath: item.route,
      bodyHtml: navFooterWrap(`
        <article class="bg-white p-6 sm:p-8 rounded-2xl border border-gray-200 space-y-4">
          <h1 class="text-3xl font-extrabold text-gray-900">${escapeHtml(item.heading)}</h1>
          <p class="text-gray-700 leading-relaxed">${escapeHtml(item.body)}</p>
        </article>
      `),
    })
  )
  generatedCount++
}

console.log(`[prerender] Successfully generated ${generatedCount} static HTML snapshots in dist/.`)
