import { useEffect, useRef, useState } from 'react'
import Icon from '../components/layout/Icon'
import CodeBlock from '../components/ui/CodeBlock'
import './landing.css'

// Public page for signed-out visitors at "/". Everything here is static:
// no API, Supabase or AI calls. All code and findings are fictional examples.

const HERO_CODE = `import subprocess

def export(name):
    subprocess.run("zip out.zip " + name, shell=True)

def average(scores):
    return sum(scores) / len(scores)`

const SAMPLE_CODE = `import sqlite3

ADMIN_PASSWORD = "letmein-2024"

def find_item(db, name):
    query = "SELECT * FROM items WHERE name = '%s'" % name
    return db.execute(query).fetchall()

def average_price(items):
    total = sum(item["price"] for item in items)
    return total / len(items)`

const SAMPLE_FINDINGS = [
  {
    line: 6,
    severity: 'high',
    title: 'SQL query built from user input',
    confidence: 80,
    sources: ['AI', 'Semgrep', 'Bandit'],
    why: 'Anyone who controls name can change the query and read or delete other rows.',
    fix: 'db.execute("SELECT * FROM items WHERE name = ?", (name,))',
    beginner: 'The query is glued together from text you don\'t control. If someone types a quote and some SQL, the database runs it. A "?" placeholder keeps their text as plain data.',
  },
  {
    line: 3,
    severity: 'high',
    title: 'Password written in the source code',
    confidence: 50,
    sources: ['AI', 'Bandit'],
    why: 'Anyone who can read the repository, including its history, can read the password.',
    fix: 'ADMIN_PASSWORD = os.environ["ADMIN_PASSWORD"]',
    beginner: 'Code gets shared, copied and committed. Keep secrets outside it, in an environment variable, so the code can be public while the password stays private.',
  },
  {
    line: 11,
    severity: 'medium',
    title: 'Division by zero when the list is empty',
    confidence: 20,
    sources: ['AI'],
    why: 'An empty list makes len(items) zero, and the function crashes.',
    fix: 'return total / len(items) if items else 0',
    beginner: 'Dividing by zero is impossible, so Python stops with an error. Check for an empty list first and decide what the answer should be.',
  },
]

const FEATURES = [
  {
    icon: 'code', title: 'Manual reviews',
    text: 'Paste code or upload a file, pick a project and language, and get findings with the line, why it matters and a suggested fix.',
    visual: 'editor',
  },
  {
    icon: 'pullRequest', title: 'GitHub pull request reviews',
    text: 'Paste a public pull request link. MergeMind reviews the changed files at the exact commit, focuses on changed lines and never posts to GitHub.',
    visual: 'files',
  },
  {
    icon: 'check', title: 'Confidence scores',
    text: 'Each finding shows how much evidence backs it. Independent sources agreeing raises the score. It measures evidence, not certainty.',
    visual: 'confidence',
  },
  {
    icon: 'search', title: 'Semgrep + Bandit',
    text: 'For Python, two rule-based scanners check the same code. When they agree with the AI you get one finding with three sources, not three duplicates.',
    visual: 'merge',
  },
  {
    icon: 'sparkle', title: 'Explain like I\'m new',
    text: 'One click turns a finding into plain language with a small before-and-after example. It\'s saved, so reopening it is instant.',
    visual: 'explain',
  },
  {
    icon: 'trend', title: 'History and Learning',
    text: 'Search past reviews, record what you did about each finding, and see which kinds of mistakes keep coming up.',
    visual: 'learning',
  },
]

const STEPS = [
  ['Submit', 'Paste code, upload a file, or paste a public GitHub pull request link.'],
  ['Review', 'The AI reviews it while Semgrep and Bandit scan Python. Matching findings merge and get a confidence score.'],
  ['Learn', 'Read why each finding matters, ask for a beginner explanation, and record what you did about it.'],
]

