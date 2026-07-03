/// <reference types="vite/client" />

interface ImportMetaEnv {
  /**
   * Base URL of the deployed "Node Transfer" cloud-save Worker (PRD #87).
   * When unset/empty, cloud sync is disabled and its UI is hidden — local-only
   * builds behave exactly as before. See worker/README.md and issue #95.
   */
  readonly VITE_CLOUD_SYNC_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
