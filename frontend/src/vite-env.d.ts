/// <reference types="vite/client" />

/** Injected from the repository-root VERSION file by vite.config.ts. */
declare const __APP_VERSION__: string

declare module 'pdfjs-dist/build/pdf.worker.min.mjs?url' {
  const url: string
  export default url
}
