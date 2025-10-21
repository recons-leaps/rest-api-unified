import { Document, Schema, model } from 'mongoose'
import { Deployment } from '../types/database'

const deploymentSchema = new Schema<Deployment>({
   name: { type: String, required: true, unique: true },
   hostnames: [{ type: String, required: true }],
   src: { type: String, required: true },
   status: { type: String, default: 'disabled' },
   logs: { type: String, default: '' },
   git: {
      repo: { type: String, required: true },
      stable: { type: String, required: true },
      release: { type: String, required: true },
      nightly: { type: String, required: true },
   },
   scripts: {
      build: { type: String, required: true },
      start: { type: String, required: true },
      test: { type: String, required: true },
   },
   target: {
      protocol: { type: String, required: true },
      host: { type: String, required: true },
      ports: {
         http: { type: Number, required: true },
         https: { type: Number, required: true },
      },
   },
})

export const DeploymentModel = model<Deployment>('Deployment', deploymentSchema)
