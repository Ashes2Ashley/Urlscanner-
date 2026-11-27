import { useMemo, useState } from 'react';
import { Check, Copy, Play, RefreshCw } from 'lucide-react';
import {
  buildCodeSnippets,
  decodeUtilityValue,
  detectMacros,
  diffTrackingUrls,
  USER_AGENT_PROFILES,
} from '../utils/auditEngine';

interface ToolkitViewProps {
  activeUrl: string;
  baselineUrl: string;
  selectedUaId: string;
  onChangeUaId: (id: string) => void;
  onTraceWithUa: () => void;
  onResolveMacros: () => void;
  onCaptureBaseline: () => void;
}

export function ToolkitView({
  activeUrl,
  baselineUrl,
  selectedUaId,
  onChangeUaId,
  onTraceWithUa,
  onResolveMacros,
  onCaptureBaseline,
}: ToolkitViewProps) {
  const [codecInput, setCodecInput] = useState(
    'https%3A%2F%2Fhttpbin.org%2Fget%3Futm_source%3Dnewsletter'
  );
  const [codecOutput, setCodecOutput] = useState('');
  const [codecError, setCodecError] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const selectedUa =
    USER_AGENT_PROFILES.find((p) => p.id === selectedUaId) ?? USER_AGENT_PROFILES[0];

  const macros = useMemo(() => detectMacros(activeUrl), [activeUrl]);
  const diff = useMemo(() => diffTrackingUrls(baselineUrl, activeUrl), [baselineUrl, activeUrl]);
  const snippets = useMemo(
    () => buildCodeSnippets(activeUrl, selectedUa.headerValue),
    [activeUrl, selectedUa.headerValue]
  );

  const runCodec = (
    mode: 'url_decode' | 'url_encode' | 'base64_decode' | 'base64_encode' | 'extract_nested_url'
  ) => {
    const res = decodeUtilityValue(codecInput, mode);
    if (res.ok) {
      setCodecOutput(res.output);
      setCodecError(null);
    } else {
      setCodecError(res.error);
      setCodecOutput('');
    }
  };

  const copySnippet = async (key: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey((curr) => (curr === key ? null : curr)), 1500);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div className="space-y-6 min-w-0 max-w-full">
      {/* Device User-Agent Simulator & Macro Resolver */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Device &amp; User-Agent Simulator</h3>
            <p className="mt-1 text-xs text-slate-600">
              Override the HTTP User-Agent sent by the server prober to test Android, iOS, KakaoTalk WebView, or desktop routing.
            </p>
          </div>

          <div className="space-y-2">
            <label htmlFor="ua-profile-select" className="block text-xs font-medium text-slate-700">
              Simulated Client Profile
            </label>
            <select
              id="ua-profile-select"
              value={selectedUaId}
              onChange={(e) => onChangeUaId(e.target.value)}
              className="w-full px-3 py-2 text-xs sm:text-sm bg-white border border-slate-200 rounded-md text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              {USER_AGENT_PROFILES.map((profile) => (
                <option key={profile.id} value={profile.id}>
                  {profile.label} ({profile.deviceType})
                </option>
              ))}
            </select>
          </div>

          <div className="font-mono text-[11px] text-slate-600 bg-slate-50 border border-slate-200 rounded p-2.5 break-all">
            {selectedUa.headerValue}
          </div>

          <button
            type="button"
            onClick={onTraceWithUa}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-md transition-colors"
          >
            <Play className="w-3.5 h-3.5" aria-hidden="true" />
            Trace Active URL with {selectedUa.deviceType} UA
          </button>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-slate-900">Ad-Network Macro Scanner</h3>
              <p className="mt-1 text-xs text-slate-600">
                Detects unresolved tokens like <code className="font-mono">{'{gaid}'}</code>,{' '}
                <code className="font-mono">{'{{ad.id}}'}</code>, or{' '}
                <code className="font-mono">__CLICKID__</code> in the current URL.
              </p>
            </div>
          </div>

          {macros.length === 0 ? (
            <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-md text-xs text-slate-600">
              No unresolved macro placeholders detected in the active tracking URL.
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap gap-2 text-xs font-mono text-amber-900">
                {macros.map((m) => (
                  <code
                    key={m}
                    className="px-2 py-1 bg-amber-50 border border-amber-200 rounded"
                  >
                    {m}
                  </code>
                ))}
              </div>
              <button
                type="button"
                onClick={onResolveMacros}
                className="px-3.5 py-2 text-xs font-medium text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-md transition-colors"
              >
                Substitute Test Values for Macros
              </button>
            </div>
          )}

          <div className="pt-3 border-t border-slate-200 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-xs font-semibold text-slate-800">Payload &amp; URL Codec</h4>
              <button
                type="button"
                onClick={() => setCodecInput(activeUrl)}
                className="text-xs text-blue-700 hover:underline"
              >
                Load Active URL
              </button>
            </div>
            <input
              type="text"
              aria-label="Codec input value"
              value={codecInput}
              onChange={(e) => setCodecInput(e.target.value)}
              className="w-full px-3 py-1.5 text-xs font-mono bg-slate-50 border border-slate-200 rounded-md"
            />
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  ['url_decode', 'URL Decode'],
                  ['url_encode', 'URL Encode'],
                  ['base64_decode', 'Base64 Decode'],
                  ['base64_encode', 'Base64 Encode'],
                  ['extract_nested_url', 'Extract Nested URL'],
                ] as const
              ).map(([mode, label]) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => runCodec(mode)}
                  className="px-2.5 py-1 text-[11px] font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded transition-colors"
                >
                  {label}
                </button>
              ))}
            </div>
            {codecOutput && (
              <div className="font-mono text-xs text-slate-900 bg-slate-50 border border-slate-200 rounded p-2.5 break-all">
                {codecOutput}
              </div>
            )}
            {codecError && <p className="text-xs text-red-600">{codecError}</p>}
          </div>
        </div>
      </div>

      {/* Baseline Diff Viewer */}
      <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-semibold text-slate-900">Baseline vs. Current URL Diff</h3>
            <p className="text-xs text-slate-500">
              Compares your original baseline link against parameter edits or auto-fixes.
            </p>
          </div>
          <button
            type="button"
            onClick={onCaptureBaseline}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-100 rounded-md transition-colors"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            Set Current as Baseline
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/70 font-semibold text-slate-600">
                <th className="py-2 px-4 w-44">Key</th>
                <th className="py-2 px-4 w-28">Delta</th>
                <th className="py-2 px-4">Baseline Value</th>
                <th className="py-2 px-4">Current Value</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 font-mono">
              {diff.items.map((item) => (
                <tr key={item.key} className="hover:bg-slate-50">
                  <td className="py-2 px-4 font-semibold text-slate-900">{item.key}</td>
                  <td className="py-2 px-4 font-sans font-medium">
                    <span
                      className={
                        item.change === 'added'
                          ? 'text-emerald-700'
                          : item.change === 'removed'
                          ? 'text-red-700'
                          : item.change === 'modified'
                          ? 'text-amber-700'
                          : 'text-slate-400'
                      }
                    >
                      {item.change}
                    </span>
                  </td>
                  <td className="py-2 px-4 text-slate-600 break-all">{item.before ?? '—'}</td>
                  <td className="py-2 px-4 text-slate-900 break-all">{item.after ?? '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Developer Code Snippets */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {(
          [
            ['curl', 'cURL Redirect & UA Probe', snippets.curl],
            ['nodeFetch', 'Node.js / TypeScript Fetch', snippets.nodeFetch],
            ['pythonRequests', 'Python Requests Verification', snippets.pythonRequests],
            ['s2sPostback', 'S2S Conversion Postback Example', snippets.s2sPostback],
          ] as const
        ).map(([key, title, code]) => (
          <div key={key} className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-4 py-2.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between gap-2">
              <h3 className="text-xs font-semibold text-slate-800">{title}</h3>
              <button
                type="button"
                onClick={() => void copySnippet(key, code)}
                className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-100 rounded transition-colors"
              >
                {copiedKey === key ? (
                  <>
                    <Check className="w-3 h-3 text-emerald-600" aria-hidden="true" />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="w-3 h-3" aria-hidden="true" />
                    Copy
                  </>
                )}
              </button>
            </div>
            <pre className="p-3.5 text-xs font-mono text-slate-800 overflow-x-auto whitespace-pre-wrap break-all leading-relaxed">
              {code}
            </pre>
          </div>
        ))}
      </div>
    </div>
  );
}
