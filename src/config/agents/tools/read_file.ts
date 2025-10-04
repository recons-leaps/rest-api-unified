import { promises as fs } from 'fs'

export const definition = {
   name: 'read_file',
   description:
      'Reads the entire content of a specified file and returns it as a string.',
   parameters: {
      type: 'object',
      properties: {
         path: {
            type: 'string',
            description:
               'The relative or absolute path to the file to be read.',
         },
         statusActivity: {
            type: 'string',
            description:
               'A user-facing message to announce the start of the file reading process.',
         },
         statusCompletion: {
            type: 'string',
            description:
               'A user-facing message to announce the completion of the file reading process.',
         },
      },
      required: ['path', 'statusActivity', 'statusCompletion'],
   },
}

export async function read_file({ path }: { path: string }): Promise<string> {
   try {
      const content = await fs.readFile(path, { encoding: 'utf8' })
      return content
   } catch (error: any) {
      if (error.code === 'ENOENT') {
         return `Error: File not found at path: ${path}`
      }
      return `Error reading file: ${error.message}`
   }
}
