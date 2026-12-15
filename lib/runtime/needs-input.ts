import type { Program, Statement } from '@/lib/lang/ast';

function statementReadsInput(statement: Statement): boolean {
  switch (statement.kind) {
    case 'input':
      return true;
    case 'if':
      return (
        statement.branches.some(
          (branch) =>
            branch.body.some(statementReadsInput),
        ) ||
        (statement.elseBody?.some(statementReadsInput) ?? false)
      );
    case 'while':
      return statement.body.some(statementReadsInput);
    case 'forRange':
      return statement.body.some(statementReadsInput);
    case 'forC':
      return (
        (statement.init ? statementReadsInput(statement.init) : false) ||
        (statement.update ? statementReadsInput(statement.update) : false) ||
        statement.body.some(statementReadsInput)
      );
    default:
      return false;
  }
}

/** True when the parsed program contains an INPUT/input()/scanf/cin statement. */
export function programNeedsInput(program: Program): boolean {
  if (program.body.some(statementReadsInput)) return true;
  return program.functions.some((fn) => fn.body.some(statementReadsInput));
}