// Verified facts only: the evaluation (docs/evaluation.md) and current product limits.
const FACTS = [
  ['11 / 11', 'rule-covered problems caught by the scanners in our evaluation, with 0 false positives'],
  ['3', 'independent sources behind a high-confidence finding: AI, Semgrep and Bandit'],
  ['6', 'languages for pull request reviews: Python, JavaScript, TypeScript, Java, C, C++'],
  ['0', 'comments posted to GitHub. Reviews stay in your private account'],
]

function SeverityBadge({ severity }) {
  return <span className={`severity-badge severity-${severity}`}>{severity[0].toUpperCase() + severity.slice(1)}</span>
}

function ConfidencePill({ value }) {
  const level = value >= 80 ? 'high' : value >= 50 ? 'medium' : 'low'
  return <span className={`confidence-pill level-${level}`}>Confidence {value}</span>
}

function FeatureVisual({ kind }) {
  switch (kind) {
    case 'editor':
      return (
        <div className="lp-mini lp-mini-editor" aria-hidden="true">
          <span className="lp-mini-line w-70" /><span className="lp-mini-line w-50 is-flagged" /><span className="lp-mini-line w-80" /><span className="lp-mini-line w-40" />
          <span className="lp-mini-chip">Run review</span>
        </div>
      )
    case 'files':
      return (
        <ul className="lp-mini lp-mini-files" aria-hidden="true">
          <li><span className="mono">app/users.py</span><span className="lp-state is-ok">Reviewed</span></li>
          <li><span className="mono">web/format.js</span><span className="lp-state is-ok">Reviewed</span></li>
          <li><span className="mono">package-lock.json</span><span className="lp-state">Skipped · generated</span></li>
        </ul>
      )
    case 'confidence':
      return (
        <div className="lp-mini lp-mini-bars" aria-hidden="true">
          {[['AI only', 20], ['AI + one scanner', 50], ['AI + Semgrep + Bandit', 80]].map(([label, value]) => (
            <div key={label} className="lp-bar-row">
              <span>{label}</span>
              <span className="lp-bar"><span style={{ width: `${value}%` }} className={value >= 80 ? 'is-high' : value >= 50 ? 'is-medium' : 'is-low'} /></span>
              <span className="mono">{value}</span>
            </div>
          ))}
        </div>
      )
    case 'merge':
      return (
        <div className="lp-mini lp-mini-merge" aria-hidden="true">
          <div className="lp-sources"><span>AI</span><span>Semgrep</span><span>Bandit</span></div>
          <Icon name="arrowRight" size={18} />
          <span className="lp-merged">1 finding · Confidence 80</span>
        </div>
      )
    case 'explain':
      return (
        <div className="lp-mini lp-mini-explain mono" aria-hidden="true">
          <span className="lp-before">- subprocess.run(cmd + name, shell=True)</span>
          <span className="lp-after">+ subprocess.run(["zip", name])</span>
        </div>
      )
    default:
      return (
        <div className="lp-mini lp-mini-bars" aria-hidden="true">
          {[['Security', 90], ['Logic', 60], ['Input validation', 35]].map(([label, value]) => (
            <div key={label} className="lp-bar-row">
              <span>{label}</span>
              <span className="lp-bar"><span style={{ width: `${value}%` }} className="is-accent" /></span>
            </div>
          ))}
        </div>
      )
  }
}

// Fades sections in as they scroll into view. Without IntersectionObserver
// (or with reduced motion, handled in CSS) everything is simply visible.
function useReveal() {
  const root = useRef(null)
  useEffect(() => {
    const nodes = root.current?.querySelectorAll('.lp-reveal') ?? []
    if (typeof IntersectionObserver === 'undefined') {
      nodes.forEach((node) => node.classList.add('is-visible'))
      return undefined
    }
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible')
          observer.unobserve(entry.target)
        }
      })
    }, { threshold: 0.12 })
    nodes.forEach((node) => observer.observe(node))
    return () => observer.disconnect()
  }, [])
  return root
}

