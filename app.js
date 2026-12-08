/* ============================================================
   MathDerive — App Logic
   ============================================================ */

"use strict";

/* ── State ────────────────────────────────────────────────── */
let currentMode = 'derivative';

/* ── DOM refs ─────────────────────────────────────────────── */
const inputEl      = document.getElementById('equation-input');
const previewEl    = document.getElementById('math-preview');
const previewRow   = document.getElementById('preview-row');
const resultsEl    = document.getElementById('results-section');
const stepsEl      = document.getElementById('steps-container');
const finalMathEl  = document.getElementById('final-math');
const finalBoxEl   = document.getElementById('final-answer-box');
const titleEl      = document.getElementById('results-title');
const problemEl    = document.getElementById('problem-statement');
const toastEl      = document.getElementById('toast');

/* ── Mode Buttons ─────────────────────────────────────────── */
document.querySelectorAll('.mode-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.mode-btn').forEach(b => b.classList.remove('active'));
    btn.classList.add('active');
    currentMode = btn.dataset.mode;
    updateSolveButtonLabel();
    updatePreview();
  });
});

function updateSolveButtonLabel() {
  const labels = {
    derivative: { text: 'Derive',    hint: 'd/dx[f(x)]' },
    integral:   { text: 'Integrate', hint: '∫f(x) dx' },
    simplify:   { text: 'Simplify',  hint: 'Simplify' },
    solve:      { text: 'Solve',     hint: 'f(x) = 0' },
  };
  const l = labels[currentMode];
  document.querySelector('.btn-text').textContent = l.text;
  document.querySelector('.label-icon').textContent = l.hint;
}

/* ── Live Preview ─────────────────────────────────────────── */
inputEl.addEventListener('input', updatePreview);
inputEl.addEventListener('keydown', e => { if (e.key === 'Enter') handleSolve(); });

function updatePreview() {
  const raw = inputEl.value.trim();
  if (!raw) { previewEl.textContent = ''; return; }
  try {
    const latex = toPreviewLatex(raw);
    katex.render(latex, previewEl, { throwOnError: false, strict: false });
  } catch(e) {
    previewEl.textContent = raw;
  }
}

