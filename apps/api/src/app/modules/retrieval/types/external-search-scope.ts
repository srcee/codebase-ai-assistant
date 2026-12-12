export interface EvidenceProject {
  id: string;
  name: string;
}

/** What an external client may search: the SQL scope and the project each source belongs to. */
export interface ExternalSearchScope {
  sourceIds: string[];
  projectOfSource: ReadonlyMap<string, EvidenceProject>;
}
