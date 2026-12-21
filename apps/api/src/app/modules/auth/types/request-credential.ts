/** Who a request proved to be; the guard sets it and routes decide what each kind may call. */
export type RequestCredential =
  | { kind: 'main' }
  | { kind: 'factory' }
  | { kind: 'retrieval'; projectId: string; tokenId: string };

export type CredentialKind = RequestCredential['kind'];
