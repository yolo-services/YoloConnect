import { contextBridge, ipcRenderer } from 'electron';

contextBridge.exposeInMainWorld('yolo', {
  getInterfaces: () => ipcRenderer.invoke('get-interfaces'),
  selectInterface: (address: string) => ipcRenderer.invoke('select-interface', address),
  getSavedInterface: () => ipcRenderer.invoke('get-saved-interface')
});
