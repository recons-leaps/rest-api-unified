// src/utils/proxyManager.ts

interface ProxyConfig {
   target: string | null
   enabled: boolean
}

class ProxyManager {
   private static instance: ProxyManager
   private config: ProxyConfig = {
      target: null,
      enabled: false,
   }

   private constructor() {}

   public static getInstance(): ProxyManager {
      if (!ProxyManager.instance) {
         ProxyManager.instance = new ProxyManager()
      }
      return ProxyManager.instance
   }

   public setConfig(host: string, port: number, enabled: boolean): void {
      if (enabled) {
         this.config.target = `http://${host}:${port}`
      } else {
         this.config.target = null
      }
      this.config.enabled = enabled
   }

   public getConfig(): ProxyConfig {
      return this.config
   }
}

export const proxyManager = ProxyManager.getInstance()
