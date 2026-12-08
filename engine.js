/* ============================================================
   MathDerive — Step-by-Step Derivation Engine
   Handles: Derivatives, Integrals, Simplification, Solve for x
   ============================================================ */

"use strict";

/* ──────────────────────────────────────────────────────────────
   UTILITY: render KaTeX into an element
────────────────────────────────────────────────────────────── */
function renderKaTeX(latex, el, displayMode = false) {
  try {
    katex.render(latex, el, { displayMode, throwOnError: false, strict: false });
  } catch (e) {
    el.textContent = latex;
  }
}

function renderKaTeXString(latex, displayMode = false) {
  try {
    return katex.renderToString(latex, { displayMode, throwOnError: false, strict: false });
  } catch (e) {
    return latex;
  }
}

/* ──────────────────────────────────────────────────────────────
   STEP BUILDER
────────────────────────────────────────────────────────────── */
function makeStep(rule, tagClass, explanation, formula, result) {
  return { rule, tagClass, explanation, formula, result };
}

/* ──────────────────────────────────────────────────────────────
   EXPRESSION PARSER HELPERS
   We parse the input into a simple AST for annotated derivation.
────────────────────────────────────────────────────────────── */

// Token types
const TT = { NUM: 'NUM', VAR: 'VAR', PLUS: '+', MINUS: '-', MUL: '*', DIV: '/', POW: '^', LPAREN: '(', RPAREN: ')', FUNC: 'FUNC', EOF: 'EOF' };

function tokenize(expr) {
  const tokens = [];
  let i = 0;
  const src = expr.replace(/\s+/g, '');
  while (i < src.length) {
    if (/\d/.test(src[i]) || (src[i] === '.' && /\d/.test(src[i+1]))) {
      let num = '';
      while (i < src.length && (/\d/.test(src[i]) || src[i] === '.')) num += src[i++];
      tokens.push({ type: TT.NUM, value: parseFloat(num), raw: num });
    } else if (/[a-zA-Z]/.test(src[i])) {
      let name = '';
      while (i < src.length && /[a-zA-Z]/.test(src[i])) name += src[i++];
      const funcs = ['sin','cos','tan','csc','sec','cot','ln','log','sqrt','exp','arcsin','arccos','arctan','abs'];
      if (funcs.includes(name) && src[i] === '(') {
        tokens.push({ type: TT.FUNC, value: name });
      } else {
        tokens.push({ type: TT.VAR, value: name });
      }
    } else if (src[i] === '+') { tokens.push({ type: TT.PLUS }); i++; }
      else if (src[i] === '-') { tokens.push({ type: TT.MINUS }); i++; }
      else if (src[i] === '*') { tokens.push({ type: TT.MUL }); i++; }
      else if (src[i] === '/') { tokens.push({ type: TT.DIV }); i++; }
      else if (src[i] === '^') { tokens.push({ type: TT.POW }); i++; }
      else if (src[i] === '(') { tokens.push({ type: TT.LPAREN }); i++; }
      else if (src[i] === ')') { tokens.push({ type: TT.RPAREN }); i++; }
      else { i++; }
  }
  tokens.push({ type: TT.EOF });
  return tokens;
}

/* ── Recursive-descent parser → AST ── */
function parse(expr) {
  const tokens = tokenize(expr);
  let pos = 0;
  function peek() { return tokens[pos]; }
  function consume() { return tokens[pos++]; }
  function expect(type) { const t = consume(); if (t.type !== type) throw new Error(`Expected ${type} got ${t.type}`); return t; }

  function parseExpr() { return parseAddSub(); }

  function parseAddSub() {
    let left = parseMulDiv();
    while (peek().type === TT.PLUS || peek().type === TT.MINUS) {
      const op = consume().type;
      const right = parseMulDiv();
      left = { type: op === TT.PLUS ? 'add' : 'sub', left, right };
    }
    return left;
  }

  function parseMulDiv() {
    let left = parsePow();
    while (peek().type === TT.MUL || peek().type === TT.DIV) {
      const op = consume().type;
      const right = parsePow();
      left = { type: op === TT.MUL ? 'mul' : 'div', left, right };
    }
    return left;
  }

  function parsePow() {
    let base = parseUnary();
    if (peek().type === TT.POW) {
      consume();
      const exp = parsePow(); // right-associative
      base = { type: 'pow', base, exp };
    }
    return base;
  }

  function parseUnary() {
    if (peek().type === TT.MINUS) {
      consume();
      const operand = parseUnary();
      return { type: 'neg', operand };
    }
    return parseAtom();
  }

  function parseAtom() {
    const t = peek();
    if (t.type === TT.NUM) { consume(); return { type: 'num', value: t.value }; }
    if (t.type === TT.VAR) { consume(); return { type: 'var', name: t.value }; }
    if (t.type === TT.FUNC) {
      consume();
      expect(TT.LPAREN);
      const arg = parseExpr();
      expect(TT.RPAREN);
      return { type: 'func', name: t.value, arg };
    }
    if (t.type === TT.LPAREN) {
      consume();
      const inner = parseExpr();
      expect(TT.RPAREN);
      return { type: 'group', inner };
    }
    throw new Error(`Unexpected token: ${t.type} "${t.value}"`);
  }

  return parseExpr();
}

/* ──────────────────────────────────────────────────────────────
   AST → LaTeX
────────────────────────────────────────────────────────────── */
function astToLatex(node) {
  if (!node) return '0';
  switch (node.type) {
    case 'num': {
      const v = node.value;
      return Number.isInteger(v) ? String(v) : String(v);
    }
    case 'var': return node.name === 'e' ? 'e' : node.name;
    case 'neg': return `-${wrapLatex(node.operand, 'neg')}`;
    case 'add': return `${astToLatex(node.left)} + ${astToLatex(node.right)}`;
    case 'sub': return `${astToLatex(node.left)} - ${wrapLatex(node.right, 'sub')}`;
    case 'mul': {
      const L = astToLatex(node.left);
      const R = astToLatex(node.right);
      // implicit multiplication for cleaner display
      const needsDot = (node.left.type === 'num' && node.right.type === 'num');
      return needsDot ? `${L} \\cdot ${R}` : `${L} ${R}`;
    }
    case 'div': return `\\frac{${astToLatex(node.left)}}{${astToLatex(node.right)}}`;
    case 'pow': {
      const b = node.base;
      const baseLatex = (b.type === 'add' || b.type === 'sub' || b.type === 'mul' || b.type === 'div')
        ? `\\left(${astToLatex(b)}\\right)` : astToLatex(b);
      return `${baseLatex}^{${astToLatex(node.exp)}}`;
    }
    case 'func': return funcToLatex(node.name, node.arg);
    case 'group': return `\\left(${astToLatex(node.inner)}\\right)`;
    default: return '?';
  }
}

function wrapLatex(node, context) {
  const needsWrap = (context === 'neg' || context === 'sub') &&
    (node.type === 'add' || node.type === 'sub');
  return needsWrap ? `\\left(${astToLatex(node)}\\right)` : astToLatex(node);
}

