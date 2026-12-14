// lib/lang/ast.ts
var LANGUAGE_LABELS = {
  pseudocode: "Pseudocode",
  c: "C",
  cpp: "C++",
  python: "Python"
};
function emptyProgram(language) {
  return { language, body: [], functions: [] };
}

// lib/lang/parse-c.ts
var CParseFailure = class {
  constructor(message, line) {
    this.message = message;
    this.line = line;
  }
  message;
  line;
};
var C_KEYWORDS = /* @__PURE__ */ new Set([
  "if",
  "else",
  "while",
  "for",
  "do",
  "switch",
  "case",
  "default",
  "return",
  "break",
  "continue",
  "goto",
  "sizeof",
  "typedef",
  "struct",
  "union",
  "enum",
  "class",
  "namespace",
  "template",
  "using",
  "public",
  "private",
  "protected",
  "virtual",
  "override",
  "final",
  "new",
  "delete",
  "throw",
  "try",
  "catch",
  "this",
  "nullptr",
  "true",
  "false",
  "NULL",
  "static_cast",
  "dynamic_cast",
  "reinterpret_cast",
  "const_cast"
]);
var QUALIFIERS = /* @__PURE__ */ new Set([
  "const",
  "static",
  "extern",
  "inline",
  "volatile",
  "register",
  "mutable",
  "constexpr",
  "consteval",
  "constinit",
  "thread_local",
  "typename"
]);
var BASE_TYPES = /* @__PURE__ */ new Set([
  "void",
  "int",
  "char",
  "float",
  "double",
  "bool",
  "string",
  "std::string",
  "auto",
  "signed",
  "unsigned",
  "long",
  "short",
  "size_t",
  "ssize_t",
  "int8_t",
  "int16_t",
  "int32_t",
  "int64_t",
  "uint8_t",
  "uint16_t",
  "uint32_t",
  "uint64_t",
  "wchar_t",
  "char16_t",
  "char32_t",
  "FILE"
]);
var C_OPERATORS = [
  "<<=",
  ">>=",
  "...",
  "::",
  "->",
  "++",
  "--",
  "<<",
  ">>",
  "<=",
  ">=",
  "==",
  "!=",
  "&&",
  "||",
  "+=",
  "-=",
  "*=",
  "/=",
  "%=",
  "&=",
  "|=",
  "^=",
  "##",
  "+",
  "-",
  "*",
  "/",
  "%",
  "=",
  "<",
  ">",
  "!",
  "~",
  "&",
  "|",
  "^",
  "?",
  ":",
  ";",
  ",",
  ".",
  "(",
  ")",
  "[",
  "]",
  "{",
  "}"
];
function isCDigit(ch) {
  return ch >= "0" && ch <= "9";
}
function isCIdentStart(ch) {
  return ch >= "a" && ch <= "z" || ch >= "A" && ch <= "Z" || ch === "_";
}
function isCIdentPart(ch) {
  return isCIdentStart(ch) || isCDigit(ch);
}
function decodeCString(raw) {
  let out = "";
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (ch !== "\\" || i + 1 >= raw.length) {
      out += ch;
      continue;
    }
    const next = raw[i + 1];
    switch (next) {
      case "n":
        out += "\n";
        i += 1;
        break;
      case "t":
        out += "	";
        i += 1;
        break;
      case "r":
        out += "\r";
        i += 1;
        break;
      case "a":
        out += "\x07";
        i += 1;
        break;
      case "b":
        out += "\b";
        i += 1;
        break;
      case "f":
        out += "\f";
        i += 1;
        break;
      case "v":
        out += "\v";
        i += 1;
        break;
      case "0":
        out += "\0";
        i += 1;
        break;
      case "\\":
      case '"':
      case "'":
      case "?":
        out += next;
        i += 1;
        break;
      case "x": {
        let hex = "";
        let j = i + 2;
        while (j < raw.length && /[0-9a-fA-F]/.test(raw[j])) {
          hex += raw[j];
          j += 1;
        }
        if (hex.length > 0) {
          out += String.fromCharCode(Number.parseInt(hex, 16));
          i = j - 1;
        } else {
          out += "x";
          i += 1;
        }
        break;
      }
      default:
        out += next;
        i += 1;
        break;
    }
  }
  return out;
}
function lexC(source, diagnostics) {
  const tokens = [];
  let i = 0;
  let line = 1;
  let column = 1;
  let atLineStart = true;
  const push = (kind, text, value, tokenLine = line, tokenColumn = column) => {
    tokens.push({ kind, text, value, line: tokenLine, column: tokenColumn });
  };
  while (i < source.length) {
    const ch = source[i];
    if (ch === "\r") {
      i += 1;
      continue;
    }
    if (ch === "\n") {
      i += 1;
      line += 1;
      column = 1;
      atLineStart = true;
      continue;
    }
    if (ch === " " || ch === "	" || ch === "\f" || ch === "\v") {
      i += 1;
      column += 1;
      continue;
    }
    if (ch === "#" && atLineStart) {
      while (i < source.length) {
        if (source[i] === "\n") {
          let last = i - 1;
          while (last >= 0 && (source[last] === " " || source[last] === "	" || source[last] === "\r")) last -= 1;
          if (source[last] === "\\") {
            i += 1;
            line += 1;
            column = 1;
            continue;
          }
          break;
        }
        i += 1;
      }
      continue;
    }
    atLineStart = false;
    if (ch === "/" && source[i + 1] === "/") {
      while (i < source.length && source[i] !== "\n") {
        i += 1;
        column += 1;
      }
      continue;
    }
    if (ch === "/" && source[i + 1] === "*") {
      i += 2;
      column += 2;
      while (i < source.length) {
        if (source[i] === "*" && source[i + 1] === "/") {
          i += 2;
          column += 2;
          break;
        }
        if (source[i] === "\n") {
          i += 1;
          line += 1;
          column = 1;
        } else {
          i += 1;
          column += 1;
        }
      }
      continue;
    }
    if (ch === '"') {
      const startLine = line;
      const startColumn = column;
      let raw = "";
      let closed = false;
      i += 1;
      column += 1;
      while (i < source.length && source[i] !== "\n") {
        if (source[i] === "\\" && i + 1 < source.length) {
          raw += source[i];
          raw += source[i + 1];
          i += 2;
          column += 2;
          continue;
        }
        if (source[i] === '"') {
          i += 1;
          column += 1;
          closed = true;
          break;
        }
        raw += source[i];
        i += 1;
        column += 1;
      }
      if (!closed) {
        diagnostics.push({ line: startLine, message: "Unterminated string literal.", severity: "error" });
      }
      const value = decodeCString(raw);
      tokens.push({ kind: "string", text: value, value, line: startLine, column: startColumn });
      continue;
    }
    if (ch === "'") {
      const startLine = line;
      const startColumn = column;
      let raw = "";
      let closed = false;
      i += 1;
      column += 1;
      while (i < source.length && source[i] !== "\n") {
        if (source[i] === "\\" && i + 1 < source.length) {
          raw += source[i];
          raw += source[i + 1];
          i += 2;
          column += 2;
          continue;
        }
        if (source[i] === "'") {
          i += 1;
          column += 1;
          closed = true;
          break;
        }
        raw += source[i];
        i += 1;
        column += 1;
      }
      if (!closed) {
        diagnostics.push({ line: startLine, message: "Unterminated character literal.", severity: "error" });
      }
      const decoded = decodeCString(raw);
      if (decoded.length > 1) {
        diagnostics.push({ line: startLine, message: "Multi-character literals are not supported.", severity: "warning" });
      }
      const value = decoded.length > 0 ? decoded.charCodeAt(0) : 0;
      tokens.push({ kind: "char", text: decoded, value, line: startLine, column: startColumn });
      continue;
    }
    if (isCDigit(ch) || ch === "." && isCDigit(source[i + 1] ?? "")) {
      const startColumn = column;
      let raw = "";
      if (ch === "0" && (source[i + 1] === "x" || source[i + 1] === "X")) {
        raw = source.slice(i, i + 2);
        i += 2;
        while (i < source.length && /[0-9a-fA-F]/.test(source[i])) {
          raw += source[i];
          i += 1;
        }
        const value = Number.parseInt(raw, 16);
        push("number", raw, Number.isFinite(value) ? value : 0, line, startColumn);
      } else if (ch === "0" && (source[i + 1] === "b" || source[i + 1] === "B")) {
        raw = source.slice(i, i + 2);
        i += 2;
        while (i < source.length && /[01]/.test(source[i])) {
          raw += source[i];
          i += 1;
        }
        const value = Number.parseInt(raw.slice(2), 2);
        push("number", raw, Number.isFinite(value) ? value : 0, line, startColumn);
      } else {
        while (i < source.length && (isCDigit(source[i]) || source[i] === ".")) {
          raw += source[i];
          i += 1;
        }
        if (source[i] === "e" || source[i] === "E") {
          let exp = source[i];
          i += 1;
          if (source[i] === "+" || source[i] === "-") {
            exp += source[i];
            i += 1;
          }
          while (i < source.length && isCDigit(source[i])) {
            exp += source[i];
            i += 1;
          }
          raw += exp;
        }
        while (i < source.length && /[uUlLfF]/.test(source[i])) i += 1;
        const value = Number(raw);
        push("number", raw, Number.isFinite(value) ? value : 0, line, startColumn);
      }
      column += i - (startColumn - 1);
      continue;
    }
    if (isCIdentStart(ch)) {
      const startColumn = column;
      let text = "";
      while (i < source.length && isCIdentPart(source[i])) {
        text += source[i];
        i += 1;
        column += 1;
      }
      while (source.startsWith("::", i) && isCIdentStart(source[i + 2] ?? "")) {
        text += "::";
        i += 2;
        column += 2;
        while (i < source.length && isCIdentPart(source[i])) {
          text += source[i];
          i += 1;
          column += 1;
        }
      }
      push("ident", text, void 0, line, startColumn);
      continue;
    }
    let matched = "";
    for (const op of C_OPERATORS) {
      if (source.startsWith(op, i)) {
        matched = op;
        break;
      }
    }
    if (matched) {
      push("op", matched);
      i += matched.length;
      column += matched.length;
      continue;
    }
    diagnostics.push({ line, column, message: `Unexpected character '${ch}'.`, severity: "error" });
    i += 1;
    column += 1;
  }
  tokens.push({ kind: "eof", text: "", line, column });
  return tokens;
}
function mapBaseType(raw) {
  if (raw === "void") return "any";
  if (raw === "auto") return "any";
  if (raw.includes("string")) return "string";
  if (raw.includes("bool")) return "bool";
  return "number";
}
function buildConcat(parts, line) {
  const flattened = [];
  for (const part of parts) {
    if (part.kind === "string" && part.value.length === 0) continue;
    const last = flattened[flattened.length - 1];
    if (part.kind === "string" && last?.kind === "string") {
      flattened[flattened.length - 1] = { kind: "string", value: last.value + part.value, line };
    } else {
      flattened.push(part);
    }
  }
  if (flattened.length === 0) return { kind: "string", value: "", line };
  if (flattened.length === 1) return flattened[0];
  let expr = flattened[0];
  for (let i = 1; i < flattened.length; i += 1) {
    expr = { kind: "binary", op: "+", left: expr, right: flattened[i], line };
  }
  return expr;
}
function exprToTarget(expr) {
  if (expr.kind === "var") return { kind: "variable", name: expr.name };
  if (expr.kind === "index") return { kind: "index", name: expr.name, index: expr.index };
  return null;
}
var CParser = class {
  constructor(source, dialect) {
    this.dialect = dialect;
    this.tokens = lexC(source, this.diagnostics);
  }
  dialect;
  tokens;
  pos = 0;
  diagnostics = [];
  body = [];
  functions = [];
  symbols = /* @__PURE__ */ new Map();
  /** Set while parsing `cout << a << b` operands so `<<` is not eaten as a shift. */
  stopShift = false;
  parse() {
    if (this.tokens.length <= 1) {
      this.diagnostics.push({ line: 1, message: "Source is empty.", severity: "info" });
      return { program: emptyProgram(this.dialect), diagnostics: this.diagnostics };
    }
    let guard = 0;
    while (!this.eof()) {
      if (++guard > 2e5) {
        this.diagnostics.push({ line: this.peek().line, message: "Parser stopped while recovering.", severity: "error" });
        break;
      }
      if (this.isOp(";")) {
        this.advance();
        continue;
      }
      const before = this.pos;
      this.guard(() => this.parseTopLevelItem());
      if (this.pos === before) this.advance();
    }
    const program = { language: this.dialect, body: this.body, functions: this.functions };
    return { program, diagnostics: this.diagnostics };
  }
  /* ---------------------------------------------------------------- */
  /* Token helpers                                                    */
  /* ---------------------------------------------------------------- */
  peek(offset = 0) {
    return this.tokens[Math.min(this.pos + offset, this.tokens.length - 1)];
  }
  advance() {
    const token = this.peek();
    if (this.pos < this.tokens.length - 1) this.pos += 1;
    return token;
  }
  eof() {
    return this.peek().kind === "eof";
  }
  isOp(op, offset = 0) {
    const token = this.peek(offset);
    return token.kind === "op" && token.text === op;
  }
  matchOp(op) {
    if (!this.isOp(op)) return false;
    this.advance();
    return true;
  }
  isWord(word, offset = 0) {
    const token = this.peek(offset);
    return token.kind === "ident" && token.text === word;
  }
  matchWord(word) {
    if (!this.isWord(word)) return false;
    this.advance();
    return true;
  }
  error(message, line = this.peek().line) {
    this.diagnostics.push({ line, message, severity: "error" });
  }
  warn(message, line = this.peek().line) {
    this.diagnostics.push({ line, message, severity: "warning" });
  }
  guard(fn) {
    try {
      fn();
    } catch (error) {
      if (error instanceof CParseFailure) {
        this.error(error.message, error.line);
      } else if (error instanceof Error) {
        this.error(`Internal parse error: ${error.message}`, this.peek().line);
      } else {
        this.error("Internal parse error.", this.peek().line);
      }
      this.syncStatement();
    }
  }
  syncStatement() {
    let depth = 0;
    while (!this.eof()) {
      if (this.isOp("{")) {
        depth += 1;
        this.advance();
        continue;
      }
      if (this.isOp("}")) {
        if (depth === 0) return;
        depth -= 1;
        this.advance();
        continue;
      }
      if (depth === 0 && this.isOp(";")) {
        this.advance();
        return;
      }
      this.advance();
    }
  }
  isTypeStart(token) {
    return token.kind === "ident" && (BASE_TYPES.has(token.text) || QUALIFIERS.has(token.text));
  }
  parseType() {
    const start = this.pos;
    while (this.peek().kind === "ident" && QUALIFIERS.has(this.peek().text)) this.advance();
    let raw = "";
    let sawBase = false;
    while (this.peek().kind === "ident") {
      const text = this.peek().text;
      if (BASE_TYPES.has(text)) {
        raw += (raw.length > 0 ? " " : "") + text;
        sawBase = true;
        this.advance();
        continue;
      }
      if (QUALIFIERS.has(text)) {
        this.advance();
        continue;
      }
      break;
    }
    if (!sawBase) {
      this.pos = start;
      return null;
    }
    let pointerDepth = 0;
    while (this.isOp("*") || this.isOp("&")) {
      pointerDepth += 1;
      this.advance();
    }
    while (this.peek().kind === "ident" && QUALIFIERS.has(this.peek().text)) this.advance();
    let type = mapBaseType(raw);
    if (pointerDepth > 0) {
      if (raw.includes("char")) type = "string";
      else type = "any";
    }
    return { type, raw, isVoid: raw.trim() === "void", pointerDepth };
  }
  /* ---------------------------------------------------------------- */
  /* Top level                                                        */
  /* ---------------------------------------------------------------- */
  parseTopLevelItem() {
    const token = this.peek();
    if (token.kind === "ident") {
      switch (token.text) {
        case "using": {
          const start2 = this.advance();
          while (!this.eof() && !this.isOp(";")) this.advance();
          this.matchOp(";");
          if (this.dialect === "c") {
            this.warn('"using" is a C++ construct; it was ignored in this C source.', start2.line);
          }
          return;
        }
        case "namespace": {
          this.error("Namespaces are not supported.", token.line);
          this.skipConstruct();
          return;
        }
        case "typedef": {
          this.error("typedef declarations are not supported.", token.line);
          this.skipToSemicolon();
          return;
        }
        case "struct":
        case "union":
        case "enum":
        case "class": {
          this.error(`${token.text} declarations are not supported.`, token.line);
          this.skipConstruct();
          return;
        }
        case "template": {
          this.error("Templates are not supported.", token.line);
          this.skipConstruct();
          return;
        }
        case "extern": {
          if (this.peek(1).kind === "string") {
            this.error('extern "C" blocks are not supported.', token.line);
            this.skipConstruct();
          } else {
            this.parseDeclarationItem();
          }
          return;
        }
        case "static_assert": {
          this.error("static_assert is not supported.", token.line);
          this.skipToSemicolon();
          return;
        }
        default:
          break;
      }
    }
    if (!this.isTypeStart(token)) {
      this.error(`Unexpected token "${token.text}" at the top level.`, token.line);
      this.syncStatement();
      return;
    }
    const start = this.pos;
    const type = this.parseType();
    if (!type) {
      this.pos = start;
      this.error("Could not parse a declaration.", token.line);
      this.syncStatement();
      return;
    }
    if (this.peek().kind !== "ident") {
      this.pos = start;
      this.error("Expected a function or variable name.", token.line);
      this.syncStatement();
      return;
    }
    const nameToken = this.peek();
    if (!(this.peek(1).kind === "op" && this.peek(1).text === "(")) {
      this.pos = start;
      this.parseDeclarationItem();
      this.warn("Global declarations are treated as part of the main program.", nameToken.line);
      return;
    }
    this.advance();
    this.parseFunction(nameToken.text, type, nameToken.line);
  }
  parseDeclarationItem() {
    const declarations = this.parseDeclaration(true);
    this.body.push(...declarations);
  }
  parseFunction(name, returnType, line) {
    const params = this.parseParameterList();
    while (!this.eof() && !this.isOp("{") && !this.isOp(";") && !this.isOp("}")) {
      this.advance();
    }
    if (this.matchOp(";")) return;
    if (!this.matchOp("{")) {
      this.error(`Expected "{" for function "${name}".`, line);
      this.syncStatement();
      return;
    }
    const savedSymbols = new Map(this.symbols);
    for (const param of params) this.symbols.set(param.name, param.type);
    const body = this.parseBlockRest();
    const inferred = returnType.isVoid ? null : returnType.type === "any" ? this.inferReturn(body) : returnType.type;
    this.symbols.clear();
    for (const [key, value] of savedSymbols) this.symbols.set(key, value);
    if (name === "main") {
      this.body.push(...body);
    } else {
      this.functions.push({ kind: "function", name, params, returns: inferred, body, line });
    }
  }
  parseParameterList() {
    const params = [];
    if (!this.matchOp("(")) {
      this.error('Expected "(" before the parameter list.', this.peek().line);
      return params;
    }
    if (this.matchOp(")")) return params;
    if (this.isWord("void") && this.peek(1).kind === "op" && this.peek(1).text === ")") {
      this.advance();
      this.matchOp(")");
      return params;
    }
    let index = 0;
    for (; ; ) {
      if (this.isOp("...")) {
        this.error("Variadic functions are not supported.", this.peek().line);
        this.advance();
        break;
      }
      const type = this.parseType();
      if (!type) {
        this.error("Expected a parameter type.", this.peek().line);
        this.syncToParameterEnd();
        break;
      }
      let name = "";
      if (this.peek().kind === "ident" && !QUALIFIERS.has(this.peek().text)) {
        name = this.advance().text;
      }
      let arraySuffix = false;
      while (this.isOp("[")) {
        arraySuffix = true;
        this.skipBalanced("[", "]");
      }
      let paramType = type.type;
      if (arraySuffix) {
        paramType = type.raw.includes("char") && type.pointerDepth === 0 ? "string" : "array";
      }
      if (!name) {
        name = `arg${index}`;
        this.warn(`Unnamed function parameter was given the name "${name}".`, this.peek().line);
      }
      index += 1;
      if (this.isOp("=")) {
        this.warn(`Default value for parameter "${name}" is ignored.`, this.peek().line);
        this.advance();
        this.skipToParameterEnd();
      }
      params.push({ name, type: paramType });
      if (this.matchOp(",")) continue;
      break;
    }
    if (!this.matchOp(")")) {
      this.error('Expected ")" after the parameter list.', this.peek().line);
    }
    return params;
  }
  syncToParameterEnd() {
    let depth = 0;
    while (!this.eof()) {
      if (this.isOp("(") || this.isOp("[")) depth += 1;
      else if (this.isOp(")") || this.isOp("]")) {
        if (depth === 0) return;
        depth -= 1;
      } else if (this.isOp(",") && depth === 0) return;
      else if (this.isOp("{") || this.isOp(";")) return;
      this.advance();
    }
  }
  skipToParameterEnd() {
    let depth = 0;
    while (!this.eof()) {
      if (this.isOp("(") || this.isOp("[")) depth += 1;
      else if (this.isOp(")") || this.isOp("]")) {
        if (depth === 0) return;
        depth -= 1;
      } else if (this.isOp(",") && depth === 0) return;
      this.advance();
    }
  }
  inferReturn(body) {
    const found = [];
    const visitExpr = (expr) => {
      switch (expr.kind) {
        case "string":
          return "string";
        case "bool":
          return "bool";
        case "array":
          return "array";
        case "number":
          return "number";
        case "binary":
          if (expr.op === "==" || expr.op === "!=" || expr.op === "<" || expr.op === "<=" || expr.op === ">" || expr.op === ">=" || expr.op === "&&" || expr.op === "||") {
            return "bool";
          }
          if (expr.op === "+" && (visitExpr(expr.left) === "string" || visitExpr(expr.right) === "string")) return "string";
          return "number";
        case "unary":
          return expr.op === "!" ? "bool" : "number";
        case "call":
          return expr.name === "str" || expr.name === "chr" ? "string" : "number";
        default:
          return "number";
      }
    };
    const visit = (statements) => {
      for (const statement of statements) {
        if (statement.kind === "return" && statement.value) {
          const type = visitExpr(statement.value);
          if (type !== "any") found.push(type);
        } else if (statement.kind === "if") {
          for (const branch of statement.branches) visit(branch.body);
          if (statement.elseBody) visit(statement.elseBody);
        } else if (statement.kind === "while" || statement.kind === "forRange" || statement.kind === "forC") {
          visit(statement.body);
        }
      }
    };
    visit(body);
    if (found.includes("string")) return "string";
    if (found.includes("bool")) return "bool";
    if (found.includes("array")) return "array";
    if (found.includes("number")) return "number";
    return null;
  }
  skipToSemicolon() {
    let depth = 0;
    while (!this.eof()) {
      if (this.isOp("{")) depth += 1;
      else if (this.isOp("}")) {
        if (depth === 0) return;
        depth -= 1;
      } else if (this.isOp(";") && depth === 0) {
        this.advance();
        return;
      }
      this.advance();
    }
  }
  skipConstruct() {
    let sawBrace = false;
    while (!this.eof()) {
      if (this.isOp("{")) {
        sawBrace = true;
        this.skipBalanced("{", "}");
        break;
      }
      if (this.isOp(";")) {
        this.advance();
        break;
      }
      this.advance();
    }
    if (sawBrace) this.matchOp(";");
  }
  skipBalanced(open, close) {
    if (!this.isOp(open)) return;
    let depth = 0;
    while (!this.eof()) {
      if (this.isOp(open)) depth += 1;
      else if (this.isOp(close)) {
        depth -= 1;
        if (depth === 0) {
          this.advance();
          return;
        }
      }
      this.advance();
    }
  }
  /* ---------------------------------------------------------------- */
  /* Declarations                                                     */
  /* ---------------------------------------------------------------- */
  parseDeclaration(consumeSemicolon) {
    const statements = [];
    const start = this.peek();
    const base = this.parseType();
    if (!base) {
      throw new CParseFailure("Expected a type name.", start.line);
    }
    for (let declaratorIndex = 0; ; declaratorIndex += 1) {
      let pointerDepth = declaratorIndex === 0 ? base.pointerDepth : 0;
      while (this.isOp("*") || this.isOp("&")) {
        pointerDepth += 1;
        this.advance();
      }
      const nameToken = this.peek();
      if (nameToken.kind !== "ident") {
        this.error("Expected a variable or function name in the declaration.", nameToken.line);
        this.syncStatement();
        return statements;
      }
      this.advance();
      const name = nameToken.text;
      let arraySuffix = false;
      let arraySize = null;
      while (this.isOp("[")) {
        arraySuffix = true;
        this.advance();
        if (this.matchOp("]")) {
          arraySize = null;
        } else {
          const sizeExpr = this.parseExpression();
          if (sizeExpr.kind === "number" && Number.isInteger(sizeExpr.value) && sizeExpr.value >= 0 && sizeExpr.value <= 1e5) {
            arraySize = sizeExpr.value;
          } else {
            this.warn("Only constant array bounds are supported; assuming 100 elements.", sizeExpr.line);
          }
          if (!this.matchOp("]")) {
            this.error('Expected "]" after the array bound.', this.peek().line);
            this.skipBalanced("[", "]");
          }
        }
      }
      let init = null;
      if (this.matchOp("=")) {
        if (this.isOp("{")) {
          init = this.parseInitializerList();
        } else {
          init = this.parseExpression();
        }
      }
      let varType;
      if (arraySuffix && base.raw.includes("char") && pointerDepth === 0 && (init === null || init.kind === "string")) {
        varType = "string";
        if (init !== null && init.kind !== "string") {
          this.warn("Character-array initialisers other than string literals are not supported.", nameToken.line);
          init = null;
        }
      } else if (arraySuffix) {
        varType = "array";
        if (init === null) {
          const size = arraySize ?? 0;
          if (size > 0) {
            init = {
              kind: "array",
              elements: Array.from({ length: Math.min(size, 1e5) }, () => ({ kind: "number", value: 0, line: nameToken.line })),
              line: nameToken.line
            };
          } else {
            this.error(
              `Array "${name}" has no size or initialiser; generation will assume 100 elements.`,
              nameToken.line
            );
          }
        } else if (init.kind !== "array") {
          this.warn(`Array "${name}" has a non-list initialiser.`, nameToken.line);
          init = { kind: "array", elements: [init], line: nameToken.line };
        }
      } else if (base.raw.includes("char") && pointerDepth > 0) {
        varType = "string";
      } else {
        varType = base.type;
        if (varType === "any" && init) {
          varType = init.kind === "string" ? "string" : init.kind === "bool" ? "bool" : init.kind === "array" ? "array" : "number";
        }
        if (varType === "any") varType = "number";
      }
      this.symbols.set(name, varType);
      statements.push({ kind: "declare", name, varType, init, line: nameToken.line });
      if (this.matchOp(",")) continue;
      break;
    }
    if (consumeSemicolon && !this.matchOp(";")) {
      this.error('Expected ";" after the declaration.', this.peek().line);
      this.syncStatement();
    }
    return statements;
  }
  parseInitializerList() {
    const line = this.peek().line;
    this.matchOp("{");
    const elements = [];
    if (!this.isOp("}")) {
      for (; ; ) {
        if (this.isOp("{")) {
          this.error("Nested initialiser lists are not supported.", this.peek().line);
          this.skipBalanced("{", "}");
        } else {
          elements.push(this.parseExpression());
        }
        if (!this.matchOp(",")) break;
        if (this.isOp("}")) break;
      }
    }
    if (!this.matchOp("}")) {
      this.error('Expected "}" after the initialiser list.', this.peek().line);
      this.syncStatement();
    }
    return { kind: "array", elements, line };
  }
  /* ---------------------------------------------------------------- */
  /* Statements                                                       */
  /* ---------------------------------------------------------------- */
  parseBlockRest() {
    const statements = [];
    let guard = 0;
    while (!this.eof() && !this.isOp("}")) {
      if (++guard > 1e5) {
        this.error("Stopped parsing a block that did not make progress.", this.peek().line);
        break;
      }
      if (this.isOp(";")) {
        this.advance();
        continue;
      }
      const before = this.pos;
      this.guard(() => {
        const parsed = this.parseStatement();
        statements.push(...parsed);
      });
      if (this.pos === before) this.advance();
    }
    if (!this.matchOp("}")) {
      this.error('Missing "}" for this block.', this.peek().line);
    }
    return statements;
  }
  parseBody() {
    if (this.matchOp("{")) return this.parseBlockRest();
    if (this.matchOp(";")) return [];
    return this.parseStatement();
  }
  parseStatement() {
    const token = this.peek();
    if (token.kind === "ident") {
      switch (token.text) {
        case "if":
          return this.parseIf();
        case "else":
          this.error("Unexpected ELSE without a matching IF.", token.line);
          this.advance();
          this.parseBody();
          return [];
        case "while":
          return this.parseWhile();
        case "for":
          return this.parseFor();
        case "do":
          return this.parseDo();
        case "switch":
          this.error("switch statements are not supported.", token.line);
          this.skipStatementBlock();
          return [];
        case "case":
        case "default":
          this.error("case/default labels are not supported.", token.line);
          this.skipToSemicolon();
          return [];
        case "return":
          return this.parseReturn();
        case "break":
          this.advance();
          this.matchOp(";");
          return [{ kind: "break", line: token.line }];
        case "continue":
          this.advance();
          this.matchOp(";");
          return [{ kind: "continue", line: token.line }];
        case "goto":
          this.error("goto is not supported.", token.line);
          this.skipToSemicolon();
          return [];
        case "using":
          if (this.dialect === "cpp") {
            this.skipToSemicolon();
            return [];
          }
          break;
        case "typedef":
        case "struct":
        case "union":
        case "enum":
        case "class":
        case "namespace":
        case "template":
          this.error(`${token.text} declarations inside functions are not supported.`, token.line);
          this.skipConstruct();
          return [];
        case "try":
        case "catch":
        case "throw":
        case "new":
        case "delete":
          this.error(`"${token.text}" is not supported.`, token.line);
          this.skipToSemicolon();
          return [];
        case "printf":
        case "std::printf":
          return this.parsePrintf();
        case "scanf":
        case "std::scanf":
          return this.parseScanf();
        case "cout":
        case "std::cout":
          if (this.peek(1).kind === "op" && this.peek(1).text === "<<") return this.parseCout();
          break;
        case "cin":
        case "std::cin":
          if (this.peek(1).kind === "op" && this.peek(1).text === ">>") return this.parseCin();
          break;
        case "puts":
        case "std::puts":
          return this.parsePuts();
        case "putchar":
          return this.parsePutchar();
        case "std::cerr":
        case "cerr":
          this.error("std::cerr is not supported as a program output.", token.line);
          this.skipToSemicolon();
          return [];
        default:
          break;
      }
      if (this.isTypeStart(token)) {
        return this.parseDeclaration(true);
      }
    }
    if ((this.isOp("++") || this.isOp("--")) && this.peek(1).kind === "ident") {
      const opToken = this.advance();
      const nameToken = this.peek();
      let target = { kind: "variable", name: nameToken.text };
      this.advance();
      if (this.matchOp("[")) {
        const index = this.parseExpression();
        if (!this.matchOp("]")) this.error('Expected "]".', this.peek().line);
        target = { kind: "index", name: nameToken.text, index };
      }
      this.matchOp(";");
      return [
        {
          kind: "assign",
          target,
          op: opToken.text === "++" ? "+=" : "-=",
          value: { kind: "number", value: 1, line: opToken.line },
          line: opToken.line
        }
      ];
    }
    if (token.kind === "ident") {
      const inc = this.lookaheadPostfixInc();
      if (inc !== null) {
        const nameToken = this.advance();
        let target = { kind: "variable", name: nameToken.text };
        if (this.matchOp("[")) {
          const index = this.parseExpression();
          if (!this.matchOp("]")) this.error('Expected "]".', this.peek().line);
          target = { kind: "index", name: nameToken.text, index };
        }
        const opToken = this.advance();
        this.matchOp(";");
        return [
          {
            kind: "assign",
            target,
            op: opToken.text === "++" ? "+=" : "-=",
            value: { kind: "number", value: 1, line: opToken.line },
            line: opToken.line
          }
        ];
      }
    }
    return this.parseExpressionStatement(true);
  }
  lookaheadPostfixInc() {
    let i = this.pos;
    if (this.tokens[i]?.kind !== "ident") return null;
    i += 1;
    if (this.tokens[i]?.kind === "op" && this.tokens[i].text === "[") {
      let depth = 0;
      for (; i < this.tokens.length; i += 1) {
        const token = this.tokens[i];
        if (token.kind !== "op") continue;
        if (token.text === "[") depth += 1;
        else if (token.text === "]") {
          depth -= 1;
          if (depth === 0) {
            i += 1;
            break;
          }
        }
      }
    }
    const next = this.tokens[i];
    if (next?.kind === "op" && (next.text === "++" || next.text === "--")) return next.text;
    return null;
  }
  parseExpressionStatement(consumeSemicolon) {
    const start = this.peek();
    if ((this.isOp("++") || this.isOp("--")) && this.peek(1).kind === "ident") {
      const opToken = this.advance();
      const nameToken = this.advance();
      let target = { kind: "variable", name: nameToken.text };
      if (this.matchOp("[")) {
        const index = this.parseExpression();
        if (!this.matchOp("]")) this.error('Expected "]".', this.peek().line);
        target = { kind: "index", name: nameToken.text, index };
      }
      if (consumeSemicolon) this.matchOp(";");
      return [
        {
          kind: "assign",
          target,
          op: opToken.text === "++" ? "+=" : "-=",
          value: { kind: "number", value: 1, line: opToken.line },
          line: opToken.line
        }
      ];
    }
    if (this.lookaheadPostfixInc() !== null) {
      const nameToken = this.advance();
      let target = { kind: "variable", name: nameToken.text };
      if (this.matchOp("[")) {
        const index = this.parseExpression();
        if (!this.matchOp("]")) this.error('Expected "]".', this.peek().line);
        target = { kind: "index", name: nameToken.text, index };
      }
      const opToken = this.advance();
      if (consumeSemicolon) this.matchOp(";");
      return [
        {
          kind: "assign",
          target,
          op: opToken.text === "++" ? "+=" : "-=",
          value: { kind: "number", value: 1, line: opToken.line },
          line: opToken.line
        }
      ];
    }
    const left = this.parseExpression();
    const token = this.peek();
    if (token.kind === "op" && (token.text === "=" || token.text === "+=" || token.text === "-=" || token.text === "*=" || token.text === "/=" || token.text === "%=")) {
      this.advance();
      const target = exprToTarget(left);
      if (!target) {
        this.error("The left side of the assignment is not assignable.", token.line);
      }
      const value = this.parseExpression();
      if (this.isOp("=")) {
        this.error("Chained assignment is not supported.", this.peek().line);
      }
      if (consumeSemicolon && !this.matchOp(";")) {
        this.error('Expected ";" after the assignment.', this.peek().line);
        this.syncStatement();
      }
      if (!target) return [];
      const op = token.text === "=" ? "=" : token.text;
      return [{ kind: "assign", target, op, value, line: start.line }];
    }
    if (consumeSemicolon && !this.matchOp(";")) {
      this.error('Expected ";" after the expression.', this.peek().line);
      this.syncStatement();
    }
    return [{ kind: "expr", expr: left, line: start.line }];
  }
  parseIf() {
    const start = this.advance();
    if (!this.matchOp("(")) this.error('Expected "(" after IF.', start.line);
    const condition = this.parseExpression();
    if (!this.matchOp(")")) this.error('Expected ")" after the IF condition.', this.peek().line);
    const body = this.parseBody();
    const branches = [{ condition, body }];
    let elseBody = null;
    while (this.isWord("else")) {
      this.advance();
      if (this.isWord("if")) {
        this.advance();
        if (!this.matchOp("(")) this.error('Expected "(" after ELSE IF.', this.peek().line);
        const branchCondition = this.parseExpression();
        if (!this.matchOp(")")) this.error('Expected ")" after the ELSE IF condition.', this.peek().line);
        branches.push({ condition: branchCondition, body: this.parseBody() });
        continue;
      }
      elseBody = this.parseBody();
      break;
    }
    return [{ kind: "if", branches, elseBody, line: start.line }];
  }
  parseWhile() {
    const start = this.advance();
    if (!this.matchOp("(")) this.error('Expected "(" after WHILE.', start.line);
    const condition = this.parseExpression();
    if (!this.matchOp(")")) this.error('Expected ")" after the WHILE condition.', this.peek().line);
    const body = this.parseBody();
    return [{ kind: "while", condition, body, line: start.line }];
  }
  parseFor() {
    const start = this.advance();
    if (!this.matchOp("(")) this.error('Expected "(" after FOR.', start.line);
    let init = null;
    if (!this.isOp(";")) {
      if (this.isTypeStart(this.peek())) {
        const declarations = this.parseDeclaration(false);
        init = declarations[0] ?? null;
        if (declarations.length > 1) {
          this.warn("Only the first declaration in a for-loop initialiser is kept.", start.line);
        }
      } else {
        const statements = this.parseExpressionStatement(false);
        init = statements[0] ?? null;
      }
    }
    if (!this.matchOp(";")) {
      this.error('Expected ";" after the FOR initialiser.', this.peek().line);
      this.syncStatement();
      return [];
    }
    let condition = null;
    if (!this.isOp(";")) condition = this.parseExpression();
    if (!this.matchOp(";")) {
      this.error('Expected ";" after the FOR condition.', this.peek().line);
      this.syncStatement();
      return [];
    }
    let update = null;
    if (!this.isOp(")")) {
      const statements = this.parseExpressionStatement(false);
      update = statements[0] ?? null;
    }
    if (!this.matchOp(")")) {
      this.error('Expected ")" after the FOR header.', this.peek().line);
      this.syncStatement();
      return [];
    }
    const body = this.parseBody();
    return [{ kind: "forC", init, condition, update, body, line: start.line }];
  }
  parseDo() {
    const start = this.advance();
    this.error("do/while loops are not supported; the body was skipped.", start.line);
    this.parseBody();
    if (this.matchWord("while")) {
      if (this.matchOp("(")) {
        try {
          this.parseExpression();
        } catch {
        }
        this.matchOp(")");
      }
    }
    this.matchOp(";");
    return [];
  }
  parseReturn() {
    const start = this.advance();
    if (this.isOp(";")) {
      this.advance();
      return [{ kind: "return", value: null, line: start.line }];
    }
    const value = this.parseExpression();
    if (!this.matchOp(";")) {
      this.error('Expected ";" after RETURN.', this.peek().line);
      this.syncStatement();
    }
    return [{ kind: "return", value, line: start.line }];
  }
  skipStatementBlock() {
    while (!this.eof() && !this.isOp("{") && !this.isOp(";")) this.advance();
    if (this.isOp("{")) this.skipBalanced("{", "}");
    else this.matchOp(";");
  }
  /* ---------------------------------------------------------------- */
  /* printf / scanf / cout / cin                                      */
  /* ---------------------------------------------------------------- */
  readFormatString(callName) {
    this.matchOp("(");
    let format = "";
    let sawString = false;
    while (this.peek().kind === "string") {
      sawString = true;
      format += String(this.peek().value ?? "");
      this.advance();
    }
    if (!sawString) {
      this.error(`${callName} requires a string literal format argument.`, this.peek().line);
      this.skipCallRemainder();
      return null;
    }
    return format;
  }
  skipCallRemainder() {
    let depth = 0;
    while (!this.eof()) {
      if (this.isOp("(")) depth += 1;
      else if (this.isOp(")")) {
        if (depth === 0) {
          this.advance();
          break;
        }
        depth -= 1;
      } else if (this.isOp(";") && depth === 0) break;
      this.advance();
    }
    this.matchOp(";");
  }
  parsePrintf() {
    const start = this.advance();
    const format = this.readFormatString("printf");
    if (format === null) return [];
    const args = [];
    while (!this.eof() && !this.isOp(")")) {
      if (this.matchOp(",")) continue;
      args.push(this.parseExpression());
    }
    if (!this.matchOp(")")) this.error('Expected ")" after the printf arguments.', this.peek().line);
    this.matchOp(";");
    const values = this.buildPrintfValues(format, args, start.line);
    return [{ kind: "output", values, line: start.line }];
  }
  buildPrintfValues(format, args, line) {
    let text = format;
    if (text.endsWith("\n")) text = text.slice(0, -1);
    if (text.endsWith("\r")) text = text.slice(0, -1);
    const parts = [];
    let literal = "";
    let argIndex = 0;
    let i = 0;
    const flush = () => {
      if (literal.length > 0) {
        parts.push({ kind: "string", value: literal, line });
        literal = "";
      }
    };
    while (i < text.length) {
      if (text[i] !== "%") {
        literal += text[i];
        i += 1;
        continue;
      }
      if (text[i + 1] === "%") {
        literal += "%";
        i += 2;
        continue;
      }
      const specStart = i;
      i += 1;
      while (i < text.length && /[-+ #0]/.test(text[i])) i += 1;
      const hasWidth = /[0-9]/.test(text[i] ?? "") || text[i] === "*";
      while (i < text.length && /[0-9*]/.test(text[i])) i += 1;
      let hasPrecision = false;
      if (text[i] === ".") {
        hasPrecision = true;
        i += 1;
        while (i < text.length && /[0-9*]/.test(text[i])) i += 1;
      }
      while (i < text.length && /[hlLzjt]/.test(text[i])) i += 1;
      if (i >= text.length) {
        literal += text.slice(specStart);
        break;
      }
      const spec = text[i];
      i += 1;
      if (hasWidth || hasPrecision) {
        this.warn("printf width/precision is not preserved in the intermediate program.", line);
      }
      const arg = args[argIndex];
      if (spec === "s") {
        if (arg) {
          flush();
          parts.push(arg);
          argIndex += 1;
        } else {
          this.warn("printf has fewer arguments than format specifiers.", line);
          literal += text.slice(specStart, i);
        }
        continue;
      }
      if (spec === "c") {
        if (arg) {
          flush();
          parts.push({ kind: "call", name: "chr", args: [arg], line });
          argIndex += 1;
        } else {
          this.warn("printf has fewer arguments than format specifiers.", line);
          literal += text.slice(specStart, i);
        }
        continue;
      }
      if ("diuoxXfFeEgG".includes(spec)) {
        if (arg) {
          flush();
          parts.push({ kind: "call", name: "str", args: [arg], line });
          argIndex += 1;
        } else {
          this.warn("printf has fewer arguments than format specifiers.", line);
          literal += text.slice(specStart, i);
        }
        continue;
      }
      if (spec === "p") {
        this.error("printf %p (pointers) is not supported.", line);
        literal += text.slice(specStart, i);
        continue;
      }
      this.warn(`printf format "%${spec}" is not supported; it was kept as text.`, line);
      literal += text.slice(specStart, i);
    }
    flush();
    if (argIndex < args.length) {
      this.warn("printf has more arguments than format specifiers; extra arguments were ignored.", line);
    }
    if (parts.length === 0) return [];
    return [buildConcat(parts, line)];
  }
  parseScanf() {
    const start = this.advance();
    const format = this.readFormatString("scanf");
    if (format === null) return [];
    const specs = [];
    for (let i = 0; i < format.length; i += 1) {
      if (format[i] !== "%") continue;
      if (format[i + 1] === "%") {
        i += 1;
        continue;
      }
      let j = i + 1;
      while (j < format.length && /[-+ #0-9.*hlLzjt]/.test(format[j])) j += 1;
      if (j < format.length) {
        specs.push(format[j]);
        i = j;
      }
    }
    const statements = [];
    let specIndex = 0;
    while (!this.eof() && !this.isOp(")")) {
      if (this.matchOp(",")) continue;
      const addressOf = this.matchOp("&");
      const targetToken = this.peek();
      if (targetToken.kind !== "ident") {
        this.error("scanf arguments must be variables (optionally preceded by &).", targetToken.line);
        this.skipToParameterEnd();
        break;
      }
      this.advance();
      if (this.isOp("[")) {
        this.error("scanf into array elements is not supported.", targetToken.line);
        this.skipBalanced("[", "]");
      }
      const spec = specs[specIndex];
      specIndex += 1;
      let inputType = "number";
      if (spec === "s") inputType = "string";
      else if (spec === "c") {
        this.warn("scanf %c is treated as a numeric character code.", start.line);
      } else if (spec === void 0) {
        this.warn("scanf has more arguments than format specifiers; assuming a number.", start.line);
      } else if (!"diuoxXfFeEgG".includes(spec)) {
        this.warn(`scanf format "%${spec}" is not supported; assuming a number.`, start.line);
      }
      if (!addressOf && inputType !== "string" && spec !== "s") {
        this.warn(`scanf expects an address for "${targetToken.text}"; & was implied.`, targetToken.line);
      }
      this.symbols.set(targetToken.text, inputType);
      statements.push({ kind: "input", name: targetToken.text, prompt: null, inputType, line: start.line });
    }
    if (!this.matchOp(")")) this.error('Expected ")" after the scanf arguments.', this.peek().line);
    this.matchOp(";");
    if (specIndex < specs.length) {
      this.warn("scanf has fewer arguments than format specifiers.", start.line);
    }
    return statements;
  }
  parseCout() {
    const start = this.advance();
    const parts = [];
    const savedStopShift = this.stopShift;
    this.stopShift = true;
    while (!this.eof() && !this.isOp(";")) {
      if (this.matchOp("<<")) continue;
      if (this.isWord("endl") || this.isWord("std::endl")) {
        this.advance();
        continue;
      }
      const expr = this.parseExpression();
      if (expr.kind === "string") {
        let value = expr.value;
        if (value.endsWith("\n")) value = value.slice(0, -1);
        if (value.length > 0) parts.push({ kind: "string", value, line: expr.line });
        continue;
      }
      if (expr.kind === "call" && expr.name.toLowerCase() === "str") {
        parts.push(expr);
        continue;
      }
      parts.push({ kind: "call", name: "str", args: [expr], line: expr.line });
    }
    this.stopShift = savedStopShift;
    if (!this.matchOp(";")) this.error('Expected ";" after the cout statement.', this.peek().line);
    const values = parts.length > 0 ? [buildConcat(parts, start.line)] : [];
    return [{ kind: "output", values, line: start.line }];
  }
  parseCin() {
    const start = this.advance();
    const statements = [];
    while (!this.eof() && !this.isOp(";")) {
      if (this.matchOp(">>")) continue;
      const token = this.peek();
      if (token.kind !== "ident") {
        this.error("std::cin expects a variable.", token.line);
        this.skipToSemicolon();
        return statements;
      }
      this.advance();
      if (this.isOp(".")) {
        this.error("std::cin member functions are not supported.", token.line);
        this.skipToSemicolon();
        return statements;
      }
      let inputType = this.symbols.get(token.text) ?? "number";
      if (inputType !== "string" && inputType !== "bool") inputType = "number";
      this.symbols.set(token.text, inputType);
      statements.push({ kind: "input", name: token.text, prompt: null, inputType, line: start.line });
    }
    if (!this.matchOp(";")) this.error('Expected ";" after the cin statement.', this.peek().line);
    return statements;
  }
  parsePuts() {
    const start = this.advance();
    this.matchOp("(");
    let text = "";
    let saw = false;
    while (this.peek().kind === "string") {
      saw = true;
      text += String(this.peek().value ?? "");
      this.advance();
    }
    if (!saw) {
      this.error("puts requires a string literal.", start.line);
      this.skipCallRemainder();
      return [];
    }
    if (text.endsWith("\n")) text = text.slice(0, -1);
    while (!this.eof() && !this.isOp(")")) this.advance();
    this.matchOp(")");
    this.matchOp(";");
    return [{ kind: "output", values: [{ kind: "string", value: text, line: start.line }], line: start.line }];
  }
  parsePutchar() {
    const start = this.advance();
    this.matchOp("(");
    const arg = this.parseExpression();
    this.matchOp(")");
    this.matchOp(";");
    this.warn("putchar does not add a newline, while the intermediate output always does.", start.line);
    return [{ kind: "output", values: [{ kind: "call", name: "chr", args: [arg], line: start.line }], line: start.line }];
  }
  /* ---------------------------------------------------------------- */
  /* Expressions                                                      */
  /* ---------------------------------------------------------------- */
  parseExpression() {
    return this.parseConditional();
  }
  parseConditional() {
    const condition = this.parseLogicalOr();
    if (this.isOp("?")) {
      this.advance();
      const whenTrue = this.parseExpression();
      this.warn("The ternary operator is approximated by its true branch.", condition.line);
      if (this.matchOp(":")) this.parseConditional();
      return whenTrue;
    }
    return condition;
  }
  parseLogicalOr() {
    let left = this.parseLogicalAnd();
    while (this.isOp("||")) {
      const token = this.advance();
      const right = this.parseLogicalAnd();
      left = { kind: "binary", op: "||", left, right, line: token.line };
    }
    return left;
  }
  parseLogicalAnd() {
    let left = this.parseBitwiseOr();
    while (this.isOp("&&")) {
      const token = this.advance();
      const right = this.parseBitwiseOr();
      left = { kind: "binary", op: "&&", left, right, line: token.line };
    }
    return left;
  }
  parseBitwiseOr() {
    let left = this.parseBitwiseXor();
    while (this.isOp("|")) {
      const token = this.advance();
      const right = this.parseBitwiseXor();
      this.warn("Bitwise OR is approximated by logical OR.", token.line);
      left = { kind: "binary", op: "||", left, right, line: token.line };
    }
    return left;
  }
  parseBitwiseXor() {
    let left = this.parseBitwiseAnd();
    while (this.isOp("^")) {
      const token = this.advance();
      this.parseBitwiseAnd();
      this.error("Bitwise XOR is not supported.", token.line);
      left = { kind: "number", value: 0, line: token.line };
    }
    return left;
  }
  parseBitwiseAnd() {
    let left = this.parseEquality();
    while (this.isOp("&")) {
      const token = this.advance();
      const right = this.parseEquality();
      this.warn("Bitwise AND is approximated by logical AND.", token.line);
      left = { kind: "binary", op: "&&", left, right, line: token.line };
    }
    return left;
  }
  parseEquality() {
    let left = this.parseRelational();
    while (this.isOp("==") || this.isOp("!=")) {
      const token = this.advance();
      const right = this.parseRelational();
      left = { kind: "binary", op: token.text, left, right, line: token.line };
    }
    return left;
  }
  parseRelational() {
    let left = this.parseShift();
    while (this.isOp("<") || this.isOp("<=") || this.isOp(">") || this.isOp(">=")) {
      const token = this.advance();
      const right = this.parseShift();
      left = { kind: "binary", op: token.text, left, right, line: token.line };
    }
    return left;
  }
  parseShift() {
    let left = this.parseAdditive();
    while (!this.stopShift && (this.isOp("<<") || this.isOp(">>"))) {
      const token = this.advance();
      this.parseAdditive();
      this.error("Bit-shift operators are not supported.", token.line);
      left = { kind: "number", value: 0, line: token.line };
    }
    return left;
  }
  parseAdditive() {
    let left = this.parseMultiplicative();
    while (this.isOp("+") || this.isOp("-")) {
      const token = this.advance();
      const right = this.parseMultiplicative();
      left = { kind: "binary", op: token.text, left, right, line: token.line };
    }
    return left;
  }
  parseMultiplicative() {
    let left = this.parseUnary();
    while (this.isOp("*") || this.isOp("/") || this.isOp("%")) {
      const token = this.advance();
      const right = this.parseUnary();
      left = { kind: "binary", op: token.text, left, right, line: token.line };
    }
    return left;
  }
  parseUnary() {
    const token = this.peek();
    if (this.isOp("!") || this.isOp("-") || this.isOp("+")) {
      this.advance();
      const operand = this.parseUnary();
      if (token.text === "+") return operand;
      return {
        kind: "unary",
        op: token.text === "!" ? "!" : "-",
        operand,
        line: token.line
      };
    }
    if (this.isOp("~")) {
      this.advance();
      const operand = this.parseUnary();
      this.warn("Bitwise complement is not supported.", token.line);
      return operand;
    }
    if (this.isOp("++") || this.isOp("--")) {
      this.advance();
      const operand = this.parseUnary();
      this.warn("Increment/decrement inside an expression is not represented in the IR.", token.line);
      return operand;
    }
    if (this.isOp("*")) {
      this.advance();
      const operand = this.parseUnary();
      this.warn("Pointer dereference is not supported; the pointer itself was used.", token.line);
      return operand;
    }
    if (this.isOp("&")) {
      this.advance();
      const operand = this.parseUnary();
      this.warn("Address-of is only supported inside scanf.", token.line);
      return operand;
    }
    if (this.isWord("sizeof")) {
      this.advance();
      if (this.isOp("(")) this.skipBalanced("(", ")");
      else this.parseUnary();
      this.warn("sizeof is not supported; using 0.", token.line);
      return { kind: "number", value: 0, line: token.line };
    }
    if (this.isWord("static_cast") || this.isWord("dynamic_cast") || this.isWord("reinterpret_cast") || this.isWord("const_cast")) {
      this.advance();
      if (this.isOp("<")) this.skipBalanced("<", ">");
      if (this.isOp("(")) this.skipBalanced("(", ")");
      const operand = this.parseUnary();
      this.warn("C++ casts are treated as their operand.", token.line);
      return operand;
    }
    if (this.isOp("(") && this.isTypeStart(this.peek(1))) {
      const save = this.pos;
      this.advance();
      const castType = this.parseType();
      if (castType && this.matchOp(")")) {
        const operand = this.parseUnary();
        if (castType.raw.includes("char")) {
          return operand;
        }
        return operand;
      }
      this.pos = save;
    }
    return this.parsePostfix();
  }
  parsePostfix() {
    let expr = this.parsePrimary();
    for (; ; ) {
      if (this.isOp("[")) {
        const bracket = this.advance();
        const index = this.parseExpression();
        if (!this.matchOp("]")) this.error('Expected "]" after the subscript.', this.peek().line);
        if (expr.kind === "var") {
          expr = { kind: "index", name: expr.name, index, line: bracket.line };
        } else {
          this.error("Only plain variables can be indexed.", bracket.line);
          expr = { kind: "index", name: "<expr>", index, line: bracket.line };
        }
        continue;
      }
      if (this.isOp("(")) {
        if (expr.kind === "var") {
          expr = this.parseCall(expr.name, expr.line);
        } else {
          this.error("Indirect calls are not supported.", this.peek().line);
          this.skipBalanced("(", ")");
        }
        continue;
      }
      if (this.isOp(".") || this.isOp("->")) {
        const token = this.advance();
        this.error("Member access is not supported.", token.line);
        if (this.peek().kind === "ident") this.advance();
        if (this.isOp("(")) this.skipBalanced("(", ")");
        continue;
      }
      if (this.isOp("++") || this.isOp("--")) {
        const token = this.advance();
        this.warn("Increment/decrement inside an expression is not represented in the IR.", token.line);
        continue;
      }
      break;
    }
    return expr;
  }
  parseCall(name, line) {
    this.matchOp("(");
    const args = [];
    if (!this.isOp(")")) {
      for (; ; ) {
        args.push(this.parseExpression());
        if (!this.matchOp(",")) break;
        if (this.isOp(")")) break;
      }
    }
    if (!this.matchOp(")")) this.error('Expected ")" after the function arguments.', this.peek().line);
    if (name === "printf" || name === "std::printf" || name === "scanf" || name === "std::scanf" || name === "gets") {
      this.error(`${name} is only supported as a standalone statement.`, line);
      return { kind: "number", value: 0, line };
    }
    return { kind: "call", name, args, line };
  }
  parsePrimary() {
    const token = this.peek();
    if (token.kind === "number") {
      this.advance();
      return { kind: "number", value: Number(token.value ?? 0), line: token.line };
    }
    if (token.kind === "char") {
      this.advance();
      return { kind: "number", value: Number(token.value ?? 0), line: token.line };
    }
    if (token.kind === "string") {
      let value = String(token.value ?? "");
      const line = token.line;
      this.advance();
      while (this.peek().kind === "string") {
        value += String(this.peek().value ?? "");
        this.advance();
      }
      return { kind: "string", value, line };
    }
    if (token.kind === "ident") {
      if (token.text === "true" || token.text === "false") {
        this.advance();
        return { kind: "bool", value: token.text === "true", line: token.line };
      }
      if (token.text === "NULL" || token.text === "nullptr") {
        this.advance();
        return { kind: "number", value: 0, line: token.line };
      }
      if (token.text === "this") {
        this.advance();
        this.error('"this" is not supported.', token.line);
        return { kind: "number", value: 0, line: token.line };
      }
      if (C_KEYWORDS.has(token.text) && !["true", "false", "NULL", "nullptr"].includes(token.text)) {
        throw new CParseFailure(`Unexpected keyword "${token.text}" in an expression.`, token.line);
      }
      this.advance();
      return { kind: "var", name: token.text, line: token.line };
    }
    if (this.matchOp("(")) {
      const expr = this.parseExpression();
      if (!this.matchOp(")")) this.error('Expected ")".', this.peek().line);
      return expr;
    }
    if (this.isOp("{")) {
      this.error("Initialiser lists are only supported in declarations.", token.line);
      this.skipBalanced("{", "}");
      return { kind: "array", elements: [], line: token.line };
    }
    throw new CParseFailure(`Expected an expression but found "${token.text || "end of file"}".`, token.line);
  }
};
function parseC(source, dialect = "c") {
  try {
    const parser = new CParser(typeof source === "string" ? source : "", dialect);
    return parser.parse();
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown parser failure.";
    return {
      program: emptyProgram(dialect),
      diagnostics: [{ line: 1, message: `Could not parse ${dialect === "cpp" ? "C++" : "C"}: ${message}`, severity: "error" }]
    };
  }
}

// lib/lang/parse-pseudocode.ts
var TWO_CHAR_OPS = /* @__PURE__ */ new Set([
  "<=",
  ">=",
  "!=",
  "==",
  "<>",
  "+=",
  "-=",
  "*=",
  "/=",
  "%=",
  "<-",
  "&&",
  "||"
]);
var SINGLE_CHAR_OPS = /* @__PURE__ */ new Set([
  "+",
  "-",
  "*",
  "/",
  "%",
  "=",
  "<",
  ">",
  "!",
  "(",
  ")",
  "[",
  "]",
  ",",
  ":",
  "&",
  "|",
  "^",
  "~",
  "."
]);
var STATEMENT_KEYWORDS = /* @__PURE__ */ new Set([
  "START",
  "STOP",
  "BEGIN",
  "END",
  "DECLARE",
  "SET",
  "INPUT",
  "READ",
  "GET",
  "PRINT",
  "OUTPUT",
  "DISPLAY",
  "WRITE",
  "IF",
  "THEN",
  "ELSE",
  "ELSEIF",
  "ELIF",
  "ENDIF",
  "WHILE",
  "DO",
  "ENDWHILE",
  "FOR",
  "TO",
  "UNTIL",
  "STEP",
  "NEXT",
  "ENDFOR",
  "FUNCTION",
  "ENDFUNCTION",
  "RETURN",
  "BREAK",
  "CONTINUE",
  "AS",
  "AND",
  "OR",
  "NOT",
  "MOD",
  "TRUE",
  "FALSE"
]);
var ASSIGN_OPS = /* @__PURE__ */ new Set(["=", "<-", "+=", "-=", "*=", "/=", "%="]);
var COMPARISON_OPS = /* @__PURE__ */ new Set(["=", "==", "!=", "<>", "<", "<=", ">", ">="]);
var BLOCK_TERMINATORS = /* @__PURE__ */ new Set([
  "ELSE",
  "ELSEIF",
  "ELIF",
  "ENDIF",
  "ENDWHILE",
  "ENDFOR",
  "ENDFUNCTION",
  "NEXT",
  "STOP"
]);
function isDigit(ch) {
  return ch >= "0" && ch <= "9";
}
function isIdentStart(ch) {
  return ch >= "a" && ch <= "z" || ch >= "A" && ch <= "Z" || ch === "_";
}
function isIdentPart(ch) {
  return isIdentStart(ch) || isDigit(ch);
}
function decodeEscape(ch) {
  switch (ch) {
    case "n":
      return "\n";
    case "t":
      return "	";
    case "r":
      return "\r";
    case "\\":
      return "\\";
    case '"':
      return '"';
    case "'":
      return "'";
    case "0":
      return "\0";
    default:
      return ch;
  }
}
function lex(source, diagnostics) {
  const tokens = [];
  let i = 0;
  let line = 1;
  let column = 1;
  const push = (kind, text, value) => {
    tokens.push({ kind, text, value, line, column });
  };
  while (i < source.length) {
    const ch = source[i];
    if (ch === "\r") {
      i += 1;
      continue;
    }
    if (ch === "\n") {
      push("newline", "\n");
      i += 1;
      line += 1;
      column = 1;
      continue;
    }
    if (ch === " " || ch === "	" || ch === "\f" || ch === "\v") {
      i += 1;
      column += 1;
      continue;
    }
    if (ch === "/" && source[i + 1] === "/") {
      while (i < source.length && source[i] !== "\n") {
        i += 1;
        column += 1;
      }
      continue;
    }
    if (ch === "#") {
      while (i < source.length && source[i] !== "\n") {
        i += 1;
        column += 1;
      }
      continue;
    }
    if (ch === "'") {
      let j = i + 1;
      let closes = false;
      while (j < source.length && source[j] !== "\n") {
        if (source[j] === "\\") {
          j += 2;
          continue;
        }
        if (source[j] === "'") {
          closes = true;
          break;
        }
        j += 1;
      }
      if (!closes) {
        while (i < source.length && source[i] !== "\n") {
          i += 1;
          column += 1;
        }
        continue;
      }
    }
    if (ch === '"' || ch === "'") {
      const quote2 = ch;
      const startLine = line;
      const startColumn = column;
      let value = "";
      let closed = false;
      i += 1;
      column += 1;
      while (i < source.length && source[i] !== "\n") {
        const cur = source[i];
        if (cur === "\\") {
          const next = source[i + 1] ?? "";
          value += decodeEscape(next);
          i += next ? 2 : 1;
          column += next ? 2 : 1;
          continue;
        }
        if (cur === quote2) {
          i += 1;
          column += 1;
          closed = true;
          break;
        }
        value += cur;
        i += 1;
        column += 1;
      }
      if (!closed) {
        diagnostics.push({
          line: startLine,
          column: startColumn,
          message: "Unterminated string literal.",
          severity: "error"
        });
      }
      tokens.push({ kind: "string", text: value, value, line: startLine, column: startColumn });
      continue;
    }
    if (isDigit(ch) || ch === "." && isDigit(source[i + 1] ?? "")) {
      const startColumn = column;
      let text = "";
      if (ch === ".") {
        text = ".";
        i += 1;
        column += 1;
      }
      while (i < source.length && isDigit(source[i])) {
        text += source[i];
        i += 1;
        column += 1;
      }
      if (source[i] === "." && isDigit(source[i + 1] ?? "")) {
        text += ".";
        i += 1;
        column += 1;
        while (i < source.length && isDigit(source[i])) {
          text += source[i];
          i += 1;
          column += 1;
        }
      }
      if (source[i] === "e" || source[i] === "E") {
        const save = i;
        const saveColumn = column;
        let expText = source[i];
        i += 1;
        column += 1;
        if (source[i] === "+" || source[i] === "-") {
          expText += source[i];
          i += 1;
          column += 1;
        }
        if (isDigit(source[i] ?? "")) {
          while (i < source.length && isDigit(source[i])) {
            expText += source[i];
            i += 1;
            column += 1;
          }
          text += expText;
        } else {
          i = save;
          column = saveColumn;
        }
      }
      const value = Number(text);
      tokens.push({
        kind: "number",
        text,
        value: Number.isFinite(value) ? value : 0,
        line,
        column: startColumn
      });
      continue;
    }
    if (isIdentStart(ch)) {
      const startColumn = column;
      let text = "";
      while (i < source.length && isIdentPart(source[i])) {
        text += source[i];
        i += 1;
        column += 1;
      }
      tokens.push({ kind: "ident", text, line, column: startColumn });
      continue;
    }
    if (ch === "\u2190") {
      push("op", "<-");
      i += 1;
      column += 1;
      continue;
    }
    const two = source.slice(i, i + 2);
    if (TWO_CHAR_OPS.has(two)) {
      push("op", two);
      i += 2;
      column += 2;
      continue;
    }
    if (ch === ";") {
      push("newline", ";");
      i += 1;
      column += 1;
      continue;
    }
    if (SINGLE_CHAR_OPS.has(ch)) {
      push("op", ch);
      i += 1;
      column += 1;
      continue;
    }
    diagnostics.push({
      line,
      column,
      message: `Unexpected character '${ch}'.`,
      severity: "error"
    });
    i += 1;
    column += 1;
  }
  tokens.push({ kind: "eof", text: "", line, column });
  return tokens;
}
var ParseFailure = class {
  constructor(message, line) {
    this.message = message;
    this.line = line;
  }
  message;
  line;
};
function typeFromName(name) {
  switch (name.toLowerCase()) {
    case "integer":
    case "int":
    case "long":
    case "real":
    case "float":
    case "double":
    case "number":
    case "numeric":
      return "number";
    case "string":
    case "text":
    case "char":
    case "character":
      return "string";
    case "boolean":
    case "bool":
      return "bool";
    case "array":
    case "list":
      return "array";
    default:
      return "any";
  }
}
function inferSimpleType(expr) {
  switch (expr.kind) {
    case "number":
      return "number";
    case "string":
      return "string";
    case "bool":
      return "bool";
    case "array":
      return "array";
    case "unary":
      return expr.op === "!" ? "bool" : "number";
    case "binary":
      if (expr.op === "==" || expr.op === "!=" || expr.op === "<" || expr.op === "<=" || expr.op === ">" || expr.op === ">=" || expr.op === "&&" || expr.op === "||") {
        return "bool";
      }
      if (expr.op === "+" && (inferSimpleType(expr.left) === "string" || inferSimpleType(expr.right) === "string")) {
        return "string";
      }
      return "number";
    case "call":
      if (expr.name.toLowerCase() === "str" || expr.name.toLowerCase() === "chr") return "string";
      return "any";
    case "index":
      return "any";
    case "var":
      return "any";
  }
}
var PseudocodeParser = class {
  tokens;
  pos = 0;
  diagnostics = [];
  body = [];
  functions = [];
  symbols = /* @__PURE__ */ new Map();
  functionReturns = /* @__PURE__ */ new Map();
  constructor(source) {
    this.tokens = lex(source, this.diagnostics);
  }
  parse() {
    if (this.tokens.length <= 1) {
      this.diagnostics.push({ line: 1, message: "Source is empty.", severity: "info" });
      return { program: emptyProgram("pseudocode"), diagnostics: this.diagnostics };
    }
    this.skipNewlines();
    if (this.isKeyword("START") || this.isKeyword("BEGIN")) this.advance();
    let guard = 0;
    let mainEnded = false;
    let warnedAfterStop = false;
    while (!this.eof()) {
      this.skipNewlines();
      if (this.eof()) break;
      if (++guard > 2e5) {
        this.diagnostics.push({ line: this.peek().line, message: "Parser stopped while recovering.", severity: "error" });
        break;
      }
      const before = this.pos;
      if (this.isKeyword("STOP")) {
        this.advance();
        mainEnded = true;
        continue;
      }
      if (this.isKeyword("END") && !this.isEndIf() && !this.isEndWhile() && !this.isEndFor() && !this.isEndFunction()) {
        this.advance();
        mainEnded = true;
        continue;
      }
      if (this.isKeyword("FUNCTION")) {
        this.guard(() => this.parseFunction());
      } else if (this.isKeyword("BEGIN") || this.isKeyword("START")) {
        this.advance();
      } else if (mainEnded) {
        if (!warnedAfterStop) {
          warnedAfterStop = true;
          this.warn(
            "Statements after STOP were ignored. Only FUNCTION declarations may follow the main program.",
            this.peek().line
          );
        }
        this.advance();
      } else {
        this.guard(() => {
          const statements = this.parseStatement();
          this.body.push(...statements);
        });
      }
      if (this.pos === before) this.advance();
    }
    const program = { language: "pseudocode", body: this.body, functions: this.functions };
    return { program, diagnostics: this.diagnostics };
  }
  /* ---------------------------------------------------------------- */
  /* Token helpers                                                    */
  /* ---------------------------------------------------------------- */
  peek(offset = 0) {
    return this.tokens[Math.min(this.pos + offset, this.tokens.length - 1)];
  }
  advance() {
    const token = this.peek();
    if (this.pos < this.tokens.length - 1) this.pos += 1;
    return token;
  }
  eof() {
    return this.peek().kind === "eof";
  }
  isKeyword(word, offset = 0) {
    const token = this.peek(offset);
    return token.kind === "ident" && token.text.toUpperCase() === word;
  }
  matchKeyword(word) {
    if (!this.isKeyword(word)) return false;
    this.advance();
    return true;
  }
  isOp(op, offset = 0) {
    const token = this.peek(offset);
    return token.kind === "op" && token.text === op;
  }
  matchOp(op) {
    if (!this.isOp(op)) return false;
    this.advance();
    return true;
  }
  skipNewlines() {
    while (this.peek().kind === "newline") this.advance();
  }
  error(message, line = this.peek().line) {
    this.diagnostics.push({ line, message, severity: "error" });
  }
  warn(message, line = this.peek().line) {
    this.diagnostics.push({ line, message, severity: "warning" });
  }
  guard(fn) {
    try {
      fn();
    } catch (error) {
      if (error instanceof ParseFailure) {
        this.error(error.message, error.line);
        this.syncToLineEnd();
      } else if (error instanceof Error) {
        this.error(`Internal parse error: ${error.message}`, this.peek().line);
        this.syncToLineEnd();
      } else {
        this.error("Internal parse error.", this.peek().line);
        this.syncToLineEnd();
      }
    }
  }
  syncToLineEnd() {
    while (!this.eof() && this.peek().kind !== "newline") this.advance();
    if (this.peek().kind === "newline") this.advance();
  }
  atStatementEnd() {
    return this.peek().kind === "newline" || this.peek().kind === "eof";
  }
  atBlockBoundary() {
    const token = this.peek();
    if (token.kind === "eof") return true;
    if (token.kind !== "ident") return false;
    const upper = token.text.toUpperCase();
    if (BLOCK_TERMINATORS.has(upper)) return true;
    if (upper === "END" && this.isEndIf()) return true;
    if (upper === "END" && this.isEndWhile()) return true;
    if (upper === "END" && this.isEndFor()) return true;
    if (upper === "END" && this.isEndFunction()) return true;
    return false;
  }
  isEndIf() {
    if (this.isKeyword("ENDIF")) return true;
    return this.isKeyword("END") && this.isKeyword("IF", 1);
  }
  isEndWhile() {
    if (this.isKeyword("ENDWHILE")) return true;
    return this.isKeyword("END") && this.isKeyword("WHILE", 1);
  }
  isEndFor() {
    if (this.isKeyword("ENDFOR")) return true;
    return this.isKeyword("END") && this.isKeyword("FOR", 1);
  }
  isEndFunction() {
    if (this.isKeyword("ENDFUNCTION")) return true;
    return this.isKeyword("END") && this.isKeyword("FUNCTION", 1);
  }
  consumeEndIf() {
    if (this.isKeyword("ENDIF")) {
      this.advance();
      return true;
    }
    if (this.isEndIf()) {
      this.advance();
      this.advance();
      return true;
    }
    return false;
  }
  consumeEndWhile() {
    if (this.isKeyword("ENDWHILE")) {
      this.advance();
      return true;
    }
    if (this.isEndWhile()) {
      this.advance();
      this.advance();
      return true;
    }
    return false;
  }
  consumeEndFor() {
    if (this.isKeyword("ENDFOR")) {
      this.advance();
      return true;
    }
    if (this.isEndFor()) {
      this.advance();
      this.advance();
      return true;
    }
    return false;
  }
  consumeEndFunction() {
    if (this.isKeyword("ENDFUNCTION")) {
      this.advance();
      return true;
    }
    if (this.isEndFunction()) {
      this.advance();
      this.advance();
      return true;
    }
    return false;
  }
  /* ---------------------------------------------------------------- */
  /* Statements                                                       */
  /* ---------------------------------------------------------------- */
  parseBlock(stop) {
    const statements = [];
    let guard = 0;
    this.skipNewlines();
    while (!this.eof() && !stop()) {
      if (++guard > 1e5) {
        this.error("Stopped parsing a block that did not make progress.", this.peek().line);
        break;
      }
      const before = this.pos;
      this.guard(() => {
        const parsed = this.parseStatement();
        statements.push(...parsed);
      });
      if (this.pos === before) this.advance();
      this.skipNewlines();
    }
    return statements;
  }
  parseStatement() {
    const token = this.peek();
    if (token.kind === "eof" || token.kind === "newline") return [];
    if (token.kind === "ident") {
      const upper = token.text.toUpperCase();
      switch (upper) {
        case "DECLARE":
          return this.parseDeclare();
        case "SET":
          this.advance();
          return [this.parseAssignment()];
        case "INPUT":
        case "READ":
        case "GET":
          return this.parseInput();
        case "PRINT":
        case "OUTPUT":
        case "DISPLAY":
        case "WRITE":
          return this.parsePrint();
        case "IF":
          return [this.parseIf()];
        case "WHILE":
          return [this.parseWhile()];
        case "FOR":
          return [this.parseFor()];
        case "RETURN":
          return [this.parseReturn()];
        case "BREAK":
          this.advance();
          return [{ kind: "break", line: token.line }];
        case "CONTINUE":
          this.advance();
          return [{ kind: "continue", line: token.line }];
        case "FUNCTION":
          this.error("Functions may only be declared at the top level.", token.line);
          this.skipFunction();
          return [];
        case "ELSE":
        case "ELSEIF":
        case "ELIF":
          this.advance();
          if (this.isKeyword("IF")) {
            this.advance();
            this.skipToLineEnd();
          }
          this.warn("Unexpected ELSE without a matching IF.", token.line);
          return [];
        case "ENDIF":
        case "ENDWHILE":
        case "ENDFOR":
        case "ENDFUNCTION":
        case "NEXT":
          this.warn(`Unexpected ${token.text.toUpperCase()}.`, token.line);
          this.advance();
          return [];
        case "STOP":
        case "START":
        case "BEGIN":
        case "END":
          this.advance();
          return [];
        default:
          break;
      }
    }
    if (this.looksLikeAssignment()) {
      return [this.parseAssignment()];
    }
    const expr = this.parseExpression();
    return [{ kind: "expr", expr, line: token.line }];
  }
  skipFunction() {
    this.advance();
    let depth = 1;
    while (!this.eof() && depth > 0) {
      if (this.isKeyword("FUNCTION")) depth += 1;
      if (this.isEndFunction()) {
        this.consumeEndFunction();
        depth -= 1;
        continue;
      }
      this.advance();
    }
  }
  skipToLineEnd() {
    while (!this.eof() && this.peek().kind !== "newline") this.advance();
  }
  parseDeclare() {
    const start = this.advance();
    const statements = [];
    const names = [];
    if (this.peek().kind !== "ident") {
      throw new ParseFailure("Expected a variable name after DECLARE.", start.line);
    }
    names.push(this.advance().text);
    while (this.matchOp(",")) {
      if (this.peek().kind !== "ident") {
        this.error('Expected a variable name after ",".', this.peek().line);
        break;
      }
      names.push(this.advance().text);
    }
    let explicitType = null;
    if (this.matchKeyword("AS")) {
      const typeToken = this.peek();
      if (typeToken.kind === "ident") {
        this.advance();
        explicitType = typeFromName(typeToken.text);
        if (explicitType === "array" && this.isKeyword("OF")) {
          this.advance();
          if (this.peek().kind === "ident") this.advance();
        }
      } else {
        this.error("Expected a type name after AS.", typeToken.line);
      }
    }
    let init = null;
    if (this.isOp("=") || this.isOp("<-")) {
      this.advance();
      init = this.parseExpression();
    }
    for (let index = 0; index < names.length; index += 1) {
      const name = names[index];
      const ownInit = index === 0 ? init : null;
      let varType = explicitType ?? "any";
      if (varType === "any" && ownInit) varType = inferSimpleType(ownInit);
      if (varType === "any") varType = "number";
      this.symbols.set(name, varType);
      statements.push({ kind: "declare", name, varType, init: ownInit, line: start.line });
    }
    return statements;
  }
  parseAssignment() {
    const start = this.peek();
    const nameToken = this.peek();
    if (nameToken.kind !== "ident") {
      throw new ParseFailure("Expected a variable name on the left of the assignment.", start.line);
    }
    this.advance();
    const name = nameToken.text;
    let target = { kind: "variable", name };
    if (this.matchOp("[")) {
      const index = this.parseExpression();
      if (!this.matchOp("]")) this.error('Expected "]" after the array index.', this.peek().line);
      target = { kind: "index", name, index };
    }
    const opToken = this.peek();
    if (opToken.kind !== "op" || !ASSIGN_OPS.has(opToken.text)) {
      throw new ParseFailure(`Expected an assignment operator after "${name}".`, opToken.line);
    }
    this.advance();
    const op = opToken.text === "<-" ? "=" : opToken.text;
    const value = this.parseExpression();
    if (target.kind === "variable") {
      if (op === "=" && (!this.symbols.has(name) || this.symbols.get(name) === "any")) {
        this.symbols.set(name, inferSimpleType(value));
      } else if (!this.symbols.has(name)) {
        this.symbols.set(name, "number");
      }
    } else if (!this.symbols.has(name)) {
      this.symbols.set(name, "array");
    }
    return { kind: "assign", target, op, value, line: start.line };
  }
  parseInput() {
    const start = this.advance();
    let prompt = null;
    if (this.peek().kind === "string") {
      prompt = String(this.advance().value ?? "");
      this.matchOp(",");
    }
    const names = [];
    if (this.peek().kind === "ident") {
      names.push(this.advance().text);
      while (this.matchOp(",")) {
        if (this.peek().kind !== "ident") {
          this.error('Expected a variable name after "," in INPUT.', this.peek().line);
          break;
        }
        names.push(this.advance().text);
      }
    } else {
      throw new ParseFailure("Expected a variable name after INPUT.", start.line);
    }
    const statements = [];
    for (const name of names) {
      const known = this.symbols.get(name);
      const inputType = known === "string" || known === "bool" ? known : "number";
      this.symbols.set(name, inputType);
      statements.push({ kind: "input", name, prompt, inputType, line: start.line });
    }
    return statements;
  }
  startsExpression(token) {
    if (token.kind === "number" || token.kind === "string") return true;
    if (token.kind === "op") {
      return token.text === "(" || token.text === "[" || token.text === "-" || token.text === "!" || token.text === "+";
    }
    if (token.kind === "ident") {
      const upper = token.text.toUpperCase();
      if (upper === "TRUE" || upper === "FALSE") return true;
      if (STATEMENT_KEYWORDS.has(upper)) return false;
      return true;
    }
    return false;
  }
  parsePrint() {
    const start = this.advance();
    const values = [];
    while (!this.atStatementEnd() && !this.atBlockBoundary()) {
      if (this.matchOp(",")) {
        continue;
      }
      if (!this.startsExpression(this.peek())) break;
      const before = this.pos;
      values.push(this.parseExpression());
      if (this.pos === before) break;
      if (this.matchOp(",")) continue;
      if (!this.startsExpression(this.peek())) break;
    }
    if (values.length === 0) {
      this.warn("PRINT has no values.", start.line);
    }
    return [{ kind: "output", values, line: start.line }];
  }
  safeCondition(fallbackLine) {
    try {
      return this.parseExpression();
    } catch (error) {
      if (error instanceof ParseFailure) {
        this.error(error.message, error.line);
      } else {
        this.error("Could not parse the condition.", fallbackLine);
      }
      return { kind: "bool", value: false, line: fallbackLine };
    }
  }
  parseIf() {
    const start = this.advance();
    const branches = [];
    const firstCondition = this.safeCondition(start.line);
    this.matchKeyword("THEN");
    const firstBody = this.parseBlock(() => this.atBlockBoundary());
    branches.push({ condition: firstCondition, body: firstBody });
    let elseBody = null;
    for (; ; ) {
      this.skipNewlines();
      if (this.isKeyword("ELSE")) {
        this.advance();
        if (this.isKeyword("IF")) {
          this.advance();
          const condition = this.safeCondition(this.peek().line);
          this.matchKeyword("THEN");
          const body = this.parseBlock(() => this.atBlockBoundary());
          branches.push({ condition, body });
          continue;
        }
        elseBody = this.parseBlock(() => this.isEndIf());
        break;
      }
      if (this.isKeyword("ELSEIF") || this.isKeyword("ELIF")) {
        this.advance();
        const condition = this.safeCondition(this.peek().line);
        this.matchKeyword("THEN");
        const body = this.parseBlock(() => this.atBlockBoundary());
        branches.push({ condition, body });
        continue;
      }
      break;
    }
    this.skipNewlines();
    if (!this.consumeEndIf()) {
      this.error("Missing ENDIF for this IF statement.", start.line);
    }
    return { kind: "if", branches, elseBody, line: start.line };
  }
  parseWhile() {
    const start = this.advance();
    const condition = this.safeCondition(start.line);
    this.matchKeyword("DO");
    const body = this.parseBlock(() => this.atBlockBoundary() || this.isEndWhile());
    this.skipNewlines();
    if (!this.consumeEndWhile()) {
      this.error("Missing ENDWHILE for this WHILE loop.", start.line);
    }
    return { kind: "while", condition, body, line: start.line };
  }
  parseFor() {
    const start = this.advance();
    const variableToken = this.peek();
    if (variableToken.kind !== "ident") {
      throw new ParseFailure("Expected a loop variable after FOR.", start.line);
    }
    this.advance();
    const variable = variableToken.text;
    if (!this.matchOp("=") && !this.matchKeyword("FROM")) {
      this.error('Expected "=" or FROM after the FOR loop variable.', this.peek().line);
    }
    const startExpr = this.safeCondition(start.line);
    if (this.isKeyword("TO") || this.isKeyword("UNTIL")) {
      this.advance();
    } else {
      this.error("Expected TO in this FOR loop.", this.peek().line);
    }
    const endExpr = this.safeCondition(start.line);
    let step = null;
    if (this.matchKeyword("STEP")) {
      step = this.safeCondition(start.line);
    }
    this.matchKeyword("DO");
    this.symbols.set(variable, "number");
    const body = this.parseBlock(() => this.atBlockBoundary() || this.isEndFor() || this.isKeyword("NEXT"));
    this.skipNewlines();
    if (this.isKeyword("NEXT")) {
      this.advance();
      if (this.peek().kind === "ident") this.advance();
    } else if (!this.consumeEndFor()) {
      this.error("Missing ENDFOR (or NEXT) for this FOR loop.", start.line);
    }
    return { kind: "forRange", variable, start: startExpr, end: endExpr, step, inclusive: true, body, line: start.line };
  }
  parseReturn() {
    const start = this.advance();
    if (this.atStatementEnd() || this.atBlockBoundary()) {
      return { kind: "return", value: null, line: start.line };
    }
    if (!this.startsExpression(this.peek())) {
      return { kind: "return", value: null, line: start.line };
    }
    const value = this.parseExpression();
    return { kind: "return", value, line: start.line };
  }
  parseFunction() {
    const start = this.advance();
    const nameToken = this.peek();
    if (nameToken.kind !== "ident") {
      throw new ParseFailure("Expected a function name after FUNCTION.", start.line);
    }
    this.advance();
    const name = nameToken.text;
    const params = [];
    if (this.matchOp("(")) {
      if (!this.isOp(")")) {
        for (; ; ) {
          const paramToken = this.peek();
          if (paramToken.kind !== "ident") {
            this.error("Expected a parameter name.", paramToken.line);
            break;
          }
          this.advance();
          let paramType = "any";
          if (this.matchKeyword("AS")) {
            const typeToken = this.peek();
            if (typeToken.kind === "ident") {
              this.advance();
              paramType = typeFromName(typeToken.text);
            }
          }
          params.push({ name: paramToken.text, type: paramType });
          if (!this.matchOp(",")) break;
        }
      }
      if (!this.matchOp(")")) this.error('Expected ")" after the parameter list.', this.peek().line);
    } else {
      this.warn("Function declaration has no parameter list.", start.line);
    }
    let declaredReturn = null;
    if (this.matchKeyword("AS")) {
      const typeToken = this.peek();
      if (typeToken.kind === "ident") {
        this.advance();
        const mapped = typeFromName(typeToken.text);
        if (mapped !== "any") declaredReturn = mapped;
      }
    }
    const previousSymbols = new Map(this.symbols);
    for (const param of params) this.symbols.set(param.name, param.type);
    this.functionReturns.set(name, "any");
    const body = this.parseBlock(() => this.atBlockBoundary() || this.isEndFunction());
    this.skipNewlines();
    if (!this.consumeEndFunction()) {
      this.error("Missing ENDFUNCTION for this function.", start.line);
    }
    const inferred = declaredReturn ?? this.inferReturn(body);
    this.functions.push({ kind: "function", name, params, returns: inferred, body, line: start.line });
    this.functionReturns.set(name, inferred ?? "any");
    this.symbols.clear();
    for (const [key, value] of previousSymbols) this.symbols.set(key, value);
  }
  inferReturn(body) {
    const found = [];
    const visit = (statements) => {
      for (const statement of statements) {
        switch (statement.kind) {
          case "return":
            if (statement.value) {
              const inferred = inferSimpleType(statement.value);
              if (inferred !== "any") found.push(inferred);
            }
            break;
          case "if":
            for (const branch of statement.branches) visit(branch.body);
            if (statement.elseBody) visit(statement.elseBody);
            break;
          case "while":
          case "forRange":
          case "forC":
            visit(statement.body);
            break;
          default:
            break;
        }
      }
    };
    visit(body);
    if (found.includes("string")) return "string";
    if (found.includes("bool")) return "bool";
    if (found.includes("array")) return "array";
    if (found.includes("number")) return "number";
    return null;
  }
  /* ---------------------------------------------------------------- */
  /* Expressions                                                      */
  /* ---------------------------------------------------------------- */
  parseExpression() {
    return this.parseOr();
  }
  parseOr() {
    let left = this.parseAnd();
    while (this.isKeyword("OR") || this.isOp("||")) {
      const token = this.advance();
      const right = this.parseAnd();
      left = { kind: "binary", op: "||", left, right, line: token.line };
    }
    return left;
  }
  parseAnd() {
    let left = this.parseNot();
    while (this.isKeyword("AND") || this.isOp("&&")) {
      const token = this.advance();
      const right = this.parseNot();
      left = { kind: "binary", op: "&&", left, right, line: token.line };
    }
    return left;
  }
  parseNot() {
    if (this.isKeyword("NOT") || this.isOp("!")) {
      const token = this.advance();
      const operand = this.parseNot();
      return { kind: "unary", op: "!", operand, line: token.line };
    }
    return this.parseComparison();
  }
  parseComparison() {
    let left = this.parseAdditive();
    while (true) {
      const token = this.peek();
      let op = null;
      if (token.kind === "op" && COMPARISON_OPS.has(token.text)) {
        if (token.text === "=" || token.text === "==") op = "==";
        else if (token.text === "!=" || token.text === "<>") op = "!=";
        else op = token.text;
      }
      if (!op) break;
      this.advance();
      const right = this.parseAdditive();
      left = { kind: "binary", op, left, right, line: token.line };
    }
    return left;
  }
  parseAdditive() {
    let left = this.parseMultiplicative();
    while (this.isOp("+") || this.isOp("-")) {
      const token = this.advance();
      const op = token.text;
      const right = this.parseMultiplicative();
      left = { kind: "binary", op, left, right, line: token.line };
    }
    return left;
  }
  parseMultiplicative() {
    let left = this.parseUnary();
    while (this.isOp("*") || this.isOp("/") || this.isOp("%") || this.isKeyword("MOD")) {
      const token = this.advance();
      const op = token.text === "*" || token.text === "/" ? token.text : "%";
      const right = this.parseUnary();
      left = { kind: "binary", op, left, right, line: token.line };
    }
    return left;
  }
  parseUnary() {
    if (this.isOp("-") || this.isOp("+")) {
      const token = this.advance();
      const operand = this.parseUnary();
      if (token.text === "+") return operand;
      return { kind: "unary", op: "-", operand, line: token.line };
    }
    if (this.isOp("!") || this.isKeyword("NOT")) {
      const token = this.advance();
      const operand = this.parseUnary();
      return { kind: "unary", op: "!", operand, line: token.line };
    }
    return this.parsePostfix();
  }
  parsePostfix() {
    let expr = this.parsePrimary();
    while (this.isOp("[")) {
      const bracket = this.advance();
      const index = this.parseExpression();
      if (!this.matchOp("]")) this.error('Expected "]" after the array index.', this.peek().line);
      if (expr.kind === "var") {
        expr = { kind: "index", name: expr.name, index, line: bracket.line };
      } else {
        this.error("Only simple variables can be indexed.", bracket.line);
        expr = { kind: "index", name: "<expr>", index, line: bracket.line };
      }
    }
    return expr;
  }
  parsePrimary() {
    const token = this.peek();
    if (token.kind === "number") {
      this.advance();
      return { kind: "number", value: Number(token.value ?? 0), line: token.line };
    }
    if (token.kind === "string") {
      this.advance();
      return { kind: "string", value: String(token.value ?? ""), line: token.line };
    }
    if (token.kind === "ident") {
      const upper = token.text.toUpperCase();
      if (upper === "TRUE" || upper === "FALSE") {
        this.advance();
        return { kind: "bool", value: upper === "TRUE", line: token.line };
      }
      if (STATEMENT_KEYWORDS.has(upper) && upper !== "TRUE" && upper !== "FALSE") {
        throw new ParseFailure(`Expected an expression but found "${token.text}".`, token.line);
      }
      this.advance();
      if (this.matchOp("(")) {
        const args = [];
        if (!this.isOp(")")) {
          for (; ; ) {
            args.push(this.parseExpression());
            if (!this.matchOp(",")) break;
          }
        }
        if (!this.matchOp(")")) this.error('Expected ")" after the function arguments.', this.peek().line);
        return { kind: "call", name: token.text, args, line: token.line };
      }
      return { kind: "var", name: token.text, line: token.line };
    }
    if (this.matchOp("(")) {
      const expr = this.parseExpression();
      if (!this.matchOp(")")) this.error('Expected ")".', this.peek().line);
      return expr;
    }
    if (this.matchOp("[")) {
      const elements = [];
      if (!this.isOp("]")) {
        for (; ; ) {
          elements.push(this.parseExpression());
          if (!this.matchOp(",")) break;
          if (this.isOp("]")) break;
        }
      }
      if (!this.matchOp("]")) this.error('Expected "]" after the array literal.', this.peek().line);
      return { kind: "array", elements, line: token.line };
    }
    throw new ParseFailure(`Expected an expression but found "${token.text || "end of line"}".`, token.line);
  }
  /* ---------------------------------------------------------------- */
  /* Heuristics                                                       */
  /* ---------------------------------------------------------------- */
  looksLikeAssignment() {
    if (this.peek().kind !== "ident") return false;
    let j = this.pos + 1;
    if (this.tokens[j]?.kind === "op" && this.tokens[j].text === "[") {
      let depth = 0;
      for (; j < this.tokens.length; j += 1) {
        const token = this.tokens[j];
        if (token.kind === "op" && token.text === "[") depth += 1;
        else if (token.kind === "op" && token.text === "]") {
          depth -= 1;
          if (depth === 0) {
            j += 1;
            break;
          }
        } else if (token.kind === "newline" || token.kind === "eof") {
          return false;
        }
      }
    }
    const candidate = this.tokens[j];
    return candidate !== void 0 && candidate.kind === "op" && ASSIGN_OPS.has(candidate.text);
  }
};
function parsePseudocode(source) {
  try {
    const parser = new PseudocodeParser(typeof source === "string" ? source : "");
    return parser.parse();
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown parser failure.";
    return {
      program: emptyProgram("pseudocode"),
      diagnostics: [{ line: 1, message: `Could not parse pseudocode: ${message}`, severity: "error" }]
    };
  }
}

// lib/lang/parse-python.ts
var PyParseFailure = class {
  constructor(message, line) {
    this.message = message;
    this.line = line;
  }
  message;
  line;
};
var PY_ASSIGN_OPS = /* @__PURE__ */ new Set(["=", "+=", "-=", "*=", "/=", "%=", "//=", "**="]);
var PY_KEYWORDS = /* @__PURE__ */ new Set([
  "False",
  "None",
  "True",
  "and",
  "as",
  "assert",
  "async",
  "await",
  "break",
  "class",
  "continue",
  "def",
  "del",
  "elif",
  "else",
  "except",
  "finally",
  "for",
  "from",
  "global",
  "if",
  "import",
  "in",
  "is",
  "lambda",
  "nonlocal",
  "not",
  "or",
  "pass",
  "raise",
  "return",
  "try",
  "while",
  "with",
  "yield"
]);
function isPyDigit(ch) {
  return ch >= "0" && ch <= "9";
}
function isPyIdentStart(ch) {
  return ch >= "a" && ch <= "z" || ch >= "A" && ch <= "Z" || ch === "_";
}
function isPyIdentPart(ch) {
  return isPyIdentStart(ch) || isPyDigit(ch);
}
function decodePyEscape(ch) {
  switch (ch) {
    case "n":
      return "\n";
    case "t":
      return "	";
    case "r":
      return "\r";
    case "\\":
      return "\\";
    case '"':
      return '"';
    case "'":
      return "'";
    case "0":
      return "\0";
    default:
      return ch;
  }
}
function stripPyComment(line) {
  let i = 0;
  while (i < line.length) {
    const ch = line[i];
    if (ch === "#") return line.slice(0, i);
    if (ch === '"' || ch === "'") {
      const quote2 = ch;
      const triple = line.startsWith(quote2.repeat(3), i);
      if (triple) {
        i += 3;
        while (i < line.length && !line.startsWith(quote2.repeat(3), i)) i += 1;
        i += 3;
        continue;
      }
      i += 1;
      while (i < line.length && line[i] !== quote2) {
        if (line[i] === "\\") i += 1;
        i += 1;
      }
      i += 1;
      continue;
    }
    i += 1;
  }
  return line;
}
function scanDepth(text) {
  let depth = 0;
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (ch === '"' || ch === "'") {
      const quote2 = ch;
      const triple = text.startsWith(quote2.repeat(3), i);
      if (triple) {
        i += 3;
        while (i < text.length && !text.startsWith(quote2.repeat(3), i)) i += 1;
        i += 3;
        continue;
      }
      i += 1;
      while (i < text.length && text[i] !== quote2) {
        if (text[i] === "\\") i += 1;
        i += 1;
      }
      i += 1;
      continue;
    }
    if (ch === "(" || ch === "[" || ch === "{") depth += 1;
    else if (ch === ")" || ch === "]" || ch === "}") depth = Math.max(0, depth - 1);
    i += 1;
  }
  return depth;
}
function computeIndent(raw) {
  let indent = 0;
  for (const ch of raw) {
    if (ch === " ") indent += 1;
    else if (ch === "	") indent += 4;
    else if (ch === "\f") indent = 0;
    else break;
  }
  return indent;
}
function logicalLines(source, diagnostics) {
  const rawLines = source.replace(/\r\n/g, "\n").replace(/\r/g, "\n").split("\n");
  const result = [];
  let buffer = "";
  let bufferIndent = 0;
  let bufferLine = 1;
  for (let index = 0; index < rawLines.length; index += 1) {
    const raw = rawLines[index];
    const lineNumber = index + 1;
    const code = stripPyComment(raw);
    if (buffer.length === 0) {
      const trimmed = code.trim();
      if (trimmed.length === 0) continue;
      bufferIndent = computeIndent(raw);
      bufferLine = lineNumber;
      buffer = trimmed;
    } else {
      buffer += " " + code.trim();
    }
    if (buffer.endsWith("\\")) {
      buffer = buffer.slice(0, -1).trimEnd();
      continue;
    }
    if (scanDepth(buffer) > 0) continue;
    if (buffer.trim().length > 0) {
      result.push({ text: buffer.trim(), indent: bufferIndent, line: bufferLine });
    }
    buffer = "";
  }
  if (buffer.trim().length > 0) {
    diagnostics.push({
      line: bufferLine,
      message: "Unclosed bracket or continuation at end of file; recovered at end of input.",
      severity: "error"
    });
    result.push({ text: buffer.trim(), indent: bufferIndent, line: bufferLine });
  }
  return result;
}
var PY_OPERATORS = [
  "**=",
  "//=",
  ">>=",
  "<<=",
  "**",
  "//",
  "==",
  "!=",
  "<=",
  ">=",
  "+=",
  "-=",
  "*=",
  "/=",
  "%=",
  ":=",
  "->",
  "<<",
  ">>",
  "&",
  "|",
  "^",
  "~",
  "@",
  "+",
  "-",
  "*",
  "/",
  "%",
  "=",
  "<",
  ">",
  "(",
  ")",
  "[",
  "]",
  "{",
  "}",
  ",",
  ":",
  ".",
  ";"
];
function tokenizePyLine(text, line, diagnostics) {
  const tokens = [];
  let i = 0;
  let column = 1;
  const push = (kind, tokenText, value) => {
    tokens.push({ kind, text: tokenText, value, line, column });
  };
  while (i < text.length) {
    const ch = text[i];
    if (ch === " " || ch === "	" || ch === "\f" || ch === "\v") {
      i += 1;
      column += 1;
      continue;
    }
    const prefixMatch = /^([rRbBuUfF]{0,2})(["'])/.exec(text.slice(i, i + 4));
    if (prefixMatch) {
      const prefix = prefixMatch[1];
      const quote2 = prefixMatch[2];
      const isRaw = /r/i.test(prefix);
      const isF = /f/i.test(prefix);
      let j = i + prefix.length;
      const quoteStart = j;
      const triple = text.startsWith(quote2.repeat(3), j);
      if (triple) {
        j += 3;
        const close = text.indexOf(quote2.repeat(3), j);
        if (close < 0) {
          diagnostics.push({ line, message: "Unterminated triple-quoted string.", severity: "error" });
          j = text.length;
        } else {
          j = close + 3;
        }
      } else {
        j += 1;
        while (j < text.length && text[j] !== quote2) {
          if (text[j] === "\\") j += 2;
          else j += 1;
        }
        if (j < text.length && text[j] === quote2) j += 1;
        else {
          diagnostics.push({ line, message: "Unterminated string literal.", severity: "error" });
        }
      }
      const rawText = text.slice(quoteStart + (triple ? 3 : 1), triple ? j - 3 : Math.max(quoteStart + 1, j - 1));
      const value = isRaw ? rawText : decodePyString(rawText);
      push(isF ? "fstring" : "string", value, value);
      column += j - i;
      i = j;
      continue;
    }
    if (ch === '"' || ch === "'") {
      const quote2 = ch;
      const triple = text.startsWith(quote2.repeat(3), i);
      let j = i + (triple ? 3 : 1);
      if (triple) {
        const close = text.indexOf(quote2.repeat(3), j);
        if (close < 0) {
          diagnostics.push({ line, message: "Unterminated triple-quoted string.", severity: "error" });
          j = text.length;
        } else {
          j = close + 3;
        }
      } else {
        while (j < text.length && text[j] !== quote2) {
          if (text[j] === "\\") j += 2;
          else j += 1;
        }
        if (j < text.length && text[j] === quote2) j += 1;
        else diagnostics.push({ line, message: "Unterminated string literal.", severity: "error" });
      }
      const rawText = text.slice(i + (triple ? 3 : 1), triple ? Math.max(i + 3, j - 3) : Math.max(i + 1, j - 1));
      const value = decodePyString(rawText);
      push("string", value, value);
      column += j - i;
      i = j;
      continue;
    }
    if (isPyDigit(ch) || ch === "." && isPyDigit(text[i + 1] ?? "")) {
      const startColumn = column;
      let raw = "";
      if (ch === "0" && (text[i + 1] === "x" || text[i + 1] === "X")) {
        raw = text.slice(i, i + 2);
        i += 2;
        while (i < text.length && /[0-9a-fA-F_]/.test(text[i])) {
          raw += text[i];
          i += 1;
        }
        const value = Number.parseInt(raw.replace(/_/g, ""), 16);
        push("number", raw, Number.isFinite(value) ? value : 0);
      } else if (ch === "0" && (text[i + 1] === "b" || text[i + 1] === "B")) {
        raw = text.slice(i, i + 2);
        i += 2;
        while (i < text.length && /[01_]/.test(text[i])) {
          raw += text[i];
          i += 1;
        }
        const value = Number.parseInt(raw.slice(2).replace(/_/g, ""), 2);
        push("number", raw, Number.isFinite(value) ? value : 0);
      } else if (ch === "0" && (text[i + 1] === "o" || text[i + 1] === "O")) {
        raw = text.slice(i, i + 2);
        i += 2;
        while (i < text.length && /[0-7_]/.test(text[i])) {
          raw += text[i];
          i += 1;
        }
        const value = Number.parseInt(raw.slice(2).replace(/_/g, ""), 8);
        push("number", raw, Number.isFinite(value) ? value : 0);
      } else {
        while (i < text.length && (isPyDigit(text[i]) || text[i] === "_")) {
          raw += text[i];
          i += 1;
        }
        if (text[i] === "." && isPyDigit(text[i + 1] ?? "")) {
          raw += ".";
          i += 1;
          while (i < text.length && (isPyDigit(text[i]) || text[i] === "_")) {
            raw += text[i];
            i += 1;
          }
        }
        if (text[i] === "e" || text[i] === "E") {
          const save = i;
          let exp = text[i];
          i += 1;
          if (text[i] === "+" || text[i] === "-") {
            exp += text[i];
            i += 1;
          }
          if (isPyDigit(text[i] ?? "")) {
            while (i < text.length && isPyDigit(text[i])) {
              exp += text[i];
              i += 1;
            }
            raw += exp;
          } else {
            i = save;
          }
        }
        const value = Number(raw.replace(/_/g, ""));
        push("number", raw, Number.isFinite(value) ? value : 0);
      }
      column += i - (startColumn - 1);
      continue;
    }
    if (isPyIdentStart(ch)) {
      const startColumn = column;
      let name = "";
      while (i < text.length && isPyIdentPart(text[i])) {
        name += text[i];
        i += 1;
        column += 1;
      }
      push("ident", name);
      if (startColumn === column) column += 1;
      continue;
    }
    let matched = "";
    for (const op of PY_OPERATORS) {
      if (text.startsWith(op, i)) {
        matched = op;
        break;
      }
    }
    if (matched) {
      push("op", matched);
      i += matched.length;
      column += matched.length;
      continue;
    }
    diagnostics.push({ line, message: `Unexpected character '${ch}'.`, severity: "error" });
    i += 1;
    column += 1;
  }
  return tokens;
}
function decodePyString(raw) {
  let out = "";
  for (let i = 0; i < raw.length; i += 1) {
    if (raw[i] === "\\" && i + 1 < raw.length) {
      out += decodePyEscape(raw[i + 1]);
      i += 1;
    } else {
      out += raw[i];
    }
  }
  return out;
}
var PyExpressionParser = class _PyExpressionParser {
  constructor(tokens, line, diagnostics) {
    this.tokens = tokens;
    this.line = line;
    this.diagnostics = diagnostics;
  }
  tokens;
  line;
  diagnostics;
  index = 0;
  atEnd() {
    return this.index >= this.tokens.length;
  }
  peek(offset = 0) {
    return this.tokens[this.index + offset];
  }
  advance() {
    const token = this.tokens[this.index];
    this.index += 1;
    return token;
  }
  isOp(op, offset = 0) {
    const token = this.peek(offset);
    return token !== void 0 && token.kind === "op" && token.text === op;
  }
  matchOp(op) {
    if (!this.isOp(op)) return false;
    this.advance();
    return true;
  }
  isWord(word, offset = 0) {
    const token = this.peek(offset);
    return token !== void 0 && token.kind === "ident" && token.text === word;
  }
  fail(message) {
    throw new PyParseFailure(message, this.line);
  }
  parse() {
    return this.parseOr();
  }
  parseOr() {
    let left = this.parseAnd();
    while (this.isWord("or")) {
      this.advance();
      const right = this.parseAnd();
      left = { kind: "binary", op: "||", left, right, line: this.line };
    }
    return left;
  }
  parseAnd() {
    let left = this.parseNot();
    while (this.isWord("and")) {
      this.advance();
      const right = this.parseNot();
      left = { kind: "binary", op: "&&", left, right, line: this.line };
    }
    return left;
  }
  parseNot() {
    if (this.isWord("not")) {
      this.advance();
      const operand = this.parseNot();
      return { kind: "unary", op: "!", operand, line: this.line };
    }
    return this.parseComparison();
  }
  parseComparison() {
    let left = this.parseAdditive();
    const operands = [left];
    const ops = [];
    for (; ; ) {
      const token = this.peek();
      if (!token) break;
      let op = null;
      if (token.kind === "op") {
        if (token.text === "==") op = "==";
        else if (token.text === "!=") op = "!=";
        else if (token.text === "<") op = "<";
        else if (token.text === "<=") op = "<=";
        else if (token.text === ">") op = ">";
        else if (token.text === ">=") op = ">=";
        else if (token.text === "<>") op = "!=";
      } else if (token.kind === "ident" && token.text === "in") {
        this.diagnostics.push({
          line: this.line,
          message: "Membership tests (in) are not supported; the condition was treated as false.",
          severity: "error"
        });
        this.advance();
        this.parseAdditive();
        return { kind: "bool", value: false, line: this.line };
      } else if (token.kind === "ident" && token.text === "is") {
        this.advance();
        if (this.isWord("not")) {
          this.advance();
          op = "!=";
        } else {
          op = "==";
        }
        this.diagnostics.push({
          line: this.line,
          message: "Identity comparison (is) is lowered to equality.",
          severity: "warning"
        });
      } else if (token.kind === "ident" && token.text === "not" && this.isWord("in", 1)) {
        this.diagnostics.push({
          line: this.line,
          message: "Membership tests (in) are not supported; the condition was treated as false.",
          severity: "error"
        });
        this.advance();
        this.advance();
        this.parseAdditive();
        return { kind: "bool", value: false, line: this.line };
      }
      if (!op) break;
      this.advance();
      const right = this.parseAdditive();
      operands.push(right);
      ops.push(op);
    }
    if (ops.length === 0) return left;
    if (ops.length === 1) {
      left = { kind: "binary", op: ops[0], left: operands[0], right: operands[1], line: this.line };
      return left;
    }
    let result = null;
    for (let i = 0; i < ops.length; i += 1) {
      const comparison = {
        kind: "binary",
        op: ops[i],
        left: operands[i],
        right: operands[i + 1],
        line: this.line
      };
      result = result === null ? comparison : { kind: "binary", op: "&&", left: result, right: comparison, line: this.line };
    }
    return result ?? left;
  }
  parseAdditive() {
    let left = this.parseMultiplicative();
    while (this.isOp("+") || this.isOp("-")) {
      const token = this.advance();
      const right = this.parseMultiplicative();
      left = { kind: "binary", op: token.text, left, right, line: this.line };
    }
    return left;
  }
  parseMultiplicative() {
    let left = this.parseUnary();
    for (; ; ) {
      if (this.isOp("*") || this.isOp("/") || this.isOp("%")) {
        const token = this.advance();
        const right = this.parseUnary();
        left = { kind: "binary", op: token.text, left, right, line: this.line };
        continue;
      }
      if (this.isOp("//")) {
        this.advance();
        const right = this.parseUnary();
        const division = { kind: "binary", op: "/", left, right, line: this.line };
        left = { kind: "call", name: "floor", args: [division], line: this.line };
        continue;
      }
      if (this.isOp("@")) {
        this.advance();
        this.parseUnary();
        this.diagnostics.push({ line: this.line, message: "Matrix multiplication is not supported.", severity: "error" });
        left = { kind: "number", value: 0, line: this.line };
        continue;
      }
      break;
    }
    return left;
  }
  parseUnary() {
    if (this.isOp("-") || this.isOp("+")) {
      const token = this.advance();
      const operand = this.parseUnary();
      if (token.text === "+") return operand;
      return { kind: "unary", op: "-", operand, line: this.line };
    }
    if (this.isOp("~")) {
      this.advance();
      const operand = this.parseUnary();
      this.diagnostics.push({ line: this.line, message: "Bitwise complement is not supported.", severity: "warning" });
      return operand;
    }
    return this.parsePower();
  }
  parsePower() {
    const base = this.parsePostfix();
    if (this.isOp("**")) {
      this.advance();
      const exponent = this.parseUnary();
      return { kind: "call", name: "pow", args: [base, exponent], line: this.line };
    }
    return base;
  }
  parsePostfix() {
    let expr = this.parsePrimary();
    for (; ; ) {
      if (this.isOp("[")) {
        const bracket = this.advance();
        if (expr.kind === "var") {
          const indexExpr = this.parseExpressionUntilBracket();
          expr = { kind: "index", name: expr.name, index: indexExpr, line: bracket.line };
        } else {
          this.diagnostics.push({
            line: this.line,
            message: "Only plain variables can be indexed; the index was ignored.",
            severity: "error"
          });
          this.skipBalanced("[", "]");
        }
        continue;
      }
      if (this.isOp("(")) {
        this.diagnostics.push({
          line: this.line,
          message: "Calling the result of an expression is not supported.",
          severity: "error"
        });
        this.skipBalanced("(", ")");
        continue;
      }
      if (this.isOp(".")) {
        this.advance();
        if (this.peek()?.kind === "ident") this.advance();
        this.diagnostics.push({
          line: this.line,
          message: "Attribute access is not supported.",
          severity: "error"
        });
        continue;
      }
      break;
    }
    return expr;
  }
  parseExpressionUntilBracket() {
    const expr = this.parseOr();
    if (this.isOp(":")) {
      this.diagnostics.push({
        line: this.line,
        message: "Slicing is not supported; the slice bound was ignored.",
        severity: "error"
      });
      while (!this.isOp("]") && !this.atEnd()) this.advance();
    }
    if (!this.matchOp("]")) {
      this.diagnostics.push({ line: this.line, message: 'Expected "]" after the index.', severity: "error" });
    }
    return expr;
  }
  skipBalanced(open, close) {
    if (!this.isOp(open)) return;
    let depth = 0;
    while (!this.atEnd()) {
      const token = this.advance();
      if (token.kind === "op" && token.text === open) depth += 1;
      else if (token.kind === "op" && token.text === close) {
        depth -= 1;
        if (depth <= 0) return;
      }
    }
  }
  parsePrimary() {
    const token = this.peek();
    if (!token) this.fail("Expected an expression but reached the end of the line.");
    if (token.kind === "number") {
      this.advance();
      return { kind: "number", value: Number(token.value ?? 0), line: this.line };
    }
    if (token.kind === "string") {
      this.advance();
      return { kind: "string", value: String(token.value ?? ""), line: this.line };
    }
    if (token.kind === "fstring") {
      this.advance();
      return this.parseFString(String(token.value ?? ""));
    }
    if (token.kind === "ident") {
      if (token.text === "True" || token.text === "False") {
        this.advance();
        return { kind: "bool", value: token.text === "True", line: this.line };
      }
      if (token.text === "None") {
        this.advance();
        this.diagnostics.push({ line: this.line, message: "None is not supported; using 0 instead.", severity: "error" });
        return { kind: "number", value: 0, line: this.line };
      }
      if (token.text === "lambda") {
        this.diagnostics.push({ line: this.line, message: "Lambda expressions are not supported.", severity: "error" });
        this.advance();
        this.skipBalanced("(", ")");
        return { kind: "number", value: 0, line: this.line };
      }
      if (PY_KEYWORDS.has(token.text) && !["True", "False"].includes(token.text)) {
        this.fail(`Unexpected keyword "${token.text}" in an expression.`);
      }
      this.advance();
      let name = token.text;
      while (this.isOp(".") && this.peek(1)?.kind === "ident") {
        this.advance();
        const attr = this.advance();
        name += "." + attr.text;
      }
      if (this.isOp("(")) {
        const args = this.parseCallArguments();
        return { kind: "call", name, args, line: this.line };
      }
      if (name.includes(".")) {
        this.diagnostics.push({
          line: this.line,
          message: `Attribute access "${name}" is not supported.`,
          severity: "error"
        });
      }
      return { kind: "var", name, line: this.line };
    }
    if (this.matchOp("(")) {
      const first = this.parseOr();
      if (this.matchOp(",")) {
        this.diagnostics.push({
          line: this.line,
          message: "Tuples are not supported; only the first element was kept.",
          severity: "error"
        });
        while (!this.isOp(")") && !this.atEnd()) this.advance();
      }
      if (!this.matchOp(")")) this.diagnostics.push({ line: this.line, message: 'Expected ")".', severity: "error" });
      return first;
    }
    if (this.matchOp("[")) {
      const elements = [];
      let comprehension = false;
      if (!this.isOp("]")) {
        for (; ; ) {
          if (this.isWord("for") || this.isWord("if") || this.isWord("async")) {
            comprehension = true;
            break;
          }
          elements.push(this.parseOr());
          if (this.matchOp(",")) {
            if (this.isOp("]")) break;
            continue;
          }
          if (this.isWord("for") || this.isWord("if") || this.isWord("async")) {
            comprehension = true;
          }
          break;
        }
      }
      if (comprehension) {
        this.diagnostics.push({
          line: this.line,
          message: "List comprehensions are not supported.",
          severity: "error"
        });
      }
      while (!this.isOp("]") && !this.atEnd()) this.advance();
      this.matchOp("]");
      return { kind: "array", elements, line: this.line };
    }
    if (this.isOp("{")) {
      this.diagnostics.push({
        line: this.line,
        message: "Dictionaries and sets are not supported.",
        severity: "error"
      });
      this.skipBalanced("{", "}");
      return { kind: "array", elements: [], line: this.line };
    }
    this.fail(`Expected an expression but found "${token.text}".`);
  }
  parseCallArguments() {
    this.matchOp("(");
    const args = [];
    if (!this.isOp(")")) {
      for (; ; ) {
        if (this.isOp("*") || this.isOp("**")) {
          this.diagnostics.push({
            line: this.line,
            message: "Star arguments are not supported.",
            severity: "error"
          });
          this.advance();
        }
        if (this.peek()?.kind === "ident" && this.isOp("=", 1)) {
          const keyword = this.advance();
          this.advance();
          this.diagnostics.push({
            line: this.line,
            message: `Keyword argument "${keyword.text}" is ignored by the language engine.`,
            severity: "warning"
          });
        }
        args.push(this.parseOr());
        if (!this.matchOp(",")) break;
        if (this.isOp(")")) break;
      }
    }
    if (!this.matchOp(")")) this.diagnostics.push({ line: this.line, message: 'Expected ")".', severity: "error" });
    return args;
  }
  parseFString(content) {
    const parts = [];
    let literal = "";
    let i = 0;
    const flush = () => {
      if (literal.length > 0) {
        parts.push({ kind: "string", value: literal, line: this.line });
        literal = "";
      }
    };
    while (i < content.length) {
      if (content.startsWith("{{", i)) {
        literal += "{";
        i += 2;
        continue;
      }
      if (content.startsWith("}}", i)) {
        literal += "}";
        i += 2;
        continue;
      }
      if (content[i] === "{") {
        let depth = 1;
        let j = i + 1;
        while (j < content.length && depth > 0) {
          if (content[j] === "{") depth += 1;
          else if (content[j] === "}") depth -= 1;
          j += 1;
        }
        if (depth !== 0) {
          this.diagnostics.push({ line: this.line, message: "Unterminated f-string expression.", severity: "error" });
          literal += content.slice(i);
          break;
        }
        const expressionText = content.slice(i + 1, j - 1).trim();
        flush();
        try {
          const tokens = tokenizePyLine(expressionText, this.line, this.diagnostics);
          const parser = new _PyExpressionParser(tokens, this.line, this.diagnostics);
          const expr = parser.parse();
          if (!parser.atEnd()) {
            this.diagnostics.push({
              line: this.line,
              message: "Unexpected tokens inside the f-string expression.",
              severity: "error"
            });
          }
          parts.push(this.coerceToString(expr));
        } catch (error) {
          const message = error instanceof Error ? error.message : "Invalid f-string expression.";
          this.diagnostics.push({ line: this.line, message, severity: "error" });
        }
        i = j;
        continue;
      }
      literal += content[i];
      i += 1;
    }
    flush();
    return buildStringConcat(parts, this.line);
  }
  coerceToString(expr) {
    if (expr.kind === "string") return expr;
    return { kind: "call", name: "str", args: [expr], line: this.line };
  }
};
function buildStringConcat(parts, line) {
  const flattened = [];
  for (const part of parts) {
    if (part.kind === "string" && part.value.length === 0) continue;
    const last = flattened[flattened.length - 1];
    if (part.kind === "string" && last?.kind === "string") {
      flattened[flattened.length - 1] = {
        kind: "string",
        value: last.value + part.value,
        line
      };
    } else {
      flattened.push(part);
    }
  }
  if (flattened.length === 0) return { kind: "string", value: "", line };
  if (flattened.length === 1) return flattened[0];
  let expr = flattened[0];
  for (let i = 1; i < flattened.length; i += 1) {
    expr = { kind: "binary", op: "+", left: expr, right: flattened[i], line };
  }
  return expr;
}
function typeFromAnnotation(name) {
  switch (name.toLowerCase()) {
    case "int":
    case "float":
    case "complex":
      return "number";
    case "str":
    case "string":
      return "string";
    case "bool":
      return "bool";
    case "list":
    case "tuple":
    case "set":
      return "array";
    default:
      return "any";
  }
}
function inferExprType(expr, symbols) {
  switch (expr.kind) {
    case "number":
      return "number";
    case "string":
      return "string";
    case "bool":
      return "bool";
    case "array":
      return "array";
    case "var":
      return symbols?.get(expr.name) ?? "any";
    case "unary":
      return expr.op === "!" ? "bool" : "number";
    case "binary": {
      if (expr.op === "==" || expr.op === "!=" || expr.op === "<" || expr.op === "<=" || expr.op === ">" || expr.op === ">=" || expr.op === "&&" || expr.op === "||") {
        return "bool";
      }
      if (expr.op === "+" && (inferExprType(expr.left, symbols) === "string" || inferExprType(expr.right, symbols) === "string")) {
        return "string";
      }
      return "number";
    }
    case "call": {
      const name = expr.name.toLowerCase();
      if (name === "str" || name === "chr" || name === "input") return "string";
      if (name === "int" || name === "float" || name === "pow" || name === "floor" || name === "ceil" || name === "round") {
        return "number";
      }
      if (name === "bool") return "bool";
      return "any";
    }
    case "index":
      return "any";
  }
}
function splitTopLevel(tokens, separator) {
  const groups = [];
  let current = [];
  let depth = 0;
  for (const token of tokens) {
    if (token.kind === "op") {
      if (token.text === "(" || token.text === "[" || token.text === "{") depth += 1;
      else if (token.text === ")" || token.text === "]" || token.text === "}") depth = Math.max(0, depth - 1);
      else if (token.text === separator && depth === 0) {
        groups.push(current);
        current = [];
        continue;
      }
    }
    current.push(token);
  }
  groups.push(current);
  return groups;
}
function findMatching(tokens, openIndex) {
  const open = tokens[openIndex]?.text;
  const close = open === "(" ? ")" : open === "[" ? "]" : "}";
  let depth = 0;
  for (let i = openIndex; i < tokens.length; i += 1) {
    const token = tokens[i];
    if (token.kind !== "op") continue;
    if (token.text === open) depth += 1;
    else if (token.text === close) {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}
function findTopLevelColon(tokens) {
  let depth = 0;
  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    if (token.kind !== "op") continue;
    if (token.text === "(" || token.text === "[" || token.text === "{") depth += 1;
    else if (token.text === ")" || token.text === "]" || token.text === "}") depth = Math.max(0, depth - 1);
    else if (token.text === ":" && depth === 0) return i;
  }
  return -1;
}
function findAssignmentIndices(tokens) {
  const result = [];
  let depth = 0;
  for (let i = 0; i < tokens.length; i += 1) {
    const token = tokens[i];
    if (token.kind !== "op") continue;
    if (token.text === "(" || token.text === "[" || token.text === "{") depth += 1;
    else if (token.text === ")" || token.text === "]" || token.text === "}") depth = Math.max(0, depth - 1);
    else if (depth === 0 && PY_ASSIGN_OPS.has(token.text)) result.push(i);
  }
  return result;
}
var PythonParser = class {
  lines;
  index = 0;
  diagnostics = [];
  body = [];
  functions = [];
  symbols = /* @__PURE__ */ new Map();
  functionReturns = /* @__PURE__ */ new Map();
  syntheticCounter = 0;
  constructor(source) {
    this.lines = logicalLines(source, this.diagnostics);
    for (const diag of this.diagnostics) {
      void diag;
    }
  }
  parse() {
    if (this.lines.length === 0) {
      this.diagnostics.push({ line: 1, message: "Source is empty.", severity: "info" });
      return { program: emptyProgram("python"), diagnostics: this.diagnostics };
    }
    let guard = 0;
    while (this.index < this.lines.length) {
      if (++guard > 1e5) {
        this.diagnostics.push({ line: this.peekLine()?.line ?? 1, message: "Parser stopped while recovering.", severity: "error" });
        break;
      }
      const before = this.index;
      this.guardLine(() => this.parseLineInto(this.body, true));
      if (this.index === before) this.index += 1;
    }
    const program = { language: "python", body: this.body, functions: this.functions };
    return { program, diagnostics: this.diagnostics };
  }
  peekLine() {
    return this.lines[this.index];
  }
  error(message, line = this.peekLine()?.line ?? 1) {
    this.diagnostics.push({ line, message, severity: "error" });
  }
  warn(message, line = this.peekLine()?.line ?? 1) {
    this.diagnostics.push({ line, message, severity: "warning" });
  }
  guardLine(fn) {
    try {
      fn();
    } catch (error) {
      if (error instanceof PyParseFailure) {
        this.diagnostics.push({ line: error.line, message: error.message, severity: "error" });
      } else if (error instanceof Error) {
        this.diagnostics.push({ line: this.peekLine()?.line ?? 1, message: `Internal parse error: ${error.message}`, severity: "error" });
      } else {
        this.diagnostics.push({ line: this.peekLine()?.line ?? 1, message: "Internal parse error.", severity: "error" });
      }
    }
  }
  parseLineInto(out, topLevel) {
    const line = this.peekLine();
    if (!line) return;
    this.index += 1;
    const tokens = tokenizePyLine(line.text, line.line, this.diagnostics);
    if (tokens.length === 0) return;
    const first = tokens[0];
    if (first.kind === "ident") {
      switch (first.text) {
        case "if":
          out.push(...this.parseIf(tokens, line));
          return;
        case "elif":
        case "else":
          this.error(`Unexpected "${first.text}" without a matching if.`, line.line);
          this.skipSuite(line.indent);
          return;
        case "while":
          out.push(...this.parseWhile(tokens, line));
          return;
        case "for":
          out.push(...this.parseFor(tokens, line));
          return;
        case "def":
          this.parseDef(tokens, line, topLevel);
          return;
        case "async":
          this.error("Async functions are not supported.", line.line);
          this.skipSuite(line.indent);
          return;
        case "class":
          this.error("Class definitions are not supported.", line.line);
          this.skipSuite(line.indent);
          return;
        case "with":
          this.error("with statements are not supported.", line.line);
          this.skipSuite(line.indent);
          return;
        case "try":
          this.error("try/except is not supported.", line.line);
          this.skipSuite(line.indent);
          return;
        case "except":
        case "finally":
          this.error(`${first.text} blocks are not supported.`, line.line);
          this.skipSuite(line.indent);
          return;
        case "match":
        case "case":
          this.error("Pattern matching is not supported.", line.line);
          this.skipSuite(line.indent);
          return;
        case "import":
          this.handleImport(tokens, line);
          return;
        case "from":
          this.error("from ... import is not supported.", line.line);
          return;
        default:
          break;
      }
    }
    const groups = splitTopLevel(tokens, ";");
    for (const group of groups) {
      if (group.length > 0) this.parseSimpleTokens(group, line, out);
    }
  }
  handleImport(tokens, line) {
    const names = tokens.slice(1);
    if (names.length === 1 && names[0].kind === "ident" && names[0].text === "math") {
      return;
    }
    this.error("Imports are not supported by the language engine.", line.line);
  }
  skipSuite(headerIndent) {
    while (this.index < this.lines.length && this.lines[this.index].indent > headerIndent) {
      this.index += 1;
    }
  }
  parseSuite(headerIndent, headerLine) {
    const statements = [];
    if (this.index >= this.lines.length || this.lines[this.index].indent <= headerIndent) {
      this.error("Expected an indented block.", headerLine);
      return statements;
    }
    const blockIndent = this.lines[this.index].indent;
    let guard = 0;
    while (this.index < this.lines.length) {
      const line = this.lines[this.index];
      if (line.indent < blockIndent) break;
      if (++guard > 1e5) {
        this.error("Stopped parsing a block that did not make progress.", line.line);
        break;
      }
      if (line.indent > blockIndent) {
        this.warn("Unexpected extra indentation; parsing it at the current block level.", line.line);
      }
      const before = this.index;
      this.guardLine(() => this.parseLineInto(statements, false));
      if (this.index === before) this.index += 1;
    }
    return statements;
  }
  parseInlineSuite(tokens, line) {
    const statements = [];
    for (const group of splitTopLevel(tokens, ";")) {
      if (group.length === 0) continue;
      this.parseSimpleTokens(group, line, statements);
    }
    return statements;
  }
  bodyAfterHeader(line, headerTokens, colonIndex) {
    const inline = colonIndex >= 0 ? headerTokens.slice(colonIndex + 1) : [];
    if (inline.length > 0) return this.parseInlineSuite(inline, line);
    return this.parseSuite(line.indent, line.line);
  }
  parseExpressionTokens(tokens, line) {
    if (tokens.length === 0) return null;
    try {
      const parser = new PyExpressionParser(tokens, line.line, this.diagnostics);
      const expr = parser.parse();
      if (!parser.atEnd()) {
        this.error("Unexpected tokens after the expression.", line.line);
      }
      return expr;
    } catch (error) {
      if (error instanceof PyParseFailure) {
        this.diagnostics.push({ line: error.line, message: error.message, severity: "error" });
      } else if (error instanceof Error) {
        this.diagnostics.push({ line: line.line, message: error.message, severity: "error" });
      }
      return null;
    }
  }
  parseIf(tokens, line) {
    const colon = findTopLevelColon(tokens);
    if (colon < 0) this.error('Expected ":" at the end of the if statement.', line.line);
    const conditionTokens = tokens.slice(1, colon < 0 ? tokens.length : colon);
    const condition = this.parseExpressionTokens(conditionTokens, line) ?? { kind: "bool", value: false, line: line.line };
    const body = this.bodyAfterHeader(line, tokens, colon);
    const branches = [{ condition, body }];
    let elseBody = null;
    while (this.index < this.lines.length) {
      const next = this.lines[this.index];
      if (next.indent !== line.indent) break;
      const nextTokens = tokenizePyLine(next.text, next.line, this.diagnostics);
      if (nextTokens.length === 0 || nextTokens[0].kind !== "ident") break;
      if (nextTokens[0].text === "elif") {
        this.index += 1;
        const nextColon = findTopLevelColon(nextTokens);
        if (nextColon < 0) this.error('Expected ":" at the end of the elif statement.', next.line);
        const branchCondition = this.parseExpressionTokens(nextTokens.slice(1, nextColon < 0 ? nextTokens.length : nextColon), next) ?? {
          kind: "bool",
          value: false,
          line: next.line
        };
        branches.push({ condition: branchCondition, body: this.bodyAfterHeader(next, nextTokens, nextColon) });
        continue;
      }
      if (nextTokens[0].text === "else") {
        this.index += 1;
        const nextColon = findTopLevelColon(nextTokens);
        elseBody = this.bodyAfterHeader(next, nextTokens, nextColon);
        break;
      }
      break;
    }
    return [{ kind: "if", branches, elseBody, line: line.line }];
  }
  parseWhile(tokens, line) {
    const colon = findTopLevelColon(tokens);
    if (colon < 0) this.error('Expected ":" at the end of the while statement.', line.line);
    const condition = this.parseExpressionTokens(tokens.slice(1, colon < 0 ? tokens.length : colon), line) ?? {
      kind: "bool",
      value: false,
      line: line.line
    };
    const body = this.bodyAfterHeader(line, tokens, colon);
    this.consumeLoopElse(line.indent);
    return [{ kind: "while", condition, body, line: line.line }];
  }
  consumeLoopElse(headerIndent) {
    if (this.index >= this.lines.length) return;
    const next = this.lines[this.index];
    if (next.indent !== headerIndent) return;
    const tokens = tokenizePyLine(next.text, next.line, this.diagnostics);
    if (tokens.length > 0 && tokens[0].kind === "ident" && tokens[0].text === "else") {
      this.warn("A loop else clause is not supported; its body was skipped.", next.line);
      this.index += 1;
      this.skipSuite(headerIndent);
    }
  }
  parseFor(tokens, line) {
    const colon = findTopLevelColon(tokens);
    if (colon < 0) this.error('Expected ":" at the end of the for statement.', line.line);
    const headerEnd = colon < 0 ? tokens.length : colon;
    let inIndex = -1;
    let depth = 0;
    for (let i = 1; i < headerEnd; i += 1) {
      const token = tokens[i];
      if (token.kind !== "op") {
        if (depth === 0 && token.kind === "ident" && token.text === "in") {
          inIndex = i;
          break;
        }
        continue;
      }
      if (token.text === "(" || token.text === "[" || token.text === "{") depth += 1;
      else if (token.text === ")" || token.text === "]" || token.text === "}") depth = Math.max(0, depth - 1);
    }
    if (inIndex < 0) {
      this.error('Expected "for <name> in range(...)".', line.line);
      if (colon >= 0) this.bodyAfterHeader(line, tokens, colon);
      else this.skipSuite(line.indent);
      return [];
    }
    const targetTokens = tokens.slice(1, inIndex);
    if (targetTokens.length !== 1 || targetTokens[0].kind !== "ident") {
      this.error("Only a single loop variable is supported in for loops.", line.line);
      if (colon >= 0) this.bodyAfterHeader(line, tokens, colon);
      else this.skipSuite(line.indent);
      return [];
    }
    const variable = targetTokens[0].text;
    const iterTokens = tokens.slice(inIndex + 1, headerEnd);
    const isRange = iterTokens.length >= 3 && iterTokens[0].kind === "ident" && iterTokens[0].text === "range" && iterTokens[1].kind === "op" && iterTokens[1].text === "(" && findMatching(iterTokens, 1) === iterTokens.length - 1;
    if (!isRange) {
      const iterable = this.parseExpressionTokens(iterTokens, line);
      if (iterable && iterable.kind === "var") {
        this.syntheticCounter += 1;
        const indexVariable = `__i${this.syntheticCounter}`;
        const body2 = this.bodyAfterHeader(line, tokens, colon);
        this.consumeLoopElse(line.indent);
        this.symbols.set(variable, "any");
        this.symbols.set(indexVariable, "number");
        const element = {
          kind: "index",
          name: iterable.name,
          index: { kind: "var", name: indexVariable, line: line.line },
          line: line.line
        };
        const bind = {
          kind: "declare",
          name: variable,
          varType: "any",
          init: element,
          line: line.line
        };
        return [
          {
            kind: "forRange",
            variable: indexVariable,
            start: { kind: "number", value: 0, line: line.line },
            end: {
              kind: "call",
              name: "len",
              args: [{ kind: "var", name: iterable.name, line: line.line }],
              line: line.line
            },
            step: null,
            inclusive: false,
            body: [bind, ...body2],
            line: line.line
          }
        ];
      }
      this.error('Only "for <name> in range(...)" or "for <name> in <list>" loops are supported.', line.line);
      if (colon >= 0) this.bodyAfterHeader(line, tokens, colon);
      else this.skipSuite(line.indent);
      return [];
    }
    const inner = iterTokens.slice(2, iterTokens.length - 1);
    const argGroups = splitTopLevel(inner, ",").filter((group) => group.length > 0);
    const args = [];
    for (const group of argGroups) {
      const arg = this.parseExpressionTokens(group, line);
      if (arg) args.push(arg);
    }
    if (args.length === 0) {
      this.error("range() requires at least one argument.", line.line);
    }
    const start = args.length >= 2 ? args[0] : { kind: "number", value: 0, line: line.line };
    const end = args.length >= 2 ? args[1] : args[0] ?? { kind: "number", value: 0, line: line.line };
    const step = args.length >= 3 ? args[2] : null;
    this.symbols.set(variable, "number");
    const body = this.bodyAfterHeader(line, tokens, colon);
    this.consumeLoopElse(line.indent);
    return [{ kind: "forRange", variable, start, end, step, inclusive: false, body, line: line.line }];
  }
  parseDef(tokens, line, topLevel) {
    if (!topLevel) {
      this.warn("Nested function definitions are hoisted to the top level.", line.line);
    }
    if (tokens[1]?.kind !== "ident") {
      this.error("Expected a function name after def.", line.line);
      this.skipSuite(line.indent);
      return;
    }
    const name = tokens[1].text;
    const open = tokens.findIndex((token, index) => index > 1 && token.kind === "op" && token.text === "(");
    if (open < 0) {
      this.error('Expected "(" after the function name.', line.line);
      this.skipSuite(line.indent);
      return;
    }
    const close = findMatching(tokens, open);
    if (close < 0) {
      this.error('Expected ")" after the parameter list.', line.line);
      this.skipSuite(line.indent);
      return;
    }
    const params = [];
    const paramGroups = splitTopLevel(tokens.slice(open + 1, close), ",").filter((group) => group.length > 0);
    for (const group of paramGroups) {
      let cursor = 0;
      if (group[cursor].kind === "op" && (group[cursor].text === "*" || group[cursor].text === "**")) {
        this.error("*args and **kwargs are not supported.", line.line);
        continue;
      }
      if (group[cursor].kind !== "ident") {
        this.error("Expected a parameter name.", line.line);
        continue;
      }
      const paramName = group[cursor].text;
      cursor += 1;
      let paramType = "any";
      if (group[cursor]?.kind === "op" && group[cursor].text === ":") {
        cursor += 1;
        let annotation = "";
        while (cursor < group.length && !(group[cursor].kind === "op" && group[cursor].text === "=")) {
          annotation += group[cursor].text;
          cursor += 1;
        }
        paramType = typeFromAnnotation(annotation);
      }
      if (group[cursor]?.kind === "op" && group[cursor].text === "=") {
        this.warn(`Default value for parameter "${paramName}" is ignored.`, line.line);
      }
      if (!params.some((param) => param.name === paramName)) params.push({ name: paramName, type: paramType });
    }
    const colon = findTopLevelColon(tokens);
    let declaredReturn = null;
    const arrow = tokens.findIndex((token) => token.kind === "op" && token.text === "->");
    if (arrow >= 0) {
      let annotation = "";
      for (let i = arrow + 1; i < (colon < 0 ? tokens.length : colon); i += 1) annotation += tokens[i].text;
      const mapped = typeFromAnnotation(annotation);
      if (mapped !== "any") declaredReturn = mapped;
    }
    const outerSymbols = new Map(this.symbols);
    for (const param of params) this.symbols.set(param.name, param.type);
    const body = this.bodyAfterHeader(line, tokens, colon);
    const inferred = declaredReturn ?? this.inferReturn(body);
    this.functions.push({ kind: "function", name, params, returns: inferred, body, line: line.line });
    this.functionReturns.set(name, inferred ?? "any");
    this.symbols.clear();
    for (const [key, value] of outerSymbols) this.symbols.set(key, value);
  }
  inferReturn(body) {
    const found = [];
    const visit = (statements) => {
      for (const statement of statements) {
        if (statement.kind === "return" && statement.value) {
          const type = inferExprType(statement.value, this.symbols);
          if (type !== "any") found.push(type);
        } else if (statement.kind === "if") {
          for (const branch of statement.branches) visit(branch.body);
          if (statement.elseBody) visit(statement.elseBody);
        } else if (statement.kind === "while" || statement.kind === "forRange" || statement.kind === "forC") {
          visit(statement.body);
        }
      }
    };
    visit(body);
    if (found.includes("string")) return "string";
    if (found.includes("bool")) return "bool";
    if (found.includes("array")) return "array";
    if (found.includes("number")) return "number";
    return null;
  }
  /* ---------------------------------------------------------------- */
  /* Simple statements                                                */
  /* ---------------------------------------------------------------- */
  parseSimpleTokens(tokens, line, out) {
    if (tokens.length === 0) return;
    const first = tokens[0];
    if (first.kind === "ident") {
      switch (first.text) {
        case "return": {
          const valueTokens = tokens.slice(1);
          const value = valueTokens.length > 0 ? this.parseExpressionTokens(valueTokens, line) : null;
          out.push({ kind: "return", value, line: line.line });
          return;
        }
        case "break":
          out.push({ kind: "break", line: line.line });
          return;
        case "continue":
          out.push({ kind: "continue", line: line.line });
          return;
        case "pass":
          return;
        case "raise":
        case "assert":
        case "yield":
        case "global":
        case "nonlocal":
        case "del":
        case "await":
          this.error(`"${first.text}" is not supported.`, line.line);
          return;
        case "print":
          if (tokens[1]?.kind === "op" && tokens[1].text === "(") {
            this.parsePrint(tokens, line, out);
            return;
          }
          break;
        default:
          break;
      }
    }
    if (tokens.length >= 3 && tokens[0].kind === "ident" && tokens[1].kind === "op" && tokens[1].text === ":" && findAssignmentIndices(tokens).length === 0) {
      let annotation = "";
      for (let i = 2; i < tokens.length; i += 1) annotation += tokens[i].text;
      const varType = typeFromAnnotation(annotation);
      this.symbols.set(tokens[0].text, varType);
      out.push({ kind: "declare", name: tokens[0].text, varType, init: null, line: line.line });
      return;
    }
    const assignIndices = findAssignmentIndices(tokens);
    if (assignIndices.length > 0) {
      this.parseAssignment(tokens, assignIndices, line, out);
      return;
    }
    const expr = this.parseExpressionTokens(tokens, line);
    if (expr) out.push({ kind: "expr", expr, line: line.line });
  }
  parseAssignment(tokens, assignIndices, line, out) {
    const targets = [];
    const targetTokenGroups = [];
    let previous = 0;
    for (const equalIndex of assignIndices) {
      targetTokenGroups.push(tokens.slice(previous, equalIndex));
      previous = equalIndex + 1;
    }
    const valueTokens = tokens.slice(previous);
    const firstOp = tokens[assignIndices[0]];
    if (assignIndices.length > 1 && firstOp.text !== "=") {
      this.error("Chained augmented assignment is not supported.", line.line);
      return;
    }
    for (const group of targetTokenGroups) {
      const target = this.parseAssignTarget(group, line);
      if (target) targets.push(target);
    }
    if (targets.length === 0) return;
    const value = this.parseExpressionTokens(valueTokens, line);
    if (!value) return;
    const opToken = firstOp;
    let op = "=";
    if (opToken.text === "=") op = "=";
    else if (opToken.text === "+=") op = "+=";
    else if (opToken.text === "-=") op = "-=";
    else if (opToken.text === "*=") op = "*=";
    else if (opToken.text === "/=") op = "/=";
    else if (opToken.text === "%=") op = "%=";
    else {
      this.error(`Assignment operator "${opToken.text}" is not supported.`, line.line);
      op = "=";
    }
    const annotation = this.extractAnnotation(targetTokenGroups[0]);
    if (annotation) {
      if (targets[0]?.kind !== "variable") {
        this.error("Annotated assignments must target a plain variable.", line.line);
      } else {
        const varType = typeFromAnnotation(annotation);
        this.symbols.set(targets[0].name, varType);
        out.push({ kind: "declare", name: targets[0].name, varType, init: value, line: line.line });
        return;
      }
    }
    if (assignIndices.length === 1 && op === "=" && targets[0]?.kind === "variable") {
      const input = this.unwrapInput(value);
      if (input) {
        this.symbols.set(targets[0].name, input.inputType);
        out.push({
          kind: "input",
          name: targets[0].name,
          prompt: input.prompt,
          inputType: input.inputType,
          line: line.line
        });
        return;
      }
    }
    if (valueTokens.length > 0) {
      this.warnIfNestedInput(value, line);
    }
    for (const target of targets) {
      if (target.kind === "variable" && op === "=") {
        const inferred = inferExprType(value, this.symbols);
        if (inferred !== "any" || !this.symbols.has(target.name)) {
          this.symbols.set(target.name, inferred === "any" ? "number" : inferred);
        }
      }
      out.push({ kind: "assign", target, op, value, line: line.line });
    }
  }
  warnIfNestedInput(expr, line) {
    let found = false;
    const visit = (node) => {
      if (found) return;
      if (node.kind === "call") {
        if (node.name === "input") found = true;
        for (const arg of node.args) visit(arg);
      } else if (node.kind === "binary") {
        visit(node.left);
        visit(node.right);
      } else if (node.kind === "unary") {
        visit(node.operand);
      } else if (node.kind === "index") {
        visit(node.index);
      } else if (node.kind === "array") {
        for (const element of node.elements) visit(element);
      }
    };
    visit(expr);
    if (found) {
      this.error("input() can only be used directly on the right-hand side of an assignment.", line.line);
    }
  }
  parseAssignTarget(tokens, line) {
    const cleaned = tokens.filter((token) => !(token.kind === "op" && token.text === ":"));
    let end = cleaned.length;
    const colon = tokens.findIndex((token) => token.kind === "op" && token.text === ":");
    if (colon >= 0) end = Math.min(end, colon);
    const effective = cleaned.slice(0, end);
    if (effective.length === 0 || effective[0].kind !== "ident") {
      this.error("Expected a variable or array element on the left of the assignment.", line.line);
      return null;
    }
    const name = effective[0].text;
    if (effective.length === 1) {
      return { kind: "variable", name };
    }
    if (effective[1].kind === "op" && effective[1].text === "[") {
      const close = findMatching(effective, 1);
      if (close < 0) {
        this.error('Expected "]" in the assignment target.', line.line);
        return { kind: "variable", name };
      }
      const indexTokens = effective.slice(2, close);
      const indexExpr = this.parseExpressionTokens(indexTokens, line) ?? { kind: "number", value: 0, line: line.line };
      return { kind: "index", name, index: indexExpr };
    }
    this.error("Unsupported assignment target.", line.line);
    return null;
  }
  extractAnnotation(tokens) {
    const colon = tokens.findIndex((token) => token.kind === "op" && token.text === ":");
    if (colon < 0) return null;
    let annotation = "";
    for (let i = colon + 1; i < tokens.length; i += 1) annotation += tokens[i].text;
    return annotation.length > 0 ? annotation : null;
  }
  unwrapInput(expr) {
    const promptOf = (call) => {
      if (call.kind !== "call" || call.name !== "input") return null;
      if (call.args.length >= 1 && call.args[0].kind === "string") return call.args[0].value;
      return null;
    };
    if (expr.kind === "call" && expr.name === "input") {
      return { inputType: "string", prompt: promptOf(expr) };
    }
    if (expr.kind === "call" && (expr.name === "int" || expr.name === "float") && expr.args.length === 1) {
      const inner = expr.args[0];
      if (inner.kind === "call" && inner.name === "input") {
        return { inputType: "number", prompt: promptOf(inner) };
      }
    }
    if (expr.kind === "call" && expr.name === "str" && expr.args.length === 1) {
      const inner = expr.args[0];
      if (inner.kind === "call" && inner.name === "input") {
        return { inputType: "string", prompt: promptOf(inner) };
      }
    }
    return null;
  }
  parsePrint(tokens, line, out) {
    const open = 1;
    const close = findMatching(tokens, open);
    if (close < 0) {
      this.error('Expected ")" after print arguments.', line.line);
      return;
    }
    if (close !== tokens.length - 1) {
      this.warn("Unexpected tokens after print(...).", line.line);
    }
    const inner = tokens.slice(open + 1, close);
    const groups = splitTopLevel(inner, ",").filter((group) => group.length > 0);
    const values = [];
    let separator = null;
    let endText = null;
    for (const group of groups) {
      if (group[0].kind === "ident" && group[1]?.kind === "op" && group[1].text === "=") {
        const keyword = group[0].text;
        const value2 = this.parseExpressionTokens(group.slice(2), line);
        if (keyword === "sep") {
          if (value2?.kind === "string") separator = value2.value;
          else this.warn("print(sep=...) only supports string literals.", line.line);
        } else if (keyword === "end") {
          if (value2?.kind === "string") endText = value2.value;
          else this.warn("print(end=...) only supports string literals.", line.line);
        } else {
          this.warn(`print keyword argument "${keyword}" is ignored.`, line.line);
        }
        continue;
      }
      const value = this.parseExpressionTokens(group, line);
      if (value) values.push(value);
    }
    let finalValues = values;
    if (separator !== null && separator !== " ") {
      const parts = [];
      values.forEach((value, index) => {
        if (index > 0) parts.push({ kind: "string", value: separator, line: line.line });
        parts.push(this.coerceOutput(value, line));
      });
      finalValues = [buildStringConcat(parts, line.line)];
    }
    if (endText !== null && endText !== "\n") {
      this.warn("print(end=...) is not supported; output always ends with a newline.", line.line);
    }
    out.push({ kind: "output", values: finalValues, line: line.line });
  }
  coerceOutput(expr, line) {
    if (expr.kind === "string") return expr;
    if (inferExprType(expr, this.symbols) === "string") return expr;
    return { kind: "call", name: "str", args: [expr], line: line.line };
  }
};
function parsePython(source) {
  try {
    const parser = new PythonParser(typeof source === "string" ? source : "");
    return parser.parse();
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown parser failure.";
    return {
      program: emptyProgram("python"),
      diagnostics: [{ line: 1, message: `Could not parse Python: ${message}`, severity: "error" }]
    };
  }
}

// lib/lang/index.ts
var KNOWN_LANGUAGES = ["pseudocode", "python", "c", "cpp"];
function isLanguage(value) {
  return typeof value === "string" && KNOWN_LANGUAGES.includes(value);
}
function unknownLanguageDiagnostic(language) {
  return {
    line: 1,
    message: `Unknown language "${String(language)}"; pseudocode was used instead.`,
    severity: "error"
  };
}
function parse(source, language) {
  const text = typeof source === "string" ? source : "";
  if (!isLanguage(language)) {
    const result = parsePseudocode(text);
    return { program: result.program, diagnostics: [unknownLanguageDiagnostic(language), ...result.diagnostics] };
  }
  try {
    switch (language) {
      case "pseudocode":
        return parsePseudocode(text);
      case "python":
        return parsePython(text);
      case "c":
        return parseC(text, "c");
      case "cpp":
        return parseC(text, "cpp");
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown parser failure.";
    return {
      program: emptyProgram(language),
      diagnostics: [{ line: 1, message: `Could not parse ${LANGUAGE_LABELS[language]} source: ${message}`, severity: "error" }]
    };
  }
}

// lib/runtime/interpreter.ts
var RuntimeFailure = class extends Error {
  line;
  context = null;
  constructor(message, line) {
    super(message);
    this.name = "RuntimeFailure";
    this.line = line;
  }
};
var ReturnSignal = class {
  constructor(value) {
    this.value = value;
  }
  value;
};
var BreakSignal = class {
  constructor(line) {
    this.line = line;
  }
  line;
};
var ContinueSignal = class {
  constructor(line) {
    this.line = line;
  }
  line;
};
var DEFAULT_MAX_STEPS = 1e4;
var MAX_CALL_DEPTH = 100;
function cloneValue(value) {
  return Array.isArray(value) ? value.map(cloneValue) : value;
}
function cloneRecord(vars) {
  const out = {};
  vars.forEach((value, name) => {
    out[name] = cloneValue(value);
  });
  return out;
}
function formatNumber(value) {
  if (Number.isNaN(value)) return "NaN";
  if (!Number.isFinite(value)) return value > 0 ? "Infinity" : "-Infinity";
  if (Object.is(value, -0)) return "0";
  if (Number.isInteger(value)) return String(value);
  const clean = Number.parseFloat(value.toPrecision(12));
  if (Object.is(clean, -0)) return "0";
  return String(clean);
}
function formatValue(value) {
  if (value === null) return "null";
  if (Array.isArray(value)) return `[${value.map(formatValue).join(", ")}]`;
  if (typeof value === "number") return formatNumber(value);
  if (typeof value === "boolean") return value ? "true" : "false";
  return value;
}
function truthy(value) {
  if (value === null) return false;
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === "number") return value !== 0;
  if (typeof value === "string") return value !== "";
  return value;
}
function describeType(value) {
  if (value === null) return "null";
  if (Array.isArray(value)) return "array";
  if (typeof value === "number") return "number";
  if (typeof value === "boolean") return "boolean";
  return "string";
}
function normalizeNumber(value) {
  return Object.is(value, -0) ? 0 : value;
}
function numericLike(value) {
  if (typeof value === "number") return value;
  if (typeof value === "boolean") return value ? 1 : 0;
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed === "") return null;
    const parsed = Number(trimmed);
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}
function deepEqualCell(left, right) {
  if (Array.isArray(left)) {
    if (!Array.isArray(right) || left.length !== right.length) return false;
    return left.every((item, index) => deepEqualCell(item, right[index]));
  }
  if (Array.isArray(right)) return false;
  return left === right;
}
function cellEqual(left, right) {
  if (left === null || right === null) return left === null && right === null;
  if (Array.isArray(left) || Array.isArray(right)) {
    return deepEqualCell(left, right);
  }
  if (typeof left === "string" && typeof right === "string") {
    return left === right;
  }
  if (typeof left === "boolean" && typeof right === "boolean") {
    return left === right;
  }
  if (typeof left === "number" && typeof right === "number") {
    return left === right;
  }
  if (typeof left === "boolean" && typeof right === "number") {
    return (left ? 1 : 0) === right;
  }
  if (typeof left === "number" && typeof right === "boolean") {
    return left === (right ? 1 : 0);
  }
  if (typeof left === "number" && typeof right === "string") {
    const parsed = numericLike(right);
    return parsed !== null && left === parsed;
  }
  if (typeof left === "string" && typeof right === "number") {
    const parsed = numericLike(left);
    return parsed !== null && parsed === right;
  }
  if (typeof left === "boolean" && typeof right === "string") {
    return (left ? "true" : "false") === right.trim().toLowerCase();
  }
  if (typeof left === "string" && typeof right === "boolean") {
    return left.trim().toLowerCase() === (right ? "true" : "false");
  }
  return false;
}
function compareCells(left, right) {
  if (typeof left === "string" && typeof right === "string") {
    return left < right ? -1 : left > right ? 1 : 0;
  }
  const leftNumber = numericLike(left);
  const rightNumber = numericLike(right);
  if (leftNumber !== null && rightNumber !== null) {
    return leftNumber < rightNumber ? -1 : leftNumber > rightNumber ? 1 : 0;
  }
  const leftText = formatValue(left);
  const rightText = formatValue(right);
  return leftText < rightText ? -1 : leftText > rightText ? 1 : 0;
}
var BINARY_PRECEDENCE = {
  "||": 1,
  "&&": 2,
  "==": 3,
  "!=": 3,
  "<": 4,
  "<=": 4,
  ">": 4,
  ">=": 4,
  "+": 5,
  "-": 5,
  "*": 6,
  "/": 6,
  "%": 6
};
function renderExpr(expr, parentPrecedence = 0) {
  switch (expr.kind) {
    case "number":
      return formatNumber(expr.value);
    case "string":
      return JSON.stringify(expr.value);
    case "bool":
      return expr.value ? "true" : "false";
    case "var":
      return expr.name;
    case "binary": {
      const precedence = BINARY_PRECEDENCE[expr.op];
      const left = renderExpr(expr.left, precedence);
      const right = renderExpr(expr.right, precedence + 1);
      const text = `${left} ${expr.op} ${right}`;
      return precedence < parentPrecedence ? `(${text})` : text;
    }
    case "unary": {
      const operand = renderExpr(expr.operand, 7);
      const text = `${expr.op}${operand}`;
      return parentPrecedence > 7 ? `(${text})` : text;
    }
    case "call":
      return `${expr.name}(${expr.args.map((arg) => renderExpr(arg)).join(", ")})`;
    case "index":
      return `${expr.name}[${renderExpr(expr.index)}]`;
    case "array":
      return `[${expr.elements.map((element) => renderExpr(element)).join(", ")}]`;
  }
}
function renderTarget(target) {
  if (target.kind === "variable") return target.name;
  return `${target.name}[${renderExpr(target.index)}]`;
}
function createScope(parent) {
  return { vars: /* @__PURE__ */ new Map(), parent };
}
function currentScope(state) {
  return state.frames.length > 0 ? state.frames[state.frames.length - 1].scope : state.globals;
}
function findScope(scope, name) {
  let cursor = scope;
  while (cursor) {
    if (cursor.vars.has(name)) return cursor;
    cursor = cursor.parent;
  }
  return null;
}
function getVariable(state, name, line) {
  const scope = findScope(currentScope(state), name);
  if (!scope) {
    throw new RuntimeFailure(`Variable "${name}" is not defined`, line);
  }
  return scope.vars.get(name);
}
function setVariable(state, name, value) {
  const found = findScope(currentScope(state), name);
  (found ?? currentScope(state)).vars.set(name, value);
}
function defineVariable(state, name, value) {
  currentScope(state).vars.set(name, value);
}
function snapshotVariables(state) {
  const out = cloneRecord(state.globals.vars);
  for (const frame of state.frames) {
    frame.scope.vars.forEach((value, name) => {
      out[name] = cloneValue(value);
    });
  }
  return out;
}
function callStackOf(state) {
  return state.frames.map((frame) => frame.name);
}
function sameVariables(left, right) {
  const leftKeys = Object.keys(left);
  const rightKeys = Object.keys(right);
  if (leftKeys.length !== rightKeys.length) return false;
  return leftKeys.every(
    (key) => Object.prototype.hasOwnProperty.call(right, key) && deepEqualCell(left[key], right[key])
  );
}
function sameStrings(left, right) {
  if (left.length !== right.length) return false;
  return left.every((value, index) => value === right[index]);
}
function pushStep(state, kind, line, description, depth, force, context) {
  const variables = context ? context.variables : snapshotVariables(state);
  const output = context ? context.output.slice() : state.output.slice();
  const callStack = context ? [...context.callStack] : callStackOf(state);
  const stepDepth = context ? context.depth : depth;
  if (!force && state.capture === "changes" && state.lastKept !== null && sameVariables(state.lastKept.variables, variables) && sameStrings(state.lastKept.output, output)) {
    return;
  }
  const step = {
    index: state.steps.length,
    line,
    kind,
    description,
    variables,
    output,
    callStack,
    depth: stepDepth
  };
  state.steps.push(step);
  state.lastKept = step;
}
function emit(state, kind, line, description, depth) {
  state.stepsExecuted += 1;
  state.lastLine = line;
  state.lastDepth = depth;
  pushStep(state, kind, line, description, depth, false);
}
function pushTerminalStep(state, kind, line, description, depth, context) {
  pushStep(state, kind, line, description, depth, true, context);
}
function toNumber(value, context, line) {
  if (typeof value === "number") return value;
  if (typeof value === "boolean") return value ? 1 : 0;
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed !== "") {
      const parsed = Number(trimmed);
      if (Number.isFinite(parsed)) return parsed;
    }
    throw new RuntimeFailure(
      `${context} expects a number, received the string ${JSON.stringify(value)}`,
      line
    );
  }
  throw new RuntimeFailure(
    `${context} expects a number, received ${describeType(value)}`,
    line
  );
}
function toIndex(value, line) {
  if (typeof value === "number") {
    if (!Number.isInteger(value)) {
      throw new RuntimeFailure(
        `Index must be an integer, received ${formatNumber(value)}`,
        line
      );
    }
    return value;
  }
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed !== "" && Number.isInteger(Number(trimmed))) {
      return Number(trimmed);
    }
  }
  throw new RuntimeFailure(
    `Index must be an integer, received ${formatValue(value)}`,
    line
  );
}
function arityError(name, expected, received, line) {
  const expectedText = Array.isArray(expected) ? expected.join(" or ") : String(expected);
  const plural = expectedText === "1" ? "argument" : "arguments";
  throw new RuntimeFailure(
    `${name} expects ${expectedText} ${plural}, received ${received}`,
    line
  );
}
function applyBinary(op, left, right, line) {
  switch (op) {
    case "+": {
      if (typeof left === "string" || typeof right === "string") {
        return `${formatValue(left)}${formatValue(right)}`;
      }
      const a = toNumber(left, 'Operator "+"', line);
      const b = toNumber(right, 'Operator "+"', line);
      return normalizeNumber(a + b);
    }
    case "-": {
      const a = toNumber(left, 'Operator "-"', line);
      const b = toNumber(right, 'Operator "-"', line);
      return normalizeNumber(a - b);
    }
    case "*": {
      const a = toNumber(left, 'Operator "*"', line);
      const b = toNumber(right, 'Operator "*"', line);
      return normalizeNumber(a * b);
    }
    case "/": {
      const a = toNumber(left, 'Operator "/"', line);
      const b = toNumber(right, 'Operator "/"', line);
      if (b === 0) throw new RuntimeFailure("Division by zero", line);
      return normalizeNumber(a / b);
    }
    case "%": {
      const a = toNumber(left, 'Operator "%"', line);
      const b = toNumber(right, 'Operator "%"', line);
      if (b === 0) throw new RuntimeFailure("Modulo by zero", line);
      return normalizeNumber((a % b + b) % b);
    }
    case "==":
      return cellEqual(left, right);
    case "!=":
      return !cellEqual(left, right);
    case "<":
      return compareCells(left, right) < 0;
    case "<=":
      return compareCells(left, right) <= 0;
    case ">":
      return compareCells(left, right) > 0;
    case ">=":
      return compareCells(left, right) >= 0;
    case "&&":
      return truthy(left) && truthy(right);
    case "||":
      return truthy(left) || truthy(right);
  }
}
function applyCompound(op, current, incoming, line) {
  switch (op) {
    case "=":
      return incoming;
    case "+=":
      return applyBinary("+", current, incoming, line);
    case "-=":
      return applyBinary("-", current, incoming, line);
    case "*=":
      return applyBinary("*", current, incoming, line);
    case "/=":
      return applyBinary("/", current, incoming, line);
    case "%=":
      return applyBinary("%", current, incoming, line);
  }
}
var BUILTIN_NAMES = /* @__PURE__ */ new Set([
  "len",
  "str",
  "int",
  "float",
  "abs",
  "sqrt",
  "pow",
  "min",
  "max",
  "round",
  "floor",
  "ceil"
]);
function callBuiltin(name, args, line) {
  if (!BUILTIN_NAMES.has(name)) return { handled: false, value: null };
  switch (name) {
    case "len": {
      if (args.length !== 1) arityError("len", 1, args.length, line);
      const value = args[0];
      if (Array.isArray(value)) return { handled: true, value: value.length };
      if (typeof value === "string") return { handled: true, value: value.length };
      throw new RuntimeFailure(
        `len expects an array or a string, received ${describeType(value)}`,
        line
      );
    }
    case "str":
      if (args.length !== 1) arityError("str", 1, args.length, line);
      return { handled: true, value: formatValue(args[0]) };
    case "int": {
      if (args.length !== 1) arityError("int", 1, args.length, line);
      const numeric = numericLike(args[0]);
      if (numeric === null) {
        throw new RuntimeFailure(
          `int could not convert ${JSON.stringify(formatValue(args[0]))} to a number`,
          line
        );
      }
      return { handled: true, value: normalizeNumber(Math.trunc(numeric)) };
    }
    case "float": {
      if (args.length !== 1) arityError("float", 1, args.length, line);
      const numeric = numericLike(args[0]);
      if (numeric === null) {
        throw new RuntimeFailure(
          `float could not convert ${JSON.stringify(formatValue(args[0]))} to a number`,
          line
        );
      }
      return { handled: true, value: normalizeNumber(numeric) };
    }
    case "abs": {
      if (args.length !== 1) arityError("abs", 1, args.length, line);
      return {
        handled: true,
        value: normalizeNumber(Math.abs(toNumber(args[0], "abs", line)))
      };
    }
    case "sqrt": {
      if (args.length !== 1) arityError("sqrt", 1, args.length, line);
      const numeric = toNumber(args[0], "sqrt", line);
      if (numeric < 0) {
        throw new RuntimeFailure(
          `sqrt received a negative number (${formatNumber(numeric)})`,
          line
        );
      }
      return { handled: true, value: normalizeNumber(Math.sqrt(numeric)) };
    }
    case "pow": {
      if (args.length !== 2) arityError("pow", 2, args.length, line);
      const base = toNumber(args[0], "pow", line);
      const exponent = toNumber(args[1], "pow", line);
      return {
        handled: true,
        value: normalizeNumber(Math.pow(base, exponent))
      };
    }
    case "min":
    case "max": {
      const values = args.length === 1 && Array.isArray(args[0]) ? args[0] : args;
      if (values.length === 0) {
        arityError(name, 1, 0, line);
      }
      const numbers = values.map((value) => toNumber(value, name, line));
      const result = name === "min" ? Math.min(...numbers) : Math.max(...numbers);
      return { handled: true, value: normalizeNumber(result) };
    }
    case "round": {
      if (args.length !== 1 && args.length !== 2) {
        arityError("round", [1, 2], args.length, line);
      }
      const numeric = toNumber(args[0], "round", line);
      const decimals = args.length === 2 ? toNumber(args[1], "round", line) : 0;
      if (!Number.isInteger(decimals) || decimals < 0) {
        throw new RuntimeFailure(
          `round expects a non-negative integer number of decimals, received ${formatNumber(decimals)}`,
          line
        );
      }
      const factor = Math.pow(10, decimals);
      return {
        handled: true,
        value: normalizeNumber(Math.round(numeric * factor) / factor)
      };
    }
    case "floor": {
      if (args.length !== 1) arityError("floor", 1, args.length, line);
      return {
        handled: true,
        value: normalizeNumber(Math.floor(toNumber(args[0], "floor", line)))
      };
    }
    case "ceil": {
      if (args.length !== 1) arityError("ceil", 1, args.length, line);
      return {
        handled: true,
        value: normalizeNumber(Math.ceil(toNumber(args[0], "ceil", line)))
      };
    }
    default:
      return { handled: false, value: null };
  }
}
function readIndex(state, name, indexExpr, line) {
  const container = getVariable(state, name, line);
  const index = toIndex(evalExpr(state, indexExpr), line);
  if (Array.isArray(container)) {
    if (index < 0 || index >= container.length) {
      throw new RuntimeFailure(
        `Index ${index} is out of range for array "${name}" (length ${container.length})`,
        line
      );
    }
    return container[index];
  }
  if (typeof container === "string") {
    if (index < 0 || index >= container.length) {
      throw new RuntimeFailure(
        `Index ${index} is out of range for string "${name}" (length ${container.length})`,
        line
      );
    }
    return container[index];
  }
  throw new RuntimeFailure(
    `Cannot index ${describeType(container)} "${name}"`,
    line
  );
}
function callFunction(state, name, args, line) {
  const builtin = callBuiltin(name, args, line);
  if (builtin.handled) return builtin.value;
  const definition = state.functionMap.get(name);
  if (!definition) {
    throw new RuntimeFailure(`Unknown function "${name}"`, line);
  }
  if (state.frames.length >= MAX_CALL_DEPTH) {
    throw new RuntimeFailure(
      `Maximum call depth of ${MAX_CALL_DEPTH} exceeded while calling "${name}"`,
      line
    );
  }
  if (definition.params.length !== args.length) {
    throw new RuntimeFailure(
      `Function "${name}" expects ${definition.params.length} argument${definition.params.length === 1 ? "" : "s"}, received ${args.length}`,
      line
    );
  }
  const scope = createScope(state.globals);
  definition.params.forEach((param, index) => {
    scope.vars.set(param.name, args[index]);
  });
  state.frames.push({ name, scope });
  try {
    execBlock(state, definition.body, state.frames.length);
    return null;
  } catch (error) {
    if (error instanceof RuntimeFailure && error.context === null) {
      error.context = {
        variables: snapshotVariables(state),
        output: state.output.slice(),
        callStack: callStackOf(state),
        depth: state.frames.length
      };
    }
    if (error instanceof ReturnSignal) return error.value;
    if (error instanceof BreakSignal) {
      throw new RuntimeFailure("BREAK is only allowed inside a loop", error.line);
    }
    if (error instanceof ContinueSignal) {
      throw new RuntimeFailure(
        "CONTINUE is only allowed inside a loop",
        error.line
      );
    }
    throw error;
  } finally {
    state.frames.pop();
  }
}
function evalExpr(state, expr) {
  switch (expr.kind) {
    case "number":
      return expr.value;
    case "string":
      return expr.value;
    case "bool":
      return expr.value;
    case "var":
      return getVariable(state, expr.name, expr.line);
    case "array":
      return expr.elements.map((element) => evalExpr(state, element));
    case "index":
      return readIndex(state, expr.name, expr.index, expr.line);
    case "unary": {
      const operand = evalExpr(state, expr.operand);
      if (expr.op === "!") return !truthy(operand);
      return normalizeNumber(toNumber(operand, 'Unary "-"', expr.line) * -1);
    }
    case "binary": {
      if (expr.op === "&&") {
        if (!truthy(evalExpr(state, expr.left))) return false;
        return truthy(evalExpr(state, expr.right));
      }
      if (expr.op === "||") {
        if (truthy(evalExpr(state, expr.left))) return true;
        return truthy(evalExpr(state, expr.right));
      }
      const left = evalExpr(state, expr.left);
      const right = evalExpr(state, expr.right);
      return applyBinary(expr.op, left, right, expr.line);
    }
    case "call": {
      const args = expr.args.map((arg) => evalExpr(state, arg));
      return callFunction(state, expr.name, args, expr.line);
    }
  }
}
function declareDescription(name, init, value) {
  const target = init ? `DECLARE ${name} = ${renderExpr(init)}` : `DECLARE ${name}`;
  return `${target}  \u2192  ${formatValue(value)}`;
}
function assignDescription(target, op, value, result) {
  const text = `${renderTarget(target)} ${op} ${renderExpr(value)}`;
  return `${text}  \u2192  ${formatValue(result)}`;
}
function inputDescription(name, prompt, value) {
  const promptText = prompt ? ` (${prompt})` : "";
  return `INPUT ${name}${promptText}  \u2192  ${formatValue(value)}`;
}
function outputDescription(values, line) {
  const text = values.length > 0 ? `PRINT ${values.map((value) => renderExpr(value)).join(", ")}` : "PRINT";
  return `${text}  \u2192  ${line}`;
}
function returnDescription(value, result) {
  const text = value ? `RETURN ${renderExpr(value)}` : "RETURN";
  return `${text}  \u2192  ${formatValue(result)}`;
}
function exprDescription(expr, result) {
  if (expr.kind === "call") {
    return `CALL ${renderExpr(expr)}  \u2192  ${formatValue(result)}`;
  }
  return `${renderExpr(expr)}  \u2192  ${formatValue(result)}`;
}
function inlineStatement(statement) {
  switch (statement.kind) {
    case "assign":
      return `${renderTarget(statement.target)} ${statement.op} ${renderExpr(statement.value)}`;
    case "declare":
      return statement.init ? `${statement.name} = ${renderExpr(statement.init)}` : `DECLARE ${statement.name}`;
    case "expr":
      return renderExpr(statement.expr);
    case "return":
      return statement.value ? `RETURN ${renderExpr(statement.value)}` : "RETURN";
    default:
      return "step";
  }
}
function forRangeDescription(variable, start, end, step, inclusive, iteration) {
  const bound = inclusive ? "TO" : "TO <";
  const stepText = step === 1 ? "" : ` STEP ${formatNumber(step)}`;
  return `FOR ${variable} = ${formatNumber(start)} ${bound} ${formatNumber(end)}${stepText} (iteration ${iteration})`;
}
function forCDescription(statement, iteration) {
  const parts = [];
  if (statement.init) parts.push(inlineStatement(statement.init));
  if (statement.condition) parts.push(renderExpr(statement.condition));
  if (statement.update) parts.push(inlineStatement(statement.update));
  if (parts.length === 0) parts.push("");
  return `FOR (${parts.join("; ")}) (iteration ${iteration})`;
}
function checkBudget(state, line) {
  if (state.stepsExecuted >= state.maxSteps) {
    throw new RuntimeFailure(
      `Execution stopped after ${state.maxSteps} steps \u2014 possible infinite loop.`,
      line
    );
  }
}
function defaultValueForType(varType) {
  switch (varType) {
    case "number":
      return 0;
    case "string":
      return "";
    case "bool":
      return false;
    case "array":
      return [];
    case "any":
    default:
      return 0;
  }
}
function runIfStatement(state, statement, depth) {
  const parts = [];
  let chosen = null;
  for (let index = 0; index < statement.branches.length; index += 1) {
    const branch = statement.branches[index];
    const result = truthy(evalExpr(state, branch.condition));
    parts.push(
      `${index === 0 ? "IF" : "ELSE IF"} ${renderExpr(branch.condition)} \u2192 ${result}`
    );
    if (result) {
      chosen = branch.body;
      break;
    }
  }
  if (chosen === null && statement.elseBody !== null) {
    parts.push("ELSE");
    chosen = statement.elseBody;
  }
  const description = parts.length > 0 ? parts.join(", ") : "IF \u2192 false";
  emit(state, "condition", statement.line, description, depth);
  if (chosen !== null) {
    execBlock(state, chosen, depth + 1);
  }
}
function runWhileStatement(state, statement, depth) {
  for (; ; ) {
    checkBudget(state, statement.line);
    const passes = truthy(evalExpr(state, statement.condition));
    emit(
      state,
      "loop",
      statement.line,
      `WHILE ${renderExpr(statement.condition)} \u2192 ${passes}`,
      depth
    );
    if (!passes) return;
    try {
      execBlock(state, statement.body, depth + 1);
    } catch (error) {
      if (error instanceof BreakSignal) return;
      if (error instanceof ContinueSignal) continue;
      throw error;
    }
  }
}
function runForRangeStatement(state, statement, depth) {
  const start = toNumber(evalExpr(state, statement.start), "FOR start", statement.line);
  const end = toNumber(evalExpr(state, statement.end), "FOR end", statement.line);
  const step = statement.step ? toNumber(evalExpr(state, statement.step), "FOR step", statement.line) : 1;
  if (step === 0) {
    throw new RuntimeFailure("FOR loop step cannot be 0", statement.line);
  }
  const inRange = (value2) => {
    if (step > 0) {
      return statement.inclusive ? value2 <= end : value2 < end;
    }
    return statement.inclusive ? value2 >= end : value2 > end;
  };
  let value = start;
  let iteration = 0;
  for (; ; ) {
    defineVariable(state, statement.variable, normalizeNumber(value));
    if (!inRange(value)) return;
    checkBudget(state, statement.line);
    iteration += 1;
    emit(
      state,
      "loop",
      statement.line,
      forRangeDescription(
        statement.variable,
        start,
        end,
        step,
        statement.inclusive,
        iteration
      ),
      depth
    );
    try {
      execBlock(state, statement.body, depth + 1);
    } catch (error) {
      if (error instanceof BreakSignal) return;
      if (!(error instanceof ContinueSignal)) throw error;
    }
    value = normalizeNumber(value + step);
  }
}
function runForCStatement(state, statement, depth) {
  if (statement.init) execStatement(state, statement.init, depth);
  let iteration = 0;
  for (; ; ) {
    checkBudget(state, statement.line);
    const passes = statement.condition ? truthy(evalExpr(state, statement.condition)) : true;
    iteration += 1;
    emit(
      state,
      "loop",
      statement.line,
      forCDescription(statement, iteration),
      depth
    );
    if (!passes) return;
    let broke = false;
    try {
      execBlock(state, statement.body, depth + 1);
    } catch (error) {
      if (error instanceof BreakSignal) {
        broke = true;
      } else if (!(error instanceof ContinueSignal)) {
        throw error;
      }
    }
    if (broke) return;
    if (statement.update) execStatement(state, statement.update, depth);
  }
}
function runAssignStatement(state, statement, depth) {
  const target = statement.target;
  if (target.kind === "variable") {
    let result2;
    if (statement.op === "=") {
      result2 = evalExpr(state, statement.value);
    } else {
      const current = getVariable(state, target.name, statement.line);
      const incoming = evalExpr(state, statement.value);
      result2 = applyCompound(statement.op, current, incoming, statement.line);
    }
    setVariable(state, target.name, result2);
    emit(
      state,
      "assign",
      statement.line,
      assignDescription(target, statement.op, statement.value, result2),
      depth
    );
    return;
  }
  const container = getVariable(state, target.name, statement.line);
  const index = toIndex(evalExpr(state, target.index), statement.line);
  if (typeof container === "string") {
    throw new RuntimeFailure(
      `Cannot assign to an index of string "${target.name}" \u2014 strings are immutable`,
      statement.line
    );
  }
  if (!Array.isArray(container)) {
    throw new RuntimeFailure(
      `Cannot assign to an index of ${describeType(container)} "${target.name}"`,
      statement.line
    );
  }
  if (index < 0 || index >= container.length) {
    throw new RuntimeFailure(
      `Index ${index} is out of range for array "${target.name}" (length ${container.length})`,
      statement.line
    );
  }
  let result;
  if (statement.op === "=") {
    result = evalExpr(state, statement.value);
  } else {
    const incoming = evalExpr(state, statement.value);
    result = applyCompound(
      statement.op,
      container[index],
      incoming,
      statement.line
    );
  }
  container[index] = result;
  emit(
    state,
    "assign",
    statement.line,
    assignDescription(target, statement.op, statement.value, result),
    depth
  );
}
function execStatement(state, statement, depth) {
  checkBudget(state, statement.line);
  state.lastLine = statement.line;
  switch (statement.kind) {
    case "declare": {
      const value = statement.init ? evalExpr(state, statement.init) : defaultValueForType(statement.varType);
      defineVariable(state, statement.name, value);
      emit(
        state,
        "declare",
        statement.line,
        declareDescription(statement.name, statement.init, value),
        depth
      );
      return;
    }
    case "assign":
      runAssignStatement(state, statement, depth);
      return;
    case "input": {
      if (state.inputIndex >= state.inputs.length) {
        throw new RuntimeFailure(
          `Program asked for more inputs than were supplied (INPUT ${statement.name} needs input #${state.inputIndex + 1})`,
          statement.line
        );
      }
      const raw = state.inputs[state.inputIndex];
      state.inputIndex += 1;
      let value;
      if (statement.inputType === "number") {
        const trimmed = raw.trim();
        const parsed = trimmed === "" ? Number.NaN : Number(trimmed);
        if (!Number.isFinite(parsed)) {
          throw new RuntimeFailure(
            `Expected a number for INPUT ${statement.name} but received ${JSON.stringify(raw)}`,
            statement.line
          );
        }
        value = parsed;
      } else {
        value = raw;
      }
      setVariable(state, statement.name, value);
      emit(
        state,
        "input",
        statement.line,
        inputDescription(statement.name, statement.prompt, value),
        depth
      );
      return;
    }
    case "output": {
      const rendered = statement.values.map((value) => formatValue(evalExpr(state, value))).join(" ");
      state.output.push(rendered);
      emit(
        state,
        "output",
        statement.line,
        outputDescription(statement.values, rendered),
        depth
      );
      return;
    }
    case "if":
      runIfStatement(state, statement, depth);
      return;
    case "while":
      runWhileStatement(state, statement, depth);
      return;
    case "forRange":
      runForRangeStatement(state, statement, depth);
      return;
    case "forC":
      runForCStatement(state, statement, depth);
      return;
    case "return": {
      const value = statement.value ? evalExpr(state, statement.value) : null;
      emit(
        state,
        "return",
        statement.line,
        returnDescription(statement.value, value),
        depth
      );
      throw new ReturnSignal(value);
    }
    case "break":
      emit(state, "statement", statement.line, "BREAK", depth);
      throw new BreakSignal(statement.line);
    case "continue":
      emit(state, "statement", statement.line, "CONTINUE", depth);
      throw new ContinueSignal(statement.line);
    case "expr": {
      const value = evalExpr(state, statement.expr);
      emit(
        state,
        statement.expr.kind === "call" ? "call" : "statement",
        statement.line,
        exprDescription(statement.expr, value),
        depth
      );
      return;
    }
  }
}
function execBlock(state, statements, depth) {
  for (const statement of statements) {
    execStatement(state, statement, depth);
  }
}
function runProgram(program, options = {}) {
  const functionMap = /* @__PURE__ */ new Map();
  for (const definition of program.functions) {
    functionMap.set(definition.name, definition);
  }
  const state = {
    globals: createScope(null),
    frames: [],
    functionMap,
    steps: [],
    output: [],
    inputs: options.inputs ? [...options.inputs] : [],
    inputIndex: 0,
    maxSteps: typeof options.maxSteps === "number" && Number.isFinite(options.maxSteps) ? Math.max(0, Math.floor(options.maxSteps)) : DEFAULT_MAX_STEPS,
    stepsExecuted: 0,
    capture: options.capture === "changes" ? "changes" : "all",
    lastLine: 1,
    lastDepth: 0,
    lastKept: null
  };
  let error = null;
  let errorLine = null;
  let errorContext = null;
  try {
    execBlock(state, program.body, 0);
  } catch (thrown) {
    if (thrown instanceof RuntimeFailure) {
      error = thrown.message;
      errorLine = thrown.line;
      errorContext = thrown.context;
    } else if (thrown instanceof ReturnSignal) {
    } else if (thrown instanceof BreakSignal) {
      error = "BREAK is only allowed inside a loop";
      errorLine = thrown.line;
    } else if (thrown instanceof ContinueSignal) {
      error = "CONTINUE is only allowed inside a loop";
      errorLine = thrown.line;
    } else if (thrown instanceof Error) {
      error = thrown.message;
      errorLine = state.lastLine;
    } else {
      error = String(thrown);
      errorLine = state.lastLine;
    }
  }
  if (error !== null) {
    pushTerminalStep(
      state,
      "error",
      errorLine ?? state.lastLine,
      error,
      state.lastDepth,
      errorContext ?? void 0
    );
  } else {
    pushTerminalStep(state, "done", state.lastLine, "Program finished", 0);
  }
  return {
    ok: error === null,
    output: state.output.slice(),
    variables: cloneRecord(state.globals.vars),
    steps: state.steps,
    error,
    errorLine,
    stepsExecuted: state.stepsExecuted
  };
}

// lib/runtime/grade.ts
function formatNumber2(value) {
  if (Number.isNaN(value)) return "NaN";
  if (!Number.isFinite(value)) return value > 0 ? "Infinity" : "-Infinity";
  if (Object.is(value, -0)) return "0";
  if (Number.isInteger(value)) return String(value);
  return String(value);
}
function stringifyValue(value) {
  if (Array.isArray(value)) {
    return `[${value.map((item) => stringifyValue(item)).join(", ")}]`;
  }
  if (value === null) return "null";
  if (typeof value === "number") return formatNumber2(value);
  if (typeof value === "boolean") return value ? "true" : "false";
  return value;
}
function quote(text) {
  return JSON.stringify(text);
}
function normalizeOutput(lines) {
  const normalized = lines.map((line) => line.replace(/\s+$/, ""));
  while (normalized.length > 0 && normalized[normalized.length - 1] === "") {
    normalized.pop();
  }
  return normalized;
}
function outputMismatch(expected, actual) {
  const shared = Math.min(expected.length, actual.length);
  for (let index = 0; index < shared; index += 1) {
    if (expected[index] !== actual[index]) {
      return `Line ${index + 1}: expected ${quote(expected[index])} but got ${quote(actual[index])}`;
    }
  }
  if (actual.length > expected.length) {
    return `Unexpected extra output on line ${expected.length + 1}: ${quote(actual[expected.length])}`;
  }
  if (expected.length > actual.length) {
    return `Missing expected output on line ${actual.length + 1}: ${quote(expected[actual.length])}`;
  }
  return null;
}
function variableMismatch(expectedVariables, actualVariables) {
  for (const [name, expected] of Object.entries(expectedVariables)) {
    if (!Object.prototype.hasOwnProperty.call(actualVariables, name)) {
      return `Variable ${quote(name)} is missing (expected ${quote(stringifyValue(expected))})`;
    }
    const actual = actualVariables[name];
    if (stringifyValue(actual) !== stringifyValue(expected)) {
      return `Variable ${quote(name)}: expected ${quote(stringifyValue(expected))} but got ${quote(stringifyValue(actual))}`;
    }
  }
  return null;
}
function gradeProgram(program, tests) {
  if (tests.length === 0) {
    return {
      passed: false,
      score: 0,
      outcomes: [
        {
          testId: "none",
          name: "No tests configured",
          passed: false,
          expected: [],
          actual: [],
          message: "No tests configured"
        }
      ]
    };
  }
  const outcomes = [];
  for (const test of tests) {
    const expected = normalizeOutput(test.expectedOutput);
    let actual = [];
    let message = null;
    try {
      const result = runProgram(program, { inputs: test.inputs });
      actual = normalizeOutput(result.output);
      if (!result.ok) {
        const location = result.errorLine !== null ? ` on line ${result.errorLine}` : "";
        message = `Runtime error${location}: ${result.error ?? "unknown error"}`;
      } else {
        message = outputMismatch(expected, actual);
      }
      if (message === null && test.expectedVariables) {
        message = variableMismatch(test.expectedVariables, result.variables);
      }
    } catch (error) {
      message = `Runtime error: ${error instanceof Error ? error.message : String(error)}`;
    }
    const passed = message === null;
    outcomes.push({
      testId: test.id,
      name: test.name,
      passed,
      expected,
      actual,
      message: passed ? "Passed" : message
    });
  }
  const passedCount = outcomes.filter((outcome) => outcome.passed).length;
  const total = outcomes.length;
  return {
    passed: passedCount === total,
    score: Math.round(100 * passedCount / total),
    outcomes
  };
}
export {
  gradeProgram,
  parse
};
