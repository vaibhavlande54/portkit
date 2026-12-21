import { relink } from './links.mjs'
import { resolvePath, resolveImport, sensitive } from './plan.mjs'
const failure = (text) => {
  throw Error(text)
}
function phpRust(ast, item, index) {
  // Deliberately stop at dynamic PHP. Never copy a fragment as if it were Rust.
  let body = [],
    top = [],
    locals = new Set()
  const str = (s) => JSON.stringify(s).replace(/\\u([0-9a-f]{4})/gi, '\\u{$1}')
  const ident = (x) =>
    typeof x === 'string' && /^[a-zA-Z_]\w*$/.test(x) ? 'pk_' + x : failure('Dynamic name')
  function expr(node) {
    if (!node) failure('Missing expression')
    switch (node.kind) {
      case 'variable':
        return ident(node.name)
      case 'number':
        if (/^(0|[1-9]\d*)$/.test(node.value) && Number.isSafeInteger(+node.value)) return node.value + 'i64'
        break
      case 'string':
        return str(node.value)
      case 'unary':
        if (node.type === '-') return '-' + expr(node.what)
        break
      case 'bin':
        if (['+', '-', '*', '%'].includes(node.type))
          return '(' + expr(node.left) + ' ' + node.type + ' ' + expr(node.right) + ')'
        break
      case 'call':
        if (node.what.kind === 'name')
          return ident(node.what.name) + '(' + node.arguments.map(expr).join(', ') + ')'
        break
    }
    failure('Unsupported PHP expression: ' + node.kind)
  }
  function line(n, state) {
    if (n.kind === 'return') {
      const x = expr(n.expr)
      return 'return ' + (n.expr.kind === 'bin' ? x.slice(1, -1) : x) + ';'
    }
    if (n.kind === 'echo') return n.expressions.map((x) => 'print!("{}", ' + expr(x) + ');').join(' ')
    const a = n.expression
    if (
      n.kind === 'expressionstatement' &&
      a?.kind === 'assign' &&
      a.operator === '=' &&
      a.left.kind === 'variable'
    ) {
      const id = ident(a.left.name)
      if (state.has(id)) failure('Mutable PHP variable requires review')
      state.add(id)
      return 'let ' + id + ' = ' + expr(a.right) + ';'
    }
    failure('Unsupported PHP statement: ' + n.kind)
  }
  for (const n of ast.children) {
    if (n.kind === 'function') {
      if (n.byref || n.nullable || n.type?.name !== 'int' || n.attrGroups?.length)
        failure('Expected an integer function without attributes')
      const args = n.arguments.map((p) => {
        if (p.type?.name !== 'int' || p.value || p.byref || p.variadic || p.nullable)
          failure('Only required integer parameters are supported')
        return ident(p.name.name) + ': i64'
      })
      let state = new Set(n.arguments.map((p) => ident(p.name.name)))
      if (n.body.children.at(-1)?.kind !== 'return') failure('Missing integer return')
      top.push(
        'pub fn ' +
          ident(n.name.name) +
          '(' +
          args.join(', ') +
          ') -> i64 {\n    ' +
          n.body.children.map((x) => line(x, state)).join('\n    ') +
          '\n}',
      )
    } else if (n.kind === 'expressionstatement' && n.expression.kind === 'include') {
      const { target, require: mandatory } = n.expression
      if (
        target.kind !== 'string' ||
        !mandatory ||
        !/^[\w./-]+\.php$/.test(target.value) ||
        target.value.startsWith('/')
      )
        failure('Dynamic PHP include')
      const dep = index.get(resolvePath(item.path, target.value))
      if (dep?.dst !== 'rs' || dep.mode === 'skip') failure('Missing Rust dependency for ' + target.value)
      top.push('include!(' + str(target.value.replace(/\.php$/, '.rs')) + ');')
    } else body.push(line(n, locals))
  }
  if (body.length) top.push('fn main() {\n    ' + body.join('\n    ') + '\n}')
  if (!top.length) failure('Empty PHP unit')
  return top.join('\n\n') + '\n'
}
async function javascript(item, src, index) {
  const { default: ts } = await import('../vendor/ts.mjs')
  const js = item.lang === 'js'
  const file = ts.createSourceFile(item.path, src, ts.ScriptTarget.Latest, true)
  const message = (d) => ts.flattenDiagnosticMessageText(d.messageText, ' ')
  if (file.parseDiagnostics.length) failure(message(file.parseDiagnostics[0]))
  const edits = []
  const typeNames = /^(?:number|string|boolean|unknown|bigint|object|void|null)(?:\[\])?$/
  const literal = (init) =>
    !init
      ? null
      : ts.isNumericLiteral(init)
        ? 'number'
        : ts.isStringLiteral(init)
          ? 'string'
          : [ts.SyntaxKind.TrueKeyword, ts.SyntaxKind.FalseKeyword].includes(init.kind)
            ? 'boolean'
            : null
  function visit(n) {
    if (
      ts.isStringLiteral(n) &&
      n.text.startsWith('.') &&
      (n.parent.moduleSpecifier === n ||
        (ts.isCallExpression(n.parent) && ['require', 'import'].includes(n.parent.expression.getText(file))))
    ) {
      const dep = index.get(resolveImport(item, n.text, index))
      if (dep && dep.out !== dep.path && ['js', 'ts'].includes(dep.dst)) {
        const base = resolvePath(item.path, n.text)
        const spec =
          dep.path === base
            ? n.text.replace(/\.[^./]+$/, '.' + dep.out.split('.').pop())
            : dep.out.startsWith(base)
              ? n.text + dep.out.slice(base.length)
              : n.text
        edits.push([n.getStart(file), n.end, JSON.stringify(spec)])
      }
    }
    if (js && ts.isFunctionLike(n) && n.body) {
      const bare =
        ts.isArrowFunction(n) && n.parameters.length === 1 && !n.getText(file).split('=>')[0].includes('(')
      for (const param of n.parameters) {
        if (!ts.isIdentifier(param.name) || param.dotDotDotToken) continue
        const t = ts.getJSDocType(param)?.getText(file) || literal(param.initializer)
        if (typeNames.test(t || '')) {
          const name = param.name.getText(file) + ': ' + t
          edits.push([param.name.getStart(file), param.name.end, bare ? '(' + name + ')' : name])
        }
      }
      const ret = ts.getJSDocReturnType(n)?.getText(file)
      if (ret && !bare && typeNames.test(ret)) {
        const close = n.getChildren(file).find((c) => c.kind === ts.SyntaxKind.CloseParenToken)
        if (close) edits.push([close.end, close.end, ': ' + ret])
      }
    }
    ts.forEachChild(n, visit)
  }
  visit(file)
  let code = src
  for (const [a, b, replacement] of edits.sort((l, r) => r[0] - l[0]))
    code = code.slice(0, a) + replacement + code.slice(b)
  if (!js) {
    const opts = {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.ESNext,
      jsx: ts.JsxEmit.Preserve,
      verbatimModuleSyntax: false,
    }
    if (/\.cts$/i.test(item.path)) {
      opts.module = ts.ModuleKind.CommonJS
      opts.verbatimModuleSyntax = false
    }
    const output = ts.transpileModule(code, {
      fileName: item.path,
      compilerOptions: opts,
      reportDiagnostics: true,
    })
    const err = output.diagnostics.find((d) => d.category === ts.DiagnosticCategory.Error)
    if (err) failure(message(err))
    code = output.outputText
  }
  return code
}
export async function validate(item, code) {
  if (!code.trim() || code.includes('\0') || /^\s*```/.test(code)) failure('Empty, binary or fenced result')
  if (sensitive(code)) failure('Possible secret in output')
  if (['ts', 'js'].includes(item.dst)) {
    const { default: ts } = await import('../vendor/ts.mjs')
    const ast = ts.createSourceFile(item.out, code, ts.ScriptTarget.Latest, true)
    if (ast.parseDiagnostics.length)
      failure('Output syntax: ' + ts.flattenDiagnosticMessageText(ast.parseDiagnostics[0].messageText, ' '))
    if (item.dst === 'js') {
      const { diagnostics } = ts.transpileModule(code, {
        fileName: item.out,
        reportDiagnostics: true,
        compilerOptions: {
          allowJs: true,
          checkJs: true,
          target: ts.ScriptTarget.ES2022,
          jsx: ts.JsxEmit.Preserve,
        },
      })
      const error = diagnostics.find((d) => d.category === ts.DiagnosticCategory.Error)
      if (error) failure(ts.flattenDiagnosticMessageText(error.messageText, ' '))
    }
    return 'Parsed'
  }
  if (item.dst === 'json') {
    JSON.parse(code)
    return 'Parsed'
  }
  if (item.dst === 'php') {
    const { default: php } = await import('../vendor/php.mjs')
    php.parseCode(code)
    return 'Parsed'
  }
  return 'Needs build'
}
export async function convert(item, src, index) {
  if (sensitive(src)) failure('Possible credential detected')
  if (item.link) return relink(item, src, index)
  let code
  if (item.lang === 'php' && item.dst === 'rs') {
    const { default: php } = await import('../vendor/php.mjs')
    code = phpRust(php.parseCode(src), item, index)
  } else if (['js', 'ts'].includes(item.lang) && ['js', 'ts'].includes(item.dst))
    code = await javascript(item, src, index)
  else failure('Requires the AI command-line runner')
  const check = await validate(item, code)
  return { code, check }
}