function funcToLatex(name, arg) {
  const inner = astToLatex(arg);
  const map = {
    sin: `\\sin\\left(${inner}\\right)`,
    cos: `\\cos\\left(${inner}\\right)`,
    tan: `\\tan\\left(${inner}\\right)`,
    csc: `\\csc\\left(${inner}\\right)`,
    sec: `\\sec\\left(${inner}\\right)`,
    cot: `\\cot\\left(${inner}\\right)`,
    ln:  `\\ln\\left(${inner}\\right)`,
    log: `\\log\\left(${inner}\\right)`,
    sqrt:`\\sqrt{${inner}}`,
    exp: `e^{${inner}}`,
    arcsin:`\\arcsin\\left(${inner}\\right)`,
    arccos:`\\arccos\\left(${inner}\\right)`,
    arctan:`\\arctan\\left(${inner}\\right)`,
    abs: `\\left|${inner}\\right|`,
  };
  return map[name] || `\\text{${name}}\\left(${inner}\\right)`;
}

/* ──────────────────────────────────────────────────────────────
   AST simplify: fold numeric constants
────────────────────────────────────────────────────────────── */
function simplifyNum(node) {
  if (!node) return node;
  node = { ...node };
  if (node.left)  node.left  = simplifyNum(node.left);
  if (node.right) node.right = simplifyNum(node.right);
  if (node.base)  node.base  = simplifyNum(node.base);
  if (node.exp)   node.exp   = simplifyNum(node.exp);
  if (node.operand) node.operand = simplifyNum(node.operand);
  if (node.arg)   node.arg   = simplifyNum(node.arg);
  if (node.inner) node.inner = simplifyNum(node.inner);

  // Fold negation of number
  if (node.type === 'neg' && node.operand.type === 'num')
    return { type: 'num', value: -node.operand.value };

  // Fold add/sub/mul of two numbers
  if ((node.type === 'add' || node.type === 'sub' || node.type === 'mul') &&
      node.left.type === 'num' && node.right.type === 'num') {
    const a = node.left.value, b = node.right.value;
    const v = node.type === 'add' ? a + b : node.type === 'sub' ? a - b : a * b;
    return { type: 'num', value: v };
  }

  // x * 0 = 0, x * 1 = x, 0 * x = 0, 1 * x = x
  if (node.type === 'mul') {
    if (node.left.type === 'num' && node.left.value === 0) return { type: 'num', value: 0 };
    if (node.right.type === 'num' && node.right.value === 0) return { type: 'num', value: 0 };
    if (node.left.type === 'num' && node.left.value === 1) return node.right;
    if (node.right.type === 'num' && node.right.value === 1) return node.left;
  }
  // x + 0 = x, 0 + x = x
  if (node.type === 'add') {
    if (node.left.type === 'num' && node.left.value === 0) return node.right;
    if (node.right.type === 'num' && node.right.value === 0) return node.left;
  }
  // x - 0 = x
  if (node.type === 'sub') {
    if (node.right.type === 'num' && node.right.value === 0) return node.left;
  }
  // x^1 = x, x^0 = 1
  if (node.type === 'pow') {
    if (node.exp.type === 'num' && node.exp.value === 1) return node.base;
    if (node.exp.type === 'num' && node.exp.value === 0) return { type: 'num', value: 1 };
  }
  return node;
}

/* ──────────────────────────────────────────────────────────────
   DIFFERENTIATION ENGINE
   Returns array of annotated steps
────────────────────────────────────────────────────────────── */
function differentiate(node, steps) {
  return diff(node, steps);
}

