/** Minimal subset of the webview API, injectable for tests. */
export interface VsCodeApi<ToHost> {
  postMessage(msg: ToHost): void;
}

declare function acquireVsCodeApi(): VsCodeApi<unknown>;

export function getVsCodeApi<ToHost>(): VsCodeApi<ToHost> {
  return acquireVsCodeApi() as VsCodeApi<ToHost>;
}
