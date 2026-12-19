/** Public, complete certificate identity; private keys and passwords are never carried here. */
export interface WindowsFixedIdentity {
  mode: 'self-signed'
  certificateSha256: string
  timestamp: 'none'
  validity: 'current-time'
  certificateDer: string
}

/** Fixed verification result preserves the actual OS trust status separately. */
export interface WindowsFixedSignature {
  path: string
  status: string
  systemStatus: string
  nativeStatus: number | null
  timestamped: boolean
  thumbprint: string | null
  certificateSha256: string | null
  productName: string | null
  productVersion: string | null
  releaseIdentity: string | null
}

/** Validate explicit self-signing inputs; absent mode preserves hardware signing. */
export function resolveWindowsFixedIdentity(environment: NodeJS.ProcessEnv): WindowsFixedIdentity | undefined
/** Verify PE content, signature, Code Signing usage, validity and the exclusive in-memory anchor. */
export function inspectWindowsFixedSignatures(files: string[], identity: WindowsFixedIdentity): Promise<WindowsFixedSignature[]>
/** Repeat the same verification synchronously immediately before installation. */
export function inspectWindowsFixedSignatureSync(path: string, identity: WindowsFixedIdentity): WindowsFixedSignature