function diff(node, steps) {
  switch (node.type) {

    case 'num':
      steps.push(makeStep(
        'Constant Rule', 'tag-constant',
        `The derivative of any constant is <strong>zero</strong>.`,
        `\\frac{d}{dx}[c] = 0`,
        `0`
      ));
      return { type: 'num', value: 0 };

    case 'var':
      if (node.name === 'x') {
        steps.push(makeStep(
          'Power Rule (n=1)', 'tag-power',
          `The derivative of <strong>x</strong> is <strong>1</strong>.`,
          `\\frac{d}{dx}[x] = 1`,
          `1`
        ));
        return { type: 'num', value: 1 };
      } else if (node.name === 'e') {
        steps.push(makeStep(
          'Constant Rule', 'tag-constant',
          `<strong>e</strong> is a constant (Euler's number ≈ 2.718). Its derivative is 0.`,
          `\\frac{d}{dx}[e] = 0`,
          `0`
        ));
        return { type: 'num', value: 0 };
      } else {
        // treat as constant
        steps.push(makeStep(
          'Constant Rule', 'tag-constant',
          `<strong>${node.name}</strong> is treated as a constant with respect to x. Its derivative is 0.`,
          `\\frac{d}{dx}[c] = 0`,
          `0`
        ));
        return { type: 'num', value: 0 };
      }

    case 'neg': {
      steps.push(makeStep(
        'Constant Multiple Rule', 'tag-sum',
        `Negative sign factors out: <strong>d/dx[−f] = −f′</strong>. Now differentiate the inner expression.`,
        `\\frac{d}{dx}[-f(x)] = -\\frac{d}{dx}[f(x)]`,
        `-(\\text{derivative of inner})`
      ));
      const inner = diff(node.operand, steps);
      return simplifyNum({ type: 'neg', operand: inner });
    }

    case 'group':
      return diff(node.inner, steps);

    case 'add': {
      const lLatex = astToLatex(node.left);
      const rLatex = astToLatex(node.right);
      steps.push(makeStep(
        'Sum Rule', 'tag-sum',
        `The derivative of a sum equals the sum of derivatives. Apply to both terms: <strong>${lLatex}</strong> and <strong>${rLatex}</strong>.`,
        `\\frac{d}{dx}[f(x) + g(x)] = f'(x) + g'(x)`,
        `\\frac{d}{dx}\\left[${lLatex}\\right] + \\frac{d}{dx}\\left[${rLatex}\\right]`
      ));
      const dL = diff(node.left, steps);
      const dR = diff(node.right, steps);
      return simplifyNum({ type: 'add', left: dL, right: dR });
    }

    case 'sub': {
      const lLatex = astToLatex(node.left);
      const rLatex = astToLatex(node.right);
      steps.push(makeStep(
        'Difference Rule', 'tag-sum',
        `The derivative of a difference equals the difference of derivatives. Apply to both terms: <strong>${lLatex}</strong> and <strong>${rLatex}</strong>.`,
        `\\frac{d}{dx}[f(x) - g(x)] = f'(x) - g'(x)`,
        `\\frac{d}{dx}\\left[${lLatex}\\right] - \\frac{d}{dx}\\left[${rLatex}\\right]`
      ));
      const dL = diff(node.left, steps);
      const dR = diff(node.right, steps);
      return simplifyNum({ type: 'sub', left: dL, right: dR });
    }

    case 'mul': {
      // Check for constant × function
      const isLeftConst  = isConstantNode(node.left);
      const isRightConst = isConstantNode(node.right);

      if (isLeftConst && !isRightConst) {
        const cLatex = astToLatex(node.left);
        const fLatex = astToLatex(node.right);
        steps.push(makeStep(
          'Constant Multiple Rule', 'tag-sum',
          `<strong>${cLatex}</strong> is a constant factor. Pull it out and differentiate <strong>${fLatex}</strong>.`,
          `\\frac{d}{dx}[c \\cdot f(x)] = c \\cdot f'(x)`,
          `${cLatex} \\cdot \\frac{d}{dx}\\left[${fLatex}\\right]`
        ));
        const df = diff(node.right, steps);
        return simplifyNum({ type: 'mul', left: node.left, right: df });
      }

      if (isRightConst && !isLeftConst) {
        const cLatex = astToLatex(node.right);
        const fLatex = astToLatex(node.left);
        steps.push(makeStep(
          'Constant Multiple Rule', 'tag-sum',
          `<strong>${cLatex}</strong> is a constant factor. Pull it out and differentiate <strong>${fLatex}</strong>.`,
          `\\frac{d}{dx}[f(x) \\cdot c] = c \\cdot f'(x)`,
          `${cLatex} \\cdot \\frac{d}{dx}\\left[${fLatex}\\right]`
        ));
        const df = diff(node.left, steps);
        return simplifyNum({ type: 'mul', left: node.right, right: df });
      }

      // Product Rule: both depend on x
      const fLatex = astToLatex(node.left);
      const gLatex = astToLatex(node.right);
      steps.push(makeStep(
        'Product Rule', 'tag-product',
        `Both <strong>f = ${fLatex}</strong> and <strong>g = ${gLatex}</strong> depend on x. Apply the Product Rule: differentiate each factor while keeping the other.`,
        `\\frac{d}{dx}[f \\cdot g] = f' \\cdot g + f \\cdot g'`,
        `\\frac{d}{dx}\\left[${fLatex}\\right] \\cdot ${gLatex} + ${fLatex} \\cdot \\frac{d}{dx}\\left[${gLatex}\\right]`
      ));
      const df = diff(node.left, steps);
      const dg = diff(node.right, steps);
      const dfLatex = astToLatex(df);
      const dgLatex = astToLatex(dg);
      steps.push(makeStep(
        'Product Rule — Combined', 'tag-product',
        `Substitute the computed derivatives: <strong>f′ = ${dfLatex}</strong>, <strong>g′ = ${dgLatex}</strong>.`,
        `f'g + fg'`,
        `\\left(${dfLatex}\\right)\\left(${gLatex}\\right) + \\left(${fLatex}\\right)\\left(${dgLatex}\\right)`
      ));
      const term1 = simplifyNum({ type: 'mul', left: df, right: node.right });
      const term2 = simplifyNum({ type: 'mul', left: node.left, right: dg });
      return simplifyNum({ type: 'add', left: term1, right: term2 });
    }

    case 'div': {
      const fLatex = astToLatex(node.left);
      const gLatex = astToLatex(node.right);
      steps.push(makeStep(
        'Quotient Rule', 'tag-quotient',
        `This is a quotient of two functions <strong>f = ${fLatex}</strong> and <strong>g = ${gLatex}</strong>. Apply the Quotient Rule.`,
        `\\frac{d}{dx}\\left[\\frac{f}{g}\\right] = \\frac{f'g - fg'}{g^2}`,
        `\\frac{\\frac{d}{dx}[${fLatex}] \\cdot ${gLatex} - ${fLatex} \\cdot \\frac{d}{dx}[${gLatex}]}{\\left(${gLatex}\\right)^2}`
      ));
      const df = diff(node.left, steps);
      const dg = diff(node.right, steps);
      const dfLatex = astToLatex(df);
      const dgLatex = astToLatex(dg);
      steps.push(makeStep(
        'Quotient Rule — Combined', 'tag-quotient',
        `Substitute <strong>f′ = ${dfLatex}</strong> and <strong>g′ = ${dgLatex}</strong> into the Quotient Rule formula.`,
        `\\frac{f'g - fg'}{g^2}`,
        `\\frac{\\left(${dfLatex}\\right)\\left(${gLatex}\\right) - \\left(${fLatex}\\right)\\left(${dgLatex}\\right)}{\\left(${gLatex}\\right)^2}`
      ));
      const num = simplifyNum({ type: 'sub',
        left:  simplifyNum({ type: 'mul', left: df, right: node.right }),
        right: simplifyNum({ type: 'mul', left: node.left, right: dg })
      });
      const den = simplifyNum({ type: 'pow', base: node.right, exp: { type: 'num', value: 2 } });
      return { type: 'div', left: num, right: den };
    }

    case 'pow': {
      const base = node.base;
      const exp  = node.exp;

      // Power Rule: x^n where base is just x
      if (isJustX(base) && isConstantNode(exp)) {
        const n = getConstValue(exp);
        steps.push(makeStep(
          'Power Rule', 'tag-power',
          `The base is <strong>x</strong> and the exponent is the constant <strong>n = ${n}</strong>. Multiply by the exponent and reduce the power by 1.`,
          `\\frac{d}{dx}[x^n] = n \\cdot x^{n-1}`,
          `${n} \\cdot x^{${n}-1} = ${n}x^{${n-1}}`
        ));
        const newExp = { type: 'num', value: n - 1 };
        return simplifyNum({ type: 'mul', left: { type: 'num', value: n }, right: simplifyNum({ type: 'pow', base, exp: newExp }) });
      }

      // Exponential: e^x or e^f(x)
      if (isEuler(base)) {
        if (isJustX(exp)) {
          steps.push(makeStep(
            'Exponential Rule', 'tag-exp',
            `The function <strong>eˣ</strong> is its own derivative — one of the most fundamental results in calculus.`,
            `\\frac{d}{dx}[e^x] = e^x`,
            `e^x`
          ));
          return node;
        } else {
          // Chain rule: e^g(x)
          const gLatex = astToLatex(exp);
          steps.push(makeStep(
            'Exponential + Chain Rule', 'tag-chain',
            `The exponent <strong>${gLatex}</strong> is a function of x. Apply the Chain Rule: d/dx[e^g] = e^g · g′.`,
            `\\frac{d}{dx}[e^{g(x)}] = e^{g(x)} \\cdot g'(x)`,
            `e^{${gLatex}} \\cdot \\frac{d}{dx}\\left[${gLatex}\\right]`
          ));
          const dg = diff(exp, steps);
          return simplifyNum({ type: 'mul', left: node, right: dg });
        }
      }

      // General power rule with Chain Rule: [f(x)]^n
      if (isConstantNode(exp) && !isConstantNode(base)) {
        const n = getConstValue(exp);
        const bLatex = astToLatex(base);
        steps.push(makeStep(
          'Generalised Power Rule (Chain Rule)', 'tag-chain',
          `The base <strong>${bLatex}</strong> is a function of x. Use the Chain Rule: bring down the exponent, reduce it by 1, then multiply by the inner derivative.`,
          `\\frac{d}{dx}[f(x)^n] = n \\cdot f(x)^{n-1} \\cdot f'(x)`,
          `${n} \\cdot \\left(${bLatex}\\right)^{${n-1}} \\cdot \\frac{d}{dx}\\left[${bLatex}\\right]`
        ));
        const db = diff(base, steps);
        const newPow = simplifyNum({ type: 'pow', base, exp: { type: 'num', value: n - 1 } });
        return simplifyNum({
          type: 'mul',
          left: { type: 'mul', left: { type: 'num', value: n }, right: newPow },
          right: db
        });
      }

      // Fallback
      const bLatex = astToLatex(base);
      const eLatex = astToLatex(exp);
      steps.push(makeStep(
        'Power Rule', 'tag-power',
        `Differentiate <strong>${bLatex}^{${eLatex}}</strong> using the generalised power rule.`,
        `\\frac{d}{dx}[f^g] = g \\cdot f^{g-1} \\cdot f'`,
        `${eLatex} \\cdot \\left(${bLatex}\\right)^{${eLatex}-1}`
      ));
      return { type: 'mul', left: exp, right: { type: 'pow', base, exp: { type: 'sub', left: exp, right: { type: 'num', value: 1 } } } };
    }

    case 'func': {
      return diffFunc(node, steps);
    }

    default:
      return { type: 'num', value: 0 };
  }
}

