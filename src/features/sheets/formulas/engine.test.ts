import { describe, expect, it, vi } from 'vitest';
import { Calculator, formulaKey } from './calculator';
import type { FormulaInput } from './calculator';
import { Budget, evaluate } from './evaluate';
import { functions } from './functions';
import {
  formulaErrors,
  formulaLimits,
  isError,
  parseFormula,
  tokenize,
} from './syntax';
import type { Scalar } from './values';
import { translate, rewriteAxis } from './rewrite';

const clock = {
  now: () => new Date('2026-12-01T18:30:00Z'),
  timeZone: () => 'Asia/Kolkata',
};
const rows: Scalar[][] = [
  [2, 'Books', true],
  [4, 'Other', false],
  [null, 'Books', true],
  [8, null, null],
];
const source = {
  width: 50,
  height: 5000,
  read: (row: number, column: number) => rows[row]?.[column] ?? null,
};
const value = (formula: string) =>
  evaluate(parseFormula(formula), source, clock);
const fault = (code: string) => expect.objectContaining({ error: code });

describe('formula syntax, operators, and coercion', () => {
  it.each([
    ['=2+3*4', 14],
    ['=(2+3)*4', 20],
    ['=2^3^2', 512],
    ['=-2^2', -4],
    ['=2^-2', 0.25],
    ['=+50%+25%', 0.75],
    ['=2^50%', Math.sqrt(2)],
    ['=3/2%', 150],
    ['=3>2', true],
    ['=3>=3', true],
    ['=3<2', false],
    ['=3<=2', false],
    ['=3<>2', true],
    ['=TRUE=1', true],
    ['="A"&"B ""quoted"""', 'AB "quoted"'],
    ['="7"+2', 9],
    ['=A3+4', 4],
    ['=$A$1+A$2+$A4', 14],
    ['=AX5000', null],
    ['=1<=2&"x"', true],
  ])('%s', (raw, expected) => expect(value(raw)).toEqual(expected));

  it('tokenizes quoted text as one token and preserves reference spans', () => {
    const raw = '=SUM($A$1 : B2, "C3")';
    expect(tokenize(raw).map((token) => token.kind)).toEqual([
      'name',
      'operator',
      'reference',
      'operator',
      'reference',
      'operator',
      'text',
      'operator',
      'end',
    ]);
    const result = parseFormula(raw);
    expect(
      result.references.map(({ from, to }) => raw.slice(from, to)),
    ).toEqual(['$A$1 : B2']);
  });

  it('defines errors for invalid numbers, malformed formulas and unsupported references', () => {
    expect(value('=1/0')).toEqual(fault('#DIV/0!'));
    expect(value('=A0')).toEqual(fault('#REF!'));
    expect(value('=AY5001')).toEqual(fault('#REF!'));
    expect(value('=#REF!+2')).toEqual(fault('#REF!'));
    expect(value('=#N/A+2')).toEqual(fault('#N/A'));
    expect(value('=1,5+2')).toEqual(fault('#ERROR!'));
    expect(value('=SUM(1;)')).toEqual(fault('#ERROR!'));
    expect(value('="unclosed')).toEqual(fault('#ERROR!'));
    expect(value('=1E-2')).toEqual(fault('#ERROR!'));
    expect(value('=A1:A2')).toEqual(fault('#VALUE!'));
    expect(value('="words"/8')).toEqual(fault('#VALUE!'));
    expect(value('=' + '9'.repeat(350))).toEqual(fault('#VALUE!'));
  });
});

