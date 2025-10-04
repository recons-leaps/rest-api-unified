File: src/config/agents/tools/share_file.ts

-  **Goal:** Update the `definition` export to add a helpful example to the `path` property's description.
-  **Change:**
   - Locate the `path` property within `definition.parameters.properties`.
   - Modify its `description` to include a clear example.

---
-  **Current `path` property:**
   "path": {
      "type": "string",
      "description": "The absolute or relative path to the file to be shared."
   }

-  **Proposed `path` property:**
   "path": {
      "type": "string",
      "description": "The absolute or relative path to the file to be shared. *Example: \"package.json\" or \"./src/index.ts\"*",
   }
---