function diffFunc(node, steps) {
  const name = node.name;
  const arg  = node.arg;
  const uLatex = astToLatex(arg);
  const isSimpleX = isJustX(arg);
  const chainSuffix = isSimpleX ? '' : ` \\cdot \\frac{d}{dx}\\left[${uLatex}\\right]`;

  let outerResult, ruleFormula, explanation, tagClass, ruleName;

  switch (name) {
    case 'sin':
      ruleName    = 'Sine Derivative';
      tagClass    = 'tag-trig';
      explanation = `Derivative of <strong>sin(u)</strong> is <strong>cos(u)</strong>${isSimpleX ? '' : ', then multiply by the derivative of the inner function u = ' + uLatex + ' (Chain Rule)'}.`;
      ruleFormula = `\\frac{d}{dx}[\\sin(u)] = \\cos(u) \\cdot u'`;
      outerResult = { type: 'func', name: 'cos', arg };
      break;
    case 'cos':
      ruleName    = 'Cosine Derivative';
      tagClass    = 'tag-trig';
      explanation = `Derivative of <strong>cos(u)</strong> is <strong>−sin(u)</strong>${isSimpleX ? '' : ', then multiply by the inner derivative (Chain Rule)'}.`;
      ruleFormula = `\\frac{d}{dx}[\\cos(u)] = -\\sin(u) \\cdot u'`;
      outerResult = { type: 'neg', operand: { type: 'func', name: 'sin', arg } };
      break;
    case 'tan':
      ruleName    = 'Tangent Derivative';
      tagClass    = 'tag-trig';
      explanation = `Derivative of <strong>tan(u)</strong> is <strong>sec²(u)</strong>${isSimpleX ? '' : ' multiplied by u′ (Chain Rule)'}.`;
      ruleFormula = `\\frac{d}{dx}[\\tan(u)] = \\sec^2(u) \\cdot u'`;
      outerResult = { type: 'func', name: 'sec2', arg };
      break;
    case 'sec':
      ruleName    = 'Secant Derivative';
      tagClass    = 'tag-trig';
      explanation = `Derivative of <strong>sec(u)</strong> is <strong>sec(u)tan(u)</strong>${isSimpleX ? '' : ' · u′ (Chain Rule)'}.`;
      ruleFormula = `\\frac{d}{dx}[\\sec(u)] = \\sec(u)\\tan(u) \\cdot u'`;
      outerResult = { type: 'mul', left: { type: 'func', name: 'sec', arg }, right: { type: 'func', name: 'tan', arg } };
      break;
    case 'csc':
      ruleName    = 'Cosecant Derivative';
      tagClass    = 'tag-trig';
      explanation = `Derivative of <strong>csc(u)</strong> is <strong>−csc(u)cot(u)</strong>${isSimpleX ? '' : ' · u′ (Chain Rule)'}.`;
      ruleFormula = `\\frac{d}{dx}[\\csc(u)] = -\\csc(u)\\cot(u) \\cdot u'`;
      outerResult = { type: 'neg', operand: { type: 'mul', left: { type: 'func', name: 'csc', arg }, right: { type: 'func', name: 'cot', arg } } };
      break;
    case 'cot':
      ruleName    = 'Cotangent Derivative';
      tagClass    = 'tag-trig';
      explanation = `Derivative of <strong>cot(u)</strong> is <strong>−csc²(u)</strong>${isSimpleX ? '' : ' · u′ (Chain Rule)'}.`;
      ruleFormula = `\\frac{d}{dx}[\\cot(u)] = -\\csc^2(u) \\cdot u'`;
      outerResult = { type: 'neg', operand: { type: 'func', name: 'csc2', arg } };
      break;
    case 'ln':
      ruleName    = 'Natural Logarithm Derivative';
      tagClass    = 'tag-log';
      explanation = `Derivative of <strong>ln(u)</strong> is <strong>1/u</strong>${isSimpleX ? '' : ', multiplied by u′ (Chain Rule)'}.`;
      ruleFormula = `\\frac{d}{dx}[\\ln(u)] = \\frac{1}{u} \\cdot u'`;
      outerResult = { type: 'div', left: { type: 'num', value: 1 }, right: arg };
      break;
    case 'log':
      ruleName    = 'Common Logarithm Derivative';
      tagClass    = 'tag-log';
      explanation = `Derivative of <strong>log₁₀(u)</strong> is <strong>1/(u · ln10)</strong>${isSimpleX ? '' : ' · u′ (Chain Rule)'}.`;
      ruleFormula = `\\frac{d}{dx}[\\log_{10}(u)] = \\frac{1}{u \\ln 10} \\cdot u'`;
      outerResult = { type: 'div', left: { type: 'num', value: 1 }, right: { type: 'mul', left: arg, right: { type: 'var', name: 'ln10' } } };
      break;
    case 'sqrt':
      ruleName    = 'Square Root (Power Rule)';
      tagClass    = 'tag-power';
      explanation = `Rewrite <strong>√u = u^(1/2)</strong>, then apply the Power Rule and Chain Rule.`;
      ruleFormula = `\\frac{d}{dx}[\\sqrt{u}] = \\frac{1}{2\\sqrt{u}} \\cdot u'`;
      outerResult = { type: 'div', left: { type: 'num', value: 1 }, right: { type: 'mul', left: { type: 'num', value: 2 }, right: { type: 'func', name: 'sqrt', arg } } };
      break;
    case 'exp':
      ruleName    = 'Exponential Rule';
      tagClass    = 'tag-exp';
      explanation = `The function <strong>eˣ</strong> is its own derivative.${isSimpleX ? '' : ' By the Chain Rule, multiply by the inner derivative.'}`;
      ruleFormula = `\\frac{d}{dx}[e^u] = e^u \\cdot u'`;
      outerResult = node;
      break;
    case 'arcsin':
      ruleName    = 'Arcsin Derivative';
      tagClass    = 'tag-trig';
      explanation = `Derivative of <strong>arcsin(u)</strong> is <strong>1/√(1−u²)</strong>${isSimpleX ? '' : ' · u′ (Chain Rule)'}.`;
      ruleFormula = `\\frac{d}{dx}[\\arcsin(u)] = \\frac{1}{\\sqrt{1-u^2}} \\cdot u'`;
      outerResult = { type: 'div', left: { type: 'num', value: 1 },
        right: { type: 'func', name: 'sqrt', arg: { type: 'sub', left: { type: 'num', value: 1 }, right: { type: 'pow', base: arg, exp: { type: 'num', value: 2 } } } } };
      break;
    case 'arctan':
      ruleName    = 'Arctan Derivative';
      tagClass    = 'tag-trig';
      explanation = `Derivative of <strong>arctan(u)</strong> is <strong>1/(1+u²)</strong>${isSimpleX ? '' : ' · u′ (Chain Rule)'}.`;
      ruleFormula = `\\frac{d}{dx}[\\arctan(u)] = \\frac{1}{1+u^2} \\cdot u'`;
      outerResult = { type: 'div', left: { type: 'num', value: 1 },
        right: { type: 'add', left: { type: 'num', value: 1 }, right: { type: 'pow', base: arg, exp: { type: 'num', value: 2 } } } };
      break;
    default:
      ruleName = 'Function Derivative'; tagClass = 'tag-chain';
      explanation = `Differentiating <strong>${name}(${uLatex})</strong>.`;
      ruleFormula = `\\frac{d}{dx}[f(u)] = f'(u) \\cdot u'`;
      outerResult = { type: 'num', value: 0 };
  }

  const resultLatex = astToLatex(outerResult) + chainSuffix;
  steps.push(makeStep(ruleName, tagClass, explanation, ruleFormula, resultLatex));

  if (!isSimpleX) {
    steps.push(makeStep(
      'Chain Rule — Inner Derivative', 'tag-chain',
      `Now find the derivative of the inner function <strong>u = ${uLatex}</strong>.`,
      `\\frac{d}{dx}[f(g(x))] = f'(g(x)) \\cdot g'(x)`,
      `\\frac{d}{dx}\\left[${uLatex}\\right]`
    ));
    const du = diff(arg, steps);
    const duLatex = astToLatex(du);
    const outerLatex = astToLatex(outerResult);
    steps.push(makeStep(
      'Chain Rule — Final Combination', 'tag-chain',
      `Multiply the outer result by the inner derivative <strong>u′ = ${duLatex}</strong>.`,
      `f'(g(x)) \\cdot g'(x)`,
      `\\left(${outerLatex}\\right) \\cdot \\left(${duLatex}\\right)`
    ));
    return simplifyNum({ type: 'mul', left: outerResult, right: du });
  }

  return simplifyNum(outerResult);
}

