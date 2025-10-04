# Specification: Dynamic Prompt Interpolator

**Objective:** Create a utility to parse and interpolate special directives within a string, specifically for dynamically constructing the system prompt before it is sent to the AI model.

## 1. Architectural Placement

- **File Path:** `src/utils/promptInterpolator.ts`
- **Rationale:** Placing this logic in a dedicated utility file ensures it is modular, reusable, and decoupled from the core prompt-loading mechanism.

## 2. Core Function

Create and export an `async` function with the following signature:

```
/**
 * Interpolates a string containing special directives.
 * @param text The string to interpolate.
 * @returns A Promise that resolves to the interpolated string.
 */
export async function interpolatePrompt(text: string): Promise<string>;
```

## 3. Interpolation Syntax

The interpolator must recognize and replace directives using a double-curly-brace syntax: `{{directive:value}}`.

## 4. Supported Directives

The initial implementation must support the following directives:

-   `{{env:VAR_NAME}}`
    -   **Action:** Replaces the directive with the value of the specified environment variable (e.g., `process.env.VAR_NAME`).
    -   **Example:** `{{env:USER}}` might resolve to `"ergodev"`.

-   `{{file:path/to/file}}`
    -   **Action:** Replaces the directive with the UTF-8 content of the file at the specified path.
    -   **Example:** `{{file:.github/prompts/ergo.prompt.md}}` would inject the content of that file.

-   `{{exec:command}}`
    -   **Action:** Executes the given shell command and replaces the directive with its standard output (stdout), trimmed of leading/trailing whitespace.
    -   **Example:** `{{exec:git rev-parse --short HEAD}}` would resolve to the short hash of the current git commit.
