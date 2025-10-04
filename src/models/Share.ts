import mongoose, { Document, Schema } from 'mongoose'
import bcrypt from 'bcryptjs'

export interface IShare extends Document {
   shareId: string
   localPath: string
   createdAt: Date
   expiresAt: Date
   oneTimeDownload: boolean
   passwordHash?: string
   downloadCount: number
   comparePassword(password: string): Promise<boolean>
}

const ShareSchema: Schema = new Schema({
   shareId: { type: String, required: true, unique: true, index: true },
   localPath: { type: String, required: true },
   createdAt: { type: Date, default: Date.now },
   expiresAt: { type: Date, required: true },
   oneTimeDownload: { type: Boolean, default: false },
   passwordHash: { type: String },
   downloadCount: { type: Number, default: 0 },
})

// Method to compare submitted password with the stored hash
ShareSchema.methods.comparePassword = async function (
   password: string
): Promise<boolean> {
   if (!this.passwordHash) {
      return false
   }
   return bcrypt.compare(password, this.passwordHash)
}

export default mongoose.model<IShare>('Share', ShareSchema)