/* Convert input text to LaTeX for preview (best-effort) */
function toPreviewLatex(str) {
  return str
    .replace(/\*\*/g, '^')
    .replace(/sqrt\(([^)]+)\)/g, '\\sqrt{$1}')
    .replace(/\bsin\(/g,    '\\sin(')
    .replace(/\bcos\(/g,    '\\cos(')
    .replace(/\btan\(/g,    '\\tan(')
    .replace(/\bln\(/g,     '\\ln(')
    .replace(/\blog\(/g,    '\\log(')
    .replace(/\bexp\(/g,    'e^{')
    .replace(/\barcsin\(/g, '\\arcsin(')
    .replace(/\barccos\(/g, '\\arccos(')
    .replace(/\barctan\(/g, '\\arctan(')
    .replace(/\be\^/g,      'e^')
    .replace(/\*/g,         ' \\cdot ')
    .replace(/\^(\w+)/g,    '^{$1}');
}

/* ── Example chips ────────────────────────────────────────── */
window.setExample = function(expr, mode) {
  inputEl.value = expr;
  // Switch to the relevant mode
  document.querySelectorAll('.mode-btn').forEach(b => {
    b.classList.toggle('active', b.dataset.mode === mode);
  });
  currentMode = mode;
  updateSolveButtonLabel();
  updatePreview();
  inputEl.focus();
};

/* ── Main Solve Handler ───────────────────────────────────── */
window.handleSolve = function() {
  const raw = inputEl.value.trim();
  if (!raw) {
    showToast('⚠️ Please enter an equation first');
    inputEl.focus();
    return;
  }

  // Show loading
  resultsEl.style.display = 'block';
  stepsEl.innerHTML = `<div class="loading-spinner"><div class="spinner"></div>Computing step-by-step derivation…</div>`;
  finalBoxEl.style.display = 'none';
  resultsEl.scrollIntoView({ behavior: 'smooth', block: 'start' });

  // Slight delay so the spinner renders before heavy computation
  setTimeout(() => {
    try {
      const { steps, finalLatex } = MathEngine.run(raw, currentMode);
      renderResults(raw, steps, finalLatex);
    } catch(err) {
      stepsEl.innerHTML = `<div class="loading-spinner" style="color:var(--yellow)">⚠️ ${err.message}</div>`;
    }
  }, 80);
};

/* ── Render Results ───────────────────────────────────────── */
function renderResults(raw, steps, finalLatex) {
  // Title
  const modeLabels = {
    derivative: '∂  Step-by-Step Derivative',
    integral:   '∫  Step-by-Step Integral',
    simplify:   '≡  Step-by-Step Simplification',
    solve:      '✕  Step-by-Step Solution',
  };
  titleEl.textContent = modeLabels[currentMode] || 'Step-by-Step Derivation';

  // Problem statement
  const modeVerbs = {
    derivative: 'Find the derivative of',
    integral:   'Evaluate the integral of',
    simplify:   'Simplify the expression',
    solve:      'Solve for x:',
  };
  problemEl.innerHTML = `<strong>${modeVerbs[currentMode]}</strong> &nbsp;`;
  const pMath = document.createElement('span');
  try {
    katex.render(toPreviewLatex(raw), pMath, { throwOnError: false, strict: false });
  } catch(e) { pMath.textContent = raw; }
  problemEl.appendChild(pMath);

  // Steps
  stepsEl.innerHTML = '';
  steps.forEach((step, idx) => renderStep(step, idx + 1));

  // Final Answer
  finalBoxEl.style.display = 'block';
  try {
    katex.render(finalLatex, finalMathEl, { displayMode: true, throwOnError: false, strict: false });
  } catch(e) {
    finalMathEl.textContent = finalLatex;
  }
}

function renderStep(step, num) {
  const card = document.createElement('div');
  card.className = 'step-card';

  // Number bubble
  const numEl = document.createElement('div');
  numEl.className = 'step-number';
  numEl.textContent = num;

  // Body
  const body = document.createElement('div');
  body.className = 'step-body';

  // Rule tag
  const tag = document.createElement('div');
  tag.className = `step-rule-tag ${step.tagClass}`;
  tag.innerHTML = `<span>⚡</span> ${step.rule}`;
  body.appendChild(tag);

  // Explanation
  const expEl = document.createElement('div');
  expEl.className = 'step-explanation';
  expEl.innerHTML = step.explanation;
  body.appendChild(expEl);

  // Formula box (the rule/formula used)
  if (step.formula) {
    const formulaBox = document.createElement('div');
    formulaBox.className = 'step-formula-box';
    const fLabel = document.createElement('div');
    fLabel.className = 'formula-label';
    fLabel.textContent = 'Rule / Formula Used';
    formulaBox.appendChild(fLabel);
    const fMath = document.createElement('span');
    try {
      katex.render(step.formula, fMath, { displayMode: false, throwOnError: false, strict: false });
    } catch(e) { fMath.textContent = step.formula; }
    formulaBox.appendChild(fMath);
    body.appendChild(formulaBox);
  }

  // Math result
  const resultBox = document.createElement('div');
  resultBox.className = 'step-math-result';
  try {
    katex.render(step.result, resultBox, { displayMode: true, throwOnError: false, strict: false });
  } catch(e) { resultBox.textContent = step.result; }
  body.appendChild(resultBox);

  card.appendChild(numEl);
  card.appendChild(body);
  stepsEl.appendChild(card);
}

/* ── Render Reference Formulas ────────────────────────────── */
document.querySelectorAll('.rule-formula[data-formula]').forEach(el => {
  const latex = el.dataset.formula;
  try {
    katex.render(latex, el, { throwOnError: false, strict: false });
  } catch(e) { el.textContent = latex; }
});

/* ── Copy Results ─────────────────────────────────────────── */
window.copyResults = function() {
  const lines = [];
  document.querySelectorAll('.step-card').forEach((card, i) => {
    const rule = card.querySelector('.step-rule-tag')?.textContent?.trim() || '';
    const exp  = card.querySelector('.step-explanation')?.textContent?.trim() || '';
    const res  = card.querySelector('.step-math-result')?.textContent?.trim() || '';
    lines.push(`Step ${i+1} — ${rule}\n  ${exp}\n  → ${res}`);
  });
  const final = finalMathEl?.textContent?.trim() || '';
  if (final) lines.push(`\nFinal Answer: ${final}`);
  navigator.clipboard.writeText(lines.join('\n\n')).then(() => {
    showToast('✅ Steps copied to clipboard!');
  }).catch(() => {
    showToast('⚠️ Could not copy — try manually');
  });
};

/* ── Clear Results ────────────────────────────────────────── */
window.clearResults = function() {
  resultsEl.style.display = 'none';
  inputEl.value = '';
  previewEl.textContent = '';
  inputEl.focus();
};

/* ── Toast ────────────────────────────────────────────────── */
let toastTimer = null;
function showToast(msg) {
  toastEl.textContent = msg;
  toastEl.classList.add('show');
  if (toastTimer) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastEl.classList.remove('show'), 2800);
}

/* ── Init ─────────────────────────────────────────────────── */
updateSolveButtonLabel();
inputEl.focus();
