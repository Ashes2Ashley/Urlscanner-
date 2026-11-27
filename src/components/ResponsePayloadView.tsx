import { useState } from 'react';
import { AlertTriangle, CheckCircle2, ExternalLink, ImageOff } from 'lucide-react';
import type { InspectResult } from '../types/inspector';

interface ResponsePayloadViewProps {
  result: InspectResult | null;
  isLoading: boolean;
}

export function ResponsePayloadView({ result, isLoading }: ResponsePayloadViewProps) {
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});

  if (isLoading) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-6 space-y-4" aria-busy="true">
        <div className="h-6 w-64 bg-slate-100 rounded animate-pulse" />
        <div className="h-32 w-full bg-slate-100 rounded animate-pulse" />
      </div>
    );
  }

  if (!result) {
    return (
      <div className="bg-white border border-slate-200 rounded-lg p-10 text-center">
        <p className="text-sm font-medium text-slate-900">No response payload captured</p>
        <p className="mt-1 text-xs text-slate-500">
          Run Trace URL to inspect landing page text, deep-link schemes, and raw HTML.
        </p>
      </div>
    );
  }

  const { analysis } = result;
  const isEnded = analysis.campaignStatus === 'ended';

  return (
    <div className="space-y-5">
      <div
        className={`border rounded-lg p-5 ${
          isEnded
            ? 'bg-amber-50/70 border-amber-200 text-amber-950'
            : 'bg-white border-slate-200 text-slate-900'
        }`}
      >
        <div className="flex items-start gap-3">
          {isEnded ? (
            <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
          ) : (
            <CheckCircle2 className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5" aria-hidden="true" />
          )}
          <div className="space-y-1.5">
            <h3 className="text-sm font-semibold">{analysis.statusTitle}</h3>
            <p className="text-sm leading-relaxed opacity-90">{analysis.statusDetail}</p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900">Extracted Page Copy &amp; Signals</h3>
          {analysis.extractedMessages.length === 0 ? (
            <p className="text-xs text-slate-500">No readable HTML paragraph or heading text detected.</p>
          ) : (
            <ul className="divide-y divide-slate-200 border border-slate-200 rounded-md">
              {analysis.extractedMessages.map((msg, idx) => (
                <li key={idx} className="px-3.5 py-2.5 text-sm text-slate-800">
                  {msg}
                </li>
              ))}
            </ul>
          )}

          {analysis.imageAssets.length > 0 && (
            <div className="pt-2">
              <div className="text-xs font-medium text-slate-500 mb-2">
                Referenced Visual Assets ({analysis.imageAssets.length})
              </div>
              <div className="space-y-2">
                {analysis.imageAssets.map((src) => (
                  <div
                    key={src}
                    className="flex items-center gap-3 p-2.5 border border-slate-200 rounded-md bg-slate-50"
                  >
                    {failedImages[src] ? (
                      <div className="w-12 h-12 rounded bg-slate-200 flex items-center justify-center shrink-0 text-slate-500">
                        <ImageOff className="w-5 h-5" aria-hidden="true" />
                      </div>
                    ) : (
                      <img
                        src={src}
                        alt="Campaign response asset preview"
                        referrerPolicy="no-referrer"
                        onError={() => setFailedImages((prev) => ({ ...prev, [src]: true }))}
                        className="w-12 h-12 rounded object-contain bg-white border border-slate-200 shrink-0"
                      />
                    )}
                    <div className="min-w-0 flex-1">
                      <div className="font-mono text-xs text-slate-700 break-all">{src}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <h3 className="text-sm font-semibold text-slate-900">Custom App Schemes &amp; Redirect Targets</h3>
          {analysis.deepLinks.length === 0 && analysis.externalLinks.length === 0 ? (
            <p className="text-xs text-slate-500">
              No custom URI schemes (e.g. tnkscheme://, market://) or outbound links found in the body.
            </p>
          ) : (
            <div className="space-y-3">
              {analysis.deepLinks.map((dl) => (
                <div
                  key={dl.uri}
                  className="p-3.5 border border-slate-200 rounded-md bg-slate-50 space-y-1.5"
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="font-semibold text-slate-900">
                      Scheme: <code className="font-mono text-blue-700">{dl.scheme}://</code>
                    </span>
                    <span className="text-slate-500">In-App WebView Handler</span>
                  </div>
                  <div className="font-mono text-xs text-slate-900 break-all">{dl.uri}</div>
                  <div className="font-mono text-[11px] text-slate-500 break-all">
                    Trigger: {dl.context}
                  </div>
                </div>
              ))}

              {analysis.externalLinks.map((link) => (
                <div
                  key={link}
                  className="flex items-center justify-between gap-2 p-3 border border-slate-200 rounded-md text-xs"
                >
                  <code className="font-mono text-slate-800 break-all">{link}</code>
                  <ExternalLink className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-4">
          <h3 className="text-xs font-semibold text-slate-700">Raw Response Body Preview</h3>
          <span className="font-mono text-xs text-slate-500">{result.contentType || 'unknown content-type'}</span>
        </div>
        <pre className="p-4 text-xs font-mono text-slate-800 overflow-x-auto max-h-80 leading-relaxed whitespace-pre-wrap break-all">
          {result.bodyPreview || '(Empty response body)'}
        </pre>
      </div>
    </div>
  );
}