describe('function registry', () => {
  const cases = [
    ['SUM(A1:A4)', 14],
    ['AVERAGE(A1:A4)', 14 / 3],
    ['MIN(A1:A4)', 2],
    ['MAX(A1:A4)', 8],
    ['COUNT(A1:A4,C1:C3)', 6],
    ['COUNTA(A1:B4)', 6],
    ['COUNTBLANK(A1:A4)', 1],
    ['ROUND(-12.345,2)', -12.35],
    ['ABS(-12)', 12],
    ['MOD(-13,5)', 2],
    ['IF(FALSE,1/0,"ok")', 'ok'],
    ['AND(TRUE,C2,1/0)', false],
    ['OR(FALSE,C3,1/0)', true],
    ['NOT(C2)', true],
    ['IFERROR(A0,42)', 42],
    ['SUMIF(B1:B3,"books",A1:A3)', 2],
    ['COUNTIF(A1:A4,">=4")', 2],
    ['AVERAGEIF(B1:B2,"books",A1:A2)', 2],
    ['CONCAT("x",A1:A3)', 'x24'],
    ['LEN("🙂a")', 2],
    ['UPPER("a")', 'A'],
    ['LOWER("A")', 'a'],
    ['TRIM(" x  y ")', 'x y'],
    ['LEFT("abc",2)', 'ab'],
    ['RIGHT("abc")', 'c'],
    ['TODAY()', { day: '2026-12-02' }],
    ['NOW()', { day: '2026-12-02', instant: 1796149800000, fraction: 0 }],
    ['DATE(2024,2,29)', { day: '2024-02-29' }],
    ['DAY("2024-02-29")', 29],
    ['MONTH(TODAY())', 12],
    ['YEAR(DATE(2024,2,29))', 2024],
  ] as const;
  it.each(cases)('%s', (raw, expected) =>
    expect(value('=' + raw)).toEqual(expected),
  );

  it('has one help entry per supported function and checks every empty invocation', () => {
    expect(functions.size).toBe(cases.length);
    for (const [name, fn] of functions) {
      expect(fn.description).toBeTruthy();
      expect(parseFormula(fn.example).fault).toBeUndefined();
      if (fn.min) expect(value('=' + name + '()')).toEqual(fault('#VALUE!'));
    }
    expect(value('=TODAY(2)')).toEqual(fault('#VALUE!'));
    expect(value('=NOW(2)')).toEqual(fault('#VALUE!'));
    expect(value('=MOD(2,0)')).toEqual(fault('#DIV/0!'));
    expect(value('=ROUND(1.005,2)')).toBe(1.01);
    expect(value('=ROUND(-125,-1)')).toBe(-130);
    expect(value('=AVERAGE(A3)')).toEqual(fault('#DIV/0!'));
    expect(value('=SUMIF(A1:A3,">1",C1:C2)')).toEqual(fault('#VALUE!'));
    expect(value('=AVERAGEIF(A1:A3,">100")')).toEqual(fault('#DIV/0!'));
    expect(value('=DATE(2023,2,29)')).toEqual(fault('#VALUE!'));
    expect(value('=LEFT("abc",-1)')).toEqual(fault('#VALUE!'));
  });

  it('honors the injected fake clock across local midnight', () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(new Date('2026-12-01T18:29:59Z'));
      const fake = { ...clock, now: () => new Date() };
      expect(evaluate(parseFormula('=TODAY()'), source, fake)).toMatchObject({
        day: '2026-12-01',
      });
      vi.advanceTimersByTime(1000);
      expect(evaluate(parseFormula('=NOW()'), source, fake)).toMatchObject({
        day: '2026-12-02',
        instant: Date.now(),
      });
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('incremental dependency graph', () => {
  const edit = (r: number, c: number, input: FormulaInput['input']) => ({
    key: formulaKey(r, c),
    input,
  });
  const formula = (r: number, c: number, formula: string) =>
    edit(r, c, { formula });
  it('computes only downstream formulas, including an interior range edit', () => {
    const engine = new Calculator(5000, 10);
    const initial = engine.update(
      [
        edit(0, 0, 4),
        formula(0, 1, '=SUM(A1:A5000)'),
        formula(0, 2, '=B1*2'),
        formula(0, 3, '=2'),
      ],
      clock,
    );
    expect(initial.values.get(formulaKey(0, 2))).toBe(8);
    const next = engine.update([edit(3200, 0, 5)], clock);
    expect(next.evaluated).toBe(2);
    expect(next.values.get(formulaKey(0, 2))).toBe(18);
    expect(engine.update([edit(3200, 4, 16)], clock).evaluated).toBe(0);
    expect(
      engine.update([edit(3200, 0, null)], clock).values.get(formulaKey(0, 2)),
    ).toBe(8);
  });

  it('detects a self reference, range cycle, dependent error and recovery', () => {
    const engine = new Calculator(30, 5);
    const cycle = engine.update(
      [
        formula(0, 0, '=A1'),
        formula(0, 1, '=SUM(C1:C10)'),
        formula(8, 2, '=B1+1'),
        formula(0, 3, '=IFERROR(B1,"caught")'),
        formula(0, 4, '=B1'),
      ],
      clock,
    );
    for (const [r, c] of [
      [0, 0],
      [0, 1],
      [8, 2],
      [0, 4],
    ])
      expect(cycle.values.get(formulaKey(r, c))).toEqual(fault('#CIRC!'));
    expect(cycle.values.get(formulaKey(0, 3))).toBe('caught');
    const clean = engine.update([edit(8, 2, 9)], clock);
    expect(clean.values.get(formulaKey(0, 4))).toBe(9);
  });

  it('marks every member of a multi-branch circular component', () => {
    const engine = new Calculator(2, 4);
    const result = engine.update(
      [
        formula(0, 0, '=B1+C1'),
        formula(0, 1, '=A1'),
        formula(0, 2, '=IFERROR(B1,0)'),
        formula(0, 3, '=IFERROR(A1,0)'),
      ],
      clock,
    );
    for (const column of [0, 1, 2])
      expect(result.values.get(formulaKey(0, column))).toEqual(fault('#CIRC!'));
    expect(result.values.get(formulaKey(0, 3))).toBe(0);
  });

  it('refreshes time-dependent formulas and their readers without recalculating unrelated cells', () => {
    const engine = new Calculator(2, 3);
    const before = { ...clock, now: () => new Date('2026-12-01T18:29:59Z') };
    engine.update(
      [
        formula(0, 0, '=DAY(TODAY())'),
        formula(0, 1, '=A1+10'),
        formula(0, 2, '=3'),
      ],
      before,
    );
    const midnight = engine.update([], clock, true);
    expect(midnight.evaluated).toBe(2);
    expect(midnight.values.get(formulaKey(0, 1))).toBe(12);
    expect(midnight.values.get(formulaKey(0, 2))).toBe(3);
  });

  it('evaluates a 5,000-formula chain without growing the JavaScript call stack', () => {
    const engine = new Calculator(5000, 2);
    const chain = Array.from({ length: 5000 }, (_, row) =>
      formula(row, 1, row ? '=B' + row + '+1' : '=A1+1'),
    ).reverse();
    const initial = engine.update([...chain, edit(0, 0, 1)], clock);
    expect(initial.limit).toBe(false);
    expect(initial.evaluated).toBe(5000);
    expect(initial.values.get(formulaKey(4999, 1))).toBe(5001);
    expect(
      engine.update([edit(0, 0, 2)], clock).values.get(formulaKey(4999, 1)),
    ).toBe(5002);
  });
});

describe('bounded and hostile input', () => {
  it('bounds length, nesting, range allocation and steps', () => {
    const nested = '=' + '('.repeat(100) + '1' + ')'.repeat(100);
    expect(value(nested)).toEqual(fault('#ERROR!'));
    expect(value('=' + '1'.repeat(formulaLimits.length))).toEqual(
      fault('#ERROR!'),
    );
    expect(value('=SUM(A1:D5000)')).toEqual(fault('#ERROR!'));
    expect(
      evaluate(parseFormula('=SUM(A1:A20)'), source, clock, new Budget(10)),
    ).toEqual(fault('#ERROR!'));
    for (const name of [
      'constructor',
      '__proto__',
      'prototype',
      'toString',
      'fetch',
      'Function',
      'eval',
      'localStorage',
      'indexedDB',
      'clipboard',
      'coach',
      'WEBSERVICE',
    ])
      expect(value('=' + name + '("example.invalid")')).toEqual(
        fault('#NAME?'),
      );
    expect(value('=Other!A1')).toEqual(fault('#ERROR!'));
  });

  it('evaluates thousands of seeded malformed and adversarial formulas with defined results', () => {
    let seed = 42031;
    const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0);
    const chunks = [
      '"',
      '""',
      '+',
      '<=',
      '<',
      '>',
      ']',
      '=',
      ':',
      '$A$1',
      '99',
      '🙂',
      '(',
      ')',
      '\0',
      '\x1f',
      ' constructor',
      ' "__proto__"',
      'toString()',
      'SUM',
      'A1',
      '50%',
      '1e9',
      ' & ',
      'A1:AX5000',
    ];
    for (let i = 0; i < 5000; i++) {
      const randomText = Array.from(
        { length: random() % 83 },
        () => chunks[random() % chunks.length],
      ).join('');
      const raw =
        '=' +
        (i % 37 === 0 ? '('.repeat(400) : '') +
        randomText +
        (i % 61 === 0 ? '9'.repeat(2_200) : '');
      const result = value(raw);
      if (isError(result))
        expect(Object.hasOwn(formulaErrors, result.error)).toBe(true);
      else expect(result !== undefined).toBe(true);
    }
  });
});

describe('reference rewrites', () => {
  it('translates supported references for copy and fill without changing quoted addresses', () => {
    expect(translate('=A1+$A1+A$1+$A$1&"A1"', 2, 3)).toBe(
      '=D3+$A3+D$1+$A$1&"A1"',
    );
    expect(translate('=A1', -1, 0)).toBe('=#REF!');
    expect(translate('=SUM(A1:B2)', 0, 1)).toBe('=SUM(B1:C2)');
    expect(translate('=SUM(A1:', 1, 1)).toBe('=SUM(A1:');
  });

  it('expands or shrinks a range and errors on an individually removed target', () => {
    const insert = {
      axis: 'row',
      operation: 'insert',
      at: 1,
      to: 1,
      index: (n: number) => (n >= 1 ? n + 1 : n),
    } as const;
    const remove = {
      axis: 'column',
      operation: 'delete',
      at: 1,
      to: 1,
      index: (n: number) => (n >= 1 ? n - 1 : n),
    } as const;
    expect(rewriteAxis('=SUM($A$1:B3)', insert)).toBe('=SUM($A$1:B4)');
    expect(rewriteAxis('=B1+SUM(B1:C2)', remove)).toBe('=#REF!+SUM(B1:B2)');
    expect(rewriteAxis('=SUM(B1:B2)', remove)).toBe('=SUM(#REF!)');
  });
});
