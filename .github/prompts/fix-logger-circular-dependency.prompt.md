# Specification: Resolve Circular Dependency in Logger

## 1. Goal

Fix the `ReferenceError` in `src/utils/logger.ts` caused by a circular dependency with `src/index.ts`. This will be achieved by making the logger self-sufficient in loading `package.json` details.

## 2. Files to Modify

- `src/utils/logger.ts`

## 3. Detailed Implementation Steps

### `src/utils/logger.ts`

1.  **Remove the problematic import:** Locate and delete the line that imports `pkg` from `index.ts`.

    ```
    // Remove this line
    import { pkg } from '..'
    ```

2.  **Add a direct `require` statement:** At the top of the file, near the other imports, add a line to directly `require` the `package.json` file. This ensures the logger gets the information it needs without depending on `index.ts`.

    ```
    // Add this line at the top of the file
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const pkg = require('../../../package.json')
    ```

3.  **No other changes are needed.** The rest of the code in `logIntroduction` already uses the `pkg` variable correctly.

## 4. Testing

1.  After applying the changes, run the utility script that was previously failing:
    ```
    ts-node scripts/generate-prompt.ts
    ```
2.  **Verify** that the script now executes without throwing a `ReferenceError`.
