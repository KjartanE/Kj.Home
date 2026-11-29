/**
 * Measures how long the GPU spends on a run of draw calls without stalling the main thread: the
 * timer query extension where the browser offers it, otherwise a fence (which also counts queueing,
 * and is only as fine as the frames it is polled on).
 */
export interface GpuTimer {
  /** True while a measurement has been taken and its result isn't in yet. */
  readonly pending: boolean;
  /** Starts timing the draws that follow. Returns false, and times nothing, while a result is pending. */
  begin(): boolean;
  /** Ends the run started by `begin`. */
  end(): void;
  /** The finished measurement in milliseconds, once; null while it is pending or if the GPU was interrupted. */
  poll(): number | null;
  dispose(): void;
}

interface TimerQueryExtension {
  readonly TIME_ELAPSED_EXT: number;
  readonly GPU_DISJOINT_EXT: number;
}

export function createGpuTimer(gl: WebGL2RenderingContext): GpuTimer {
  const ext = gl.getExtension("EXT_disjoint_timer_query_webgl2") as TimerQueryExtension | null;
  return ext ? queryTimer(gl, ext) : fenceTimer(gl);
}

function queryTimer(gl: WebGL2RenderingContext, ext: TimerQueryExtension): GpuTimer {
  let query: WebGLQuery | null = null;
  let pending = false;
  let running = false;
  return {
    get pending() {
      return pending;
    },
    begin() {
      if (pending || running) return false;
      query ??= gl.createQuery();
      if (!query) return false;
      gl.beginQuery(ext.TIME_ELAPSED_EXT, query);
      running = true;
      return true;
    },
    end() {
      if (!running) return;
      gl.endQuery(ext.TIME_ELAPSED_EXT);
      running = false;
      pending = true;
    },
    poll() {
      if (!pending || !query) return null;
      if (!gl.getQueryParameter(query, gl.QUERY_RESULT_AVAILABLE)) return null;
      pending = false;
      if (gl.getParameter(ext.GPU_DISJOINT_EXT)) return null;
      return (gl.getQueryParameter(query, gl.QUERY_RESULT) as number) / 1e6;
    },
    dispose() {
      if (query) gl.deleteQuery(query);
      query = null;
      pending = false;
    }
  };
}

function fenceTimer(gl: WebGL2RenderingContext): GpuTimer {
  let sync: WebGLSync | null = null;
  let start = 0;
  let running = false;
  return {
    get pending() {
      return sync !== null;
    },
    begin() {
      if (sync || running) return false;
      start = performance.now();
      running = true;
      return true;
    },
    end() {
      if (!running) return;
      running = false;
      sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
    },
    poll() {
      if (!sync) return null;
      if (gl.getSyncParameter(sync, gl.SYNC_STATUS) !== gl.SIGNALED) return null;
      gl.deleteSync(sync);
      sync = null;
      return performance.now() - start;
    },
    dispose() {
      if (sync) gl.deleteSync(sync);
      sync = null;
    }
  };
}
