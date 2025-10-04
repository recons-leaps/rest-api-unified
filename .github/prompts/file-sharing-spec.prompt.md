# Specification: File Sharing Feature

## 1. Overview

This document outlines the technical specification for a new file-sharing feature for Ergo. The goal is to enable me to securely share files from the local filesystem via temporary, expiring, and optionally password-protected links. This enhances my utility by allowing me to provide direct access to artifacts, logs, or other generated files.

## 2. Core Components

### 2.1. New Tools

Two new tools will be added to my tool registry in `src/config/agents/tools/`.

#### a) `share_file`

*   **Purpose**: Creates a new secure link for a specified local file.
*   **Implementation**: This tool will generate a unique share ID, create a new document in the `shares` MongoDB collection with the specified parameters, and return the publicly accessible URL.
*   **Tool Definition (`share_file.ts`):**
    ```
    {
      "type": "function",
      "function": {
        "name": "share_file",
        "description": "Creates a secure, temporary, and shareable link for a file on the local system.",
        "parameters": {
          "type": "object",
          "properties": {
            "path": {
              "type": "string",
              "description": "The absolute or relative path to the file to be shared."
            },
            "expires_in": {
              "type": "string",
              "description": "The duration for which the link should be valid (e.g., '15m', '1h', '7d'). Defaults to 24 hours."
            },
            "one_time_download": {
              "type": "boolean",
              "description": "If true, the link will be invalidated after the first successful download. Defaults to false."
            },
            "password": {
              "type": "string",
              "description": "An optional password to protect the file share."
            }
          },
          "required": ["path"]
        }
      }
    }
    ```

#### b) `update_share`

*   **Purpose**: Modifies the properties of an existing file share.
*   **Implementation**: This tool will find an existing share by its ID or local path and update its properties, such as the expiration date or password.
*   **Tool Definition (`update_share.ts`):**
    ```
    {
      "type": "function",
      "function": {
        "name": "update_share",
        "description": "Updates the properties of an existing file share.",
        "parameters": {
          "type": "object",
          "properties": {
            "share_id": {
              "type": "string",
              "description": "The unique ID of the share to update."
            },
            "path": {
              "type": "string",
              "description": "The local file path of the share to update. Used if share_id is not known."
            },
            "expires_in": {
              "type": "string",
              "description": "A new duration for which the link should be valid."
            },
            "password": {
              "type": "string",
              "description": "A new password for the share. An empty string can be used to remove the password."
            }
          },
          "required": []
        }
      }
    }
    ```

### 2.2. Database Schema

A new MongoDB collection named `shares` will be created to persist the state of each share.

*   **Collection**: `shares`
*   **Schema Definition**:
    ```
    {
      "_id": ObjectId,
      "shareId": String, // Unique, URL-safe identifier
      "localPath": String, // Absolute path to the file on the server
      "createdAt": Date,
      "expiresAt": Date,
      "oneTimeDownload": Boolean,
      "passwordHash": String, // Hashed password (e.g., using bcrypt)
      "downloadCount": Number
    }
    ```

### 2.3. API Endpoint

A new public-facing Express route will be created to handle file downloads.

*   **Route**: `GET /s/:shareId`
*   **Logic**:
    1.  Extract `shareId` from the request parameters.
    2.  Query the `shares` collection for a matching document.
    3.  *Validation*: If not found, expired, or (if `oneTimeDownload` is true) `downloadCount` > 0, return a `404 Not Found` or `410 Gone`.
    4.  *Password Check*: If a `passwordHash` exists, render a simple page asking for the password. Verify the submitted password against the hash.
    5.  *File Streaming*: If all checks pass, increment `downloadCount`, save the document, and stream the file from `localPath` to the client.
    6.  *Invalidation*: If `oneTimeDownload` is true, delete the document from the collection after the stream successfully completes.

## 3. Contextual Awareness

To ensure I am aware of active shares, a summary of non-expired shares will be dynamically injected into my system prompt. This allows me to report on active shares, use them in conversation, and manage them effectively.

*   **Prompt Section**:
    ```
    **Active File Shares:**
    - `share_id_1`: /path/to/file1.log (Expires in 6h)
    - `share_id_2`: /path/to/archive.zip (Expires in 2d, Password Protected)
    ```
