// Bound preview look-alike checks to one case-folded name within the workspace.
export const SCHEMA_0017 = `
CREATE INDEX ix_contacts_import_name
  ON contacts (workspace_id, lower(full_name), full_name)
  WHERE merged_into_id IS NULL;
`;