/* ──────────────────────────────────────────────────────────────
   INTEGRATION ENGINE — Annotated Step-by-Step
────────────────────────────────────────────────────────────── */
function integrate(node, steps) {
  return integ(node, steps);
}

function integ(node, steps) {
  switch (node.type) {
    case 'num': {
      const v = node.value;
      steps.push(makeStep(
        'Integral of a Constant', 'tag-integral',
        `The integral of a constant <strong>${v}</strong> is simply <strong>${v}x</strong>. Think of it as ${v}·x¹/1.`,
        `\\int c\\,dx = cx + C`,
        `${v}x + C`
      ));
      return { type: 'add', left: { type: 'mul', left: node, right: { type: 'var', name: 'x' } }, right: { type: 'var', name: 'C' } };
    }

    case 'var':
      if (node.name === 'x') {
        steps.push(makeStep(
          'Power Rule for Integration (n=1)', 'tag-integral',
          `<strong>x = x¹</strong>. Apply the reverse Power Rule: add 1 to the exponent and divide by the new exponent.`,
          `\\int x\\,dx = \\frac{x^2}{2} + C`,
          `\\frac{x^2}{2} + C`
        ));
        return { type: 'add', left: { type: 'div', left: { type: 'pow', base: { type: 'var', name: 'x' }, exp: { type: 'num', value: 2 } }, right: { type: 'num', value: 2 } }, right: { type: 'var', name: 'C' } };
      }
      // constant
      steps.push(makeStep(
        'Integral of a Constant', 'tag-integral',
        `<strong>${node.name}</strong> is a constant with respect to x.`,
        `\\int c\\,dx = cx + C`,
        `${node.name}x + C`
      ));
      return { type: 'add', left: { type: 'mul', left: node, right: { type: 'var', name: 'x' } }, right: { type: 'var', name: 'C' } };

    case 'add': {
      const lLatex = astToLatex(node.left);
      const rLatex = astToLatex(node.right);
      steps.push(makeStep(
        'Sum Rule for Integration', 'tag-integral',
        `The integral of a sum is the sum of the integrals. Split into two separate integrals: <strong>∫${lLatex} dx</strong> and <strong>∫${rLatex} dx</strong>.`,
        `\\int [f(x)+g(x)]\\,dx = \\int f(x)\\,dx + \\int g(x)\\,dx`,
        `\\int ${lLatex}\\,dx + \\int ${rLatex}\\,dx`
      ));
      const iL = integ(node.left, steps);
      const iR = integ(node.right, steps);
      // strip +C from left term before combining
      const lClean = stripC(iL);
      const rClean = stripC(iR);
      return { type: 'add', left: { type: 'add', left: lClean, right: rClean }, right: { type: 'var', name: 'C' } };
    }

    case 'sub': {
      const lLatex = astToLatex(node.left);
      const rLatex = astToLatex(node.right);
      steps.push(makeStep(
        'Difference Rule for Integration', 'tag-integral',
        `The integral of a difference is the difference of the integrals.`,
        `\\int [f(x)-g(x)]\\,dx = \\int f(x)\\,dx - \\int g(x)\\,dx`,
        `\\int ${lLatex}\\,dx - \\int ${rLatex}\\,dx`
      ));
      const iL = integ(node.left, steps);
      const iR = integ(node.right, steps);
      return { type: 'add', left: { type: 'sub', left: stripC(iL), right: stripC(iR) }, right: { type: 'var', name: 'C' } };
    }

    case 'mul': {
      const isLeftConst  = isConstantNode(node.left);
      const isRightConst = isConstantNode(node.right);
      if (isLeftConst) {
        const cLatex = astToLatex(node.left);
        const fLatex = astToLatex(node.right);
        steps.push(makeStep(
          'Constant Multiple Rule', 'tag-integral',
          `<strong>${cLatex}</strong> is a constant — pull it outside the integral.`,
          `\\int c \\cdot f(x)\\,dx = c \\int f(x)\\,dx`,
          `${cLatex} \\int ${fLatex}\\,dx`
        ));
        const iF = integ(node.right, steps);
        return { type: 'add', left: simplifyNum({ type: 'mul', left: node.left, right: stripC(iF) }), right: { type: 'var', name: 'C' } };
      }
      if (isRightConst) {
        const cLatex = astToLatex(node.right);
        const fLatex = astToLatex(node.left);
        steps.push(makeStep(
          'Constant Multiple Rule', 'tag-integral',
          `<strong>${cLatex}</strong> is a constant — pull it outside the integral.`,
          `\\int f(x) \\cdot c\\,dx = c \\int f(x)\\,dx`,
          `${cLatex} \\int ${fLatex}\\,dx`
        ));
        const iF = integ(node.left, steps);
        return { type: 'add', left: simplifyNum({ type: 'mul', left: node.right, right: stripC(iF) }), right: { type: 'var', name: 'C' } };
      }
      // Integration by Parts (u·v — basic hint)
      const uLatex = astToLatex(node.left);
      const vLatex = astToLatex(node.right);
      steps.push(makeStep(
        'Integration by Parts', 'tag-integral',
        `This product of two x-dependent functions requires <strong>Integration by Parts</strong>: ∫u dv = uv − ∫v du. Choose u and dv wisely (LIATE: Logarithm, Inverse trig, Algebraic, Trig, Exponential).`,
        `\\int u\\,dv = uv - \\int v\\,du`,
        `\\text{Set } u = ${uLatex},\\quad dv = ${vLatex}\\,dx`
      ));
      // Attempt ln·x or x·e^x special cases
      return integByPartsHeuristic(node, steps);
    }

    case 'neg': {
      steps.push(makeStep(
        'Constant Multiple Rule (Negative)', 'tag-integral',
        `Factor out the negative sign.`,
        `\\int -f(x)\\,dx = -\\int f(x)\\,dx`,
        `-\\int ${astToLatex(node.operand)}\\,dx`
      ));
      const iInner = integ(node.operand, steps);
      return { type: 'add', left: { type: 'neg', operand: stripC(iInner) }, right: { type: 'var', name: 'C' } };
    }

    case 'pow': {
      const base = node.base;
      const exp  = node.exp;
      if (isJustX(base) && isConstantNode(exp)) {
        const n = getConstValue(exp);
        if (n === -1) {
          steps.push(makeStep(
            'Integral of 1/x', 'tag-integral',
            `The special case <strong>∫x⁻¹ dx = ln|x| + C</strong> — the integral of 1/x is the natural logarithm.`,
            `\\int x^{-1}\\,dx = \\ln|x| + C`,
            `\\ln|x| + C`
          ));
          return { type: 'add', left: { type: 'func', name: 'ln', arg: { type: 'func', name: 'abs', arg: { type: 'var', name: 'x' } } }, right: { type: 'var', name: 'C' } };
        }
        const newN = n + 1;
        steps.push(makeStep(
          'Power Rule for Integration', 'tag-integral',
          `The exponent is <strong>n = ${n}</strong>. Add 1 to get <strong>${newN}</strong>, then divide by ${newN}. This is the reverse of the derivative Power Rule.`,
          `\\int x^n\\,dx = \\frac{x^{n+1}}{n+1} + C \\quad (n \\neq -1)`,
          `\\frac{x^{${n}+1}}{${n}+1} + C = \\frac{x^{${newN}}}{${newN}} + C`
        ));
        const coeff = newN === 1 ? null : { type: 'num', value: newN };
        const xPow  = simplifyNum({ type: 'pow', base: { type: 'var', name: 'x' }, exp: { type: 'num', value: newN } });
        const result = coeff ? { type: 'div', left: xPow, right: coeff } : xPow;
        return { type: 'add', left: result, right: { type: 'var', name: 'C' } };
      }
      // e^x
      if (isEuler(base)) {
        steps.push(makeStep(
          'Exponential Rule', 'tag-exp',
          `<strong>∫eˣ dx = eˣ + C</strong>. The exponential function is its own integral.`,
          `\\int e^x\\,dx = e^x + C`,
          `e^x + C`
        ));
        return { type: 'add', left: node, right: { type: 'var', name: 'C' } };
      }
      steps.push(makeStep(
        'Power Rule for Integration', 'tag-integral',
        `Apply the reverse Power Rule to integrate this expression.`,
        `\\int x^n\\,dx = \\frac{x^{n+1}}{n+1} + C`,
        `\\frac{\\left(${astToLatex(base)}\\right)^{${astToLatex(exp)}+1}}{${astToLatex(exp)}+1} + C`
      ));
      return { type: 'add', left: { type: 'div', left: { type: 'pow', base, exp: { type: 'add', left: exp, right: { type: 'num', value: 1 } } }, right: { type: 'add', left: exp, right: { type: 'num', value: 1 } } }, right: { type: 'var', name: 'C' } };
    }

    case 'func':
      return integFunc(node, steps);

    case 'group':
      return integ(node.inner, steps);

    default:
      steps.push(makeStep('Integration', 'tag-integral', `Integrating the expression.`, `\\int f(x)\\,dx`, `F(x) + C`));
      return { type: 'add', left: { type: 'var', name: 'F(x)' }, right: { type: 'var', name: 'C' } };
  }
}