function SampleReview() {
  const [selected, setSelected] = useState(0)
  const [beginner, setBeginner] = useState(false)
  const finding = SAMPLE_FINDINGS[selected]

  return (
    <div className="lp-sample">
      <div className="lp-window">
        <div className="lp-window-bar">
          <span className="lp-dots" aria-hidden="true"><span /><span /><span /></span>
          <span className="mono">inventory.py</span>
          <span className="lp-window-note">Fictional example</span>
        </div>
        <CodeBlock code={SAMPLE_CODE} language="python" flaggedLines={[finding.line]} label="Example code under review" />
      </div>

      <div className="lp-findings">
        <p className="lp-findings-title">3 findings · choose one</p>
        <ul className="lp-finding-list">
          {SAMPLE_FINDINGS.map((item, index) => (
            <li key={item.line}>
              <button
                type="button"
                className={`lp-finding ${index === selected ? 'is-selected' : ''}`}
                aria-pressed={index === selected}
                onClick={() => { setSelected(index); setBeginner(false) }}
              >
                <SeverityBadge severity={item.severity} />
                <span className="lp-finding-title">{item.title}</span>
                <span className="lp-finding-line mono">line {item.line}</span>
              </button>
            </li>
          ))}
        </ul>

        <div className="lp-detail" aria-live="polite">
          <div className="lp-detail-head">
            <ConfidencePill value={finding.confidence} />
            <span className="lp-sources-text">Evidence: {finding.sources.join(' + ')}</span>
          </div>
          {beginner ? (
            <p className="lp-detail-text">{finding.beginner}</p>
          ) : (
            <>
              <p className="lp-detail-text"><strong>Why it matters.</strong> {finding.why}</p>
              <p className="lp-detail-fix"><span>Suggested fix</span><code>{finding.fix}</code></p>
            </>
          )}
          <button type="button" className="btn btn-secondary btn-sm" aria-pressed={beginner} onClick={() => setBeginner((on) => !on)}>
            <Icon name="sparkle" size={14} />
            {beginner ? 'Show the regular explanation' : 'Explain like I\'m new'}
          </button>
        </div>
        <p className="lp-small">Example output written for this page. Nothing here calls the AI.</p>
      </div>
    </div>
  )
}

