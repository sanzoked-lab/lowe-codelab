import { describe, expect, it } from 'vitest';
import { detectLanguage, parse, SAMPLE_PROGRAMS } from '@/lib/lang';
import type { Diagnostic, Statement } from '@/lib/lang';

function errors(diagnostics: Diagnostic[]): Diagnostic[] {
  return diagnostics.filter((diagnostic) => diagnostic.severity === 'error');
}

function body(source: string): Statement[] {
  return parse(source, 'pseudocode').program.body;
}

describe('pseudocode parser', () => {
  it('parses the sample program without errors', () => {
    const result = parse(SAMPLE_PROGRAMS.pseudocode, 'pseudocode');
    expect(errors(result.diagnostics)).toEqual([]);
    const kinds = result.program.body.map((statement) => statement.kind);
    expect(kinds).toEqual(['declare', 'declare', 'declare', 'input', 'input', 'assign', 'output']);
    expect(result.program.functions).toEqual([]);
    expect(result.program.language).toBe('pseudocode');
  });

  it('parses declarative and assignment syntax, including arrows and SET', () => {
    const statements = body(`
DECLARE total AS INTEGER
SET total = 5
DECLARE name AS STRING
name <- "Ada"
total += 2
`);
    expect(statements[0]).toMatchObject({ kind: 'declare', name: 'total', varType: 'number' });
    expect(statements[1]).toMatchObject({ kind: 'assign', op: '=', target: { kind: 'variable', name: 'total' } });
    expect(statements[2]).toMatchObject({ kind: 'declare', name: 'name', varType: 'string' });
    expect(statements[3]).toMatchObject({ kind: 'assign', op: '=' });
    expect(statements[4]).toMatchObject({ kind: 'assign', op: '+=' });
  });

  it('parses IF / ELSE IF / ELSE with nested blocks and END IF', () => {
    const statements = body(`
IF a > b THEN
  PRINT "a"
ELSE IF a = b THEN
  PRINT "equal"
ELSE
  PRINT "b"
END IF
`);
    const statement = statements[0];
    expect(statement.kind).toBe('if');
    if (statement.kind !== 'if') return;
    expect(statement.branches).toHaveLength(2);
    expect(statement.branches[0].condition).toMatchObject({ kind: 'binary', op: '>' });
    expect(statement.branches[1].condition).toMatchObject({ kind: 'binary', op: '==' });
    expect(statement.elseBody).not.toBeNull();
  });

  it('parses WHILE with ENDWHILE and DO', () => {
    const statements = body(`
WHILE i < 5 DO
  SET i = i + 1
ENDWHILE
`);
    expect(statements[0].kind).toBe('while');
    if (statements[0].kind !== 'while') return;
    expect(statements[0].condition).toMatchObject({ kind: 'binary', op: '<' });
    expect(statements[0].body).toHaveLength(1);
  });

  it('parses FOR ... TO ... STEP with NEXT aliases', () => {
    const statements = body(`
FOR i = 1 TO 10 STEP 2
  PRINT i
NEXT i
FOR j = 5 TO 1 STEP -1
  PRINT j
ENDFOR
`);
    expect(statements[0]).toMatchObject({ kind: 'forRange', variable: 'i', inclusive: true, step: { kind: 'number', value: 2 } });
    expect(statements[1]).toMatchObject({ kind: 'forRange', variable: 'j', inclusive: true, step: { kind: 'unary', op: '-' } });
  });

  it('parses FUNCTION / RETURN / ENDFUNCTION and infers the return type', () => {
    const result = parse(
      `
FUNCTION add(a, b)
  RETURN a + b
ENDFUNCTION

DECLARE total AS INTEGER
total = add(2, 3)
PRINT total
`,
      'pseudocode',
    );
    expect(errors(result.diagnostics)).toEqual([]);
    expect(result.program.functions).toHaveLength(1);
    const fn = result.program.functions[0];
    expect(fn.name).toBe('add');
    expect(fn.params.map((param) => param.name)).toEqual(['a', 'b']);
    expect(fn.returns).toBe('number');
    expect(fn.body[0]).toMatchObject({ kind: 'return', value: { kind: 'binary', op: '+' } });
    expect(result.program.body.at(-1)).toMatchObject({ kind: 'output' });
  });

  it('parses arrays, indexing and string literals', () => {
    const statements = body(`
nums = [1, 2, 3]
nums[0] = 9
PRINT nums[0], "done"
`);
    expect(statements[0]).toMatchObject({ kind: 'assign', value: { kind: 'array' } });
    expect(statements[1]).toMatchObject({ kind: 'assign', target: { kind: 'index', name: 'nums' } });
    expect(statements[2]).toMatchObject({ kind: 'output' });
    if (statements[2].kind !== 'output') return;
    expect(statements[2].values).toHaveLength(2);
    expect(statements[2].values[0]).toMatchObject({ kind: 'index', name: 'nums' });
  });

  it('ignores comments in all three styles', () => {
    const statements = body(`
// double slash
# hash
' apostrophe comment
DECLARE x AS INTEGER ' trailing comment
x = 1 // trailing
PRINT x # trailing hash
`);
    expect(errors(parse(`
// double slash
# hash
' apostrophe comment
DECLARE x AS INTEGER ' trailing comment
x = 1 // trailing
PRINT x # trailing hash
`, 'pseudocode').diagnostics)).toEqual([]);
    expect(statements.map((statement) => statement.kind)).toEqual(['declare', 'assign', 'output']);
  });

  it('uses the declared type for INPUT and defaults to number', () => {
    const statements = body(`
DECLARE count AS INTEGER
INPUT count
DECLARE name AS STRING
INPUT name
`);
    const inputs = statements.filter((statement) => statement.kind === 'input');
    expect(inputs[0]).toMatchObject({ name: 'count', inputType: 'number' });
    expect(inputs[1]).toMatchObject({ name: 'name', inputType: 'string' });
  });

  it('supports boolean operators, MOD, and unary NOT', () => {
    const statements = body(`
IF NOT (a >= 1) AND b <> 0 OR c MOD 2 = 0 THEN
  PRINT TRUE
ENDIF
`);
    const statement = statements[0];
    expect(statement.kind).toBe('if');
    if (statement.kind !== 'if') return;
    expect(statement.branches[0].condition).toMatchObject({ kind: 'binary', op: '||' });
  });

  it('recovers from malformed input without throwing', () => {
    const cases = [
      'IF x > 1 THEN\nPRINT "x"\n',
      'DECLARE @ AS INTEGER\nPRINT 1',
      '',
      'FUNCTION broken(a\nRETURN a\n',
      'x = = 2',
    ];
    for (const source of cases) {
      const result = parse(source, 'pseudocode');
      expect(result.program).toBeDefined();
      expect(Array.isArray(result.diagnostics)).toBe(true);
      // At least one diagnostic for every malformed case except pure whitespace.
      if (source.trim().length > 0) expect(result.diagnostics.length).toBeGreaterThan(0);
    }
  });

  it('is detected as pseudocode', () => {
    expect(detectLanguage(SAMPLE_PROGRAMS.pseudocode)).toBe('pseudocode');
  });
});