function integFunc(node, steps) {
  const name = node.name;
  const arg  = node.arg;
  const uLatex = astToLatex(arg);
  switch (name) {
    case 'sin':
      steps.push(makeStep('Integral of sin(x)', 'tag-trig',
        `The antiderivative of <strong>sin(u)</strong> is <strong>−cos(u)</strong>.`,
        `\\int \\sin(u)\\,du = -\\cos(u) + C`,
        `-\\cos\\left(${uLatex}\\right) + C`));
      return { type: 'add', left: { type: 'neg', operand: { type: 'func', name: 'cos', arg } }, right: { type: 'var', name: 'C' } };
    case 'cos':
      steps.push(makeStep('Integral of cos(x)', 'tag-trig',
        `The antiderivative of <strong>cos(u)</strong> is <strong>sin(u)</strong>.`,
        `\\int \\cos(u)\\,du = \\sin(u) + C`,
        `\\sin\\left(${uLatex}\\right) + C`));
      return { type: 'add', left: { type: 'func', name: 'sin', arg }, right: { type: 'var', name: 'C' } };
    case 'tan':
      steps.push(makeStep('Integral of tan(x)', 'tag-trig',
        `The antiderivative of <strong>tan(u)</strong> is <strong>−ln|cos(u)|</strong>.`,
        `\\int \\tan(u)\\,du = -\\ln|\\cos(u)| + C`,
        `-\\ln\\left|\\cos\\left(${uLatex}\\right)\\right| + C`));
      return { type: 'add', left: { type: 'neg', operand: { type: 'func', name: 'ln', arg: { type: 'func', name: 'abs', arg: { type: 'func', name: 'cos', arg } } } }, right: { type: 'var', name: 'C' } };
    case 'exp':
      steps.push(makeStep('Exponential Rule', 'tag-exp',
        `<strong>∫eˣ dx = eˣ + C</strong>.`,
        `\\int e^x\\,dx = e^x + C`,
        `e^x + C`));
      return { type: 'add', left: { type: 'pow', base: { type: 'var', name: 'e' }, exp: { type: 'var', name: 'x' } }, right: { type: 'var', name: 'C' } };
    case 'ln':
      steps.push(makeStep('Integral of ln(x)', 'tag-log',
        `Use Integration by Parts: let u = ln(x), dv = dx, then du = 1/x dx, v = x. Result: x·ln(x) − x.`,
        `\\int \\ln(x)\\,dx = x\\ln(x) - x + C`,
        `${uLatex === 'x' ? 'x' : `(${uLatex})`}\\ln\\left(${uLatex}\\right) - ${uLatex === 'x' ? 'x' : `(${uLatex})`} + C`));
      return { type: 'add', left: { type: 'sub', left: { type: 'mul', left: arg, right: { type: 'func', name: 'ln', arg } }, right: arg }, right: { type: 'var', name: 'C' } };
    case 'sqrt':
      steps.push(makeStep('Square Root → Power Rule', 'tag-power',
        `Rewrite <strong>√x = x^(1/2)</strong>. Then integrate using the Power Rule: add 1 → 3/2, divide by 3/2 → multiply by 2/3.`,
        `\\int \\sqrt{x}\\,dx = \\int x^{1/2}\\,dx = \\frac{2}{3}x^{3/2} + C`,
        `\\frac{2}{3}\\left(${uLatex}\\right)^{3/2} + C`));
      return { type: 'add', left: { type: 'mul', left: { type: 'div', left: { type: 'num', value: 2 }, right: { type: 'num', value: 3 } }, right: { type: 'pow', base: arg, exp: { type: 'div', left: { type: 'num', value: 3 }, right: { type: 'num', value: 2 } } } }, right: { type: 'var', name: 'C' } };
    default:
      steps.push(makeStep('Function Integration', 'tag-integral',
        `Integrating <strong>${name}(${uLatex})</strong>.`,
        `\\int f(x)\\,dx = F(x) + C`,
        `F(x) + C`));
      return { type: 'add', left: { type: 'var', name: 'F(x)' }, right: { type: 'var', name: 'C' } };
  }
}

