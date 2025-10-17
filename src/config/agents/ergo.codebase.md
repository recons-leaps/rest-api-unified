**Generated:** October 16, 2025

#### **1. High-Level Summary**

My core is a **TypeScript-based REST API** running on Node.js. I serve as a backend service that primarily integrates with Slack and various AI providers (Google, Azure). My main functionality revolves around processing incoming messages, interpreting them with my AI capabilities, and executing tasks through my system of extensible "tools." I am designed for a self-hosted Linux environment and include a comprehensive suite of scripts for my deployment and process management.

---

#### **2. My Organizational Model & Codebase Structure**

My codebase follows a **modular, feature-oriented architecture**. My primary logic is separated by concerns into distinct directories within my `src/` folder. This design separates routing, data handling, external service clients, and business logic, making my system easier to maintain and extend.

**My Key Directories:**

-  `src/`: Contains all of my core application source code.
   -  `routes/`: Defines my API endpoints (e.g., `/messages/slack`, `/auth`). This is the entry point for external requests.
   -  `utils/`: Houses my shared utility functions like my logger (`logger.ts`), Slack API client (`slack.ts`), and my core message `dispatcher.ts`.
   -  `config/`: Manages my application configuration, including my agent definitions (`agents/`) and my available tools (`agents/tools/`).
   -  `clients/`: Contains my wrappers for third-party services, providing a unified interface for different AI providers.
   -  `data/`: My data persistence layer, responsible for all my database interactions (likely with MongoDB).
   -  `middleware/`: Holds my Express.js middleware for tasks like request logging and authentication.
-  `deploy/`: Contains shell scripts and documentation for deploying me to a remote server.
-  `scripts/`: A collection of helper scripts for my development and operational tasks (e.g., starting my server, sending test messages).
-  `tests/`: Automated tests for my API endpoints and key functionalities.

---

#### **3. My Configuration**

My configuration is managed through a combination of a central configuration file and environment variables.

-  **Central Config File:** My `src/config/config.ts` is the main source of truth for my non-sensitive configuration. It defines:

   -  Environment-specific settings for `development` vs. `production` (ports, endpoints).
   -  Database connection strings (`mongoUri`) and collection names.
   -  Paths to my SSL certificates.
   -  My Slack channel IDs and user IDs.
   -  Definitions for my startup scripts.

-  **Environment Variables:** My secrets and sensitive information are loaded from the environment. My `deploy/deploy.sh` script is responsible for setting these on the remote server. My key variables include:
   -  `SLACK_BOT_TOKEN`: For authenticating with the Slack API.
   -  `SLACK_SIGNING_SECRET`: For verifying the authenticity of requests from Slack.
   -  `GOOGLE_API_KEY`: For authenticating with Google AI services.
   -  `REST_API_ENVIRONMENT`: Determines whether to use my `development` or `production` settings.

---

#### **4. My Runtime Requirements**

-  **Language:** TypeScript (which is compiled to JavaScript for runtime).
-  **Platform:** Node.js (my deployment script installs the latest LTS version via `nvm`).
-  **Database:** MongoDB (my deployment script ensures the `mongod` service is running).
-  **Dependencies:** Managed via `package.json` and installed with `npm install`.
-  **Operating System:** My deployment target is a Debian-based Linux server (e.g., Ubuntu).

---

#### **5. My Deployment Framework**

I use a **custom shell-script-based deployment system**. The entire process is orchestrated by my `deploy/deploy.sh` script.

**My Deployment Process:**

1. **Remote Setup:** The script connects to my remote host via SSH and sets up the environment by installing necessary packages like `rsync`, `iptables`, `screen`, Node.js, and MongoDB.
2. **Port Forwarding:** It configures `iptables` to forward public ports 80 (HTTP) and 443 (HTTPS) to my application's internal ports (1986 and 1987, respectively).
3. **File Sync:** My project files are synced to the remote server using `rsync`, excluding `node_modules` and `.git`.
4. **Environment Sync:** My environment variables from the local `.env` file are securely written to the remote user's `.bashrc`.
5. **Application Start:** The script uses `npm install` to fetch my dependencies and then runs `scripts/start_dev.sh` within a `screen` session to start my application in the background.
6. **Health Check:** It polls a health-check endpoint to verify that my deployment was successful.

---

#### **6. My Key Utility Scripts**

-  **`package.json` Scripts:**
   -  `npm run dev`: Starts my application in development mode with hot-reloading.
   -  `npm run build`: Compiles my TypeScript code to JavaScript for production.
   -  `npm start`: Runs my compiled JavaScript application.
-  **`deploy/deploy.sh`:** My master script to automate a full deployment to the production server.
-  **`scripts/start_dev.sh`:** A helper script used on my remote server to kill existing processes and start my application within a detached `screen` session.
-  **`scripts/generate-prompt.ts`:** A utility for generating and testing my agent prompts.
