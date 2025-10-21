import { config } from '../config/config'
import { DeploymentModel } from '../models/Deployment'
import { Deployment } from '../types/database'
import { logMessage, LogLevel, colors } from '../utils/logger'
import fetch from 'node-fetch'
import { exec } from 'child_process'

const MAX_LOG_SIZE = 1024 * 10 // 10KB

class DeploymentManager {
   isInitialized = false

   async initialize() {
      if (this.isInitialized) {
         return
      }
      logMessage(
         LogLevel.Info,
         `${colors.cyanBright('Initializing Deployment Manager...')}`
      )
      await this.syncDeployments()
      await this.checkDeployments()
      this.isInitialized = true
   }

   async syncDeployments() {
      logMessage(
         LogLevel.Info,
         `${colors.cyan('Syncing deployments from config to database...')}`
      )
      for (const deploymentConfig of config.deployments) {
         try {
            const deployment = await DeploymentModel.findOneAndUpdate(
               { name: deploymentConfig.name },
               deploymentConfig,
               { upsert: true, new: true, setDefaultsOnInsert: true }
            )
            logMessage(
               LogLevel.Info,
               `Synced deployment: ${colors.yellow(deployment.name)}`
            )
         } catch (error) {
            logMessage(
               LogLevel.Error,
               `Error syncing deployment ${colors.yellow(
                  deploymentConfig.name
               )}:`,
               error
            )
         }
      }
   }

   async checkDeployments() {
      logMessage(
         LogLevel.Info,
         `${colors.cyan('Checking status of all deployments...')}`
      )
      const deployments = await DeploymentModel.find()
      for (const deployment of deployments) {
         await this.checkDeployment(deployment)
      }
   }

   async checkDeployment(deployment: Deployment) {
      const { protocol, host, ports } = deployment.target
      const url = `${protocol}://${host}:${ports.http}`

      try {
         const response = await fetch(url)
         if (response.ok) {
            await this.updateDeploymentStatus(deployment.name, 'running')
         } else {
            throw new Error(`Status code ${response.status}`)
         }
      } catch (error) {
         logMessage(
            LogLevel.Info,
            `Deployment ${colors.yellow(
               deployment.name
            )} is not running. Attempting to start...`
         )
         try {
            await this.startDeployment(deployment)
         } catch (startError) {
            logMessage(
               LogLevel.Error,
               `Failed to start deployment ${colors.yellow(deployment.name)}:`,
               startError
            )
            await this.updateDeploymentStatus(deployment.name, 'error')
         }
      }
   }

   async startDeployment(deployment: Deployment) {
      await this.updateDeploymentStatus(deployment.name, 'building')
      await this.executeScript(deployment, 'build')
      await this.updateDeploymentStatus(deployment.name, 'starting')
      await this.executeScript(deployment, 'start')
   }

   async executeScript(
      deployment: Deployment,
      scriptName: 'build' | 'start' | 'test'
   ) {
      return new Promise<void>((resolve, reject) => {
         const script = deployment.scripts[scriptName]
         const child = exec(script, { cwd: deployment.src })

         child.stdout?.on('data', (data) => {
            this.appendLog(deployment.name, data)
         })

         child.stderr?.on('data', (data) => {
            this.appendLog(deployment.name, data)
         })

         child.on('close', (code) => {
            if (code === 0) {
               this.appendLog(
                  deployment.name,
                  `Script '${scriptName}' completed successfully.`
               )
               resolve()
            } else {
               this.updateDeploymentStatus(deployment.name, 'error')
               this.appendLog(
                  deployment.name,
                  `Script '${scriptName}' failed with code ${code}.`
               )
               reject(
                  new Error(`Script '${scriptName}' failed with code ${code}.`)
               )
            }
         })
      })
   }

   async updateDeploymentStatus(name: string, status: Deployment['status']) {
      try {
         await DeploymentModel.updateOne({ name }, { $set: { status } })

         let statusColor
         switch (status) {
            case 'building':
               statusColor = colors.yellow
               break
            case 'starting':
               statusColor = colors.cyan
               break
            case 'running':
               statusColor = colors.green
               break
            case 'error':
               statusColor = colors.red
               break
            default:
               statusColor = colors.gray
         }

         logMessage(
            LogLevel.Info,
            `Updated deployment ${colors.yellow(name)} status to ${statusColor(
               status
            )}`
         )
      } catch (error) {
         logMessage(
            LogLevel.Error,
            `Error updating deployment ${colors.yellow(name)} status:`,
            error
         )
      }
   }

   async appendLog(name: string, log: string) {
      try {
         const deployment = await DeploymentModel.findOne({ name })
         if (deployment) {
            let newLogs = (deployment.logs || '') + log
            if (newLogs.length > MAX_LOG_SIZE) {
               newLogs = newLogs.slice(newLogs.length - MAX_LOG_SIZE)
            }
            await DeploymentModel.updateOne(
               { name },
               { $set: { logs: newLogs } }
            )
         }
      } catch (error) {
         logMessage(
            LogLevel.Error,
            `Error appending log for deployment ${colors.yellow(name)}:`,
            error
         )
      }
   }
}

export const deploymentManager = new DeploymentManager()
