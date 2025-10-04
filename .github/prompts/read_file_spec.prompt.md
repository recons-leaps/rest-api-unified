# Specification: `read_file` Tool

## 1. Objective

Create a new tool named `read_file` that allows the agent to read the contents of a specified file from the local filesystem. This provides a more direct and robust method for file access compared to using the `run_in_terminal` tool with commands like `cat`.

## 2. File Location

The new tool will be implemented in the following file:
`src/config/agents/tools/read_file.ts`

## 3. Tool Definition

The tool's JSON schema definition, to be exported as `definition`, will be:

```
{
  "name": "read_file",
  "description": "Reads the entire content of a specified file and returns it as a string.",
  "parameters": {
    "type": "object",
    "properties": {
      "path": {
        "type": "string",
        "description": "The relative or absolute path to the file to be read."
      },
      "statusActivity": {
        "type": "string",
        "description": "A user-facing message to announce the start of the file reading process."
      },
      "statusCompletion": {
        "type": "string",
        "description": "A user-facing message to announce the completion of the file reading process."
      }
    },
    "required": ["path", "statusActivity", "statusCompletion"]
  }
}
```

## 4. Tool Implementation

The tool's execution logic, to be exported as the `read_file` function, will:
1.  Accept a `path` argument.
2.  Use Node.js's `fs.promises.readFile` to asynchronously read the file content.
3.  Specify `utf8` encoding to return the content as a string.
4.  Include robust error handling (e.g., for `ENOENT` - file not found) and return a clear, user-friendly error message if the file cannot be read.
5.  On success, return the file's content as a string.