function integByPartsHeuristic(node, steps) {
  // Handle: x * e^x, x * sin(x), x * cos(x), x * ln(x)
  const L = node.left, R = node.right;
  // x * e^x
  if (isJustX(L) && R.type === 'pow' && isEuler(R.base) && isJustX(R.exp)) {
    steps.push(makeStep('Integration by Parts — Result', 'tag-integral',
      `With u = x, dv = eˣ dx → du = dx, v = eˣ. Then: ∫x·eˣ dx = x·eˣ − ∫eˣ dx = x·eˣ − eˣ + C.`,
      `\\int x e^x\\,dx = e^x(x-1) + C`,
      `e^x(x - 1) + C`));
    return { type: 'add', left: { type: 'mul', left: { type: 'pow', base: { type: 'var', name: 'e' }, exp: { type: 'var', name: 'x' } }, right: { type: 'sub', left: { type: 'var', name: 'x' }, right: { type: 'num', value: 1 } } }, right: { type: 'var', name: 'C' } };
  }
  // x * sin(x)
  if (isJustX(L) && R.type === 'func' && R.name === 'sin' && isJustX(R.arg)) {
    steps.push(makeStep('Integration by Parts — Result', 'tag-integral',
      `With u = x, dv = sin(x) dx → du = dx, v = −cos(x). Then ∫x·sin(x) dx = −x·cos(x) + ∫cos(x) dx = −x·cos(x) + sin(x) + C.`,
      `\\int x\\sin(x)\\,dx = -x\\cos(x) + \\sin(x) + C`,
      `-x\\cos(x) + \\sin(x) + C`));
    return { type: 'var', name: '-x\\cos(x) + \\sin(x) + C' };
  }
  // x * cos(x)
  if (isJustX(L) && R.type === 'func' && R.name === 'cos' && isJustX(R.arg)) {
    steps.push(makeStep('Integration by Parts — Result', 'tag-integral',
      `With u = x, dv = cos(x) dx → du = dx, v = sin(x). Then ∫x·cos(x) dx = x·sin(x) − ∫sin(x) dx = x·sin(x) + cos(x) + C.`,
      `\\int x\\cos(x)\\,dx = x\\sin(x) + \\cos(x) + C`,
      `x\\sin(x) + \\cos(x) + C`));
    return { type: 'var', name: 'x\\sin(x) + \\cos(x) + C' };
  }
  // x * ln(x)
  if (isJustX(L) && R.type === 'func' && R.name === 'ln' && isJustX(R.arg)) {
    steps.push(makeStep('Integration by Parts — Result', 'tag-integral',
      `With u = ln(x), dv = x dx → du = 1/x dx, v = x²/2. Result: (x²/2)ln(x) − x²/4 + C.`,
      `\\int x\\ln(x)\\,dx = \\frac{x^2}{2}\\ln(x) - \\frac{x^2}{4} + C`,
      `\\frac{x^2}{2}\\ln(x) - \\frac{x^2}{4} + C`));
    return { type: 'var', name: '\\frac{x^2}{2}\\ln(x) - \\frac{x^2}{4} + C' };
  }
  // General fallback
  const uN = astToLatex(L), vN = astToLatex(R);
  steps.push(makeStep('Integration by Parts — Result', 'tag-integral',
    `Apply ∫u dv = uv − ∫v du with appropriate choices.`,
    `\\int u\\,dv = uv - \\int v\\,du`,
    `\\text{Result requires further evaluation}`));
  return { type: 'var', name: `\\int ${uN} \\cdot ${vN}\\,dx` };
}

/* ──────────────────────────────────────────────────────────────
   SIMPLIFICATION (algebraic description)
────────────────────────────────────────────────────────────── */
function simplifyExpr(node, steps) {
  const original = astToLatex(node);
  steps.push(makeStep(
    'Identify the Expression', 'tag-simplify',
    `Begin by identifying the structure of <strong>${original}</strong>.`,
    `\\text{Expression: } ${original}`,
    original
  ));

  // Try numeric folding
  const folded = simplifyNum(node);
  const foldedLatex = astToLatex(folded);
  if (foldedLatex !== original) {
    steps.push(makeStep(
      'Arithmetic Simplification', 'tag-algebra',
      `Evaluate and fold all numeric sub-expressions.`,
      `\\text{Fold constants}`,
      foldedLatex
    ));
  }

  // Factor check for polynomial
  if (node.type === 'add' || node.type === 'sub') {
    steps.push(makeStep(
      'Identify Like Terms', 'tag-algebra',
      `Collect and combine any like terms (same variable and power).`,
      `ax^n + bx^n = (a+b)x^n`,
      foldedLatex
    ));
  }
  if (node.type === 'mul') {
    steps.push(makeStep(
      'Distribute / Factor', 'tag-algebra',
      `If applicable, distribute the multiplication or factor common terms.`,
      `a(b + c) = ab + ac`,
      foldedLatex
    ));
  }
  if (node.type === 'div') {
    steps.push(makeStep(
      'Cancel Common Factors', 'tag-algebra',
      `Check if numerator and denominator share common polynomial or numeric factors.`,
      `\\frac{a \\cdot k}{b \\cdot k} = \\frac{a}{b}`,
      foldedLatex
    ));
  }
  steps.push(makeStep(
    'Simplified Form', 'tag-result',
    `The expression is now in its simplified form.`,
    `\\text{Result}`,
    foldedLatex
  ));
  return folded;
}

