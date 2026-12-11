import { expressionToTex } from '../core/expression'
import { sampleSignal } from '../core/sampling'
import { computeSpectrum } from '../core/spectrum'
import type { AnalyzeRequest, AnalyzeResponse } from '../core/types'

interface WorkerContext {
  onmessage: ((event: MessageEvent<AnalyzeRequest>) => void) | null
  postMessage(message: AnalyzeResponse, transfer?: Transferable[]): void
}

const ctx = self as unknown as WorkerContext

ctx.onmessage = (event: MessageEvent<AnalyzeRequest>) => {
  const { id, spec } = event.data

  try {
    const signal = sampleSignal(spec)
    const spectrum = computeSpectrum(signal.x, signal.dt, signal.t0, spec.omegaMax)
    const tex = expressionToTex(spec.expression)
    const transfer = [
      signal.t.buffer,
      signal.raw.buffer,
      signal.x.buffer,
      spectrum.omega.buffer,
      spectrum.magX.buffer,
      spectrum.phasePrincipal.buffer,
      spectrum.phaseUnwrapped.buffer,
    ] as Transferable[]

    ctx.postMessage({ id, ok: true, signal, spectrum, tex }, transfer)
  } catch (error) {
    ctx.postMessage({
      id,
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    })
  }
}
