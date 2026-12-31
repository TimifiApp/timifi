export type GoogleProof = { challenge: string; credential: string }
export type GoogleProps = { token?: string; complete: (proof: GoogleProof) => Promise<void> }
// Native Google login requires an app-specific client and a signed native build.
export function GoogleButton(_props: GoogleProps) {
  return null
}
