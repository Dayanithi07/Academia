const LATEX_SYMBOLS: Record<string, string> = {
  Omega: 'Ω',
  omega: 'ω',
  alpha: 'α',
  beta: 'β',
  gamma: 'γ',
  Gamma: 'Γ',
  delta: 'δ',
  Delta: 'Δ',
  epsilon: 'ε',
  theta: 'θ',
  Theta: 'Θ',
  lambda: 'λ',
  Lambda: 'Λ',
  mu: 'μ',
  pi: 'π',
  Pi: 'Π',
  rho: 'ρ',
  sigma: 'σ',
  Sigma: 'Σ',
  tau: 'τ',
  phi: 'φ',
  Phi: 'Φ',
  psi: 'ψ',
  chi: 'χ',
  eta: 'η',
  times: '×',
  cdot: '·',
  div: '÷',
  pm: '±',
  mp: '∓',
  leq: '≤',
  le: '≤',
  geq: '≥',
  ge: '≥',
  neq: '≠',
  ne: '≠',
  approx: '≈',
  equiv: '≡',
  propto: '∝',
  infty: '∞',
  degree: '°',
  circ: '°',
  rightarrow: '→',
  to: '→',
  leftarrow: '←',
  leftrightarrow: '↔',
  Rightarrow: '⇒',
  partial: '∂',
  nabla: '∇',
  sum: '∑',
  prod: '∏',
  int: '∫',
  angle: '∠',
  perp: '⊥',
  parallel: '∥',
  therefore: '∴',
  because: '∵',
};

const SUPERSCRIPTS: Record<string, string> = {
  '0': '⁰',
  '1': '¹',
  '2': '²',
  '3': '³',
  '4': '⁴',
  '5': '⁵',
  '6': '⁶',
  '7': '⁷',
  '8': '⁸',
  '9': '⁹',
  '+': '⁺',
  '-': '⁻',
};

const SUBSCRIPTS: Record<string, string> = {
  '0': '₀',
  '1': '₁',
  '2': '₂',
  '3': '₃',
  '4': '₄',
  '5': '₅',
  '6': '₆',
  '7': '₇',
  '8': '₈',
  '9': '₉',
  '+': '₊',
  '-': '₋',
};

function toScript(str: string, map: Record<string, string>): string | null {
  let out = '';
  for (const ch of str) {
    if (!map[ch]) return null;
    out += map[ch];
  }
  return out;
}

/** Convert inline LaTeX math and symbols (e.g. `$6\\ \\Omega$`) into readable Unicode text. */
export function formatMathText(raw: string): string {
  if (!raw || (!raw.includes('$') && !raw.includes('\\') && !raw.includes('^') && !raw.includes('_'))) {
    return raw;
  }

  let text = raw
    .replace(/\$\$([\s\S]*?)\$\$/g, '$1')
    .replace(/\$([^$]+)\$/g, '$1');

  text = text.replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, '$1/$2');
  text = text.replace(/\\sqrt\{([^{}]+)\}/g, '√($1)');
  text = text.replace(/\\text\{([^{}]+)\}/g, '$1');
  text = text.replace(/\\mathrm\{([^{}]+)\}/g, '$1');
  text = text.replace(/\^\s*\\circ/g, '°');
  text = text.replace(/\\([A-Za-z]+)/g, (match, name: string) => LATEX_SYMBOLS[name] ?? match);
  text = text.replace(/\\([ ,;!])/g, ' ');

  text = text.replace(/\^\{([^{}]+)\}|\^([0-9+-])/g, (match, braced?: string, single?: string) => {
    const val = braced ?? single ?? '';
    return toScript(val, SUPERSCRIPTS) ?? match;
  });
  text = text.replace(/_\{([^{}]+)\}|_([0-9+-])/g, (match, braced?: string, single?: string) => {
    const val = braced ?? single ?? '';
    return toScript(val, SUBSCRIPTS) ?? match;
  });

  return text.replace(/[ \t]{2,}/g, ' ');
}

export function hasMathMarkup(raw: string): boolean {
  return Boolean(raw && (raw.includes('$') || /\\[A-Za-z ]/.test(raw)));
}
