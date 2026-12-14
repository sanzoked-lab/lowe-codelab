'use client';

import { useState } from 'react';
import { Cpu, Play, Terminal, TriangleAlert } from 'lucide-react';
import type { Language } from '@/lib/lang/ast';
import { executeOnServer, type ExecuteResult } from '@/lib/cloud/client';
import { useCloud } from '@/lib/cloud/store';
import { Modal } from '@/components/ui/Modal';

interface NativeRunnerProps {
  code: string;
  language: Language;
  stdin: string;
}

export function NativeRunner({ code, language, stdin }: NativeRunnerProps) {
  const cloud = useCloud();
  const [open, setOpen] = useState(false);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<ExecuteResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  if (cloud.status !== 'connected' || !cloud.session || language === 'pseudocode') return null;

  const runNative = async () => {
    setOpen(true);
    setRunning(true);
    setError(null);
    setResult(null);
    try {
      const response = await executeOnServer(cloud.session!, {
        language: language as 'python' | 'c' | 'cpp',
        code,
        stdin,
      });
      setResult(response);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Native execution failed.');
    } finally {
      setRunning(false);
    }
  };

  return (
    <>
      <button type="button" className="btn" data-testid="native-run" onClick={runNative}>
        <Cpu size={15} /> Run natively
      </button>

      <Modal
        open={open}
        onClose={() => setOpen(false)}
        title="Native execution"
        subtitle={`${language.toUpperCase()} compiles and runs on the classroom server, not in your browser.`}
        wide
        footer={
          <>
            <button type="button" className="btn btn-ghost" onClick={() => setOpen(false)}>
              Close
            </button>
            <button type="button" className="btn btn-primary" disabled={running} onClick={runNative}>
              <Play size={14} /> {running ? 'Running…' : 'Run again'}
            </button>
          </>
        }
      >
        <div className="native-run">
          <div className="native-meta">
            <span className="badge brand">
              <Terminal size={11} /> {result?.mode === 'docker' ? 'Docker sandbox' : 'Server sandbox'}
            </span>
            {result ? (
              <>
                <span className={`badge ${result.ok ? 'success' : 'warning'}`}>
                  {result.ok ? 'Exit 0' : `Exit ${result.exitCode ?? '—'}`}
                </span>
                <span className="tiny">{result.timeMs} ms</span>
              </>
            ) : null}
          </div>

          {running ? <div className="native-placeholder">Compiling and running on the server…</div> : null}

          {error ? (
            <div className="notice formula-error">
              <TriangleAlert size={14} /> <span>{error}</span>
            </div>
          ) : null}

          {result ? (
            <>
              {result.stderr ? (
                <div>
                  <div className="native-label">stderr</div>
                  <pre className="native-output error">{result.stderr}</pre>
                </div>
              ) : null}
              <div>
                <div className="native-label">stdout</div>
                <pre className="native-output">{result.stdout || 'Program produced no output.'}</pre>
              </div>
            </>
          ) : null}

          {!running && !result && !error ? (
            <div className="native-placeholder">Run the program to see native output here.</div>
          ) : null}

          <p className="tiny">
            The server enforces a 5 second timeout and 32 KB output limit. Use an isolated host and Docker
            executor for untrusted classes.
          </p>
        </div>
      </Modal>
    </>
  );
}
