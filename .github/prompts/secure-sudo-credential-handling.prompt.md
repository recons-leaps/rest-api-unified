## Specification: Secure Out-of-Band Sudo Credential Handling

**Objective:** Enhance the `run_in_terminal` tool to securely handle commands requiring `sudo` privileges by prompting for a password through a temporary, single-use, out-of-band web interface.

### 1. High-Level Plan

1.  **Modify `run_in_terminal.ts`:** Update the tool to detect when a command requires a `sudo` password.
2.  **Create `SudoManager` Service:** Implement a new singleton service to manage the lifecycle of pending `sudo` requests. This service will generate secure, single-use tokens and coordinate passing the password from the web UI back to the waiting tool execution.
3.  **Create `sudoRoutes.ts`:** Add a new Express router to serve a simple HTML form for password entry and handle the form submission.
4.  **Integrate Routes:** Register the new `sudo` routes in the main `index.ts` application entry point.

--- 

### 2. File-by-File Implementation Details

#### A. `CREATE: src/services/sudoManager.ts`

This file will export a singleton `SudoManager` class to handle the state of pending sudo requests.

```
import { randomBytes } from 'crypto';

// Interface for a pending request
interface PendingSudoRequest {
  resolve: (password: string) => void;
  reject: (reason?: any) => void;
  timer: NodeJS.Timeout;
}

class SudoManager {
  private static instance: SudoManager;
  private pendingRequests = new Map<string, PendingSudoRequest>();
  private readonly EXPIRATION_MS = 120000; // 2 minutes

  private constructor() {}

  public static getInstance(): SudoManager {
    if (!SudoManager.instance) {
      SudoManager.instance = new SudoManager();
    }
    return SudoManager.instance;
  }

  // Creates a new request and returns the token and a promise that resolves with the password
  public createRequest(): { tokenId: string; passwordPromise: Promise<string> } {
    const tokenId = randomBytes(32).toString('hex');
    const passwordPromise = new Promise<string>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pendingRequests.delete(tokenId);
        reject(new Error('Sudo request timed out.'));
      }, this.EXPIRATION_MS);

      this.pendingRequests.set(tokenId, { resolve, reject, timer });
    });

    return { tokenId, passwordPromise };
  }

  // Called by the web route to provide the password and resolve the promise
  public fulfillRequest(tokenId: string, password: string): boolean {
    const request = this.pendingRequests.get(tokenId);
    if (!request) {
      return false; // Token not found or already used/expired
    }

    clearTimeout(request.timer);
    request.resolve(password);
    this.pendingRequests.delete(tokenId);
    return true;
  }

  public hasRequest(tokenId: string): boolean {
    return this.pendingRequests.has(tokenId);
  }
}

export const sudoManager = SudoManager.getInstance();

```

#### B. `CREATE: src/routes/sudoRoutes.ts`

This new file will define the routes for handling the password prompt UI.

