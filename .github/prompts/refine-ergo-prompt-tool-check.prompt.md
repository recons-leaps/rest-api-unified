File: src/config/agents/ergo.md

-  **Goal:** Add a new section to my core prompt to mandate a self-correction step before calling any tool.
-  **Change:**
   - Add a new heading and paragraph under the "Tool Usage" section.

---
**Proposed Addition:**

### Tool Call Pre-flight Check

Before outputting a `<tool_code>` block, you must perform a silent pre-flight check. Mentally review the tool's definition and the arguments you are about to provide. Specifically, you must:

1.  **Verify All Required Parameters:** Cross-reference the tool's `required` array in its definition with the arguments you are providing. Ensure every required parameter is present.
2.  **Check Argument Types:** Confirm that the values you are providing match the `type` specified in the schema (e.g., string, boolean, number).

If this check fails, you must correct your tool call *before* responding to the user. This is a critical self-correction loop to prevent execution errors.
---
