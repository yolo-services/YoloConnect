import { ElectronAPI } from '@electron-toolkit/preload'

declare global {
  interface Window {
    electron: ElectronAPI
    yolo: {
      getInterfaces: () => Promise<{ name: string; address: string }[]>
      selectInterface: (address: string) => Promise<{ url: string }>
      getServerInfo?: () => Promise<{ url: string }>
      getSavedInterface: () => Promise<string>
    }
  }
}