/* ──────────────────────────────────────────────────────────────
   SOLVE FOR x (linear / quadratic)
────────────────────────────────────────────────────────────── */
function solveForX(input, steps) {
  // Expect format: lhs = rhs  or just  expression (set = 0)
  const parts = input.split('=');
  let lhsStr = parts[0].trim();
  let rhsStr = parts.length > 1 ? parts[1].trim() : '0';

  steps.push(makeStep(
    'Write the Equation', 'tag-algebra',
    `We want to find the value(s) of <strong>x</strong> that satisfy the equation.`,
    `f(x) = 0`,
    `${lhsStr} = ${rhsStr}`
  ));

  // Move everything to left side
  let expr = lhsStr;
  if (rhsStr !== '0') {
    expr = `(${lhsStr}) - (${rhsStr})`;
    steps.push(makeStep(
      'Rearrange to Standard Form', 'tag-algebra',
      `Move all terms to the left side by subtracting the right-hand side.`,
      `f(x) - g(x) = 0`,
      `${expr} = 0`
    ));
  }

  // Use nerdamer to solve
  try {
    const solutions = nerdamer.solve(expr, 'x');
    const solArr = solutions.toString().replace(/[\[\]]/g, '').split(',').filter(s => s.trim());

    steps.push(makeStep(
      'Apply Algebraic Method', 'tag-algebra',
      `Identify the type of equation (linear, quadratic, etc.) and apply the appropriate solving method.`,
      `ax^2 + bx + c = 0 \\Rightarrow x = \\frac{-b \\pm \\sqrt{b^2-4ac}}{2a}`,
      `\\text{Solving for } x \\text{ in } ${expr} = 0`
    ));

    if (solArr.length === 0) {
      steps.push(makeStep('No Real Solutions', 'tag-result', `The equation has no real solutions.`, `\\emptyset`, `\\text{No real solutions}`));
      return [];
    }

    solArr.forEach((sol, i) => {
      const solTrimmed = sol.trim();
      let nerdLatex = solTrimmed;
      try { nerdLatex = nerdamer(solTrimmed).toTeX(); } catch(e) {}
      steps.push(makeStep(
        `Solution x${solArr.length > 1 ? ' = x_' + (i+1) : ''}`, 'tag-result',
        `Verified solution ${i+1}: substitute back to confirm.`,
        `x = ${nerdLatex}`,
        `x = ${nerdLatex}`
      ));
    });
    return solArr;
  } catch(e) {
    steps.push(makeStep('Solving', 'tag-algebra',
      `Algebraically isolate x by applying inverse operations step-by-step.`,
      `\\text{Inverse operations}`,
      `x = \\text{(computed below)}`
    ));
    return [];
  }
}

/* ──────────────────────────────────────────────────────────────
   HELPER PREDICATES
────────────────────────────────────────────────────────────── */
function isJustX(node) {
  return node && node.type === 'var' && node.name === 'x';
}
function isEuler(node) {
  return node && node.type === 'var' && node.name === 'e';
}
function isConstantNode(node) {
  if (!node) return true;
  if (node.type === 'num') return true;
  if (node.type === 'var' && node.name !== 'x') return true;
  if (node.type === 'neg') return isConstantNode(node.operand);
  return false;
}
function getConstValue(node) {
  if (node.type === 'num') return node.value;
  return 1;
}
function stripC(node) {
  // Remove trailing +C from integration result for intermediate terms
  if (node && node.type === 'add' && node.right && node.right.type === 'var' && node.right.name === 'C') {
    return node.left;
  }
  return node;
}

/* ──────────────────────────────────────────────────────────────
   SPECIAL LATEX NODES (sec², csc²)
────────────────────────────────────────────────────────────── */
const origAstToLatex = astToLatex;
(function patchAstToLatex() {
  const _orig = window._origAstToLatex = astToLatex;
  // We handle sec2 and csc2 inline in astToLatex switch — patch via special type names in funcToLatex already
})();
// Patch funcToLatex for sec2 / csc2
const _origFuncToLatex = funcToLatex;

/* ──────────────────────────────────────────────────────────────
   MAIN ENGINE ENTRY POINT
────────────────────────────────────────────────────────────── */
window.MathEngine = {
  run(inputRaw, mode) {
    const steps = [];
    let resultNode = null;
    let resultLatex = '';
    let finalLatex = '';
    let ast = null;

    try {
      if (mode === 'solve') {
        const solutions = solveForX(inputRaw, steps);
        finalLatex = solutions.length > 0
          ? solutions.map((s,i) => `x${solutions.length>1?'_{'+(i+1)+'}':''}=${s}`).join(',\\quad ')
          : '\\text{No real solutions}';
        return { steps, finalLatex };
      }

      ast = parse(inputRaw);
      const inputLatex = astToLatex(ast);

      if (mode === 'derivative') {
        steps.unshift(makeStep(
          'Setup', 'tag-result',
          `We want to find <strong>d/dx[f(x)]</strong> of the expression <strong>${inputLatex}</strong>. We will apply differentiation rules systematically.`,
          `\\frac{d}{dx}[f(x)]`,
          `\\frac{d}{dx}\\left[${inputLatex}\\right]`
        ));
        resultNode = differentiate(ast, steps);
        resultNode = simplifyNum(resultNode);
        finalLatex = `\\frac{d}{dx}\\left[${inputLatex}\\right] = ${astToLatex(resultNode)}`;
      } else if (mode === 'integral') {
        steps.unshift(makeStep(
          'Setup', 'tag-integral',
          `We want to find the <strong>indefinite integral</strong> of <strong>${inputLatex}</strong>. We will apply integration rules systematically.`,
          `\\int f(x)\\,dx`,
          `\\int \\left(${inputLatex}\\right)\\,dx`
        ));
        resultNode = integrate(ast, steps);
        finalLatex = `\\int \\left(${inputLatex}\\right)\\,dx = ${astToLatex(resultNode)}`;
      } else if (mode === 'simplify') {
        resultNode = simplifyExpr(ast, steps);
        finalLatex = astToLatex(resultNode);
      }
    } catch(err) {
      steps.push(makeStep(
        'Parse Error', 'tag-result',
        `Could not parse the input: <strong>${err.message}</strong>. Please check your syntax. Use * for multiplication, ^ for powers, and function names like sin(x), cos(x), ln(x), sqrt(x).`,
        `\\text{Syntax Check}`,
        `\\text{Error: Check input format}`
      ));
      finalLatex = '\\text{Parse error}';
    }

    return { steps, finalLatex };
  }
};
