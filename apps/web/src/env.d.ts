/// <reference types="vite/client" />
declare const __VERSION__: string;
interface ImportMetaEnv {
  /** where the Bibles and tools are. For trying it out with ones on this computer */
  readonly VITE_PACKS_URL?: string;
  /** and the gateway */
  readonly VITE_GATEWAY_URL?: string;
}
