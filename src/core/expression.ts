import { parse, type EvalFunction, type MathNode } from 'mathjs'

const FORBIDDEN_NODE_TYPES = new Set([
  'AssignmentNode',
  'FunctionAssignmentNode',
  'BlockNode',
  'ObjectNode',
  'ArrayNode',
  'IndexNode',
  'AccessorNode',
])

const FORBIDDEN_FUNCTIONS = new Set(['import', 'createUnit', 'config'])

const compileCache = new Map<string, EvalFunction>()

export type RealHelper = (value: number) => number

export interface CompiledRealFunction {
  evaluate(t: number, helpers?: Record<string, RealHelper>): number
}

function validateNode(node: MathNode): void {
  node.traverse((child) => {
    if (FORBIDDEN_NODE_TYPES.has(child.type)) {
      throw new Error('表达式只支持单个实值表达式，不支持赋值、数组、对象或属性访问')
    }

    if (child.type === 'FunctionNode') {
      const fn = (child as MathNode & { fn?: MathNode }).fn
      if (fn?.type === 'SymbolNode') {
        const name = (fn as MathNode & { name?: string }).name ?? ''
        if (FORBIDDEN_FUNCTIONS.has(name)) {
          throw new Error(`不允许在表达式中调用 ${name}()`)
        }
      }
    }
  })
}

/**
 * 编译一个关于 t 的实值函数。
 * mathjs 提供隐式乘法，因此 2t、sin(2pi t) 都可以直接写。
 */
/** 把表达式转成 LaTeX，用于输入框下方的实时预览；解析失败时返回 null */
export function expressionToTex(source: string): string | null {
  const expression = source.trim()
  if (!expression) return null
  try {
    return parse(expression)
      .toTex()
      .replace(/\\mathrm\{delta\}/g, '{\\delta}')
      .replace(/\\mathrm\{impulse\}/g, '{\\delta}')
      .replace(/\\mathrm\{dirac\}/g, '{\\delta}')
      .replace(/\\mathrm\{heaviside\}/g, '{u}')
      .replace(/\\mathrm\{step\}/g, '{u}')
      .replace(/\\mathrm\{u\}/g, '{u}')
      .replace(/\\mathrm\{t\}/g, '{t}')
  } catch {
    return null
  }
}

export function compileRealFunction(source: string): CompiledRealFunction {
  const expression = source.trim()
  if (!expression) throw new Error('请输入一个关于 t 的函数表达式')
  if (expression.length > 500) throw new Error('表达式太长，请控制在 500 个字符以内')

  let compiled = compileCache.get(expression)
  if (!compiled) {
    let ast: MathNode
    try {
      ast = parse(expression)
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      throw new Error(`表达式解析失败：${message}`)
    }
    validateNode(ast)
    compiled = ast.compile()
    if (compileCache.size >= 24) compileCache.clear()
    compileCache.set(expression, compiled)
  }

  return {
    evaluate(t: number, helpers?: Record<string, RealHelper>): number {
      const scope = helpers ? { t, ...helpers } : { t }
      const value = compiled!.evaluate(scope)
      if (typeof value !== 'number') {
        throw new Error('表达式必须返回实数值（当前结果不是普通数字）')
      }
      if (!Number.isFinite(value)) {
        throw new Error('表达式产生了 NaN 或无穷大，请检查定义域')
      }
      return value
    },
  }
}
