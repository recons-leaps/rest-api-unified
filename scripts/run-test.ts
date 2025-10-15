import fs from 'fs'
import path from 'path'
import { logMessage, LogLevel } from '../src/utils/logger'

interface Test {
   name: string
   description: string
   run: () => Promise<boolean>
}

const testsDirectory = path.resolve(__dirname, '../tests')
const allTests: { [key: string]: Test } = {}

// Dynamically discover and load tests
try {
   const testFiles = fs.readdirSync(testsDirectory)

   for (const file of testFiles) {
      if (file.endsWith('.ts')) {
         const testModule = require(path.join(testsDirectory, file))
         const test = testModule.default
         if (test && test.name && test.run) {
            allTests[test.name] = test
         }
      }
   }
} catch (error) {
   logMessage(LogLevel.Error, 'Error loading tests:', error)
   process.exit(1)
}

const runTest = async (testName: string) => {
   const test = allTests[testName]
   if (!test) {
      logMessage(LogLevel.Error, `Test "${testName}" not found.`)
      logMessage(LogLevel.Info, 'Available tests:')
      Object.values(allTests).forEach((t) => {
         logMessage(LogLevel.Info, `  - ${t.name}: ${t.description}`)
      })
      return
   }

   logMessage(LogLevel.Info, `Running test: ${test.name}`)
   logMessage(LogLevel.Info, `Description: ${test.description}`)
   try {
      const success = await test.run()
      if (success) {
         logMessage(LogLevel.Info, `✅ Test "${test.name}" passed.`)
      } else {
         logMessage(LogLevel.Error, `❌ Test "${test.name}" failed.`)
      }
   } catch (error) {
      logMessage(
         LogLevel.Error,
         `❌ Test "${test.name}" failed with an error:`,
         error
      )
   }
}

const testName = process.argv[2]
if (!testName) {
   logMessage(LogLevel.Error, 'Please provide a test name to run.')
   logMessage(LogLevel.Info, 'Available tests:')
   Object.values(allTests).forEach((t) => {
      logMessage(LogLevel.Info, `  - ${t.name}: ${t.description}`)
   })
} else {
   runTest(testName)
}