```
import express, { Request, Response } from 'express';
import { sudoManager } from '../services/sudoManager';
import config from '../config/config';

const router = express.Router();

// Middleware to parse URL-encoded bodies (as sent by HTML forms)
router.use(express.urlencoded({ extended: true }));

// GET: Display the password entry form
router.get('/:tokenId', (req: Request, res: Response) => {
  const { tokenId } = req.params;

  if (!sudoManager.hasRequest(tokenId)) {
    return res.status(404).send('<h1>Link Expired</h1><p>This authentication link is invalid, has already been used, or has expired.</p>');
  }

  res.send(`
    <!DOCTYPE html>
    <html lang="en">
    <head>
      <meta charset="UTF-8">
      <meta name="viewport" content="width=device-width, initial-scale=1.0">
      <title>Sudo Password Required</title>
      <style>
        body { font-family: sans-serif; display: flex; justify-content: center; align-items: center; height: 100vh; background-color: #f4f4f4; }
        form { background: white; padding: 2rem; border-radius: 8px; box-shadow: 0 4px 6px rgba(0,0,0,0.1); }
        input[type="password"] { width: 100%; padding: 0.5rem; margin-bottom: 1rem; border: 1px solid #ccc; border-radius: 4px; }
        button { width: 100%; padding: 0.75rem; background-color: #007bff; color: white; border: none; border-radius: 4px; cursor: pointer; }
      </style>
    </head>
    <body>
      <form action="/sudo/${tokenId}" method="POST">
        <h2>Authentication Required</h2>
        <p>Please enter your sudo password to continue:</p>
        <input type="password" name="password" autofocus />
        <button type="submit">Submit</button>
      </form>
    </body>
    </html>
  `);
});

// POST: Handle the password submission
router.post('/:tokenId', (req: Request, res: Response) => {
  const { tokenId } = req.params;
  const { password } = req.body;

  if (sudoManager.fulfillRequest(tokenId, password)) {
    res.send('<h1>Authenticated</h1><p>Thank you. You may now close this window.</p>');
  } else {
    res.status(403).send('<h1>Authentication Failed</h1><p>This link may have expired or was invalid.</p>');
  }
});

export default router;
```

#### C. `MODIFY: src/config/agents/tools/run_in_terminal.ts`

The existing tool needs to be updated to incorporate the new `sudo` flow.

*   Import `sudoManager` and the `sendSlackMessage` utility.
*   Wrap the `exec` call in a new function that can be called recursively for the retry.
*   Check `stderr` for the password prompt.
*   If a password is needed, call `sudoManager.createRequest()` and send the link to Slack.
*   `await` the password promise.
*   Re-execute the command using `sudo -S`, piping the received password to `stdin`.

```
// src/config/agents/tools/run_in_terminal.ts
import { exec } from 'child_process';
import { sudoManager } from '../../../services/sudoManager';
import { sendSlackMessage } from '../../../utils/slack';
import config from '../../../config/config';

// ... (keep existing definition object)

async function run_in_terminal(args: { command: string }): Promise<string> {
  return new Promise(async (resolve, reject) => {
    const command = args.command;

    const execute = (cmd: string, password?: string) => {
      const process = exec(cmd, (error, stdout, stderr) => {
        if (error) {
          // Check if it's a sudo password prompt
          if (stderr.includes('sudo: a password is required')) {
            handleSudoPrompt(cmd).then(resolve).catch(reject);
          } else {
            reject(new Error(`Command failed with error: ${error.message}\nStderr: ${stderr}`));
          }
          return;
        }
        resolve(stdout.trim() || 'Command executed successfully.');
      });

      // If a password is provided, pipe it to stdin for 'sudo -S'
      if (password && process.stdin) {
        process.stdin.write(password + '\n');
        process.stdin.end();
      }
    };

    const handleSudoPrompt = async (originalCommand: string) => {
      try {
        const { tokenId, passwordPromise } = sudoManager.createRequest();
        const authUrl = `${config.apiUrl}/sudo/${tokenId}`;

        await sendSlackMessage(`*Sudo access required.* Please use this secure, single-use link to authenticate: ${authUrl}`);
        
        const password = await passwordPromise;
        
        // Re-run the command with 'sudo -S' to accept password from stdin
        const sudoCommand = `sudo -S -p '' ${originalCommand.replace(/^sudo\s+/, '')}`;
        execute(sudoCommand, password);
      } catch (e) {
        reject(e);
      }
    };

    execute(command); // Initial execution
  });
}

export default run_in_terminal;

```

#### D. `MODIFY: src/index.ts`

Finally, register the new routes with the Express app.

```
// src/index.ts
// ... other imports
import sudoRoutes from './routes/sudoRoutes'; // ADD THIS IMPORT

const app = express();

// ... other middleware (app.use(...))

// Register API routes
// ... other routes
app.use('/sudo', sudoRoutes); // ADD THIS LINE

// ... rest of the file (server startup logic)

```

### 3. Testing Plan

1.  Run a non-`sudo` command (e.g., `ls -l`) to ensure normal functionality is unaffected.
2.  Run a `sudo` command that requires a password (e.g., `sudo apt-get update`).
3.  Verify that a Slack message is received containing the authentication link.
4.  Open the link in a browser and verify the password form is displayed.
5.  Submit the correct password and verify the success message is shown.
6.  Check the tool's output to confirm the `sudo` command completed successfully.
7.  Attempt to reuse the authentication link and verify it shows an 'Expired' error.