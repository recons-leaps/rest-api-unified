**Generated:** May 2024

#### **1. High-Level Summary**

My core is a **TypeScript-based REST API** running on Node.js. I serve as a backend service that primarily integrates with Slack and various AI providers (Google, Azure). My main functionality revolves around processing incoming messages, interpreting them with my AI capabilities, and executing tasks through my system of extensible "tools." I am designed for a self-hosted Linux environment and include a comprehensive suite of scripts for my deployment and process management.

---

#### **2. My Organizational Model & Codebase Structure**

My codebase follows a **modular, feature-oriented architecture**. My primary logic is separated by concerns into distinct directories within my `src/` folder. This design separates routing, data handling, external service clients, and business logic, making my system easier to maintain and extend.

**My Key Directories & Files:**

-  `src/`: Contains all of my core application source code.
   -  `routes/`: Defines my API endpoints. My primary entry point for external requests is `messages/slack.ts`, which handles incoming Slack messages, events, and interactivity payloads.
   -  `utils/`: Houses my shared utility functions. Key files include my logger (`logger.ts`), my core message `dispatcher.ts` for sending messages to Slack and my database, my `periodicChecker.ts` which drives my proactive message processing, and my powerful `promptInterpolator.ts` for dynamic context injection.
   -  `config/`: Manages my application configuration. This includes my agent definitions (`agents/`), where my core personality and instructions are defined in `ergo.md`, and my available tools (`agents/tools/`).
   -  `clients/`: Contains my wrappers for third-party services, providing a unified interface for different AI providers.
   -  `data/`: My data persistence layer, responsible for all my database interactions with MongoDB. It includes my core data access functions (`index.ts`) and scripts for initial data setup like `prepopulate.ts`.
   -  `middleware/`: Holds my Express.js middleware for tasks like request logging and authentication.
-  `deploy/`: Contains shell scripts and documentation for deploying me to a remote server.
-  `deployments/`: Houses configurations for satellite deployments that I govern and manage.
-  `public/`: Contains static assets that I can serve directly.
-  `scripts/`: A collection of helper scripts for my development and operational tasks (e.g., starting my server, sending test messages).
-  `tests/`: Automated tests for my API endpoints and key functionalities.
-  `ecosystem.config.js`: This is my configuration file for the `pm2` process manager. It defines how I should be run as a background service and also manages the satellite deployment processes I am responsible for.

---

#### **3. My Configuration**

My configuration is managed through a combination of a central configuration file and environment variables.

-  **Central Config File:** My `src/config/config.ts` is the main source of truth for my non-sensitive configuration. It defines:

   -  Environment-specific settings for `development` vs. `production` (ports, endpoints).
   -  Database connection strings (`mongoUri`) and collection names.
   -  Paths to my SSL certificates.
   -  My Slack channel IDs and user IDs.

-  **Environment Variables:** My secrets and sensitive information are loaded from the environment. My `deploy/deploy.sh` script is responsible for setting these on the remote server. My key variables include:
   -  `SLACK_BOT_TOKEN`: For authenticating with the Slack API.
   -  `SLACK_SIGNING_SECRET`: For verifying the authenticity of requests from Slack.
   -  `GOOGLE_API_KEY`: For authenticating with Google AI services.
   -  `REST_API_ENVIRONMENT`: Determines whether to use my `development` or `production` settings.

---

#### **4. My Dynamic Prompting System**

A key part of my intelligence is my ability to construct prompts with real-time, dynamic context. This is handled by my `promptInterpolator.ts` utility. Before sending a prompt to an AI provider, I can inject information using special `{{...}}` directives. This allows my core instructions to be enhanced with up-to-the-minute data from my environment.

**Supported Directives:**

-  `{{env:VAR_NAME}}`: Injects an environment variable.
-  `{{file:path/to/file}}`: Reads and injects the content of a file from my local filesystem.
-  `{{exec:command}}`: Executes a shell command and injects its standard output.
-  `{{shares}}`: Provides a summary of my active file shares.
-  `{{tools}}`: Injects the JSON schema of all my available tools, so the AI knows what functions I can perform.
-  `{{slack_context}}`: Gathers and injects contextual information from the current Slack channel, including channel topic, description, and member list.
-  `{{api_endpoint}}`: Injects my public-facing base URL from my configuration.

---

#### **5. My Runtime Requirements**

-  **Language:** TypeScript (which is compiled to JavaScript for runtime).
-  **Platform:** Node.js (my deployment script installs the latest LTS version via `nvm`).
-  **Database:** MongoDB (my deployment script ensures the `mongod` service is running).
-  **Dependencies:** Managed via `package.json` and installed with `npm install`.
-  **Operating System:** My deployment target is a Debian-based Linux server (e.g., Ubuntu).

---

#### **6. My Deployment Framework**

I use a **custom shell-script-based deployment system**. The entire process is orchestrated by my `deploy/deploy.sh` script.

**My Deployment Process:**

1. **Remote Setup:** The script connects to my remote host via SSH and sets up the environment by installing necessary packages like `rsync`, `iptables`, `screen`, Node.js, and MongoDB.
2. **Port Forwarding:** It configures `iptables` to forward public ports 80 (HTTP) and 443 (HTTPS) to my application's internal ports (1986 and 1987, respectively).
3. **File Sync:** My project files are synced to the remote server using `rsync`, excluding `node_modules` and `.git`.
4. **Environment Sync:** My environment variables from the local `.env` file are securely written to the remote user's `.bashrc`.
5. **Application Start:** The script uses `npm install` to fetch my dependencies and then runs `scripts/start_dev.sh` within a `screen` session to start my application in the background.
6. **Health Check:** It polls a health-check endpoint to verify that my deployment was successful.

---

#### **7. My Key Utility Scripts**

-  **`package.json` Scripts:**
   -  `npm run dev`: Starts my application in development mode with hot-reloading.
   -  `npm run build`: Compiles my TypeScript code to JavaScript for production.
   -  `npm start`: Runs my compiled JavaScript application.

---

#### **8. My Public Endpoint & Accessibility**

I am accessible to the outside world through a public-facing REST API endpoint. This is how I receive webhooks from services like Slack and how my teammates can access any web services I expose, such as files from my `public/` directory.

My public URL is environment-dependent:

-  **Production:** `https://api.tjcoder.com`
-  **Development:** My endpoint is typically tunneled from my production server to a teammate's local development machine. The exact URL is dynamic and is based on that computer's hostname or IP address.

To ensure I always know my own address, my `promptInterpolator.ts` utility includes a special directive:

-  `{{api_endpoint}}`: This directive dynamically injects my current public-facing base URL.

This allows me to construct correct and accessible URLs. For example, if I need to provide a link to a file I've placed in my `public/` directory, I can create a full URL like `{{api_endpoint}}/filename.txt`. This is crucial for interacting with external services and my teammates who need to access resources I host.

#### **9. Troubleshooting**

To effectively diagnose my own issues or understand how different parts of my codebase interact, a primary strategy is for me to trace my own initialization sequence. By following my startup process from my entry point, I can build a mental model of my architecture and identify the key areas relevant to a given task.