export default function LandingPage({ onSignIn }) {
  const root = useReveal()
  const scrollTo = (id) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })

  return (
    <div className="lp" ref={root}>
      <header className="lp-nav">
        <div className="lp-container lp-nav-inner">
          <a href="/" className="lp-brand" aria-label="MergeMind home">
            <span className="brand-mark"><Icon name="logo" size={18} strokeWidth={2} /></span>
            <span>MergeMind</span>
          </a>
          <nav aria-label="Page sections" className="lp-nav-links">
            <a href="#features" onClick={(e) => { e.preventDefault(); scrollTo('features') }}>Features</a>
            <a href="#how-it-works" onClick={(e) => { e.preventDefault(); scrollTo('how-it-works') }}>How it works</a>
            <a href="#sample" onClick={(e) => { e.preventDefault(); scrollTo('sample') }}>Sample review</a>
          </nav>
          <button type="button" className="btn btn-primary btn-sm" onClick={onSignIn}>Sign in</button>
        </div>
      </header>

      <main id="main-content">
        <section className="lp-hero">
          <div className="lp-container lp-hero-inner">
            <div className="lp-hero-text">
              <span className="accent-pill">AI code review for students and junior developers</span>
              <h1 className="lp-hero-title">Code review that explains <span className="lp-accent">the why</span>.</h1>
              <p className="lp-hero-sub">
                MergeMind reviews your code and GitHub pull requests, checks the AI against Semgrep and Bandit,
                and explains every finding in plain language. Every review teaches you something.
              </p>
              <div className="lp-hero-actions">
                <button type="button" className="btn btn-primary btn-lg" onClick={onSignIn}>
                  Sign in <Icon name="arrowRight" size={18} />
                </button>
                <button type="button" className="btn btn-secondary btn-lg" onClick={() => scrollTo('features')}>
                  Explore features
                </button>
              </div>
              <p className="lp-small">Access is invite-only. Ask your instructor or team administrator for an invite.</p>
            </div>

            <figure className="lp-hero-preview" aria-label="Example review of fictional code">
              <div className="lp-window">
                <div className="lp-window-bar">
                  <span className="lp-dots" aria-hidden="true"><span /><span /><span /></span>
                  <span className="mono">reports.py</span>
                  <span className="lp-window-note">Example</span>
                </div>
                <CodeBlock code={HERO_CODE} language="python" flaggedLines={[4]} />
              </div>
              <figcaption className="lp-float-card">
                <span className="lp-float-head">
                  <SeverityBadge severity="high" />
                  <span className="lp-float-title">Shell command built from user input</span>
                  <span className="mono lp-finding-line">line 4</span>
                </span>
                <span className="lp-detail-head">
                  <ConfidencePill value={80} />
                  <span className="lp-sources-text">AI + Semgrep + Bandit</span>
                </span>
                <span className="lp-float-fix"><span>Fix</span><code>subprocess.run(["zip", "out.zip", name])</code></span>
              </figcaption>
            </figure>
          </div>
        </section>

        <section className="lp-facts lp-reveal" aria-label="MergeMind at a glance">
          <div className="lp-container lp-facts-grid">
            {FACTS.map(([value, label]) => (
              <div key={label} className="lp-fact">
                <span className="lp-fact-value">{value}</span>
                <span className="lp-fact-label">{label}</span>
              </div>
            ))}
          </div>
        </section>

        <section id="features" className="lp-section lp-reveal" aria-labelledby="features-title">
          <div className="lp-container">
            <p className="lp-eyebrow">Features</p>
            <h2 id="features-title" className="lp-section-title">Everything a review needs to teach</h2>
            <p className="lp-section-sub">Findings you can trust, explanations you can learn from, and a record of what keeps coming up.</p>
            <ul className="lp-feature-grid">
              {FEATURES.map((feature) => (
                <li key={feature.title} className="lp-feature">
                  <span className="lp-feature-icon"><Icon name={feature.icon} size={20} /></span>
                  <h3>{feature.title}</h3>
                  <p>{feature.text}</p>
                  <FeatureVisual kind={feature.visual} />
                </li>
              ))}
            </ul>
          </div>
        </section>

        <section id="how-it-works" className="lp-section lp-reveal" aria-labelledby="how-title">
          <div className="lp-container">
            <p className="lp-eyebrow">How it works</p>
            <h2 id="how-title" className="lp-section-title">From code to understanding in three steps</h2>
            <ol className="lp-steps">
              {STEPS.map(([title, text], index) => (
                <li key={title} className="lp-step">
                  <span className="lp-step-number">{index + 1}</span>
                  <h3>{title}</h3>
                  <p>{text}</p>
                </li>
              ))}
            </ol>
          </div>
        </section>

        <section id="sample" className="lp-section lp-reveal" aria-labelledby="sample-title">
          <div className="lp-container">
            <p className="lp-eyebrow">Sample review</p>
            <h2 id="sample-title" className="lp-section-title">See what a review looks like</h2>
            <p className="lp-section-sub">A fictional file with three planted mistakes. Pick a finding to see its line, evidence and fix.</p>
            <SampleReview />
          </div>
        </section>

        <section className="lp-cta lp-reveal" aria-labelledby="cta-title">
          <div className="lp-container">
          <div className="lp-cta-inner">
            <div>
              <h2 id="cta-title">Have an invite?</h2>
              <p>Sign in to review code, review pull requests and track what you learn.</p>
            </div>
            <button type="button" className="btn btn-primary btn-lg" onClick={onSignIn}>
              Sign in <Icon name="arrowRight" size={18} />
            </button>
          </div>
          </div>
        </section>
      </main>

      <footer className="lp-footer">
        <div className="lp-container lp-footer-inner">
          <span className="lp-brand lp-brand-small">
            <span className="brand-mark"><Icon name="logo" size={14} strokeWidth={2} /></span>
            MergeMind
          </span>
          <span className="lp-small">A university capstone project. Examples on this page use fictional code. Don&apos;t submit private code: selected code is sent to an AI provider.</span>
        </div>
      </footer>
    </div>
  )
}
